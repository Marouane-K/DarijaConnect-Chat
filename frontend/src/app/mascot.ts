import { Component, ElementRef, type OnDestroy, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { Conversation } from './conversation';
import { Guide } from './guide';
import { I18n } from './i18n';
import type { Stork } from './stork';
import { TalkBar } from './talk-bar';
import { Thread } from './thread';
import type { Line } from './texts';
import { drawing, Icon } from './ui';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const RATIO = 0.91; // largeur / hauteur du dessin
const PAPERS = ['#0d5c46', '#2a3eb1', '#a63d26', '#8a5a0a', '#14697a'];

// Bellarj. Un seul dessin 3D pour tout le site : il vole d'un « perchoir » (data-perch) à l'autre,
// ou se pose dans un coin quand la page affichée n'en a pas.
@Component({
  selector: 'app-mascot',
  imports: [Icon, RouterLink, TalkBar, Thread],
  template: `
    @if (guide.hidden()) {
      <button type="button" class="btn mascot-call" (click)="guide.hide(false)"><img src="bellarj-tete.png" alt="" width="34" height="34" /> {{ t('showBellarj') }}</button>
    }
    <div #body class="mascot" [hidden]="guide.hidden()">
      <canvas #canvas aria-hidden="true"></canvas>
      @if (flat()) { <img class="flat" src="bellarj.png" alt="" /> }
      <button type="button" class="mascot-hit" [attr.aria-label]="t(onChat() ? 'talkToHim' : guide.open() ? 'closeBellarj' : 'openBellarj')"
        [attr.aria-expanded]="onChat() ? null : guide.open()" (click)="touch()" (pointerenter)="guide.wave()"></button>
      @if (!onChat() && !guide.open() && guide.place() !== 'hero') {
        <button type="button" class="mascot-sound" [attr.aria-label]="t(guide.sound() ? 'soundOff' : 'soundOn')" [title]="t(guide.sound() ? 'soundOff' : 'soundOn')" (click)="guide.toggleSound()">
          <app-icon [name]="guide.sound() ? 'sound' : 'mute'" />
        </button>
      }
      @if (guide.line(); as line) {
        <div class="says" role="status">
          <p>{{ t(line) }}</p>
          @if (guide.touring()) {
            <button type="button" (click)="guide.stopTour()">{{ t('stopTour') }}</button>
          } @else {
            <button type="button" (click)="touch()">{{ t('openBellarj') }}</button>
          }
        </div>
      }
    </div>

    @if (guide.open() && !onChat()) {
      <section class="guide" role="dialog" [attr.aria-label]="t('openBellarj')" (keydown.escape)="close()">
        <header>
          <div class="guide-perch" data-perch="panel"></div>
          <div class="guide-name"><strong>{{ t('bellarj') }}</strong><small>{{ t('bellarjRole') }}</small></div>
          <button type="button" class="icon" [attr.aria-pressed]="guide.sound()" [attr.aria-label]="t(guide.sound() ? 'soundOff' : 'soundOn')" [title]="t(guide.sound() ? 'soundOff' : 'soundOn')" (click)="guide.toggleSound()">
            <app-icon [name]="guide.sound() ? 'sound' : 'mute'" />
          </button>
          <button type="button" class="icon" [attr.aria-label]="t('closeBellarj')" (click)="close()"><app-icon name="close" /></button>
        </header>
        <app-thread>
          <div class="starters">
            <p>{{ t('startHere') }}</p>
            @for (question of starters; track question) {
              <button type="button" dir="auto" (click)="conversation.send(question)">{{ question }}</button>
            }
          </div>
        </app-thread>
        @if (conversation.notice()) { <p class="alert ok" role="status">{{ conversation.notice() }}</p> }
        @if (conversation.error()) { <p class="alert" role="alert">{{ conversation.error() }}</p> }
        @if (guide.talking()) {
          <app-talk-bar />
        } @else {
          <form (submit)="$event.preventDefault(); send(field)">
            <input #field dir="auto" maxlength="1000" autocomplete="off" [attr.aria-label]="t('yourQuestion')" [placeholder]="t('typeHere')" />
            @if (guide.voice.canRecord) {
              <button type="button" class="icon" [attr.aria-label]="t('talkToHim')" [title]="t('talkToHim')" [disabled]="conversation.loading()" (click)="guide.startTalk()"><app-icon name="mic" /></button>
            }
            <button type="submit" class="btn send" [attr.aria-label]="t('send')" [disabled]="conversation.loading()"><app-icon name="send" /></button>
          </form>
        }
        <footer>
          <a routerLink="/chat" (click)="guide.open.set(false)">{{ t('fullChat') }}</a>
          <button type="button" (click)="guide.tour()">{{ t('tour') }}</button>
          <button type="button" (click)="guide.hide(true)">{{ t('hideBellarj') }}</button>
        </footer>
      </section>
    }
  `,
})
export class Mascot implements OnDestroy {
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  protected readonly guide = inject(Guide);
  protected readonly conversation = inject(Conversation);
  protected readonly t = this.i18n.t;
  protected readonly flat = signal(false);
  protected readonly starters = ['شنو خاصني باش نجدد الباسبور؟', 'chhal taman dyal lbitaqa lwataniya ?', 'How much is the tram in Casablanca?'];
  protected readonly onChat = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url.startsWith('/chat')),
    ),
    { initialValue: this.router.url.startsWith('/chat') },
  );

  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly calm = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  private readonly paper = computed(() => {
    const service = this.guide.paper();
    return service ? { image: drawing(service), color: PAPERS[service.length % PAPERS.length] } : undefined;
  });

  private stork?: Stork;
  private frame = 0;
  private drawnAt = 0;
  private checkedAt = -1;
  private perch: HTMLElement | null = null;
  private box?: Box;
  private from?: Box;
  private flightStart = 0;
  private flightTime = 0;
  private size = 0;
  private direction = 0;
  private pointer = { x: 0, y: 0, at: -9 };
  private look = { x: 0, y: 0 };
  private greeted = false;
  private readonly gone = new AbortController();

  constructor() {
    afterNextRender(() => void this.start());
    effect(() => {
      if (this.guide.open()) setTimeout(() => document.querySelector<HTMLElement>('.guide input')?.focus({ preventScroll: true }));
    });
  }

  private async start(): Promise<void> {
    const { signal: until } = this.gone;
    addEventListener('pointermove', (e) => (this.pointer = { x: e.clientX, y: e.clientY, at: performance.now() / 1000 }), { passive: true, signal: until });
    // Une voix activée lors d'une visite précédente attend un premier geste : le navigateur l'exige.
    addEventListener('pointerdown', () => this.guide.sound() && this.guide.voice.unlock(), { once: true, signal: until });
    try {
      const { createStork } = await import('./stork');
      if (until.aborted) return;
      this.stork = createStork(this.canvas().nativeElement);
    } catch {
      // Pas de 3D sur cet appareil : une image fixe prend sa place.
      this.flat.set(true);
    }
    this.tick();
  }

  ngOnDestroy(): void {
    this.gone.abort();
    cancelAnimationFrame(this.frame);
    this.stork?.dispose();
  }

  protected touch(): void {
    this.guide.dismiss();
    this.guide.stopTour();
    if (!this.onChat()) return this.guide.open() ? this.close() : this.guide.open.set(true);
    if (this.guide.talking()) this.guide.endTalk();
    else if (this.guide.voice.canRecord) this.guide.startTalk();
  }

  protected close(): void {
    this.guide.endTalk();
    this.guide.open.set(false);
  }

  protected async send(field: HTMLInputElement): Promise<void> {
    const text = field.value;
    if (!text.trim() || this.conversation.loading()) return;
    field.value = '';
    // Le texte revient si la réponse n'arrive pas.
    if (!(await this.conversation.send(text)) && this.conversation.error() && !field.value) field.value = text;
  }

  private readonly tick = (): void => {
    this.frame = requestAnimationFrame(this.tick);
    const now = performance.now() / 1000;
    const flying = now < this.flightStart + this.flightTime;
    // 30 images par seconde suffisent au repos ; le vol en demande plus. 12 si la personne veut moins de mouvement.
    if (document.hidden || this.guide.hidden() || now - this.drawnAt < (this.calm ? 0.08 : flying ? 0.012 : 0.03)) return;
    this.drawnAt = now;
    if (now - this.checkedAt > 0.15) {
      this.checkedAt = now;
      this.choose(now);
    }
    this.move(now);
    this.draw(now);
  };

  // Le perchoir visible le plus proche du milieu de l'écran ; celui de la discussion ouverte passe avant tous.
  private choose(now: number): void {
    let best: HTMLElement | null = null;
    let score = Infinity;
    // Il ne se pose pas sous la barre du haut, ni sur l'en-tête du chat, où il a sa propre place.
    const bar = document.querySelector('app-topbar');
    for (const perch of document.querySelectorAll<HTMLElement>('[data-perch]')) {
      const r = perch.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const y = r.y + r.height / 2;
      const covered = bar ? y < 90 : r.y < 60 && !perch.classList.contains('head-perch');
      if (covered || r.height < 20 || x < 0 || x > innerWidth || y > innerHeight - 20) continue;
      const distance = perch.dataset['perch'] === 'panel' ? -1 : Math.abs(y - innerHeight / 2) * (perch === this.perch ? 0.7 : 1);
      if (distance < score) [best, score] = [perch, distance];
    }
    if (this.box && best !== this.perch) this.takeOff(now, best);
    this.perch = best;
    const place = best?.dataset['place'] ?? '';
    if (place !== this.guide.place()) this.guide.place.set(place);
    if (!this.greeted) {
      this.greeted = true;
      this.guide.hello();
    }
  }

  private takeOff(now: number, to: HTMLElement | null): void {
    const target = this.target(to);
    const distance = Math.hypot(target.x - this.box!.x, target.y - this.box!.y);
    this.from = this.onScreen();
    this.flightStart = now;
    this.flightTime = this.calm ? 0 : Math.min(1.3, 0.45 + distance / 1100);
    this.direction = Math.sign(target.x + target.width / 2 - this.box!.x - this.box!.width / 2) || 1;
    clearTimeout(this.arrival);
    const tip = to?.dataset['tip'] as Line | undefined;
    if (tip) this.arrival = setTimeout(() => this.perch === to && this.guide.tip(tip), this.flightTime * 1000 + 250);
  }
  private arrival?: ReturnType<typeof setTimeout>;

  private target(perch: HTMLElement | null): Box {
    if (!perch) {
      const height = innerWidth < 700 ? 92 : 132;
      const width = height * RATIO;
      return { x: document.documentElement.dir === 'rtl' ? 10 : document.documentElement.clientWidth - width - 10, y: innerHeight - height - 8, width, height };
    }
    const r = perch.getBoundingClientRect();
    const width = r.height * RATIO;
    return { x: r.x + (r.width - width) / 2, y: r.y, width, height: r.height };
  }

  private onScreen(): Box {
    const r = this.body().nativeElement.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }

  private move(now: number): void {
    const element = this.body().nativeElement;
    const target = this.target(this.perch);
    const k = this.flightTime ? Math.min(1, (now - this.flightStart) / this.flightTime) : 1;
    let box = target;
    if (k < 1 && this.from) {
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const mix = (a: number, b: number) => a + (b - a) * e;
      const rise = Math.sin(Math.PI * k) * Math.min(110, Math.abs(target.x - this.from.x) * 0.2 + 30);
      box = {
        x: mix(this.from.x, target.x),
        y: Math.max(-20, mix(this.from.y, target.y) - rise),
        width: mix(this.from.width, target.width),
        height: mix(this.from.height, target.height),
      };
    }
    // Posé dans la page, il défile avec elle ; en vol, dans le chat ou dans un coin, il suit l'écran.
    const inPage = k >= 1 && this.perch?.dataset['perch'] === 'page';
    const x = box.x + (inPage ? scrollX : 0);
    const y = box.y + (inPage ? scrollY : 0);
    const style = element.style;
    style.position = inPage ? 'absolute' : 'fixed';
    style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    style.width = `${box.width.toFixed(1)}px`;
    style.height = `${box.height.toFixed(1)}px`;
    // La bulle s'ouvre vers le milieu de l'écran.
    element.classList.toggle('to-right', box.x + box.width / 2 < innerWidth / 2);
    element.classList.toggle('below', box.y < 150);
    // Sur l'accueil et à côté du titre « Parlez », la bulle passe au-dessus pour ne cacher ni le texte ni les boutons.
    const hero = this.perch?.dataset['place'] === 'hero';
    element.classList.toggle('above', hero || this.perch?.dataset['tip'] === 'sayVoice');
    element.classList.toggle('hero-says', hero);
    this.box = box;

    const height = Math.round(k < 1 && this.from ? Math.max(this.from.height, target.height) : target.height);
    if (height !== this.size) {
      this.size = height;
      this.stork?.resize(Math.round(height * RATIO), height);
    }
  }

  private draw(now: number): void {
    const box = this.box!;
    const watching = now - this.pointer.at < 4;
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    const x = watching ? clamp((this.pointer.x - box.x - box.width / 2) / 420) : Math.sin(now * 0.5) * 0.35;
    const y = watching ? clamp(-(this.pointer.y - box.y - box.height * 0.25) / 420) : Math.sin(now * 0.37) * 0.15;
    this.look.x += (x - this.look.x) * 0.14;
    this.look.y += (y - this.look.y) * 0.14;
    const flying = now < this.flightStart + this.flightTime;
    const pose = this.guide.pose();
    this.stork?.draw(now, {
      pose,
      flying,
      direction: flying ? this.direction : pose === 'point' ? (box.x + box.width / 2 < innerWidth / 2 ? 1 : -1) : 0,
      look: this.look,
      level: pose === 'talk' || this.guide.voice.speaking() ? this.guide.voice.level() : 0,
      paper: this.paper(),
      still: this.calm,
    });
  }
}
