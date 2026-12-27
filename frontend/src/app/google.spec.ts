import { googleAnswer, googleUrl } from './google';

describe('connexion Google', () => {
  const ask = () => new URL(googleUrl('client-1', 'fr')).searchParams;
  const answer = (hash: string) => history.replaceState(null, '', `/connexion#${hash}`);
  afterEach(() => history.replaceState(null, '', '/'));

  it('accepte la réponse à sa propre demande et nettoie l’adresse', () => {
    const query = ask();
    expect(query.get('redirect_uri')).toBe(`${location.origin}/connexion`);
    answer(`id_token=jeton&state=${query.get('state')}`);
    expect(googleAnswer()).toEqual({ credential: 'jeton', nonce: query.get('nonce') });
    expect(location.hash).toBe('');
    expect(googleAnswer()).toBeUndefined();
  });

  it('refuse un jeton venu d’ailleurs et une connexion annulée', () => {
    ask();
    answer('id_token=jeton&state=autre');
    expect(googleAnswer()).toBeNull();
    ask();
    answer('error=access_denied');
    expect(googleAnswer()).toBeNull();
  });

  it('refuse un jeton sans demande dans cet onglet', () => {
    answer('id_token=jeton');
    expect(googleAnswer()).toBeNull();
  });
});
