import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Conversation } from './conversation';
import { I18n, recall, remember } from './i18n';
import type { Pose } from './stork';
import type { Line } from './texts';
import { isService, type ServiceId } from './ui';
import { type Script, VoiceService } from './voice.service';

export type Phase = 'listening' | 'thinking' | 'speaking' | 'paused';

// Étapes de la visite : la page défile, et Bellarj vole jusqu'à la section.
const TOUR: { target: string; line: Line }[] = [
  { target: 'app-home', line: 'sayHello' },
  { target: '#services', line: 'sayServices' },
  { target: '#voix', line: 'sayVoice' },
  { target: '#contact', line: 'sayContact' },
];
const TIP_MS = 7_000;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Ce que fait Bellarj : son attitude, ses phrases, la visite du site et la conversation à voix haute.
@Injectable({ providedIn: 'root' })
export class Guide {
  private readonly router = inject(Router);
  private readonly i18n = inject(I18n);
  readonly voice = inject(VoiceService);
  readonly conversation = inject(Conversation);

  readonly open = signal(false);
  readonly hidden = signal(recall('guide') === 'cache');
  readonly sound = signal(recall('son') === 'oui');
  readonly line = signal<Line | ''>('');
  readonly touring = signal(false);
  readonly waving = signal(false);
  // Perchoir occupé, et service présenté par l'accueil.
  readonly place = signal('');
  readonly example = signal<ServiceId | ''>('');

  readonly talking = signal(false);
  readonly phase = signal<Phase>('paused');
  readonly heard = signal('');
  readonly problem = signal('');
  // Langue écoutée : la darija par défaut, sauf dans l'interface en anglais.
  readonly tongue = signal<Script | ''>('');
  readonly hears = computed<Script>(() => this.tongue() || (this.i18n.locale() === 'en' ? 'english' : 'arabic'));

  readonly pose = computed<Pose>(() => {
    if (this.talking() && this.phase() === 'listening') return 'listen';
    if (this.voice.recording()) return 'listen';
    if (this.conversation.loading()) return 'think';
    if (this.voice.speaking() || (this.talking() && this.phase() === 'speaking')) return 'talk';
    if (this.touring()) return 'point';
    if (this.waving()) return 'wave';
    return this.paper() ? 'show' : 'idle';
  });
  // Document tenu dans l'aile : celui de l'exemple sur l'accueil, sinon celui de la dernière réponse.
  readonly paper = computed<ServiceId | ''>(() => {
    if (this.place() === 'hero') return this.example();
    const topic = this.conversation.topic();
    return this.conversation.messages().length && isService(topic) ? topic : '';
  });

  private readonly told = new Set<Line>();
  private timer?: ReturnType<typeof setTimeout>;
  private turn = 0; // change à chaque interruption : les anciennes étapes s'arrêtent d'elles-mêmes
  private trip = 0;

  constructor() {
    // Une réponse à une question écrite est lue seulement si la personne a activé la voix.
    effect(() => {
      const answer = this.conversation.latest();
      // Hors suivi : la lecture change elle-même des signaux, et relancerait cet effet sans fin.
      untracked(() => {
        if (answer && !answer.aloud && this.sound() && !this.hidden()) void this.voice.read(answer.text);
      });
    });
  }

  hello(): void {
    this.wave();
    this.told.add('sayHello');
  }

  wave(): void {
    this.waving.set(true);
    setTimeout(() => this.waving.set(false), 2_600);
  }

  toggleSound(): void {
    this.sound.update((on) => !on);
    remember('son', this.sound() ? 'oui' : 'non');
    if (!this.sound()) return this.voice.silence();
    this.voice.unlock();
    void this.play(this.line() || 'sayHello');
  }

  hide(hidden: boolean): void {
    this.endTalk();
    this.stopTour();
    this.open.set(false);
    this.hidden.set(hidden);
    remember('guide', hidden ? 'cache' : 'visible');
    if (hidden) this.voice.silence();
    else this.wave();
  }

  // Remarque sur la section affichée, une seule fois et jamais pendant une discussion.
  tip(line: Line): void {
    if (this.told.has(line) || this.hidden() || this.open() || this.touring() || this.talking() || this.conversation.loading()) return;
    this.told.add(line);
    this.line.set(line);
    if (this.sound()) void this.play(line);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.line.set(''), TIP_MS);
  }

  dismiss(): void {
    clearTimeout(this.timer);
    this.line.set('');
  }

  private play(line: Line): Promise<boolean> {
    return this.voice.play(`/voix/${this.i18n.locale()}-${line}.mp3`);
  }

  async tour(): Promise<void> {
    const trip = ++this.trip;
    this.endTalk();
    this.open.set(false);
    this.dismiss();
    if (this.router.url.split(/[?#]/)[0] !== '/') await this.router.navigateByUrl('/');
    await wait(400);
    this.touring.set(true);
    const calm = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    for (const { target, line } of TOUR) {
      if (trip !== this.trip) return;
      document.querySelector(target)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
      await wait(1_500);
      if (trip !== this.trip) return;
      this.told.add(line);
      this.line.set(line);
      const reading = wait(1_800 + this.i18n.t(line).length * 48);
      if (this.sound()) await this.play(line);
      await reading;
    }
    if (trip !== this.trip) return;
    this.stopTour();
    this.open.set(true);
    if (this.sound()) void this.play('sayReady');
  }

  stopTour(): void {
    this.trip++;
    if (!this.touring()) return;
    this.touring.set(false);
    this.line.set('');
    this.voice.silence();
  }

  // --- Conversation à voix haute : écouter, chercher, répondre, puis écouter de nouveau.
  startTalk(): void {
    this.stopTour();
    this.dismiss();
    this.voice.unlock();
    this.voice.silence();
    this.heard.set('');
    this.talking.set(true);
    void this.listen();
  }

  endTalk(): void {
    if (!this.talking()) return;
    this.turn++;
    this.talking.set(false);
    this.phase.set('paused');
    this.voice.stop();
    this.voice.silence();
  }

  tap(): void {
    this.voice.unlock();
    if (this.phase() === 'thinking') return;
    if (this.phase() === 'listening') return this.voice.stop();
    this.voice.silence();
    void this.listen();
  }

  private async listen(): Promise<void> {
    const turn = ++this.turn;
    this.problem.set('');
    this.phase.set('listening');
    let heard = '';
    try {
      heard = await this.voice.hear((text) => turn === this.turn && this.heard.set(text), this.hears());
    } catch (error) {
      if (turn === this.turn) this.problem.set((error as Error).message);
    }
    if (turn !== this.turn) return;
    if (!heard) return this.phase.set('paused');

    this.phase.set('thinking');
    const answer = await this.conversation.send(heard, true);
    if (turn !== this.turn) return;
    this.heard.set('');
    if (!answer) {
      this.problem.set(this.conversation.error() || this.i18n.t('noAnswer'));
      return this.phase.set('paused');
    }
    this.phase.set('speaking');
    const spoken = await this.voice.say(answer.spoken);
    if (turn !== this.turn) return;
    if (!spoken) {
      this.problem.set(this.i18n.t('noVoiceNow'));
      return this.phase.set('paused');
    }
    void this.listen();
  }
}
