import type { Database } from '../rag/database.js';
import { fingerprint } from './crypto.js';

// Emails qu'un inconnu peut déclencher (codes, formulaire de contact). Comptés dans la base, donc communs
// à toutes les instances du serveur, contrairement à la limite par minute de limit.ts.
interface Rule {
  key: string;
  max: number;
  hours: number;
}

// Gmail accepte environ 500 emails par jour : les totaux du site gardent une marge pour les autres envois.
export const codeRules = (email: string, visitor: string): Rule[] => [
  { key: `codes:visiteur:${visitor}`, max: 30, hours: 1 },
  { key: `codes:heure:${email}`, max: 5, hours: 1 },
  { key: `codes:jour:${email}`, max: 10, hours: 24 },
  { key: 'codes:site', max: 250, hours: 24 },
];

export const contactRules = (visitor: string): Rule[] => [
  { key: `contact:visiteur:${visitor}`, max: 5, hours: 1 },
  { key: 'contact:site', max: 50, hours: 24 },
];

// Vrai si l'envoi est permis. Un refus arrête tout : le total du site n'augmente que pour un envoi permis.
export async function takeQuota(db: Pick<Database, 'query'>, rules: Rule[]): Promise<boolean> {
  await db.query("DELETE FROM mail_quotas WHERE since < now() - interval '1 day'");
  for (const { key, max, hours } of rules) {
    // Une seule requête par compteur : deux demandes simultanées ne passent pas ensemble.
    const taken = await db.query(
      `INSERT INTO mail_quotas AS q (key_hash, count, since) VALUES ($1, 1, now())
       ON CONFLICT (key_hash) DO UPDATE
         SET count = CASE WHEN q.since < now() - make_interval(hours => $3) THEN 1 ELSE q.count + 1 END,
             since = CASE WHEN q.since < now() - make_interval(hours => $3) THEN now() ELSE q.since END
         WHERE q.count < $2 OR q.since < now() - make_interval(hours => $3)
       RETURNING count`,
      [fingerprint(`quota:${key}`), max, hours],
    );
    if (!taken.length) return false;
  }
  return true;
}
