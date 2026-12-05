# Audit de sécurité : OWASP Top 10 (2025)

[Retour au README](../README.md) · Règles suivies et données gardées : [Sécurité et données](securite.md)

| | |
|---|---|
| **Date** | 05/12/2026 |
| **Commit audité** | `30c1cd4` (`30c1cd4923863c3e5992ad93575aea3fcd21195c`, branche `main`, version 1.5.3) |
| **Méthode** | Audit assisté par IA, relu par l'auteur. Lecture du code (processus principal, preloads, messages IPC, protocole `lcu-image`, pages, appels réseau, processus lancés, mise à jour, `package.json`, workflows). Outils : `npm test` (node:test), `npm run typecheck` (tsc), `npm audit`, `actionlint` 1.7.12, lecture YAML (PyYAML). Semgrep, Gitleaks et ZAP n'ont pas été lancés (pas installés ici ; ZAP ne s'applique pas : l'appli n'a pas de serveur web). |
| **Périmètre** | Appli Electron (Windows, Mac en bêta) et ses workflows GitHub. Pas de serveur : l'appli parle au client League sur `127.0.0.1` et lit quelques sites de statistiques. |

Les audits précédents (29/11, 01/12 et 04/12/2026) sont notés dans le code (« audit, 29/11/2026 »…) et dans
[securite.md](securite.md) ; celui-ci est le premier rangé par catégorie OWASP.

## Synthèse

| Catégorie | État | Constats (gravité) | Contrôle automatique |
|---|---|---|---|
| A01 Contrôle d'accès défaillant | Protégé | 1 faible | `messages.test.js`, `champions.test.js`, `page.test.js` |
| A02 Mauvaise configuration de sécurité | Protégé, à compléter | 1 moyenne, 1 faible | `securite-electron.test.js` (nouveau), `en-jeu.test.js` |
| A03 Chaîne d'approvisionnement logicielle | Protégé | 2 faibles | `workflows.test.js`, Dependabot, `npm audit` (à la main) |
| A04 Défaillances cryptographiques | Protégé | 1 faible | `lcu.test.js`, `internet.test.js` |
| A05 Injection | Protégé | 1 faible | `page.test.js` (aucun `innerHTML`), `stockage.test.js`, `ocr-mac.test.js` |
| A06 Conception non sécurisée | Protégé | 2 faibles | `selection.test.js`, `acceptation.test.js`, `internet.test.js` |
| A07 Défaillances d'authentification | Sans objet (pas de comptes) | 0 | `lcu.test.js` |
| A08 Intégrité des logiciels ou des données | Protégé, risque accepté | 1 moyenne | `mise-a-jour.test.js`, `workflows.test.js`, `fichiers.test.js` |
| A09 Journalisation et alerte | Protégé | 1 faible | `sondage.test.js` (journal), `sonde.yml` |
| A10 Conditions exceptionnelles | Protégé | 1 faible | `messages.test.js`, `surveillance.test.js`, `internet.test.js` |
| LLM (revue CI seulement) | Protégé (corrigé le 05/12/2026) | 1 élevée, corrigée | `audit-ia.test.js` (nouveau) |

**Total : 0 critique, 1 élevée (corrigée), 2 moyennes, 10 faibles.** Le seul constat élevé concernait la revue IA de
la CI (constat 13 : l'agent pouvait lire ses propres jetons par `git diff --no-index /proc/self/environ`) ; il est
corrigé, avec son test. Un test de durcissement d'Electron a aussi été ajouté. Les constats moyens et faibles restent
ouverts, avec une piste chacun (tableau en fin de document).

## A01 Contrôle d'accès défaillant

Dans une appli Electron, le « contrôle d'accès » est la frontière entre la page (non fiable) et le processus principal
(qui a Node.js, le mot de passe du client League, le disque).

**Ce qui protège**
- Chaque question de la page passe par une liste fermée de canaux (`preload.js`), et le processus principal refuse un
  message qui ne vient pas de la page de l'appli : `appli/messages.js:90-100` (`estPage`, `main.js:134`). Les messages
  de la fenêtre du jeu ne sont acceptés que d'elle : `appli/messages.js:103-107`.
- Aucune fonction exposée ne rend `ipcRenderer` à la page (`preload.js`, fonctions « sur… » entre accolades).
- Le protocole `lcu-image://` ne donne accès qu'aux icônes de champions, jamais à une autre route du client :
  `lol/champions.js:64-74` (`routeIcone`), `main.js:306-316` (403 sinon).
- Chaque donnée reçue est vérifiée : identifiants entiers (`appli/messages.js`, `deadlock:*`), rôle dans une liste
  (`lireDemandeBuild`, `appli/messages.js:50`), réglages normalisés (`normaliserReglagesSelection`, `lol/selection.js:80`),
  nom d'onglet (`appli/stockage.js:140`), dossier du jeu sans chemin réseau (`appli/stockage.js:87`).
- Ce qui modifie le client (acceptation, pick/ban, runes, sets) est désactivé par défaut et n'agit que sur le compte connecté.

**Ce qui manque**
- *(Faible)* L'expéditeur est vérifié par `webContents`, pas par cadre : un `<iframe>` local (autorisé par
  `default-src 'self'`) parlerait avec les droits de la page. Aucune page n'en crée ; il faudrait déjà pouvoir injecter du HTML.

**Contrôle automatique** : `test/messages.test.js` (« origine : … est refusée »), `test/champions.test.js` (« protocole des
icônes »), `test/page.test.js` (« ponts »).

## A02 Mauvaise configuration de sécurité

**Ce qui protège**
- Toutes les fenêtres : `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` (`main.js:654-661`,
  `appli/maj-appli.js:45`, `en-jeu/en-jeu.js:96-100`).
- Content-Security-Policy stricte : `src/index.html:9`, `src/overlay.html:6` (`default-src 'self'; script-src 'self'`),
  `src/maj-demarrage.html:6` (`default-src 'none'`).
- Navigation verrouillée pour toutes les fenêtres, nouvelles fenêtres refusées : `appli/messages.js:259-263`,
  appelé avant toute fenêtre (`main.js:813`), et `setWindowOpenHandler` (`main.js:665`).
- `shell.openExternal` n'ouvre qu'une adresse fixe (`appli/mise-a-jour.js:192`), jamais une adresse reçue.
- Pas de menu d'application sous Windows (`main.js:793`), pas d'outils de développement ouverts.

**Ce qui manque**
- *(Moyenne)* Les **fusibles d'Electron** (Electron Fuses) ne sont pas réglés : `RunAsNode`, `NODE_OPTIONS` et
  `--inspect` restent actifs dans l'appli installée, et l'intégrité de l'archive `app.asar` n'est pas vérifiée. Un
  programme déjà présent sur le PC peut lancer `LoL Companion.exe` comme un simple Node.js
  (`ELECTRON_RUN_AS_NODE=1`), ou modifier `app.asar` sans que l'appli le voie, et profiter de sa réputation (et, sur Mac,
  de l'autorisation « Enregistrement de l'écran » donnée à l'appli).
- *(Faible)* Aucun `setPermissionRequestHandler` : Electron accorde par défaut les permissions demandées par une page
  (caméra, micro, géolocalisation…). Les pages sont locales et sous CSP : il faudrait d'abord y injecter du code.

**Contrôle automatique** : `test/securite-electron.test.js` (ajouté le 05/12/2026 : isolation des trois fenêtres, aucune
option qui désactive une protection, CSP sans script extérieur ni `eval`), `test/en-jeu.test.js:124`,
`test/messages.test.js:307` (navigation).

## A03 Défaillances de la chaîne d'approvisionnement logicielle

**Ce qui protège**
- Versions exactes dans `package.json`, `package-lock.json` versionné, `npm ci` partout ; `overrides` épinglés
  (`package.json:131`, vérifiés par `workflows.test.js`) ; `allowScripts` limite les scripts d'installation à deux
  paquets (`package.json:123`).
- Deux dépendances d'exécution seulement (`electron-updater`, `ws`). `npm audit --omit=dev` : **0 vulnérabilité**.
- Actions GitHub épinglées par SHA, `persist-credentials: false`, permissions minimales par job (tests de
  `workflows.test.js`) ; Dependabot chaque semaine pour npm et les actions (`.github/dependabot.yml`).

**Ce qui manque**
- *(Faible)* `npm audit` (avec les outils de build) : 10 alertes **moyennes**, toutes venues de `glob` ≤ 14.0.5
  (motif `ignore` absolu contourné si le chemin contient des accolades) via `@electron/asar` et `electron-builder`.
  Outillage de fabrication seulement, sur nos propres fichiers : pas exploitable ici.
- *(Faible)* Aucun contrôle automatique des dépendances ni des secrets en CI : `npm audit` et un détecteur de secrets
  (Gitleaks) ne tournent pas sur chaque pull request. Le cache npm de `setup-node` sert aussi à la publication
  (`publier.yml`) : risque d'empoisonnement de cache faible (les caches des pull requests sont isolés).

**Contrôle automatique** : `test/workflows.test.js` (SHA, `persist-credentials`, overrides exacts, Dependabot), Dependabot,
revue IA (`audit-ia.yml`).

## A04 Défaillances cryptographiques

**Ce qui protège**
- Internet : `fetch` de Node, certificats vérifiés normalement, aucune option de sécurité désactivée
  (`appli/internet.js`). HTTPS uniquement.
- Le certificat auto-signé du client League n'est accepté que dans un agent dédié à `127.0.0.1` :
  `lol/lcu.js:23` et `:37`, `en-jeu/jeu.js:27`, `lol/surveillance.js:199` (WebSocket).
- Le mot de passe du client (lockfile) reste dans le processus principal, n'est jamais écrit dans le journal ni envoyé
  à la page ; l'ancienne clé API est effacée des réglages au démarrage (`main.js:830`).

**Ce qui manque**
- *(Faible)* Sur `127.0.0.1`, le certificat du client n'est pas vérifié du tout. Un programme local qui occuperait le
  port de l'API du jeu (2999) pourrait servir de fausses données (aucun secret ne lui est envoyé ; pour le client,
  il faudrait aussi écrire le lockfile).

**Contrôle automatique** : `test/lcu.test.js:130` (« le certificat auto-signé n'est accepté QUE pour le client »).

## A05 Injection

**Ce qui protège**
- Page : aucun `innerHTML`, `outerHTML` ni `insertAdjacentHTML` ; tout passe par `textContent` (`test/page.test.js:336`).
  Pas d'`eval` ni de `new Function` dans le dépôt.
- Processus lancés sans shell, avec des arguments en liste : `execFile`/`spawn` (`lol/acceptation.js:207`,
  `en-jeu/ocr.js:144`, `deadlock/deadlock-jeu.js:32`). Les scripts PowerShell sont des constantes ; la seule valeur
  insérée (la langue) est filtrée par `^[a-z]{2}[_-][A-Z]{2}$` (`en-jeu/ocr.js:105`).
- Adresses construites avec `URL` et `searchParams` (`deadlock/deadlock-api.js:61`), routes du client avec des entiers
  vérifiés. Réponses des sites lues avec `JSON.parse` ou des analyseurs dédiés, jamais exécutées.
- Chemin réseau refusé pour le dossier du jeu (`appli/stockage.js:87`) : pas de fuite de l'identité Windows vers un serveur SMB.

**Ce qui manque**
- *(Faible)* `powershell.exe`, `tasklist`, `reg` sont appelés par leur nom : Windows les cherche aussi dans le dossier
  courant et le `PATH`. Il faudrait déjà pouvoir écrire dans le dossier de l'appli.

**Contrôle automatique** : `test/page.test.js:336`, `test/stockage.test.js:29`, `test/ocr-mac.test.js`, `test/acceptation.test.js`.

## A06 Conception non sécurisée

**Ce qui protège**
- Séparation stricte : la page ne fait qu'afficher ; tout accès au disque, au client et à Internet est dans le
  processus principal.
- Par défaut, rien ne modifie le client ni ne contacte un site de statistiques ; chaque connexion à Internet est une
  décision écrite du propriétaire (`docs/securite.md`).
- Limites partout : 16 Mo et 20 s par réponse d'Internet (`appli/internet.js:17-22`), 32 Mo et 15 s par réponse du
  client (`lol/lcu.js`), cache de 3 h par adresse, taille des fichiers de données bornée.
- Fonctions interdites par Riot absentes (pseudos en sélection, infos cachées) ; garde-fous du pick/ban automatique.

**Ce qui manque**
- *(Faible)* Le mode Deadlock envoie automatiquement à deadlock-api.com les numéros et clés des parties trouvées dans le
  cache de Steam, sans case pour le couper (décision du propriétaire, 1.5.1). Données de jeu, pas de pseudo.
- *(Faible)* Mac : signature « ad hoc », `hardenedRuntime: false` (`package.json:106-107`) ; version en bêta, documentée.

**Contrôle automatique** : `test/selection.test.js`, `test/acceptation.test.js` (désactivé par défaut, délais),
`test/internet.test.js:111` (réponse trop lourde refusée).

## A07 Défaillances d'authentification

**Sans objet pour l'essentiel** : l'appli n'a ni comptes ni mots de passe à elle. Elle s'authentifie auprès du client
League avec le mot de passe éphémère du lockfile (Basic, sur `127.0.0.1` seulement : `lol/lcu.js:133-138`), et
n'utilise aucune clé pour les sites. Côté GitHub, la publication repose sur le compte du propriétaire (double
authentification exigée, `docs/securite.md`).

**Contrôle automatique** : `test/lcu.test.js` (faux client avec mot de passe).

## A08 Défaillances d'intégrité des logiciels ou des données

**Ce qui protège**
- Mise à jour : `electron-updater` refuse un fichier dont l'empreinte sha512 ne correspond pas à `latest.yml`. Mac : rien
  n'est installé, une page fixe s'ouvre dans le navigateur (`appli/mise-a-jour.js:192`).
- Publication : seulement depuis une étiquette égale à la version de `package.json`, Release créée en brouillon puis
  rendue publique quand tout est fini (`publier.yml:45-60`, `:114`), jeton en écriture job par job.
- Données locales : écriture atomique (`.tmp` puis `.bak`), copie de secours relue, fichier abîmé mis de côté
  (`appli/fichiers.js`), migrations versionnées avec sauvegarde (`appli/migrations.js`).

**Ce qui manque**
- *(Moyenne, risque accepté)* L'installateur Windows **n'est pas signé** (Authenticode). L'empreinte sha512 vient du
  même endroit que le fichier (la Release GitHub) : qui obtient le compte GitHub du propriétaire, ou un jeton
  `contents: write` d'un workflow, publie une version installée toute seule chez tous les utilisateurs.

**Contrôle automatique** : `test/mise-a-jour.test.js`, `test/workflows.test.js` (« rien n'est publié sans étiquette »),
`test/fichiers.test.js`, `test/migrations.test.js`.

## A09 Défaillances de journalisation et d'alerte

**Ce qui protège**
- `journal.txt` local : connexions, actions sur le client, erreurs avec le nom de la fonctionnalité ; 200 Ko puis
  `journal.ancien.txt` (`appli/journal.js:16`). Aucune donnée secrète (mot de passe du client) n'y est écrite.
- Une erreur de message IPC n'est jamais muette (`appli/messages.js:93-98`) ; un fichier abîmé est signalé (`main.js:818`).
- Côté projet : la sonde quotidienne ouvre une issue quand un site change (`sonde.yml:10`, `:53`) ; les tests et
  l'essai tournent sur chaque pull request.

**Ce qui manque**
- *(Faible)* Le journal reste sur le PC (aucune télémétrie, par choix) : un échec répété (mise à jour refusée, client
  qui répond mal) n'alerte que si l'utilisateur ouvre le journal.

**Contrôle automatique** : `test/sondage.test.js:201` (« journal : … taille limitée »), `test/sonde.test.js`.

## A10 Mauvaise gestion des conditions exceptionnelles

**Ce qui protège**
- Cloisons : chaque fonctionnalité tourne dans `proteger()` (`main.js:109`), une erreur est notée sans casser le reste ;
  filet global `uncaughtException`/`unhandledRejection` (`main.js:120-121`).
- Échec sûr : en cas de doute, l'appli n'agit pas (premier plan inconnu → notification au lieu d'accepter, réglage
  illisible → valeurs par défaut désactivées, chemin réseau enregistré → dossier par défaut).
- Délais et tailles maximales sur chaque appel (client, sites, WebSocket `maxPayload`, PowerShell 3 s, commandes 5 s).

**Ce qui manque**
- *(Faible)* Le filet global garde l'appli ouverte après n'importe quelle erreur inattendue du processus principal,
  même hors cloison : l'état peut rester incohérent jusqu'au redémarrage.

**Contrôle automatique** : `test/messages.test.js` (erreurs signalées), `test/surveillance.test.js`, `test/internet.test.js`,
`test/lcu.test.js:219` (réponse trop lourde).

## OWASP Top 10 for LLM Applications (2025) : revue IA de la CI

**L'appli n'appelle aucun LLM.** Seul le workflow `.github/workflows/audit-ia.yml` (ajouté le 05/12/2026) envoie le
diff des pull requests à Claude (action `anthropics/claude-code-action`) pour une revue de sécurité.

**Ce que l'agent de revue peut faire** : lire les fichiers du dépôt à la tête de la pull request et les fichiers
préparés pour lui (`.audit-ia/pr.diff`, `pr.stat`, `pr.log`) avec `Read`, `Grep` et `Glob`, puis rendre un JSON
(nombres de constats par gravité et `summary_markdown`) validé par un schéma strict.

**Ce qu'il ne peut pas faire** : lancer une commande (aucun `Bash`, donc ni `git` ni `gh` ni `curl`), écrire un
fichier, aller sur internet, lancer un sous-agent, publier lui-même un commentaire. Tout ce qui n'est pas autorisé est
refusé (mode `dontAsk`). Il ne peut pas non plus lire `/proc` ni `/sys` (règles `Read(//proc/**)` et `Read(//sys/**)`,
`//` = chemin absolu) : **les jetons (abonnement Claude, jeton GitHub du job) restent dans l'environnement de son
propre processus**, que `/proc/self/environ` exposerait ; `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` les retire en plus de
l'environnement de tout sous-processus.

| Risque | Protection | Contrôle |
|---|---|---|
| LLM01 Injection de prompt | Le prompt déclare le contenu de la PR non fiable ; ni titre, ni description, ni nom de branche de la PR dans le prompt ou dans un `run:` (seulement des SHA, passés par l'environnement) ; configuration d'agent apportée par la PR retirée avant la revue, à toute profondeur (`CLAUDE.md`, `AGENTS.md`, `.mcp.json`, dossiers `.claude`) ; pas de fork, pas de brouillon, `pull_request` et jamais `pull_request_target` | `audit-ia.test.js` |
| LLM02 Divulgation d'informations sensibles | Jeton d'abonnement dans un secret, jeton GitHub du job seulement (expire avec lui) ; `/proc` et `/sys` interdits, liens symboliques de la PR supprimés (un lien vers `/proc/self/environ` ne mène nulle part) ; l'étape de publication refuse (échec) un texte contenant `sk-ant-`, `ghp_`, `ghs_` ou `github_pat_` | `audit-ia.test.js` (exécution du vrai script avec un faux `gh`) |
| LLM05 Traitement de sortie non sécurisé | JSON validé par schéma strict ; le texte passe par une variable d'environnement et des fichiers (`jq --rawfile`), jamais collé dans un script ; texte piégé (backticks, apostrophes, `$(`) publié tel quel sans être exécuté ; résultat vide ou invalide : échec sans publication | `audit-ia.test.js` (exécution) |
| LLM06 Autonomie excessive | Outils : `Read`, `Grep`, `Glob` seulement ; diff et commits préparés par une étape shell ; mode `dontAsk` ; `contents: read` ; le commentaire est publié par le workflow, pas par l'agent | `audit-ia.test.js` |
| LLM10 Consommation non bornée | `--max-turns 30`, `timeout-minutes: 20`, une revue à la fois par PR (`concurrency`) | `audit-ia.test.js` |

**Corrigé le 05/12/2026 (constat 13, élevée)** : la première version autorisait `Bash(git diff:*)` et
`Bash(git log:*)`. Ces règles laissent passer `git diff --output=<fichier>` (écriture d'un fichier) et
`git diff --no-index /proc/self/environ /dev/null` (lecture des jetons, qu'une injection de prompt aurait pu faire
recopier dans le commentaire public). Test qui échouait d'abord : `test/audit-ia.test.js` (outils, étape de
préparation, refus des jetons, exécution du script de publication).

**Ce qui reste (risque accepté, non compté)**
- Une branche de ce dépôt (pas un fork) exécute sa propre version du workflow, avec le secret : un collaborateur ayant
  le droit d'écrire pourrait la modifier. Le risque est limité aux collaborateurs (le propriétaire seul aujourd'hui).
- L'injection de prompt peut encore fausser le verdict de la revue (faux « aucun constat ») : la revue est une aide,
  pas une barrière (le commentaire le rappelle).

## Constats ouverts et pistes

| # | Catégorie | Gravité | Constat | Piste |
|---|---|---|---|---|
| 1 | A02 | Moyenne | Fusibles d'Electron non réglés (`RunAsNode`, `NODE_OPTIONS`, `--inspect`, intégrité de l'asar) | `electronFuses` dans la config d'electron-builder (`runAsNode: false`, `enableNodeOptionsEnvironmentVariable: false`, `enableNodeCliInspectArguments: false`, `enableEmbeddedAsarIntegrityValidation: true`, `onlyLoadAppFromAsar: true`), un test sur `package.json`, puis un build local et `npm run essai` |
| 2 | A08 | Moyenne | Installateur Windows non signé, empreinte publiée au même endroit que le fichier | Signature de code gratuite pour projets open source (SignPath Foundation) ou Azure Trusted Signing ; `electron-updater` vérifie alors l'éditeur |
| 3 | A01 | Faible | Expéditeur IPC vérifié par `webContents`, pas par cadre | Comparer `evenement.senderFrame` au cadre principal ; `frame-src 'none'` dans la CSP |
| 4 | A02 | Faible | Aucun `setPermissionRequestHandler` | Tout refuser dans `session.defaultSession` (l'appli n'a besoin d'aucune permission web), avec un test |
| 5 | A03 | Faible | `glob` ≤ 14.0.5 dans l'outillage de build (10 alertes moyennes de `npm audit`) | Attendre la mise à jour d'electron-builder (Dependabot) ou un `override` exact une fois testée |
| 6 | A03 | Faible | Pas de `npm audit` ni de détecteur de secrets en CI ; cache npm dans `publier.yml` | Étape `npm audit --omit=dev --audit-level=high` dans `tests.yml`, Gitleaks ; pas de `cache: npm` pour la publication |
| 7 | A04 | Faible | Certificat du client League non vérifié sur `127.0.0.1` | Épingler le certificat racine publié par Riot (`riotgames.pem`) dans l'option `ca` de l'agent local |
| 8 | A05 | Faible | `powershell.exe`, `tasklist`, `reg` appelés par leur nom | Chemin complet `%SystemRoot%\System32\…` |
| 9 | A06 | Faible | Envoi automatique des parties Deadlock, sans case | Case « Envoyer mes parties à deadlock-api.com » (activée par défaut si le propriétaire le souhaite) |
| 10 | A06 | Faible | Mac : signature ad hoc, `hardenedRuntime: false` | Identifiant de développeur Apple et runtime renforcé quand la version Mac sortira de bêta |
| 11 | A09 | Faible | Alertes seulement dans le journal local | Bandeau dans l'appli après plusieurs échecs de mise à jour |
| 12 | A10 | Faible | Filet global qui garde l'appli ouverte après toute erreur | Relancer le module concerné, ou proposer de redémarrer l'appli après une erreur hors cloison |
| 13 | LLM02, LLM06 | Élevée, **corrigée** | `Bash(git diff:*)` permettait `--output=` (écriture) et `--no-index /proc/self/environ` (lecture des jetons) | Fait : diff préparé par une étape shell, agent limité à `Read`, `Grep`, `Glob`, `/proc` et `/sys` interdits, jetons refusés à la publication (`test/audit-ia.test.js`) |

Soit 2 moyennes et 10 faibles ouverts (tous dans le Top 10), et 1 élevée corrigée (revue IA de la CI).

## Historique

| Date | Commit | Changement |
|---|---|---|
| 05/12/2026 | `30c1cd4` | Premier audit rangé selon l'OWASP Top 10 2025 (0 critique, 0 élevée, 2 moyennes, 11 faibles). Ajouts : `test/securite-electron.test.js`, revue de sécurité IA sur chaque pull request (`audit-ia.yml`, `test/audit-ia.test.js`). |
| 05/12/2026 | `dae3cde` | Revue IA de la CI : constat 13 réévalué de faible à **élevée** (`git diff --no-index /proc/self/environ` lisait les jetons) et corrigé (diff préparé hors de l'agent, `Read`/`Grep`/`Glob` seulement, `/proc` et `/sys` interdits, jetons refusés à la publication). Total : 0 critique, 1 élevée corrigée, 2 moyennes, 10 faibles. |
