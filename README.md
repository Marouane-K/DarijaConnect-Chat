# DarijaConnect

Assistant conversationnel (darija, arabe standard, français) pour les services publics marocains.
Prototype académique : il ne représente aucune administration.

## Prérequis
Node.js 24 et npm.

## Lancer en local
Backend (http://localhost:3000, documentation sur http://localhost:3000/api/docs) :

    cd backend
    npm install
    npm run start:dev

Frontend (http://localhost:4200) :

    cd frontend
    npm install
    npm start

## Tests
- Backend : `npm test` et `npm run test:e2e`
- Frontend : `npm test -- --watch=false`

## Configuration
Copier `backend/.env.example` vers `backend/.env` et y mettre une clé Gemini (Google AI Studio).
Aucun secret dans Git.

## Organisation
- `frontend/` : Angular
- `backend/` : NestJS
- `data/` : liste blanche des sources et questions de test
- `docs/` : diagrammes

## Sources officielles (RAG)

1. Ajouter `DATABASE_URL` (PostgreSQL avec pgvector, par exemple Neon) dans `backend/.env`.
2. Dans `backend` : `npm run build` puis `npm run ingest`.

`data/corpus-sources.json` liste les pages collectées automatiquement (`robots.txt` est revérifié à chaque fois).
Les fiches et documents de l'équipe se déposent dans `data/documents/` (voir son README).

## Modèles et voix

Les modèles Gemini utilisent la même clé. Groq, Mistral, Cohere et OpenRouter s'ajoutent dans `backend/.env` avec
leur clé (`MISTRAL_API_KEY`…) et leurs modèles séparés par des virgules (`MISTRAL_MODELS`…).
`DEFAULT_MODEL=fournisseur:modele` choisit le modèle proposé par défaut.

Dans `backend`, après `npm run build` :

    node scripts/bench-models.mjs liste mistral
    node scripts/bench-models.mjs mistral:modele,groq:modele ../docs/comparaison-fournisseurs.md

La dictée utilise la reconnaissance vocale du navigateur, sinon l'API Gemini. Dans les deux cas, l'audio peut être
traité par un service en ligne ; l'application ne le conserve pas.
L'assistant vocal (bouton « Parler ») écoute, répond à voix haute, puis écoute de nouveau. La voix est choisie ainsi :
Gemini TTS, la plus naturelle en darija mais au petit quota gratuit par jour, puis Azure Speech (`AZURE_SPEECH_KEY`,
`AZURE_SPEECH_REGION`), puis la voix marocaine du navigateur (Microsoft Edge). Le son est diffusé dès le premier morceau. Les nombres sont mis en lettres par le code (`backend/src/speech/spoken.ts`),
jamais par le modèle.

## Interface

- **Langues** : français, darija et anglais. Tous les textes sont dans `frontend/src/app/texts.ts`. L'administration reste en français. Les emails partent dans la langue du compte (`backend/src/auth/mail-texts.ts`), sauf l'invitation.
- **Thème** clair ou sombre : celui du système par défaut, puis le choix de la personne, gardé dans son navigateur.
- **Bellarj**, la cigogne guide : dessin 3D (`stork.ts`, Three.js, chargé après la page), déplacements (`mascot.ts`) et comportement (`guide.ts`). Pour qu'il se pose quelque part, ajoutez un élément `data-perch`. Sa discussion est celle de la page de chat (`conversation.ts`), donc elle est enregistrée avec le compte.
- **Phrases de la visite** : fichiers `frontend/public/voix/`, enregistrés d'avance. Si vous changez un texte `say…`, refaites son fichier audio.
- **Logo** : images dans `docs/logo/`.

## Comptes et confidentialité

Le chat fonctionne sans compte ; dans ce cas, aucune discussion n'est enregistrée.
Dans `backend/.env` :

- `APP_SECRET` (obligatoire pour les comptes, 32 caractères au moins) chiffre l'historique. Le changer ou le perdre
  rend les anciennes discussions illisibles.
- `SMTP_USER` et `SMTP_PASS` envoient les emails (Gmail : mot de passe d'application).
  Sans eux, en développement, le code de vérification s'affiche dans le terminal du backend.
- `GOOGLE_CLIENT_ID` active le bouton Google. **URI de redirection autorisés** à déclarer dans Google Cloud :
  http://localhost:4200/connexion et https://darijaconnect-chat.vercel.app/connexion.

Inscription sur `/inscription` : langue, email et mot de passe, puis un code reçu par email active le compte. Ensuite,
on se connecte avec le mot de passe ou avec Google, sans code. Le code ne revient que pour un mot de passe oublié ou un
changement d'adresse. Le mot de passe est gardé sous forme d'empreinte (scrypt) ; après 10 essais ratés, l'adresse est
bloquée 15 minutes. Le propriétaire et les administrateurs changent leur mot de passe dans « Mon compte ».

Emails envoyés : code d'activation, bienvenue (Bellarj se présente), alerte de connexion depuis un nouveau navigateur,
mot de passe changé, suppression du compte, et nouvelles (depuis la page d'administration).

Nouvelles : trois modèles prêts, en trois langues, dans `frontend/src/app/letters.ts` (images dans `frontend/public/modeles/`).
Chaque abonné reçoit la version de la langue de son compte ; on peut aussi écrire à un seul abonné,
ou à 20 adresses sans compte au maximum, pour les inviter. Leur adresse n'est pas gardée ; un refus l'est, sous forme d'empreinte
(`mail_refusals`). Un compte qui n'a pas demandé les nouvelles n'en reçoit jamais.

**Éviter les spams.** Tant que `FRONTEND_URL` n'est pas une adresse `https://`, les emails partent sans lien vers le site.
Une adresse `@gmail.com` toute neuve a peu de réputation : pour un vrai site, prenez un nom de domaine et un service
d'envoi (SPF, DKIM et DMARC), puis réglez `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` et `SMTP_FROM`.

L'historique est chiffré par le serveur (AES-256-GCM), pas de bout en bout : qui détient la base et `APP_SECRET`
peut le lire. Les questions sont envoyées au fournisseur du modèle choisi.

## Mise en ligne (Vercel)

Site : https://darijaconnect-chat.vercel.app (administration : https://darijaconnect-chat.vercel.app/admin, API : https://darijaconnect-chat.vercel.app/api/docs).

Un seul projet Vercel héberge l'interface et le serveur (`vercel.json`) : `/api/*` va au backend, le reste à Angular.

1. Dans Vercel : **Add New → Project**, puis importez le dépôt. Gardez la racine du dépôt comme dossier.
2. Copiez les variables de `backend/.env`, sauf `PORT`. `FRONTEND_URL` est facultatif sans nom de domaine à vous.
3. Déployez, puis ajoutez `https://<site>/connexion` dans les URI de redirection autorisés du client Google.

La collecte des pages en JavaScript a besoin d'un navigateur : lancez-la depuis un PC, avec le même `DATABASE_URL`.

## Rôles

| Action | Propriétaire (`ADMIN_EMAILS`) | Administrateur | Utilisateur |
|---|---|---|---|
| Inviter, bloquer, supprimer un compte, nommer un administrateur | oui | non | non |
| Voir la liste des comptes (email, nom, dernière visite) | oui | oui | non |
| Gérer les sources, écrire aux abonnés | oui | oui | non |
| Profil, changement d'adresse email, historique, suppression du compte | oui (sauf adresse) | oui | oui |

Le profil est facultatif et chiffré ; téléphone, adresse et discussions ne sont jamais visibles par les administrateurs.
Le formulaire de contact écrit à `CONTACT_EMAIL`, ou à défaut à la première adresse de `ADMIN_EMAILS`.

## Administration du corpus

Page https://darijaconnect-chat.vercel.app/admin (ou http://localhost:4200/admin sur un PC), réservée au propriétaire (`ADMIN_EMAILS` dans `backend/.env`, adresses séparées
par des virgules) et aux administrateurs qu'il ajoute depuis cette page. Le tableau des thèmes montre ceux sans source.
On y ajoute une fiche, un PDF ou une page web par thème, et on supprime un document.

Les pages construites en JavaScript sont lues avec Edge ou Chrome installé sur la machine (`BROWSER_PATH`
pour un autre chemin). Les sites qui refusent les robots ne sont jamais collectés.
