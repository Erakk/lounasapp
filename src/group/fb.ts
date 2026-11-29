import type { Auth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import { FIREBASE_CONFIG } from './config';

export interface Fb {
  auth: Auth;
  db: Firestore;
  A: typeof import('firebase/auth');
  F: typeof import('firebase/firestore');
}

let loading: Promise<Fb> | null = null;

export const groupsEnabled = FIREBASE_CONFIG !== null;

/**
 * The Firebase SDK (~120 kB gzipped) is only downloaded when groups are used: signing in, or a returning
 * signed-in user. Firestore keeps a local copy in IndexedDB, so group data shows and edits work offline;
 * writes sync when the connection is back.
 */
export function fb(): Promise<Fb> {
  if (!FIREBASE_CONFIG) return Promise.reject(new Error('Ryhmät eivät ole käytössä.'));
  loading ??= (async () => {
    const [{ initializeApp }, A, F] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
    const app = initializeApp(FIREBASE_CONFIG!);
    const auth = A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] });
    let db: Firestore;
    try {
      db = F.initializeFirestore(app, {
        ignoreUndefinedProperties: true,
        localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }),
      });
    } catch {
      db = F.initializeFirestore(app, { ignoreUndefinedProperties: true }); // e.g. private mode without IndexedDB
    }
    return { auth, db, A, F };
  })();
  return loading;
}
