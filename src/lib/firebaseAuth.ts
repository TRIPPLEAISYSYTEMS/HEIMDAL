import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const hasFirebaseConfig = Boolean(firebaseConfig?.apiKey && firebaseConfig?.authDomain);
const app = hasFirebaseConfig
  ? getApps().length > 0
    ? getApps()[0]
    : initializeApp(firebaseConfig)
  : null;

export const firebaseAuth = app ? getAuth(app) : null;

export function isFirebaseAuthConfigured(): boolean {
  return Boolean(firebaseAuth);
}

export function subscribeFirebaseAuth(
  onUserChange: (user: FirebaseUser | null) => void
): () => void {
  if (!firebaseAuth) {
    onUserChange(null);
    return () => {};
  }
  return onAuthStateChanged(firebaseAuth, onUserChange);
}

export async function signInWithFirebaseGoogle(): Promise<FirebaseUser> {
  if (!firebaseAuth) {
    throw new Error('Firebase authentication is not configured.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(firebaseAuth, provider);
  return result.user;
}

export async function signOutFirebaseGoogle(): Promise<void> {
  if (!firebaseAuth) return;
  await signOut(firebaseAuth);
}

export function formatFirebaseAuthError(error: unknown): string {
  const err = error as { code?: string; message?: string } | null;
  const code = (err?.code ?? '').toLowerCase();
  const msg = (err?.message ?? '').toLowerCase();

  if (code === 'auth/popup-closed-by-user' || msg.includes('popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing login.';
  }
  if (code === 'auth/popup-blocked' || msg.includes('popup-blocked')) {
    return 'Browser blocked the Google sign-in popup. Allow popups for this site and try again.';
  }
  if (code === 'auth/cancelled-popup-request') {
    return 'Previous Google sign-in attempt was cancelled. Please try again.';
  }
  if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized-domain')) {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Authentication → Settings → Authorized domains for project "${firebaseConfig.projectId}".`;
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Google sign-in provider is not enabled in Firebase Authentication → Sign-in method.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while contacting Firebase Authentication. Check your connection and try again.';
  }
  return err?.message || 'Unable to sign in with Google via Firebase right now.';
}
