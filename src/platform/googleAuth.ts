export async function prepareGoogleAuth(): Promise<void> {
  // Firebase Google Auth is only enabled in production deployments.
}

export async function googleSignIn(locale: string): Promise<Record<string, unknown>> {
  const message = locale === 'ar'
    ? 'تسجيل الدخول عبر Google متاح في النسخة السحابية فقط.'
    : 'La connexion Google est disponible uniquement avec le serveur Firebase de production.';
  throw new Error(message);
}
