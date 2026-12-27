import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { App } from './app/app';
import { appConfig } from './app/app.config';

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

// Vitesse des pages, mesurée par Vercel. Les paramètres d'adresse sont retirés : le lien de désabonnement en contient.
if (!isDevMode()) {
  injectSpeedInsights({ beforeSend: (event) => ({ ...event, url: event.url.split(/[?#]/)[0] }) });
}
