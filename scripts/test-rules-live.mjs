// Live check of firestore.rules against the real Firebase project, using throwaway accounts.
// Creates three accounts (owner, member, outsider) and a test group, checks what each may and may not do,
// then deletes everything it created. Run: node scripts/test-rules-live.mjs
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, deleteUser } from 'firebase/auth';
import {
  getFirestore, doc, collection, setDoc, getDoc, getDocs, updateDoc, deleteDoc, writeBatch, query, where, arrayUnion, arrayRemove,
} from 'firebase/firestore';

const config = {
  apiKey: 'AIzaSyCJuOz_MQndqHjElEwU1JOcgXdrr1_yZgg',
  authDomain: 'lounasapp-11a1e.firebaseapp.com',
  projectId: 'lounasapp-11a1e',
  appId: '1:540374607608:web:882b23608794b844453d0d',
};

const tag = Math.random().toString(36).slice(2, 6);
const password = `testi-${Math.random().toString(36).slice(2)}`;
let pass = 0;
let failCount = 0;

async function user(role) {
  const name = `testi-${role}-${tag}`;
  const app = initializeApp(config, name);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const cred = await createUserWithEmailAndPassword(auth, `${name}@lounasapp.invalid`, password);
  const b = writeBatch(db);
  b.set(doc(db, 'usernames', name), { uid: cred.user.uid });
  b.set(doc(db, 'users', cred.user.uid), { username: name, createdAt: new Date().toISOString() });
  await b.commit();
  return { name, uid: cred.user.uid, app, auth, db };
}

async function expectOk(label, fn) {
  try {
    await fn();
    pass++;
    console.log(`  ok    ${label}`);
  } catch (e) {
    failCount++;
    console.log(`  FAIL  ${label} → ${e.code ?? e.message}`);
  }
}

async function expectDenied(label, fn) {
  try {
    await fn();
    failCount++;
    console.log(`  FAIL  ${label} → was allowed`);
  } catch (e) {
    if (e.code === 'permission-denied') {
      pass++;
      console.log(`  ok    ${label} (denied)`);
    } else {
      failCount++;
      console.log(`  FAIL  ${label} → ${e.code ?? e.message}`);
    }
  }
}

const A = await user('a'); // owner
const B = await user('b'); // member
const C = await user('c'); // outsider
console.log(`Accounts: ${A.name}, ${B.name}, ${C.name}`);

const gid = doc(collection(A.db, 'groups')).id;
const g = (u) => doc(u.db, 'groups', gid);
const now = () => new Date().toISOString();

try {
  console.log('Usernames');
  await expectDenied('outsider claims a username that is not theirs', () => setDoc(doc(C.db, 'usernames', `testi-x-${tag}`), { uid: C.uid }));
  await expectDenied('outsider overwrites someone else’s username', () => setDoc(doc(C.db, 'usernames', B.name), { uid: C.uid }));
  await expectOk('anyone signed in can look up a username', () => getDoc(doc(C.db, 'usernames', B.name)));

  console.log('Creating a group');
  await expectDenied('cannot create a group owned by someone else', () =>
    setDoc(doc(B.db, 'groups', `x${gid}`), { name: 'X', ownerUid: A.uid, memberUids: [A.uid], createdAt: now() }),
  );
  await expectOk('owner creates the group with own member entry', async () => {
    const b = writeBatch(A.db);
    b.set(g(A), { name: `Testiryhmä ${tag}`, ownerUid: A.uid, memberUids: [A.uid], createdAt: now() });
    b.set(doc(g(A), 'members', A.uid), { username: A.name, diets: [] });
    await b.commit();
  });
  await expectDenied('outsider cannot read the group', () => getDoc(g(C)));
  await expectOk('outsider’s own group list is just empty', async () => {
    const s = await getDocs(query(collection(C.db, 'groups'), where('memberUids', 'array-contains', C.uid)));
    if (!s.empty) throw new Error('saw groups');
  });

  console.log('Members');
  await expectDenied('outsider cannot add themself', () => updateDoc(g(C), { memberUids: arrayUnion(C.uid) }));
  await expectOk('owner adds a member by username', async () => {
    const found = await getDoc(doc(A.db, 'usernames', B.name));
    const b = writeBatch(A.db);
    b.update(g(A), { memberUids: arrayUnion(found.data().uid) });
    b.set(doc(g(A), 'members', B.uid), { username: B.name, diets: [] });
    await b.commit();
  });
  await expectDenied('owner cannot give a member a fake name', () => setDoc(doc(g(A), 'members', B.uid), { username: 'joku-muu', diets: [] }));
  await expectOk('member reads the group and members', async () => {
    await getDoc(g(B));
    await getDocs(collection(g(B), 'members'));
  });
  await expectDenied('member cannot add people', () => updateDoc(g(B), { memberUids: arrayUnion(C.uid) }));
  await expectDenied('member cannot rename the group', () => updateDoc(g(B), { name: 'Hacked' }));
  await expectDenied('member cannot set the home base', () => updateDoc(g(B), { base: { name: 'X', lat: 61.5, lon: 23.76, areaM: 1000 } }));
  await expectOk('owner sets the home base', () => updateDoc(g(A), { base: { name: 'Kehräsaari', lat: 61.4955657, lon: 23.7636643, areaM: 1000 } }));
  await expectOk('member edits own diets', () => updateDoc(doc(g(B), 'members', B.uid), { diets: ['vegan'] }));
  await expectDenied('member cannot edit someone else’s diets', () => updateDoc(doc(g(B), 'members', A.uid), { diets: ['halal'] }));

  console.log('Visits');
  const vB = doc(collection(g(B), 'visits'));
  await expectOk('member logs a visit', () => setDoc(vB, { placeId: 'sayam9', uid: B.uid, date: now() }));
  await expectDenied('member cannot log a visit in someone else’s name', () =>
    setDoc(doc(collection(g(B), 'visits')), { placeId: 'sayam9', uid: A.uid, date: now() }),
  );
  await expectDenied('outsider cannot log a visit', () => setDoc(doc(collection(g(C), 'visits')), { placeId: 'sayam9', uid: C.uid, date: now() }));
  await expectDenied('outsider cannot read visits', () => getDocs(collection(g(C), 'visits')));
  await expectOk('owner sees the member’s visit', async () => {
    const s = await getDocs(collection(g(A), 'visits'));
    if (s.size !== 1) throw new Error(`saw ${s.size}`);
  });

  console.log('Marks (♥ / 👎)');
  await expectOk('member marks ♥ / 👎', () =>
    setDoc(doc(g(B), 'marks', `koski_${B.uid}`), { placeId: 'koski', uid: B.uid, fav: false, dislike: true, updatedAt: now() }),
  );
  await expectDenied('member cannot mark in someone else’s name', () =>
    setDoc(doc(g(B), 'marks', `koski_${A.uid}`), { placeId: 'koski', uid: A.uid, fav: true, dislike: false, updatedAt: now() }),
  );

  console.log('Notes');
  const nB = doc(collection(g(B), 'notes'));
  await expectOk('member writes a note with stars', () => setDoc(nB, { placeId: 'sayam9', uid: B.uid, text: 'Tulista!', stars: 4, tags: [], date: now() }));
  await expectDenied('stars must be 1–5', () =>
    setDoc(doc(collection(g(B), 'notes')), { placeId: 'sayam9', uid: B.uid, text: 'x', stars: 9, tags: [], date: now() }),
  );
  await expectDenied('owner cannot edit someone else’s note', () => updateDoc(doc(g(A), 'notes', nB.id), { text: 'muokattu' }));
  await expectOk('owner may delete someone else’s note', () => deleteDoc(doc(g(A), 'notes', nB.id)));

  console.log('Mukana tänään');
  await expectOk('member ticks who is coming', () => setDoc(doc(g(B), 'days', '2026-11-30'), { present: [A.uid, B.uid], updatedBy: B.uid }));
  await expectDenied('only members can be ticked', () => setDoc(doc(g(B), 'days', '2026-11-30'), { present: [A.uid, C.uid], updatedBy: B.uid }));

  console.log('Leaving and removing');
  await expectDenied('member cannot remove someone else', () => updateDoc(g(B), { memberUids: arrayRemove(A.uid) }));
  await expectOk('member leaves', async () => {
    const b = writeBatch(B.db);
    b.update(g(B), { memberUids: arrayRemove(B.uid) });
    b.delete(doc(g(B), 'members', B.uid));
    await b.commit();
  });
  await expectDenied('after leaving, the group is no longer readable', () => getDoc(g(B)));
  await expectDenied('after leaving, cannot log visits', () => setDoc(doc(collection(g(B), 'visits')), { placeId: 'koski', uid: B.uid, date: now() }));
  await expectOk('owner adds them back and then removes them', async () => {
    let b = writeBatch(A.db);
    b.update(g(A), { memberUids: arrayUnion(B.uid) });
    b.set(doc(g(A), 'members', B.uid), { username: B.name, diets: [] });
    await b.commit();
    b = writeBatch(A.db);
    b.update(g(A), { memberUids: arrayRemove(B.uid) });
    b.delete(doc(g(A), 'members', B.uid));
    await b.commit();
  });
  await expectDenied('owner cannot remove themself as owner-member', () => updateDoc(g(A), { memberUids: arrayRemove(A.uid) }));
  await expectDenied('member cannot delete the group', () => deleteDoc(g(C)));
} finally {
  console.log('Clean-up');
  await expectOk('owner deletes the group and its data', async () => {
    for (const sub of ['visits', 'marks', 'notes', 'days', 'members']) {
      const s = await getDocs(collection(g(A), sub));
      for (const d of s.docs) await deleteDoc(d.ref);
    }
    await deleteDoc(g(A));
  });
  for (const u of [A, B, C]) {
    await expectOk(`delete account ${u.name}`, async () => {
      await deleteDoc(doc(u.db, 'usernames', u.name));
      await deleteDoc(doc(u.db, 'users', u.uid));
      await deleteUser(u.auth.currentUser);
    });
    await deleteApp(u.app);
  }
}

console.log(`\n${pass} passed, ${failCount} failed`);
process.exit(failCount ? 1 : 0);
