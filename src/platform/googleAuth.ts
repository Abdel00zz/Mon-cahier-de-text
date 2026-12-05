import { apiFetch } from './apiFetch';
import type { Auth } from 'firebase/auth';

let prepared: Promise<{ auth: Auth; sdk: typeof import('firebase/auth') }> | undefined;

/** Auth only, loaded on the sign-in screen; no Analytics or Firestore client. */
export function prepareGoogleAuth() {
  return prepared ??= (async () => {
    const response = await apiFetch('/api/auth?action=config', { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw Object.assign(new Error('Google configuration unavailable'), { code: 'auth/unavailable' });
    const config = await response.json();
    const [{ initializeApp, getApps }, sdk] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
    const app = getApps().find(app => app.name === 'teacher-sign-in') ?? initializeApp(config, 'teacher-sign-in');
    const auth = sdk.initializeAuth(app, { persistence: sdk.inMemoryPersistence, popupRedirectResolver: sdk.browserPopupRedirectResolver });
    return { auth, sdk };
  })().catch(error => { prepared = undefined; throw error; });
}

export async function googleSignIn(locale: string): Promise<{ action: 'google'; idToken: string }> {
  const { auth, sdk } = await prepareGoogleAuth();
  auth.languageCode = locale;
  const provider = new sdk.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await sdk.signInWithPopup(auth, provider);
    return { action: 'google', idToken: await result.user.getIdToken() };
  } finally {
    // The application's HttpOnly cookie is the only persistent session.
    await sdk.signOut(auth).catch(() => undefined);
  }
}
