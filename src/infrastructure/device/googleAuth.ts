import { apiFetch } from './apiFetch';

interface FirebasePublicConfig {
  apiKey: string;
  projectId: string;
  authDomain: string;
}

let cachedConfigPromise: Promise<FirebasePublicConfig> | null = null;

async function fetchFirebaseConfig(): Promise<FirebasePublicConfig> {
  if (!cachedConfigPromise) {
    cachedConfigPromise = (async () => {
      const response = await apiFetch('/api/auth?action=config', {
        method: 'GET',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(10_000),
      });
      const data = (await response.json().catch(() => null)) as Partial<FirebasePublicConfig> | null;
      if (!response.ok || !data?.apiKey || !data?.projectId) {
        cachedConfigPromise = null;
        throw Object.assign(new Error('Google sign-in is not configured'), { code: 'GOOGLE_NOT_CONFIGURED' });
      }
      return {
        apiKey: data.apiKey,
        projectId: data.projectId,
        authDomain: data.authDomain || `${data.projectId}.firebaseapp.com`,
      };
    })();
  }
  return cachedConfigPromise;
}

async function loadFirebaseAuthClient() {
  const [config, appMod, authMod] = await Promise.all([
    fetchFirebaseConfig(),
    import('firebase/app'),
    import('firebase/auth'),
  ]);
  const existing = appMod.getApps()[0];
  const app = existing ?? appMod.initializeApp(config);
  const auth = authMod.getAuth(app);
  return { auth, authMod };
}

export async function prepareGoogleAuth(): Promise<void> {
  try {
    await loadFirebaseAuthClient();
  } catch {
    // Best-effort preload when offline or Google auth is disabled.
  }
}

export async function googleSignIn(locale = 'fr'): Promise<{ action: 'google'; idToken: string }> {
  const { auth, authMod } = await loadFirebaseAuthClient();
  auth.languageCode = locale === 'ar' ? 'ar' : locale === 'en' ? 'en' : 'fr';
  const provider = new authMod.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const timeoutPromise = new Promise<never>((_, reject) => {
    window.setTimeout(() => {
      reject(Object.assign(new Error('Google sign-in timed out'), { code: 'GOOGLE_TIMEOUT' }));
    }, 60_000);
  });

  const credential = await Promise.race([
    authMod.signInWithPopup(auth, provider),
    timeoutPromise,
  ]);

  const idToken = await credential.user.getIdToken();
  if (!idToken) {
    throw Object.assign(new Error('Missing Google ID token'), { code: 'GOOGLE_REAUTH_REQUIRED' });
  }
  return { action: 'google', idToken };
}
