import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { I18n, LOCALES } from './i18n';
import { PEOPLE, SUPERVISOR } from './people';
import { Session } from './session';
import { Theme } from './theme';

// Icônes 24 × 24, pleines et taillées à angles vifs, comme des pièces de zellige.
const ICONS = {
  mic: 'M9 2h6v11H9zM5 10h2.200v4l2 2h5.600l2-2v-4H19v5l-3.200 3.200H13.200V20H16v2H8v-2h2.800v-1.800H8.200L5 15z',
  stop: 'M5 5h14v14H5z',
  send: 'M2 3l20 9-20 9 3.500-7.500L14 12 5.500 10.500z',
  plus: 'M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z',
  trash: 'M9 2h6l1 2h5v3H3V4h5zM5 9h14l-1.500 13h-11zM9 11.500l.6 8h1.600l-.4-8zM15 11.500h-1.800l-.4 8h1.600z',
  sound: 'M3 9h4l6-6v18l-6-6H3zM15.200 8.200l1.900-1.500c2.300 3 2.300 7.600 0 10.600l-1.900-1.500c1.500-2.300 1.500-5.300 0-7.600zM18.700 5.200l1.800-1.500c3.500 4.700 3.500 11.900 0 16.600l-1.800-1.500c2.500-3.900 2.500-9.700 0-13.600z',
  mute: 'M3 9h4l6-6v18l-6-6H3zM15 9.500 16.500 8l2.300 2.300L21.100 8l1.500 1.500-2.300 2.500 2.300 2.300-1.500 1.500-2.300-2.300-2.300 2.300-1.500-1.500 2.300-2.300z',
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM23.0 12.0 18.7 9.9 18.7 14.1zM19.8 19.8 18.2 15.3 15.3 18.2zM12.0 23.0 14.1 18.7 9.9 18.7zM4.2 19.8 8.7 18.2 5.8 15.3zM1.0 12.0 5.3 14.1 5.3 9.9zM4.2 4.2 5.8 8.7 8.7 5.8zM12.0 1.0 9.9 5.3 14.1 5.3zM19.8 4.2 15.3 5.8 18.2 8.7z',
  moon: 'M15 2a10 10 0 1 0 7 14.500A8.500 8.500 0 0 1 15 2z',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM3.800 11h16.400v2H3.800zM12 3.800c-4.500 5-4.500 11.400 0 16.400 4.500-5 4.500-11.400 0-16.400z',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3h3v12H4V10zM9.500 10h5V7a2.500 2.500 0 0 0-5 0zM12 13l-2 2 1 1v3h2v-3l1-1z',
  link: 'M13 3h8v8l-2.800-2.800-7.200 7.200-2.400-2.400 7.200-7.200zM4 6h6v3H7v8h8v-3h3v6H4z',
  close: 'M5.500 3 12 9.500 18.500 3 21 5.500 14.500 12 21 18.500 18.500 21 12 14.500 5.500 21 3 18.500 9.500 12 3 5.500z',
  talk: 'M2 9h3v6H2zM6.500 6h3v12h-3zM11 2.500h3v19h-3zM15.500 6h3v12h-3zM20 9h3v6h-3z',
  menu: 'M3 4h18v3.500H3zM3 10.250h18v3.500H3zM3 16.500h18V20H3z',
  pause: 'M6 4h4.500v16H6zM13.500 4H18v16h-4.500z',
  play: 'M6 3l15 9-15 9z',
  mail: 'M2 5h20l-10 7.500zM2 8l10 7.500L22 8v12H2z',
  pin: 'M12 1.500a8 8 0 0 1 8 8c0 4.500-4 8-8 13-4-5-8-8.500-8-13a8 8 0 0 1 8-8zM12 6 8.500 9.500 12 13l3.500-3.500z',
  code: 'M8 5l2.200 2.200L5.500 12l4.700 4.800L8 19l-7-7zM16 5l7 7-7 7-2.200-2.200 4.700-4.800-4.700-4.800z',
  linkedin: 'M3 3h18v18H3zM6 10v8h2.500v-8zM7.250 6a1.400 1.400 0 1 0 0 2.800 1.400 1.400 0 0 0 0-2.800zM10.500 10v8H13v-4.200c0-1.200.5-1.800 1.500-1.800s1.400.7 1.400 1.800V18h2.500v-4.800c0-2.200-1.100-3.400-2.900-3.400-1.200 0-2 .5-2.500 1.300V10z',
  github: 'M12 .5a12 12 0 0 0-3.800 23.400c.6.1.8-.3.8-.6v-2c-3.300.7-4-1.600-4-1.600-.6-1.400-1.400-1.800-1.400-1.800-1-.7.1-.7.1-.7 1.200 0 1.900 1.200 1.900 1.200 1 1.800 2.800 1.300 3.500 1 0-.8.4-1.300.7-1.600-2.700-.3-5.500-1.300-5.500-6 0-1.200.5-2.300 1.300-3.100-.2-.4-.6-1.600 0-3.200 0 0 1-.3 3.400 1.200a11.500 11.500 0 0 1 6 0c2.300-1.500 3.300-1.200 3.300-1.200.6 1.600.2 2.800 0 3.200.9.800 1.300 1.900 1.300 3.200 0 4.600-2.800 5.600-5.500 5.900.5.400.9 1 .9 2.200v3.300c0 .3.1.7.8.6A12 12 0 0 0 12 .5z',
  key: 'M7 6.500a5.500 5.500 0 1 0 5.200 7.300H15v3h2.800v-3h1.400v4H22v-7.200h-9.800A5.500 5.500 0 0 0 7 6.500zM7 9.700 9.300 12 7 14.300 4.700 12z',
  eye: 'M12 4.500c5 0 8.500 3.500 11 7.500-2.500 4-6 7.500-11 7.500S3.500 16 1 12c2.500-4 6-7.500 11-7.500zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  eyeOff: 'M12 4.500c5 0 8.500 3.500 11 7.500-2.500 4-6 7.500-11 7.500S3.500 16 1 12c2.500-4 6-7.500 11-7.500zM4 2 22 20l-2 2L2 4z',
  doors: 'M3 22V11a9 9 0 0 1 18 0v11zM11.250 4.500V22h1.500V4.500zM8 12.500v3.500h1.600v-3.500zM14.400 12.500v3.500H16v-3.500z',
  chat: 'M2 3h20v14H12l-6 5v-5H2zM7 8 5 10l2 2 2-2zM12 8l-2 2 2 2 2-2zM17 8l-2 2 2 2 2-2z',
  settings: 'M2 5h9v3H2zM18.800 5H22v3h-3.200zM15 3l3.500 3.500L15 10l-3.500-3.500zM2 16h3.200v3H2zM13 16h9v3h-9zM9 14l3.500 3.500L9 21l-3.500-3.500z',
  user: 'M8.500 1.500h7l1 5h-9zM7.500 7.500h9v2a4.500 4.500 0 0 1-9 0zM3 22c0-5 4-7 9-7s9 2 9 7z',
};

export type IconName = keyof typeof ICONS;

// Un dessin par service du catalogue : public/services/<identifiant>.svg.
export const SERVICES = [
  'cin', 'cnss', 'transport', 'passeport', 'etat_civil',
  'impots', 'permis_vehicule', 'justice', 'consulat', 'emploi',
  'education', 'aide_sociale', 'retraite', 'foncier', 'entreprise',
  'eau_electricite', 'douane', 'reclamation', 'autoroute', 'sante',
] as const;
export type ServiceId = (typeof SERVICES)[number];
export const isService = (id: string): id is ServiceId => (SERVICES as readonly string[]).includes(id);
export const drawing = (id: ServiceId): string => `/services/${id}.svg`;

@Component({
  selector: 'app-icon',
  template: `<svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="path()" /></svg>`,
})
export class Icon {
  readonly name = input.required<IconName>();
  protected readonly path = computed(() => ICONS[this.name()]);
}

@Component({
  selector: 'app-brand',
  imports: [RouterLink],
  template: `<a routerLink="/" class="brand"><img src="logo.svg" alt="" width="40" height="40" /><span>DarijaConnect</span></a>`,
})
export class Brand {}

// Langue et thème, dans l'en-tête comme dans le chat.
@Component({
  selector: 'app-prefs',
  imports: [Icon],
  template: `
    <label class="lang">
      <app-icon name="globe" />
      <select [attr.aria-label]="i18n.t('language')" (change)="i18n.use($any($event.target).value)">
        @for (l of locales; track l.id) {
          <option [value]="l.id" [selected]="l.id === i18n.locale()">{{ l.label }}</option>
        }
      </select>
    </label>
    <button type="button" class="icon" [attr.aria-label]="i18n.t(theme.dark() ? 'toLight' : 'toDark')" [title]="i18n.t(theme.dark() ? 'toLight' : 'toDark')" (click)="theme.toggle()">
      <app-icon [name]="theme.dark() ? 'sun' : 'moon'" />
    </button>
  `,
})
export class Prefs {
  protected readonly locales = LOCALES;
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
}

// Un seul menu : une ligne sur grand écran, un volet qui s'ouvre sur téléphone.
@Component({
  selector: 'app-topbar',
  imports: [Brand, Icon, Prefs, RouterLink, RouterLinkActive],
  host: { '(keydown.escape)': 'menu.set(false)' },
  template: `
    <header class="topbar">
      <app-brand />
      <a routerLink="/chat" class="btn quick"><app-icon name="chat" /> {{ t('chat') }}</a>
      <button type="button" class="icon burger" aria-controls="nav" [attr.aria-expanded]="menu()" [attr.aria-label]="t(menu() ? 'closeMenu' : 'openMenu')" (click)="menu.set(!menu())">
        <app-icon [name]="menu() ? 'close' : 'menu'" />
      </button>
      <nav id="nav" [class.open]="menu()" [attr.aria-label]="t('mainNav')">
        <div class="tabs-nav" (click)="menu.set(false)">
          <a routerLink="/" fragment="services"><app-icon name="doors" /> {{ t('services') }}</a>
          <a routerLink="/chat" routerLinkActive="here"><app-icon name="chat" /> {{ t('chat') }}</a>
          <a routerLink="/" fragment="contact"><app-icon name="mail" /> {{ t('contact') }}</a>
          @if (session.user()?.admin) {
            <a routerLink="/admin" routerLinkActive="here"><app-icon name="settings" /> {{ t('admin') }}</a>
          }
        </div>
        <app-prefs />
        <div class="enter" (click)="menu.set(false)">
          @if (session.user(); as user) {
            <a routerLink="/connexion" class="btn ghost account"><span class="medal" aria-hidden="true">{{ user.email.charAt(0).toUpperCase() }}</span> {{ t('myAccount') }}</a>
          } @else {
            <a routerLink="/connexion" class="btn ghost">{{ t('signIn') }}</a>
            <a routerLink="/inscription" class="btn">{{ t('signUp') }}</a>
          }
        </div>
      </nav>
    </header>
  `,
})
export class Topbar {
  protected readonly t = inject(I18n).t;
  protected readonly session = inject(Session);
  protected readonly menu = signal(false);
}

export const CONTACT_EMAIL = 'darija.connect.chat@gmail.com';

@Component({
  selector: 'app-footer',
  imports: [Brand, Icon, RouterLink],
  template: `
    <footer class="footer">
      <div class="footer-inside">
        <div>
          <app-brand />
          <p lang="ar" dir="rtl" class="motto">سوّل بالدارجة، وخد الجواب من المصدر.</p>
        </div>
        <address>
          <h2>{{ t('findUs') }}</h2>
          <p><app-icon name="pin" /> {{ t('place') }}</p>
          <p><app-icon name="mail" /> <a [href]="'mailto:' + email">{{ email }}</a></p>
        </address>
        <nav [attr.aria-label]="t('footerNav')">
          <h2>DarijaConnect</h2>
          <a routerLink="/chat">{{ t('openChat') }}</a>
          <a routerLink="/" fragment="contact">{{ t('contactUs') }}</a>
          <a routerLink="/developpeurs">{{ t('contactDevs') }}</a>
          <a routerLink="/connexion">{{ t('getNews') }}</a>
          <a routerLink="/confidentialite">{{ t('privacy') }}</a>
        </nav>
        <section class="devs">
          <h2>{{ t('devTitle') }}</h2>
          @for (person of people; track person.name) {
            <div>
              <strong>{{ person.name }}</strong>
              <a [href]="person.linkedin" target="_blank" rel="noopener noreferrer" [attr.aria-label]="'LinkedIn, ' + person.name"><app-icon name="linkedin" /> LinkedIn</a>
              <a [href]="person.github" target="_blank" rel="noopener noreferrer" [attr.aria-label]="'GitHub, ' + person.name"><app-icon name="github" /> GitHub</a>
            </div>
          }
          <h2>{{ t('supervisor') }}</h2>
          <div>
            <strong>{{ supervisor.name }}</strong>
            <span lang="en">{{ supervisor.title }}</span>
            <a [href]="supervisor.linkedin" target="_blank" rel="noopener noreferrer" [attr.aria-label]="'LinkedIn, ' + supervisor.name"><app-icon name="linkedin" /> LinkedIn</a>
          </div>
        </section>
      </div>
      <p class="legal">{{ t('legal') }}</p>
    </footer>
  `,
})
export class Footer {
  protected readonly t = inject(I18n).t;
  protected readonly email = CONTACT_EMAIL;
  protected readonly people = PEOPLE;
  protected readonly supervisor = SUPERVISOR;
}
