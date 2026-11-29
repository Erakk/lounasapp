import { create } from 'zustand';
import type { Unsubscribe } from 'firebase/firestore';
import { fb, groupsEnabled } from './fb';
import {
  dayKey,
  normalizeUsername,
  usernameError,
  usernameToEmail,
  PASSWORD_MIN,
  type GroupBase,
  type GroupData,
  type GroupDoc,
  type GroupMark,
  type GroupNote,
  type GroupVisit,
  type MemberDoc,
} from './model';
import type { Diet } from '../domain/schema';
import { fi } from '../i18n/fi';

/**
 * Groups: account (username + password), the groups you belong to, and the live data of the active group.
 * Firestore listeners keep `data` current; writes are fire-and-forget (they apply locally at once and
 * sync when online), and failures surface through `error`.
 */
type Status = 'off' | 'loading' | 'signedOut' | 'signedIn';

interface GroupState {
  status: Status;
  uid?: string;
  username?: string;
  groups: GroupDoc[];
  activeId: string | null;
  /** Live data of the active group; null when no group is active or it hasn't loaded yet. */
  data: GroupData | null;
  error?: string;
}

const ACTIVE_KEY = 'lounas.group.v1';
const SIGNED_IN_KEY = 'lounas.auth.v1'; // "this phone has signed in before" → load Firebase at start
const ls = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      /* ignore */
    }
  },
};

export const useGroup = create<GroupState>(() => ({
  status: groupsEnabled ? 'signedOut' : 'off',
  groups: [],
  activeId: ls.get(ACTIVE_KEY),
  data: null,
}));

const set = useGroup.setState;
const state = useGroup.getState;
const fail = (e: unknown) => set({ error: errorText(e) });

// ── Start-up and listeners ─────────────────────────────

let started = false;
let creatingProfile = false; // sign-up writes the profile itself
let unsubGroups: Unsubscribe | undefined;
let unsubActive: Unsubscribe[] = [];
let activeDay = '';

/** Called once at start: reconnects a phone that has signed in before. Costs nothing for everyone else. */
export function initGroups() {
  if (!groupsEnabled || started) return;
  if (ls.get(SIGNED_IN_KEY)) void connect();
  document.addEventListener('visibilitychange', () => {
    // After midnight "Mukana tänään" must point to the new day.
    if (document.visibilityState === 'visible' && state().data && activeDay !== dayKey()) subscribeActive(state().activeId);
  });
}

async function connect() {
  if (started) return;
  started = true;
  set({ status: 'loading' });
  try {
    const { auth, A } = await fb();
    A.onAuthStateChanged(auth, (user) => {
      if (!user) {
        ls.set(SIGNED_IN_KEY, null);
        unsubGroups?.();
        subscribeActive(null);
        set({ status: 'signedOut', uid: undefined, username: undefined, groups: [], data: null });
        return;
      }
      ls.set(SIGNED_IN_KEY, '1');
      const username = user.email?.split('@')[0] ?? '';
      set({ status: 'signedIn', uid: user.uid, username, error: undefined });
      void ensureProfile(user.uid, username);
      void subscribeGroups(user.uid);
    });
  } catch (e) {
    started = false;
    set({ status: 'signedOut' });
    fail(e);
  }
}

async function ensureProfile(uid: string, username: string) {
  // Normally written at sign-up; repairs an account whose profile write didn't get through.
  if (creatingProfile) return;
  const { db, F } = await fb();
  try {
    const snap = await F.getDoc(F.doc(db, 'users', uid));
    if (!snap.exists()) await writeProfile(uid, username);
  } catch {
    /* offline – try next time */
  }
}

async function writeProfile(uid: string, username: string) {
  const { db, F } = await fb();
  const batch = F.writeBatch(db);
  batch.set(F.doc(db, 'usernames', username), { uid });
  batch.set(F.doc(db, 'users', uid), { username, createdAt: new Date().toISOString() });
  await batch.commit();
}

async function subscribeGroups(uid: string) {
  const { db, F } = await fb();
  unsubGroups?.();
  unsubGroups = F.onSnapshot(
    F.query(F.collection(db, 'groups'), F.where('memberUids', 'array-contains', uid)),
    (snap) => {
      const groups = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GroupDoc, 'id'>) })).sort((a, b) => a.name.localeCompare(b.name, 'fi'));
      const activeId = state().activeId;
      set({ groups });
      // Removed from the active group (or it was deleted): fall back to personal mode.
      if (activeId && !groups.some((g) => g.id === activeId)) setActive(null);
      else if (activeId && !state().data) subscribeActive(activeId);
    },
    fail,
  );
}

function subscribeActive(gid: string | null) {
  unsubActive.forEach((u) => u());
  unsubActive = [];
  set({ data: null });
  if (!gid) return;
  // Being removed from a group (or it being deleted) makes these reads fail; the group list then switches
  // back to personal mode, so that case needs no error message.
  const failQuietly = (e: unknown) => {
    if ((e as { code?: string })?.code !== 'permission-denied') fail(e);
  };
  void (async () => {
    const { db, F } = await fb();
    const g = F.doc(db, 'groups', gid);
    activeDay = dayKey();
    const parts: Partial<Record<keyof GroupData, unknown>> = {};
    const publish = () => {
      if (!('group' in parts && 'members' in parts && 'visits' in parts && 'marks' in parts && 'notes' in parts && 'present' in parts)) return;
      if (state().activeId !== gid) return;
      set({ data: { ...(parts as GroupData) } });
    };
    const col = <T,>(name: string, key: keyof GroupData, map: (id: string, d: Record<string, unknown>) => T) =>
      F.onSnapshot(
        F.collection(g, name),
        (snap) => {
          parts[key] = snap.docs.map((d) => map(d.id, d.data()));
          publish();
        },
        failQuietly,
      );
    unsubActive = [
      F.onSnapshot(
        g,
        (snap) => {
          if (!snap.exists()) return;
          parts.group = { id: snap.id, ...(snap.data() as Omit<GroupDoc, 'id'>) };
          publish();
        },
        failQuietly,
      ),
      col('members', 'members', (id, d) => ({ uid: id, ...(d as Omit<MemberDoc, 'uid'>) })),
      col('visits', 'visits', (id, d) => ({ id, ...(d as Omit<GroupVisit, 'id'>) })),
      col('marks', 'marks', (_id, d) => d as unknown as GroupMark),
      col('notes', 'notes', (id, d) => ({ id, ...(d as Omit<GroupNote, 'id'>) })),
      F.onSnapshot(
        F.doc(g, 'days', activeDay),
        (snap) => {
          parts.present = (snap.data()?.present as string[] | undefined) ?? [];
          publish();
        },
        failQuietly,
      ),
    ];
  })();
}

// ── Account ────────────────────────────────────────────

export async function signUp(usernameRaw: string, password: string): Promise<boolean> {
  const username = normalizeUsername(usernameRaw);
  const bad = usernameError(username) ?? (password.length < PASSWORD_MIN ? fi.group.err.weakPassword : null);
  if (bad) {
    set({ error: bad });
    return false;
  }
  try {
    await connect();
    const { auth, A } = await fb();
    creatingProfile = true;
    const cred = await A.createUserWithEmailAndPassword(auth, usernameToEmail(username), password);
    await writeProfile(cred.user.uid, username);
    return true;
  } catch (e) {
    fail(e);
    return false;
  } finally {
    creatingProfile = false;
  }
}

export async function signIn(usernameRaw: string, password: string): Promise<boolean> {
  try {
    await connect();
    const { auth, A } = await fb();
    await A.signInWithEmailAndPassword(auth, usernameToEmail(usernameRaw), password);
    return true;
  } catch (e) {
    fail(e);
    return false;
  }
}

export async function signOut() {
  const { auth, A } = await fb();
  setActive(null);
  await A.signOut(auth);
}

export const clearError = () => set({ error: undefined });

// ── Groups ─────────────────────────────────────────────

export function setActive(gid: string | null) {
  ls.set(ACTIVE_KEY, gid);
  set({ activeId: gid });
  subscribeActive(gid);
}

export async function createGroup(nameRaw: string): Promise<string | null> {
  const name = nameRaw.trim().slice(0, 40);
  const { uid, username } = state();
  if (!name || !uid || !username) return null;
  try {
    const { db, F } = await fb();
    const g = F.doc(F.collection(db, 'groups'));
    const batch = F.writeBatch(db);
    batch.set(g, { name, ownerUid: uid, memberUids: [uid], createdAt: new Date().toISOString() });
    batch.set(F.doc(g, 'members', uid), { username, diets: [] });
    // Must be saved before we listen: the rules refuse reads of a group that doesn't exist yet, and a
    // refused listener stops for good. (So creating a group needs a connection; using it doesn't.)
    await batch.commit();
    setActive(g.id);
    return g.id;
  } catch (e) {
    fail(e);
    return null;
  }
}

/** Owner adds a person by username. Returns an error text, or null when added. */
export async function addMember(gid: string, usernameRaw: string): Promise<string | null> {
  const username = normalizeUsername(usernameRaw);
  if (usernameError(username)) return fi.group.err.noSuchUser(username);
  try {
    const { db, F } = await fb();
    const found = await F.getDoc(F.doc(db, 'usernames', username));
    if (!found.exists()) return fi.group.err.noSuchUser(username);
    const uid = found.data().uid as string;
    const group = state().groups.find((x) => x.id === gid);
    if (group?.memberUids.includes(uid)) return fi.group.err.alreadyMember(username);
    const g = F.doc(db, 'groups', gid);
    const batch = F.writeBatch(db);
    batch.update(g, { memberUids: F.arrayUnion(uid) });
    batch.set(F.doc(g, 'members', uid), { username, diets: [] });
    await batch.commit();
    return null;
  } catch (e) {
    return errorText(e);
  }
}

/** Owner removes someone, or anyone removes themself (= leaves). Their visits and notes stay in the group. */
export async function removeMember(gid: string, uid: string) {
  try {
    const { db, F } = await fb();
    const g = F.doc(db, 'groups', gid);
    const batch = F.writeBatch(db);
    batch.update(g, { memberUids: F.arrayRemove(uid) });
    batch.delete(F.doc(g, 'members', uid));
    if (uid === state().uid) setActive(null);
    await batch.commit();
  } catch (e) {
    fail(e);
  }
}

export async function renameGroup(gid: string, nameRaw: string) {
  const name = nameRaw.trim().slice(0, 40);
  if (!name) return;
  const { db, F } = await fb();
  void F.updateDoc(F.doc(db, 'groups', gid), { name }).catch(fail);
}

/** Owner only: deletes everything the group has, then the group. */
export async function deleteGroup(gid: string) {
  try {
    const { db, F } = await fb();
    const g = F.doc(db, 'groups', gid);
    setActive(null);
    for (const sub of ['visits', 'marks', 'notes', 'days', 'members']) {
      const snap = await F.getDocs(F.collection(g, sub));
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = F.writeBatch(db);
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
    await F.deleteDoc(g);
  } catch (e) {
    fail(e);
  }
}

export async function setGroupBase(gid: string, base: GroupBase | null) {
  const { db, F } = await fb();
  void F.updateDoc(F.doc(db, 'groups', gid), { base: base ?? F.deleteField() }).catch(fail);
}

export async function setPresent(uids: string[]) {
  const { activeId, uid } = state();
  if (!activeId || !uid) return;
  const { db, F } = await fb();
  void F.setDoc(F.doc(db, 'groups', activeId, 'days', dayKey()), { present: uids, updatedBy: uid }).catch(fail);
}

export async function setMyDiets(diets: Diet[]) {
  const { activeId, uid } = state();
  if (!activeId || !uid) return;
  const { db, F } = await fb();
  void F.updateDoc(F.doc(db, 'groups', activeId, 'members', uid), { diets }).catch(fail);
}

// ── Shared place data (active group) ───────────────────

export async function groupLogVisit(placeId: string): Promise<GroupVisit | null> {
  const { activeId, uid } = state();
  if (!activeId || !uid) return null;
  const { db, F } = await fb();
  const ref = F.doc(F.collection(db, 'groups', activeId, 'visits'));
  const v: GroupVisit = { id: ref.id, placeId, uid, date: new Date().toISOString() };
  void F.setDoc(ref, { placeId, uid, date: v.date }).catch(fail);
  return v;
}

export async function groupRemoveVisit(id: string) {
  const { activeId } = state();
  if (!activeId) return;
  const { db, F } = await fb();
  void F.deleteDoc(F.doc(db, 'groups', activeId, 'visits', id)).catch(fail);
}

export async function groupRestoreVisit(v: GroupVisit) {
  const { activeId } = state();
  if (!activeId) return;
  const { db, F } = await fb();
  void F.setDoc(F.doc(db, 'groups', activeId, 'visits', v.id), { placeId: v.placeId, uid: v.uid, date: v.date }).catch(fail);
}

export async function groupSetMark(placeId: string, patch: Partial<Pick<GroupMark, 'fav' | 'dislike'>>) {
  const { activeId, uid, data } = state();
  if (!activeId || !uid) return;
  const current = data?.marks.find((m) => m.placeId === placeId && m.uid === uid);
  const { db, F } = await fb();
  const mark: GroupMark = { placeId, uid, fav: current?.fav ?? false, dislike: current?.dislike ?? false, ...patch, updatedAt: new Date().toISOString() };
  void F.setDoc(F.doc(db, 'groups', activeId, 'marks', `${placeId}_${uid}`), mark).catch(fail);
}

export async function groupAddNote(placeId: string, input: Pick<GroupNote, 'text' | 'stars' | 'tags'>) {
  const { activeId, uid } = state();
  if (!activeId || !uid) return;
  const { db, F } = await fb();
  const ref = F.doc(F.collection(db, 'groups', activeId, 'notes'));
  void F.setDoc(ref, { placeId, uid, text: input.text.trim(), stars: input.stars, tags: input.tags, date: new Date().toISOString() }).catch(fail);
}

export async function groupUpdateNote(id: string, input: Pick<GroupNote, 'text' | 'stars' | 'tags'>) {
  const { activeId } = state();
  if (!activeId) return;
  const { db, F } = await fb();
  void F.updateDoc(F.doc(db, 'groups', activeId, 'notes', id), {
    text: input.text.trim(),
    stars: input.stars ?? F.deleteField(),
    tags: input.tags,
    updated: new Date().toISOString(),
  }).catch(fail);
}

export async function groupDeleteNote(id: string) {
  const { activeId } = state();
  if (!activeId) return;
  const { db, F } = await fb();
  void F.deleteDoc(F.doc(db, 'groups', activeId, 'notes', id)).catch(fail);
}

// ── Errors ─────────────────────────────────────────────

function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const E = fi.group.err;
  if (code === 'auth/email-already-in-use') return E.taken;
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-email')
    return E.wrongLogin;
  if (code === 'auth/weak-password') return E.weakPassword;
  if (code === 'auth/too-many-requests') return E.tooMany;
  if (code === 'auth/network-request-failed' || code === 'unavailable') return E.offline;
  if (code === 'permission-denied') return E.denied;
  return (e as Error)?.message || E.generic;
}
