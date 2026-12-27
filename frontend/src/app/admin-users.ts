import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { Session } from './session';

interface Person {
  id: string;
  email: string;
  name: string;
  created: string;
  seen: string | null;
  online: boolean;
  role: 'owner' | 'admin' | 'user';
  blocked: boolean;
}

const ROLES = { owner: 'Propriétaire', admin: 'Administrateur', user: 'Utilisateur' };

// Les administrateurs consultent ; seul le propriétaire a les boutons (le serveur vérifie aussi).
@Component({
  selector: 'app-admin-users',
  imports: [DatePipe],
  template: `
    <h2>Utilisateurs : {{ total() }} inscrit(s), {{ online() }} en ligne</h2>
    @if (!owner()) {
      <p class="hint">Vous pouvez consulter cette liste. Seul le propriétaire peut gérer les comptes.</p>
    } @else {
      <form #form class="row" (submit)="$event.preventDefault(); invite(form)">
        <label>Inviter une personne <input name="email" type="email" required maxlength="254" placeholder="nom@exemple.com" /></label>
        <label>Rôle
          <select name="role">
            <option value="user">Utilisateur</option>
            <option value="admin">Administrateur</option>
          </select>
        </label>
        <label>Langue de l’email
          <select name="lang">
            <option value="ar">Darija</option>
            <option value="fr">Français</option>
            <option value="en">Anglais</option>
          </select>
        </label>
        <button type="submit" class="btn" [disabled]="busy()">Envoyer l’invitation</button>
      </form>
    }
    @if (message()) {
      <p class="alert" [class.ok]="!failed()" role="status">{{ message() }}</p>
    }
    <div class="scroll"><table>
      <thead>
        <tr><th>Personne</th><th>Rôle</th><th>Dernière visite</th><th>Inscription</th>@if (owner()) { <th>Gérer</th> }</tr>
      </thead>
      <tbody>
        @for (person of people(); track person.id) {
          <tr>
            <td>{{ person.name || person.email }} @if (person.name) { <small>{{ person.email }}</small> }</td>
            <td data-l="Rôle">{{ roles[person.role] }}</td>
            <td data-l="Dernière visite">
              @if (person.blocked) { <span class="tag stop">Bloqué</span> }
              @else if (person.online) { <span class="tag">En ligne</span> }
              @else { {{ person.seen ? (person.seen | date: 'dd/MM/yyyy HH:mm') : 'Jamais' }} }
            </td>
            <td data-l="Inscription">{{ person.created | date: 'dd/MM/yyyy' }}</td>
            @if (owner()) {
              <td>
                @if (person.role !== 'owner') {
                  <div class="links">
                    <button type="button" class="btn ghost" [disabled]="busy()" (click)="setAdmin(person.email, person.role === 'user')">
                      {{ person.role === 'user' ? 'Nommer admin' : 'Retirer admin' }}
                    </button>
                    <button type="button" class="btn ghost" [disabled]="busy()" (click)="block(person)">{{ person.blocked ? 'Débloquer' : 'Bloquer' }}</button>
                    <button type="button" class="btn danger" [disabled]="busy()" (click)="remove(person)">Supprimer</button>
                  </div>
                }
              </td>
            }
          </tr>
        }
        @for (email of pending(); track email) {
          <tr>
            <td>{{ email }}</td>
            <td data-l="Rôle">Administrateur</td>
            <td>Pas encore connecté</td>
            <td></td>
            @if (owner()) {
              <td><button type="button" class="btn ghost" [disabled]="busy()" (click)="setAdmin(email, false)">Retirer admin</button></td>
            }
          </tr>
        }
      </tbody>
    </table></div>
    <p class="hint">Le téléphone, l’adresse et les discussions des personnes ne sont jamais visibles ici.</p>
  `,
})
export class AdminUsers {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);
  protected readonly roles = ROLES;
  protected readonly owner = computed(() => !!this.session.user()?.owner);
  protected readonly people = signal<Person[]>([]);
  protected readonly pending = signal<string[]>([]);
  protected readonly total = signal(0);
  protected readonly online = computed(() => this.people().filter((p) => p.online).length);
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly failed = signal(false);

  constructor() {
    this.load();
  }

  load(): void {
    this.http.get<{ users: Person[]; pending: string[]; total: number }>('/api/admin/users').subscribe({
      next: (r) => {
        this.people.set(r.users);
        this.pending.set(r.pending);
        this.total.set(r.total);
      },
      error: (e: HttpErrorResponse) => this.fail(e),
    });
  }

  invite(form: HTMLFormElement): void {
    const data = new FormData(form);
    const email = String(data.get('email')).trim();
    const admin = data.get('role') === 'admin';
    if (admin && !confirm(`Donner l’accès administrateur à ${email} ?`)) return;
    this.act(this.http.post('/api/admin/users/invite', { email, admin, lang: data.get('lang') }), `Invitation envoyée à ${email}.`, () => form.reset());
  }

  setAdmin(email: string, admin: boolean): void {
    if (!confirm(admin ? `Donner l’accès administrateur à ${email} ?` : `Retirer l’accès administrateur de ${email} ?`)) return;
    this.act(
      this.http.request(admin ? 'POST' : 'DELETE', '/api/admin/team', { body: { email } }),
      admin ? `${email} est administrateur.` : `${email} n’est plus administrateur.`,
    );
  }

  block(person: Person): void {
    if (!person.blocked && !confirm(`Bloquer ${person.email} ? Cette personne sera déconnectée tout de suite.`)) return;
    this.act(
      this.http.put(`/api/admin/users/${person.id}/blocked`, { blocked: !person.blocked }),
      person.blocked ? `${person.email} est débloqué.` : `${person.email} est bloqué.`,
    );
  }

  remove(person: Person): void {
    if (!confirm(`Supprimer définitivement ${person.email} et ses discussions ? Pour l’empêcher de revenir, choisissez plutôt « Bloquer ».`)) return;
    this.act(this.http.delete(`/api/admin/users/${person.id}`), `${person.email} est supprimé.`);
  }

  private act(request: Observable<unknown>, done: string, then?: () => void): void {
    this.busy.set(true);
    this.message.set('');
    request.subscribe({
      next: () => {
        this.busy.set(false);
        this.failed.set(false);
        this.message.set(done);
        then?.();
        this.load();
      },
      error: (e: HttpErrorResponse) => {
        this.busy.set(false);
        this.fail(e);
      },
    });
  }

  private fail(e: HttpErrorResponse): void {
    const detail = e.error?.message;
    this.failed.set(true);
    this.message.set(Array.isArray(detail) ? 'Vérifiez l’adresse saisie.' : (detail ?? 'Le serveur ne répond pas.'));
  }
}
