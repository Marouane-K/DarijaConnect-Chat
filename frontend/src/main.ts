import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { inject as injectAnalytics } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { App } from './app/app';
import { appConfig } from './app/app.config';

bootstrapApplication(App, appConfig).catch((err) => console.error(err));

// Visites et vitesse des pages, mesurées par Vercel. Les paramètres d'adresse sont retirés : le lien de désabonnement en contient.
if (!isDevMode()) {
  const beforeSend = <T extends { url: string }>(event: T): T => ({ ...event, url: event.url.split(/[?#]/)[0] });
  injectAnalytics({ beforeSend });
  injectSpeedInsights({ beforeSend });
}
