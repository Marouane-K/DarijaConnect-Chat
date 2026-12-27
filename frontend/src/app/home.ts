import { HttpClient } from '@angular/common/http';
import { Component, type OnDestroy, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { retry } from 'rxjs';
import { Contact } from './contact';
import { Guide } from './guide';
import { I18n } from './i18n';
import { drawing, Footer, Icon, isService, type ServiceId, Topbar } from './ui';
import { VoiceService } from './voice.service';

interface Service {
  id: string;
  nameFr: string;
  nameAr: string;
  nameEn: string;
}

// Exemples tirés des pages officielles du corpus, dans les langues qu'on peut utiliser. À revoir si un prix change.
const EXAMPLES: { icon: ServiceId; question: string; answer: string; source: string }[] = [
  {
    icon: 'passeport',
    question: 'شحال كياخد الباسبور باش يوجد؟',
    answer: 'ما بين 6 و 12 يوم. قدّم الطلب 20 يوم على الأقل قبل السفر.',
    source: 'passeport.ma',
  },
  { icon: 'transport', question: 'Combien coûte le tramway de Casablanca ?', answer: 'Un voyage coûte 8 DH, et deux voyages 14 DH.', source: 'casatramway.ma' },
  {
    icon: 'cin',
    question: 'شحال الثمن ديال البطاقة الوطنية؟',
    answer: '75 درهم للي عندو 12 عام ولا كثر، و50 درهم للي قل من 12 عام.',
    source: 'cnie.ma',
  },
  { icon: 'permis_vehicule', question: 'Where can I renew my driving licence?', answer: 'At an Al Barid Bank or Barid Cash branch near you.', source: 'khadamatnarsa.ma' },
  { icon: 'autoroute', question: 'fin nchri Pass Jawaz ?', answer: 'F les gares de péage w les aires de service dyal l’autoroute.', source: 'adm.co.ma' },
];
const POPULAR: ServiceId[] = ['passeport', 'cin', 'transport', 'permis_vehicule', 'cnss', 'etat_civil'];
// Noms en arabe standard, quand celui du catalogue est en darija.
const STANDARD: Partial<Record<ServiceId, string>> = {
  impots: 'الضرائب والضريبة على السيارات',
  permis_vehicule: 'رخصة السياقة والبطاقة الرمادية',
  emploi: 'التشغيل والمباريات',
  eau_electricite: 'الماء والكهرباء',
  douane: 'الجمارك',
};
const EVERY_MS = 6_500;

@Component({
  selector: 'app-home',
  imports: [Contact, Footer, Icon, RouterLink, Topbar],
  template: `
    <app-topbar />
    <main>
      <section class="hero">
        <div class="hero-inside">
          <div class="hero-text">
            <h1>{{ t('heroTitle') }}</h1>
            <p class="lead">{{ t('heroLead') }}</p>
            <form class="ask" (submit)="$event.preventDefault(); ask(question.value)">
              <input #question dir="auto" maxlength="1000" [attr.aria-label]="t('yourQuestion')" [placeholder]="t('askPlaceholder')" />
              <button type="submit" class="btn gold">{{ t('ask') }}</button>
            </form>
            <ul class="chips" [attr.aria-label]="t('popular')">
              @for (service of popular(); track service.id) {
                <li><button type="button" (click)="askAbout(service)"><img [src]="drawing(service.icon)" alt="" width="34" height="34" /> {{ name(service) }}</button></li>
              }
              <li><a routerLink="/" fragment="services">{{ t('allServices') }}</a></li>
            </ul>
            <p class="hint">{{ t('free') }}</p>
          </div>

          <div class="scene" (pointerenter)="hover = true" (pointerleave)="hover = false">
            <div class="door" aria-hidden="true"><div class="door-inside"></div></div>
            <div class="scene-perch" data-perch="page" data-place="hero"></div>
            <div class="exchange">
              <p class="asking">{{ t('peopleAsk') }}
                <button type="button" class="icon" [attr.aria-label]="t(paused() ? 'playExamples' : 'pauseExamples')" (click)="paused.set(!paused())">
                  <app-icon [name]="paused() ? 'play' : 'pause'" />
                </button>
              </p>
              @for (item of [example()]; track item.question) {
                <button type="button" class="bubble user" dir="auto" (click)="ask(item.question)">{{ item.question }}</button>
                <div class="bubble late">
                  <p dir="auto">{{ item.answer }}</p>
                  <span class="cite" dir="ltr"><app-icon name="link" /> {{ item.source }}</span>
                </div>
              }
            </div>
            @if (!guide.hidden()) {
              <div class="beside">
                @if (canTalk) {
                  <button type="button" class="btn gold" (click)="talk()"><app-icon name="mic" /> {{ t('talkToBellarj') }}</button>
                }
                <button type="button" class="btn sound" (click)="guide.sound() && !guide.awake() ? guide.greet(true) : guide.toggleSound()">
                  <app-icon [name]="guide.sound() ? 'sound' : 'mute'" /> {{ t(!guide.sound() ? 'soundOn' : guide.awake() ? 'soundOff' : 'hearHim') }}
                </button>
              </div>
            }
          </div>
        </div>
        <div class="medina" aria-hidden="true"></div>
      </section>

      <section id="services" class="street"><div class="block">
        <div class="with-perch">
          <div>
            <h2>{{ t('whichDoor') }}</h2>
            <p class="note">{{ t('doorsNote') }}</p>
          </div>
          <div class="perch" data-perch="page" data-tip="sayServices"></div>
        </div>
        <ul class="doors">
          @for (service of services(); track service.id) {
            <li>
              <button type="button" (click)="askAbout(service)">
                <span class="gate" aria-hidden="true">
                  <span class="room"><img [src]="drawing(service.icon)" alt="" loading="lazy" width="96" height="96" /></span>
                  <span class="leaf"></span><span class="leaf right"></span>
                  <span class="medal"><img [src]="drawing(service.icon)" alt="" loading="lazy" width="48" height="48" /></span>
                </span>
                <strong>{{ name(service) }}</strong>
                @if (i18n.serverLang() !== 'ar') { <span class="ar" lang="ar" dir="rtl">{{ service.nameAr }}</span> }
              </button>
            </li>
          } @empty {
            <li class="none">{{ t('noServices') }} <a routerLink="/chat">{{ t('openChat') }}</a>.</li>
          }
        </ul>
      </div></section>

      <section class="band" id="voix">
        <div class="block two">
          <div class="voice">
            <div class="perch" data-perch="page" data-tip="sayVoice"></div>
            <div>
              <h2>{{ t('voiceTitle') }}</h2>
              <p>{{ t('voiceText') }}</p>
              <div class="links">
                @if (canTalk) { <button type="button" class="btn gold" (click)="talk()"><app-icon name="mic" /> {{ t('talkToHim') }}</button> }
                <button type="button" class="btn ghost" (click)="guide.tour()">{{ t('tour') }}</button>
              </div>
            </div>
          </div>
          <div>
            <h2>{{ t('privateTitle') }}</h2>
            <p>{{ t('privateText') }}</p>
            <a routerLink="/confidentialite">{{ t('privateLink') }}</a>
          </div>
        </div>
      </section>

      <app-contact />
    </main>
    <app-footer />
  `,
})
export class Home implements OnDestroy {
  private readonly router = inject(Router);
  private readonly timer = setInterval(() => {
    if (!this.paused() && !this.hover && !document.hidden) this.index.update((i) => i + 1);
  }, EVERY_MS);
  private readonly index = signal(0);
  protected readonly guide = inject(Guide);
  protected readonly canTalk = inject(VoiceService).canRecord;
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;
  protected readonly paused = signal(!!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  protected readonly drawing = drawing;
  protected hover = false;
  protected readonly example = computed(() => EXAMPLES[this.index() % EXAMPLES.length]);
  protected readonly services = signal<(Service & { icon: ServiceId })[]>([]);
  protected readonly popular = computed(() => POPULAR.flatMap((id) => this.services().filter((s) => s.id === id)));
  private readonly questions: Record<string, string | undefined> = {
    cin: 'شنو خاصني باش نجدد البطاقة الوطنية؟',
    passeport: 'شنو خاصني باش نجدد الباسبور؟',
    transport: 'chhal taman dyal carte navette casablanca rabat ?',
    permis_vehicule: 'كيفاش نجدد البيرمي ديالي؟',
  };

  constructor() {
    inject(HttpClient)
      .get<{ covered: Service[]; orientation: Service[] }>('/api/services')
      // Le serveur peut être en train de se réveiller : on réessaie pendant une minute.
      .pipe(retry({ count: 20, delay: 3_000 }), takeUntilDestroyed())
      .subscribe({
        next: (r) => this.services.set([...r.covered, ...r.orientation].map((s) => ({ ...s, icon: isService(s.id) ? s.id : 'etat_civil' }))),
        error: () => undefined,
      });
    // Bellarj tient le document dont parle l'exemple affiché.
    effect(() => this.guide.example.set(this.example().icon));
  }

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.guide.example.set('');
    this.guide.stopTour();
  }

  protected name(service: Service): string {
    return this.i18n.pick(service.nameFr, service.nameAr, service.nameEn, STANDARD[service.id as ServiceId] ?? service.nameAr);
  }

  // La question type est en darija si nous en avons une, sauf en anglais et en arabe standard.
  protected askAbout(service: Service): void {
    const ready = ['en', 'msa'].includes(this.i18n.locale()) ? undefined : this.questions[service.id];
    this.ask(ready ?? this.t('howTo', this.name(service)));
  }

  // La question passe par l'état de navigation : elle n'apparaît ni dans l'adresse ni dans l'historique du navigateur.
  ask(question: string): void {
    this.router.navigate(['/chat'], { state: { question: question.trim() } });
  }

  protected talk(): void {
    this.guide.open.set(true);
    this.guide.startTalk();
  }
}
