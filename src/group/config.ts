import type { FirebaseOptions } from 'firebase/app';

/**
 * Public web settings of the Firebase project "lounasapp-11a1e" (Firebase console → Project settings → Your apps).
 * These are meant to be public; what each user may read and write is enforced by firestore.rules.
 * Set to null to switch groups off (the app then works on this phone only).
 * Analytics (measurementId) is deliberately not used.
 */
export const FIREBASE_CONFIG: FirebaseOptions | null = {
  apiKey: 'AIzaSyCJuOz_MQndqHjElEwU1JOcgXdrr1_yZgg',
  authDomain: 'lounasapp-11a1e.firebaseapp.com',
  projectId: 'lounasapp-11a1e',
  storageBucket: 'lounasapp-11a1e.firebasestorage.app',
  messagingSenderId: '540374607608',
  appId: '1:540374607608:web:882b23608794b844453d0d',
};
