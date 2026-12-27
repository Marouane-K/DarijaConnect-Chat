import { Component, type ElementRef, afterNextRender, inject, viewChild } from '@angular/core';
import { I18n, type Locale } from './i18n';

// Première visite : la page est déjà en darija, et chacun choisit sa langue dans son écriture.
@Component({
  selector: 'app-first-visit',
  template: `
    <dialog #box class="welcome" aria-labelledby="welcome-title" (close)="i18n.settle()">
      <img src="/bellarj-tete.png" alt="" width="104" height="104" />
      <h2 id="welcome-title">{{ i18n.t('hello') }}</h2>
      <p>{{ i18n.t('whichTongue') }}</p>
      <p class="others" dir="ltr"><span lang="fr">Choisissez votre langue</span> · <span lang="en">Choose your language</span></p>
      <div class="tongues">
        @for (c of choices; track c.id) {
          <button type="button" [attr.lang]="c.lang" [dir]="c.dir" (click)="choose(c.id)"><strong>{{ c.label }}</strong> <span>{{ c.hint }}</span></button>
        }
      </div>
      <p class="hint">{{ i18n.t('changeLater') }}</p>
    </dialog>
  `,
})
export class FirstVisit {
  protected readonly i18n = inject(I18n);
  private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');
  protected readonly choices: { id: Locale; lang: string; dir: 'rtl' | 'ltr'; label: string; hint: string }[] = [
    { id: 'ar', lang: 'ar-MA', dir: 'rtl', label: 'الدارجة', hint: 'كيف كنهضرو' },
    { id: 'msa', lang: 'ar', dir: 'rtl', label: 'العربية', hint: 'اللغة الفصحى' },
    { id: 'fr', lang: 'fr', dir: 'ltr', label: 'Français', hint: 'En français' },
    { id: 'en', lang: 'en', dir: 'ltr', label: 'English', hint: 'In English' },
  ];

  constructor() {
    afterNextRender(() => this.box().nativeElement.showModal?.());
  }

  protected choose(locale: Locale): void {
    this.i18n.use(locale);
    this.box().nativeElement.close?.();
  }
}
