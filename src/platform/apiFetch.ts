/**
 * Point d'entrée unique des appels à l'API de l'application : même origine,
 * cookies HttpOnly gérés par le navigateur. Garder ce seam permet de
 * l'instrumenter (tests, mesures) sans toucher aux appelants.
 */
export const apiFetch = (input: string, options: RequestInit = {}): Promise<Response> => fetch(input, options);
