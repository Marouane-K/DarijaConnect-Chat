// Connexion Google par redirection (OpenID Connect), sans fenêtre ni script de Google : les bloqueurs les arrêtent.
// Google renvoie le jeton après le « # » de l'adresse, que le navigateur n'envoie à aucun serveur.
const KEY = 'dc_google';

export function googleUrl(clientId: string, lang: string): string {
  // Valeur à usage unique : elle prouve que la réponse vient d'une demande faite dans cet onglet.
  const nonce = crypto.randomUUID();
  sessionStorage.setItem(KEY, nonce);
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${location.origin}/connexion`,
    response_type: 'id_token',
    scope: 'openid email',
    prompt: 'select_account',
    hl: lang,
    state: nonce,
    nonce,
  })}`;
}

// Réponse de Google dans l'adresse de la page, retirée dès sa lecture. `null` : connexion annulée ou refusée.
export function googleAnswer(): { credential: string; nonce: string } | null | undefined {
  const answer = new URLSearchParams(location.hash.slice(1));
  const credential = answer.get('id_token');
  if (!credential && !answer.has('error')) return undefined;
  history.replaceState(history.state, '', location.pathname);
  const nonce = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return credential && nonce && answer.get('state') === nonce ? { credential, nonce } : null;
}
