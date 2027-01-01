import { instantLazy } from '../lib/instantLazy';

/** Écrans de l'application : un seul chargeur par écran, partagé par l'affichage et la préparation au repos. */
export const Dashboard = instantLazy(() => import('../features/dashboard/Dashboard').then(module => module.Dashboard));
export const Editor = instantLazy(() => import('../features/editor/Editor').then(module => module.Editor));
export const SettingsPage = instantLazy(() => import('../features/settings/SettingsPage').then(module => module.SettingsPage));
export const GuidePage = instantLazy(() => import('../features/guide/GuidePage').then(module => module.GuidePage));
export const AuthPage = instantLazy(() => import('../features/auth/AuthPage').then(module => module.AuthPage));

/** L'écran que l'adresse annonce : préparé avant le premier rendu (voir main.tsx). */
export const firstScreen = (hash: string) => (hash.startsWith('#/classe/') ? Editor : Dashboard);
