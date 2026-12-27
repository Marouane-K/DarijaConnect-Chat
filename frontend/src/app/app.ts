import { Component, effect, inject } from '@angular/core';
import { Router, RouterOutlet, TitleStrategy } from '@angular/router';
import { ViewportScroller } from '@angular/common';
import { FirstVisit } from './first-visit';
import { I18n } from './i18n';
import { Mascot } from './mascot';
import { Theme } from './theme';

@Component({
  selector: 'app-root',
  imports: [FirstVisit, Mascot, RouterOutlet],
  template: `
    <router-outlet />
    @if (i18n.undecided()) { <app-first-visit /> }
    @defer (on idle) { <app-mascot /> }
  `,
})
export class App {
  protected readonly i18n = inject(I18n);

  constructor() {
    inject(Theme);
    // Les liens vers une section laissent la place à la barre du haut, qui reste visible.
    inject(ViewportScroller).setOffset([0, 88]);
    const titles = inject(TitleStrategy);
    const router = inject(Router);
    effect(() => {
      this.i18n.locale();
      titles.updateTitle(router.routerState.snapshot);
    });
  }
}
