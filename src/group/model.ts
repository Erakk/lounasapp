/**
 * Shared group data (Firestore) and the pure logic on top of it. No Firebase imports here, so it is
 * cheap to load and easy to test.
 *
 * Firestore layout (see firestore.rules):
 *   users/{uid}                 { username, createdAt }
 *   usernames/{username}        { uid }                       – unique usernames, lookup for "add member"
 *   groups/{gid}                { name, ownerUid, memberUids, createdAt, base? }
 *   groups/{gid}/members/{uid}  { username, diets }
 *   groups/{gid}/visits/{id}    { placeId, uid, date }
 *   groups/{gid}/marks/{placeId}_{uid}  { placeId, uid, fav, dislike, updatedAt }
 *   groups/{gid}/notes/{id}     { placeId, uid, text, stars?, tags, date, updated? }
 *   groups/{gid}/days/{yyyy-mm-dd}  { present: uid[], updatedBy }   – "Mukana tänään"
 */
import type { PlacePref } from '../db/db';
import type { Filters } from '../domain/filters';
import type { Diet } from '../domain/schema';
import { EMPTY_STATS, type PlaceStats } from '../domain/stats';

export interface GroupBase {
  name: string;
  lat: number;
  lon: number;
  /** Area radius in metres, null = all of Tampere. */
  areaM: number | null;
}

export interface GroupDoc {
  id: string;
  name: string;
  ownerUid: string;
  memberUids: string[];
  createdAt: string;
  base?: GroupBase;
}

export interface MemberDoc {
  uid: string;
  username: string;
  diets: Diet[];
}

export interface GroupVisit {
  id: string;
  placeId: string;
  uid: string;
  /** ISO timestamp. */
  date: string;
}

export interface GroupMark {
  placeId: string;
  uid: string;
  fav: boolean;
  dislike: boolean;
  updatedAt: string;
}

export interface GroupNote {
  id: string;
  placeId: string;
  uid: string;
  text: string;
  stars?: 1 | 2 | 3 | 4 | 5;
  tags: string[];
  date: string;
  updated?: string;
}

export interface GroupData {
  group: GroupDoc;
  members: MemberDoc[];
  visits: GroupVisit[];
  marks: GroupMark[];
  notes: GroupNote[];
  /** uids ticked "Mukana tänään" for today (empty = nobody ticked). */
  present: string[];
}

// ── Usernames ──────────────────────────────────────────

export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,19}$/;

/** Usernames are case-insensitive: "Ville" and "ville" are the same person. */
export const normalizeUsername = (u: string) => u.trim().toLowerCase();

export function usernameError(u: string): string | null {
  const n = normalizeUsername(u);
  if (n.length < 3) return 'Käyttäjänimessä on oltava vähintään 3 merkkiä.';
  if (n.length > 20) return 'Käyttäjänimi saa olla enintään 20 merkkiä.';
  if (!USERNAME_RE.test(n)) return 'Käytä vain kirjaimia a–z, numeroita ja merkkejä . _ -';
  return null;
}

/**
 * Firebase Auth needs an email address; we never send mail, so the username maps to an address on the
 * reserved ".invalid" domain. No personal data is stored.
 */
export const usernameToEmail = (u: string) => `${normalizeUsername(u)}@lounasapp.invalid`;

export const PASSWORD_MIN = 6; // Firebase's own minimum

// ── Dates ──────────────────────────────────────────────

/** Local calendar day "2026-11-29" (doc id for "Mukana tänään"). */
export function dayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const sameDay = (iso: string, now: Date) => dayKey(new Date(iso)) === dayKey(now);

// ── Stats ──────────────────────────────────────────────

/**
 * Per-place summary from the group's shared data – same shape as the personal stats, so lists, the map,
 * filters and the random pick work unchanged. "Hidden" stays personal (from this phone's prefs).
 *
 * Dislikes count for the people coming today ("Mukana tänään"); if nobody is ticked, everyone's do.
 */
export function buildGroupStats(data: GroupData, myUid: string, localPrefs: PlacePref[], now = new Date()): Map<string, PlaceStats> {
  const name = memberNames(data.members);
  const out = new Map<string, PlaceStats>();
  const get = (id: string) => {
    let s = out.get(id);
    if (!s) out.set(id, (s = { ...EMPTY_STATS, favBy: [], dislikeBy: [], todayBy: [], mine: { fav: false, dislike: false } }));
    return s;
  };

  for (const v of data.visits) {
    const s = get(v.placeId);
    s.visitCount++;
    if (!s.lastVisited || v.date > s.lastVisited) s.lastVisited = v.date;
    if (sameDay(v.date, now)) {
      const who = name(v.uid);
      if (!s.todayBy!.includes(who)) s.todayBy!.push(who);
    }
  }

  const stars = new Map<string, { sum: number; n: number }>();
  for (const n of data.notes) {
    const s = get(n.placeId);
    s.noteCount++;
    if (n.stars) {
      const acc = stars.get(n.placeId) ?? { sum: 0, n: 0 };
      acc.sum += n.stars;
      acc.n++;
      stars.set(n.placeId, acc);
    }
  }
  for (const [id, { sum, n }] of stars) get(id).avgStars = Math.round((sum / n) * 10) / 10;

  const counts = new Set(data.present.length ? data.present : data.group.memberUids);
  for (const m of data.marks) {
    if (!data.group.memberUids.includes(m.uid)) continue; // marks of removed members no longer count
    const s = get(m.placeId);
    if (m.fav) s.favBy!.push(name(m.uid));
    if (m.dislike) {
      s.dislikeBy!.push(name(m.uid));
      if (counts.has(m.uid)) s.disliked = true;
    }
    if (m.uid === myUid) s.mine = { fav: m.fav, dislike: m.dislike };
  }
  for (const s of out.values()) s.favourite = s.favBy!.length > 0;

  for (const p of localPrefs) if (p.hidden) get(p.placeId).hidden = true;
  return out;
}

export function memberNames(members: MemberDoc[]): (uid: string) => string {
  const byUid = new Map(members.map((m) => [m.uid, m.username]));
  return (uid) => byUid.get(uid) ?? 'entinen jäsen';
}

/**
 * "Mukana tänään" turns into filters: the group size is at least the headcount, and every diet any of
 * those people follow must be available. Without a headcount the filters are used as they are.
 */
export function applyPresence(f: Filters, data: GroupData | null): Filters {
  if (!data || data.present.length === 0) return f;
  const present = data.members.filter((m) => data.present.includes(m.uid));
  const diets = new Set([...f.diets, ...present.flatMap((m) => m.diets)]);
  const size = Math.max(f.groupSize ?? 0, data.present.length);
  return { ...f, groupSize: size >= 2 ? size : f.groupSize, diets: [...diets] };
}

// ── Activity feed ──────────────────────────────────────

export type FeedItem =
  | { kind: 'visit'; at: string; who: string; placeId: string }
  | { kind: 'note'; at: string; who: string; placeId: string; stars?: number }
  | { kind: 'fav' | 'dislike'; at: string; who: string; placeId: string };

/** Newest first: visits, notes and current ♥ / 👎 marks of the group's members. */
export function buildFeed(data: GroupData, limit = 20): FeedItem[] {
  const name = memberNames(data.members);
  const items: FeedItem[] = [
    ...data.visits.map((v) => ({ kind: 'visit' as const, at: v.date, who: name(v.uid), placeId: v.placeId })),
    ...data.notes.map((n) => ({ kind: 'note' as const, at: n.date, who: name(n.uid), placeId: n.placeId, stars: n.stars })),
    ...data.marks.flatMap((m) => [
      ...(m.fav ? [{ kind: 'fav' as const, at: m.updatedAt, who: name(m.uid), placeId: m.placeId }] : []),
      ...(m.dislike ? [{ kind: 'dislike' as const, at: m.updatedAt, who: name(m.uid), placeId: m.placeId }] : []),
    ]),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}
