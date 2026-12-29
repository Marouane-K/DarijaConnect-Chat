<p align="center"><a href="https://darijaconnect-chat.vercel.app"><img src="docs/readme/banniere.svg" width="100%" alt="DarijaConnect, le chat des services publics marocains. Bellarj, une cigogne coiffée d'un tarbouche, vous salue sous une porte en zellige."></a></p>

<h1 align="center">Posez votre question comme vous parlez</h1>

<p align="center">Quels papiers pour le passeport ? Combien coûte la carte nationale ? Où acheter un billet de train ?<br>
Écrivez en darija, en arabe, en français ou en anglais : <b>Bellarj</b> répond et vous montre la page officielle.</p>

<p align="center"><a href="https://darijaconnect-chat.vercel.app/chat"><img src="docs/readme/ouvrir-le-chat.svg" width="240" alt="Ouvrir le chat"></a></p>

<p align="center">Gratuit, sans compte, sur ordinateur et sur téléphone.</p>

## Quelle porte voulez-vous ouvrir ?

<a href="https://darijaconnect-chat.vercel.app/#services"><img src="docs/readme/services.svg" width="100%" alt="Vingt portes marocaines s'ouvrent l'une après l'autre : carte nationale, CNSS, transport, passeport, état civil, impôts, permis, justice, consulats, emploi, éducation, aide sociale, retraite, foncier, entreprise, eau et électricité, douane, réclamations, autoroutes, santé."></a>

Vingt services, une porte pour chacun. Tous n'ont pas encore de source dans notre base : dans ce cas, Bellarj ne devine pas, il vous envoie vers le bon site.

## Comment il répond

<img src="docs/readme/parcours.svg" width="100%" alt="Vous demandez, par écrit ou à voix haute. Votre numéro de CIN est masqué. Bellarj cherche les passages les plus proches dans les sources officielles. Il répond dans votre langue, avec le lien officiel. Sans source, il le dit et donne l'adresse du bon site.">

Cette méthode s'appelle le **RAG** : le modèle d'IA rédige, mais les prix, les délais et les documents à fournir viennent de pages officielles que nous avons enregistrées. Il peut quand même se tromper : le lien est là pour vérifier.

## Le chat en images

<table>
<tr>
<td width="75%"><img src="docs/readme/chat.jpg" width="100%" alt="Une question en darija sur la carte nationale, avec la réponse et deux liens vers le site de la DGSN"></td>
<td width="25%"><img src="docs/readme/telephone.jpg" width="100%" alt="Sur téléphone, une question en darija écrite en lettres latines et sa réponse"></td>
</tr>
<tr>
<td align="center">En darija, avec les sources</td>
<td align="center">En <i>arabizi</i>, sur téléphone</td>
</tr>
</table>

## Ce qu'il sait faire

- **Comprendre la darija**, en lettres arabes ou latines, et répondre dans la même écriture.
- **Parler et écouter** : dictez votre question, ou discutez à voix haute avec Bellarj.
- **Citer ses sources**, avec le lien et la date de collecte.
- **Demander une précision** quand la question est floue : « ma carte », mais laquelle ?
- **Protéger vos données** : la CIN est masquée avant l'envoi au modèle, et l'historique des comptes est chiffré.
- **S'enrichir sans toucher au code** : les administrateurs ajoutent une fiche, un PDF ou une page.

<p align="center"><img src="docs/readme/frise.svg" width="100%" alt=""></p>

## L'équipe

<table align="center">
<tr>
<td align="center" width="50%"><a href="https://github.com/Marouane-K"><img src="docs/readme/porte-marouane.svg" width="150" alt="MK"></a><br><br><b>Marouane Krir</b><br>Conception et développement<br><a href="https://www.linkedin.com/in/marouane-krir/">LinkedIn</a> · <a href="https://github.com/Marouane-K">GitHub</a></td>
<td align="center" width="50%"><a href="https://github.com/HamzaElbahjaoui"><img src="docs/readme/porte-hamza.svg" width="150" alt="HB"></a><br><br><b>Hamza El Bahjaoui</b><br>Conception et développement<br><a href="https://www.linkedin.com/in/hamza-el-bahjaoui-34920333b">LinkedIn</a> · <a href="https://github.com/HamzaElbahjaoui">GitHub</a></td>
</tr>
<tr>
<td align="center" colspan="2"><a href="https://www.linkedin.com/in/bourahouat-ghizlane/"><img src="docs/readme/porte-ghizlane.svg" width="150" alt="GB"></a><br><br><b>Ghizlane Bourahouat, PhD</b><br>Encadrante<br>Data Science Engineer | PhD in Data Science<br><a href="https://www.linkedin.com/in/bourahouat-ghizlane/">LinkedIn</a></td>
</tr>
</table>

<p align="center">Projet de fin d'année, 5<sup>e</sup> année, EMSI Rabat.</p>

<p align="center"><img src="docs/readme/frise.svg" width="100%" alt=""></p>

## Derrière la porte

| Partie | Outils |
|---|---|
| Interface | Angular 21, et Three.js pour Bellarj en 3D |
| Serveur | NestJS 12, en TypeScript ([documentation de l'API](https://darijaconnect-chat.vercel.app/api/docs)) |
| Données et recherche | PostgreSQL et pgvector, chez Neon |
| Réponses | Gemini, avec un modèle de secours chez Groq |
| Voix | Gemini, puis Azure Speech en secours |
| Mise en ligne | Vercel |

```text
frontend/   l'interface Angular
backend/    l'API NestJS, la recherche et les emails
data/       la liste blanche des sources et les questions de test
docs/       les diagrammes, les logos et les comparaisons de modèles
```

## Lancer le projet chez vous

Il vous faut **Node.js 24**, npm et une clé [Gemini](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/Marouane-K/DarijaConnect-Chat.git
cd DarijaConnect-Chat
```

**1. Le serveur**, sur http://localhost:3000 :

```bash
cd backend
npm install
cp .env.example .env    # puis mettez votre clé dans GEMINI_API_KEY
npm run start:dev
```

**2. L'interface**, sur http://localhost:4200, dans un second terminal ouvert à la racine du projet :

```bash
cd frontend
npm install
npm start
```

**3. Les tests** : `npm test` et `npm run test:e2e` dans `backend`, `npm test -- --watch=false` dans `frontend`.

Le fichier `.env` contient vos secrets : il n'est jamais envoyé dans Git.

## Le guide complet

Ouvrez le volet qui vous intéresse.

<details>
<summary><b>Ajouter des sources officielles (RAG)</b></summary>
<br>

1. Ajouter `DATABASE_URL` (PostgreSQL avec pgvector, par exemple Neon) dans `backend/.env`.
2. Dans `backend` : `npm run build` puis `npm run ingest`.

`data/corpus-sources.json` liste les pages collectées automatiquement (`robots.txt` est revérifié à chaque fois).
Les fiches et documents de l'équipe se déposent dans `data/documents/` (voir son README).

</details>

<details>
<summary><b>Administrer le corpus</b></summary>
<br>

Page https://darijaconnect-chat.vercel.app/admin (ou http://localhost:4200/admin sur un PC), réservée au propriétaire (`ADMIN_EMAILS` dans `backend/.env`, adresses séparées
par des virgules) et aux administrateurs qu'il ajoute depuis cette page. Le tableau des thèmes montre ceux sans source.
On y ajoute une fiche, un PDF ou une page web par thème, et on supprime un document.

Les pages construites en JavaScript sont lues avec Edge ou Chrome installé sur la machine (`BROWSER_PATH`
pour un autre chemin). Les sites qui refusent les robots ne sont jamais collectés.

</details>

<details>
<summary><b>Choisir les modèles et les voix</b></summary>
<br>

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

</details>

<details>
<summary><b>Modifier l'interface, les langues et Bellarj</b></summary>
<br>

- **Langues** : darija (par défaut), arabe standard, français et anglais. Les textes sont dans `frontend/src/app/texts.ts`, et ceux de l'arabe standard dans `arabe.ts`. L'administration reste en français. Les emails partent dans la langue du compte (`backend/src/auth/mail-texts.ts`) ; pour une invitation, le propriétaire choisit la langue.
- **Thème** clair ou sombre : celui du système par défaut, puis le choix de la personne, gardé dans son navigateur.
- **Bellarj**, la cigogne guide : dessin 3D (`stork.ts`, Three.js, chargé après la page), déplacements (`mascot.ts`) et comportement (`guide.ts`). Pour qu'il se pose quelque part, ajoutez un élément `data-perch`. Sa discussion est celle de la page de chat (`conversation.ts`), donc elle est enregistrée avec le compte.
- **Phrases de la visite** : fichiers `frontend/public/voix/`, enregistrés d'avance. Si vous changez un texte `say…`, refaites son fichier audio.
- **Logo** : images dans `docs/logo/`. Images de ce README : `docs/readme/`.

</details>

<details>
<summary><b>Comptes, emails et confidentialité</b></summary>
<br>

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

</details>

<details>
<summary><b>Qui a le droit de faire quoi</b></summary>
<br>

| Action | Propriétaire (`ADMIN_EMAILS`) | Administrateur | Utilisateur |
|---|---|---|---|
| Inviter, bloquer, supprimer un compte, nommer un administrateur | oui | non | non |
| Voir la liste des comptes (email, nom, dernière visite) | oui | oui | non |
| Gérer les sources, écrire aux abonnés | oui | oui | non |
| Profil, changement d'adresse email, historique, suppression du compte | oui (sauf adresse) | oui | oui |

Le profil est facultatif et chiffré ; téléphone, adresse et discussions ne sont jamais visibles par les administrateurs.
Le formulaire de contact écrit à `CONTACT_EMAIL`, ou à défaut à la première adresse de `ADMIN_EMAILS`.

</details>

<details>
<summary><b>Mettre en ligne sur Vercel</b></summary>
<br>

Site : https://darijaconnect-chat.vercel.app (administration : https://darijaconnect-chat.vercel.app/admin, API : https://darijaconnect-chat.vercel.app/api/docs).

Un seul projet Vercel héberge l'interface et le serveur (`vercel.json`) : `/api/*` va au backend, le reste à Angular.

1. Dans Vercel : **Add New → Project**, puis importez le dépôt. Gardez la racine du dépôt comme dossier.
2. Copiez les variables de `backend/.env`, sauf `PORT`. `FRONTEND_URL` est facultatif sans nom de domaine à vous.
3. Déployez, puis ajoutez `https://<site>/connexion` dans les URI de redirection autorisés du client Google.

La collecte des pages en JavaScript a besoin d'un navigateur : lancez-la depuis un PC, avec le même `DATABASE_URL`.

</details>

<p align="center"><img src="docs/readme/frise.svg" width="100%" alt=""></p>

<p align="center"><b>Prototype académique</b> : DarijaConnect ne représente aucune administration.<br>Vérifiez toujours sur le site officiel avant de vous déplacer.</p>
