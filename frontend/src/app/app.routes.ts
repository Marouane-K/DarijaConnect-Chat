import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { Session } from './session';
import type { Key } from './texts';

// Confort d'affichage seulement : c'est le serveur qui refuse l'accès aux données.
const adminOnly = async () => {
  const router = inject(Router);
  const user = await inject(Session).ready;
  return user?.admin || router.parseUrl('/connexion');
};

export const routes: Routes = [
  { path: '', loadComponent: () => import('./home').then((m) => m.Home) },
  { path: 'chat', title: 'chat' satisfies Key, loadComponent: () => import('./chat').then((m) => m.Chat) },
  { path: 'connexion', title: 'myAccount' satisfies Key, loadComponent: () => import('./account').then((m) => m.Account) },
  { path: 'inscription', title: 'signUp' satisfies Key, data: { sign: 'signup' }, loadComponent: () => import('./account').then((m) => m.Account) },
  { path: 'confidentialite', title: 'privacy' satisfies Key, loadComponent: () => import('./privacy').then((m) => m.Privacy) },
  { path: 'developpeurs', title: 'teamTitle' satisfies Key, loadComponent: () => import('./developers').then((m) => m.Developers) },
  { path: 'desabonnement', title: 'unsubTitle' satisfies Key, loadComponent: () => import('./unsubscribe').then((m) => m.Unsubscribe) },
  {
    path: 'admin',
    title: 'administration' satisfies Key,
    canActivate: [adminOnly],
    loadComponent: () => import('./admin').then((m) => m.Admin),
  },
  { path: '**', redirectTo: '' },
];
