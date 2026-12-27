import { Injectable, computed, effect, signal } from '@angular/core';
import { ARABE } from './arabe';
import { FROM_SERVER, TEXTS, type Key } from './texts';

// « ar » est la darija en lettres arabes, « msa » l'arabe standard.
export type Locale = 'fr' | 'ar' | 'en' | 'msa';
// Le serveur et les emails n'ont qu'une langue arabe.
export type ServerLang = Exclude<Locale, 'msa'>;
export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'ar', label: 'الدارجة' },
  { id: 'msa', label: 'العربية' },
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
];

// Choix gardés dans ce navigateur seulement. Le stockage peut être refusé : on fait alors sans.
export function recall(key: string): string | null {
  try {
    return localStorage.getItem(`dc_${key}`);
  } catch {
    return null;
  }
}
export function remember(key: string, value: string): void {
  try {
    localStorage.setItem(`dc_${key}`, value);
  } catch {
    // Navigation privée stricte : le choix ne dure que le temps de la page.
  }
}

function chosen(): Locale | undefined {
  const saved = recall('langue');
  return LOCALES.find((l) => l.id === saved)?.id;
}

@Injectable({ providedIn: 'root' })
export class I18n {
  readonly locale = signal<Locale>(chosen() ?? 'ar');
  readonly serverLang = computed<ServerLang>(() => {
    const locale = this.locale();
    return locale === 'msa' ? 'ar' : locale;
  });
  // Tant que la personne n'a rien choisi, on lui demande sa langue.
  readonly undecided = signal(!chosen());

  constructor() {
    effect(() => {
      const locale = this.locale();
      document.documentElement.lang = { ar: 'ar-MA', msa: 'ar', fr: 'fr', en: 'en' }[locale];
      document.documentElement.dir = this.serverLang() === 'ar' ? 'rtl' : 'ltr';
    });
  }

  use(locale: Locale): void {
    this.locale.set(locale);
    remember('langue', locale);
    this.undecided.set(false);
  }

  // Fenêtre fermée sans choisir : on garde la langue affichée.
  settle(): void {
    if (this.undecided()) this.use(this.locale());
  }

  readonly pick = <T>(fr: T, ar: T, en: T, msa: T = ar): T => ({ fr, ar, en, msa })[this.locale()];

  readonly t = (key: Key, value?: string): string => {
    const [fr, ar, en] = TEXTS[key];
    const text = this.pick<string>(fr, ar, en, ARABE[key]);
    return value === undefined ? text : text.replace('{}', () => value);
  };

  // Message d'erreur du serveur dans la langue choisie, ou `fallback` si on ne le connaît pas.
  fromServer(detail: unknown, fallback: Key): string {
    if (typeof detail !== 'string') return this.t(fallback);
    const key = FROM_SERVER[detail];
    return key ? this.t(key) : this.locale() === 'fr' ? detail : this.t(fallback);
  }
}
