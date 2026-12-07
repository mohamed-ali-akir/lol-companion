# Installation, développement et publication

[Retour au README](../README.md)

Installer l'appli, travailler sur le code, publier une version, et la version Mac (bêta).

## Installation

**Pour simplement utiliser l'appli** : télécharge `LoL-Companion-Setup-x.y.z.exe` sur la page
[Releases](https://github.com/mohamed-ali-akir/lol-companion/releases/latest) et lance-le. Windows affiche « Windows a
protégé votre ordinateur » (l'appli n'est pas signée) : « Informations complémentaires » puis « Exécuter quand même ».
Ensuite, les nouvelles versions arrivent toutes seules (voir « Mises à jour » plus bas).

**Pour travailler sur le code**, il faut [Node.js](https://nodejs.org) (version 24 ou plus : c'est celle de `.nvmrc`, utilisée aussi
par GitHub et annoncée dans `engines` de `package.json`) et League of Legends installé sur le même PC.

```bash
git clone https://github.com/mohamed-ali-akir/lol-companion.git
cd lol-companion
npm install
npm start
```

Lance le client League et connecte-toi : l'appli récupère tout automatiquement. La toute première fois, le client doit
être lancé (l'appli ne devine pas ton niveau). Le jeu est installé ailleurs que `C:\Riot Games\League of Legends` ?
Change le dossier dans **Paramètres**.

**Au quotidien, utilise l'appli installée** : `npm run build` crée `dist\LoL Companion Setup <version>.exe` ; une fois
installée (dans `%LOCALAPPDATA%\Programs\lol-companion` ; une installation faite avec la 1.5.3 ou avant reste dans
`%LOCALAPPDATA%\Programs\lol-level-calculator`, les mises à jour ne la déplacent pas), c'est **elle seule** qui se lance au démarrage de
Windows. Lancée depuis le projet (`npm start`, VS Code), l'appli ne s'inscrit jamais au démarrage de Windows (sinon
deux versions se lançaient en même temps, et une ancienne pouvait prendre la place de la nouvelle) ; et si Windows la
relance quand même toute seule (`--reduit`, par exemple en rouvrant les applis après un redémarrage), elle s'arrête
aussitôt pour laisser la place à l'appli installée. Pour tester une
modification avec `npm start`, quitte d'abord l'appli installée (clic droit sur l'icône → Quitter) : une seule copie
tourne à la fois. Les deux partagent les mêmes réglages (`%APPDATA%\lol-level-calculator`).

Depuis Electron 42, `npm install` ne télécharge plus Electron : il se télécharge tout seul au premier `npm start`
(environ 100 Mo, une seule fois).

**Dépannage (Windows)** : si `npm start` dit qu'Electron n'est pas installé correctement, lance
`.\outils\reparer-electron.ps1` dans PowerShell. Il vérifie l'empreinte SHA-256 du zip d'Electron, le décompresse avec
l'outil `tar` de Windows (contourne un bug de décompression rencontré avec certaines versions récentes de Node.js), puis
relance les tests.

| Commande | Rôle |
|---|---|
| `npm start` | Lance l'appli |
| `npm test` | Lance les tests (684, dont 2 seulement sur Mac ; les types y sont vérifiés) |
| `npm run typecheck` | Vérifie les types du code JavaScript (`checkJs` + commentaires JSDoc, `jsconfig.json` et `src/jsconfig.json`) sans le migrer en TypeScript ; `npm test` le lance aussi |
| `npm run build` | Crée l'installateur dans `dist/` (sans le publier) |
| `npm run build:local` | Installateur **de test** pour ce PC : numéro `version suivante-local.N` (ex. `1.4.1-local.2`), jamais celui d'une version publiée ; la mise à jour automatique ne l'écrase pas, la vraie version suivante le remplacera |
| `npm run essai` | Essai de bout en bout : la vraie appli sur un faux client League (compte fictif), chaque onglet ouvert (mode Deadlock compris : faux Deadlock « lancé » et fausse deadlock-api.com), aucune erreur tolérée. `CAPTURES=docs/captures npm run essai` refait aussi les captures du README |
| `npm run sonde` | Vérifie que Lolalytics, OP.GG, arammayhem.com et deadlock-api.com répondent toujours comme prévu (lancée aussi chaque jour par GitHub : `sonde.yml`, qui ouvre une issue si un site a changé) |

Les tests et l'essai de bout en bout tournent aussi sur GitHub à **chaque envoi** sur `main` (`.github/workflows/tests.yml`).
**Dependabot** (`.github/dependabot.yml`) propose chaque lundi les mises à jour des paquets npm (Electron compris) et
des actions GitHub, sous forme de pull requests testées comme le reste : rien ne change sans qu'on les fusionne.
Une version majeure (ex. Electron 45) arrive seule : lire ses changements cassants avant de l'accepter.

**Failles connues** (`npm audit`, 03/12/2026) : l'appli livrée n'en a aucune. Lancer `npm audit` **sans** `--omit=dev` :
Electron est rangé dans les `devDependencies` mais il est livré avec l'appli, et `--omit=dev` ne le regarde pas (la
44.9.0 avait une faille haute, GHSA-jr5w-w6x2-84p9 ; passée en 44.11.6). `npm audit fix` (sans `--force`) a mis à jour
les outils de fabrication le 29/11/2026 (electron-builder 26.18, `undici`, `fast-uri`, `tar`...) ; `http-cache-semantics`
reste forcé en 4.3.0 (`overrides` de `package.json`). electron-updater, livré avec l'appli, est en 6.8.12 depuis le
30/11/2026 (nom du fichier de mise à jour en cache vérifié, redirections bornées). Le 03/12/2026, `tar` (alerte haute,
corrigée en 8.1.1) et `minimatch` 9 et 10 (GHSA-g3hv-75wg-m249, corrigée en 11) sont forcés eux aussi dans `overrides` :
electron-builder demande encore `tar` 7 et `minimatch` 10. Ils ne servent qu'à fabriquer l'installateur. Vérifié sous
Windows : l'appli fabriquée contient les mêmes fichiers, au même contenu, qu'avant (seul `package.json` change).
Depuis le 04/12/2026, chaque override est une version exacte (pas une plage « ^ ») : un test
(`test/workflows.test.js`) vérifie qu'elle est bien celle du `package-lock.json`. Retirer ces lignes quand
electron-builder accepte ces versions. Ne pas lancer `npm audit fix --force` : il
fait **redescendre** electron-builder en 25.1.

### Mises à jour

L'appli installée regarde sur GitHub (dernière Release du dépôt public) s'il existe une version plus récente :
15 s après le démarrage, puis toutes les 6 h (`mise-a-jour.js`, avec **electron-updater**). Si oui, elle la télécharge en
arrière-plan, vérifie son empreinte (sha512 du fichier `latest.yml`), puis affiche le bandeau **« Redémarrer et mettre
à jour »**. Si tu l'ignores, elle s'installe quand tu quittes l'appli : jamais de redémarrage forcé. Désactivable dans
**Paramètres → Mises à jour** (bouton « Vérifier maintenant » à côté de la version ; il devient « Redémarrer l'appli » quand une version est prête).

**Au lancement** (Windows, depuis la 1.3.2) : l'appli regarde d'abord s'il existe une nouvelle version ; si oui, elle
l'installe **avant de s'ouvrir** (petite fenêtre « Mise à jour de LoL Companion… », rien au démarrage de Windows en
réduit), puis se relance dedans (`majAuDemarrage` de `mise-a-jour.js`). Jamais bloquant : sans réponse de GitHub en
10 s, sans Internet, ou si le téléchargement dépasse 3 min, l'appli s'ouvre normalement et finit en arrière-plan.

**Publier une nouvelle version** :
1. changer `"version"` dans `package.json` (ex. `1.1.0` → `1.2.0`), puis `npm install --package-lock-only` ;
2. commit et push, puis envoyer l'étiquette : `git tag v1.2.0` et `git push origin v1.2.0` ;
3. GitHub Actions (`.github/workflows/publier.yml`) lance les tests sur un PC Windows, fabrique l'installateur et le
   publie dans les Releases avec `latest.yml`. Aucun secret à créer : GitHub fournit un jeton pour cette exécution.
   L'étiquette doit valoir `v` + la version de `package.json` (`v1.2.0` pour `1.2.0`) : sinon le workflow s'arrête
   avant de créer la Release. Lancé à la main (onglet Actions) depuis une branche, il fabrique l'installateur sans
   rien publier.

Les applis déjà installées voient la nouvelle version au plus tard 6 h après (ou tout de suite avec « Vérifier
maintenant »). Une version 1.0.0 (sans mise à jour automatique) doit être remplacée une fois à la main.

### Sur Mac (bêta, pas encore testée)

Une version Mac existe, mais elle n'a pas encore été essayée sur un vrai Mac.
- **Fabrication** : un `.dmg` ne se fabrique que sur un Mac (un Mac de GitHub, gratuit pour un dépôt public) :
  - à chaque version publiée (étiquette `vX.Y.Z`), le job `mac` de `publier.yml` dépose
    `LoL-Companion-X.Y.Z-mac.dmg` (Intel et Apple Silicon) dans la même Release, APRÈS le job Windows qui l'a créée ;
  - pour un essai sans rien publier : onglet **Actions** → **Construire pour Mac** → *Run workflow*
    (`mac.yml`) ; le `.dmg` est à télécharger en bas de la page de l'exécution (*Artifacts*, gardé 14 jours).
- **Installation** : ouvrir le `.dmg` et glisser LoL Companion dans *Applications*. L'appli n'est pas signée par
  Apple (compte développeur à 99 $ par an) : macOS la dit « endommagée » ou « d'un développeur non identifié ».
  Pour la débloquer une fois, dans le Terminal :
  ```bash
  xattr -cr "/Applications/LoL Companion.app"
  ```
- **macOS 13 (Ventura) ou plus récent** : Electron 44 ne fonctionne plus sur macOS 12.
- **Différences avec Windows** :
  - **notifications** (« Partie trouvée ! »...) : depuis Electron 42, macOS refuse les notifications d'une appli qui
    n'est pas signée par un développeur Apple. La nôtre ne l'est pas : la notification n'apparaît pas, et l'échec est
    noté dans le journal (`montrerNotification` dans `main.js`). Le reste de l'appli fonctionne ;
  - dossier du jeu par défaut : `/Applications/League of Legends.app/Contents/LoL` (là où le client écrit son lockfile) ;
  - menu de l'appli en haut de l'écran (LoL Companion, Édition, Fenêtre) : c'est lui qui fait marcher Cmd+C, Cmd+V,
    Cmd+A, Cmd+Z dans les champs de texte, et Cmd+Q / Cmd+H (`modeleMenuMac` dans `arriere-plan.js`) ;
  - overlay en jeu (augments, chronos des sorts) : affiché sur tous les bureaux, y compris celui d'un jeu en plein
    écran (`setVisibleOnAllWorkspaces`, sinon il resterait sur le bureau normal) ;
  - notification « Partie trouvée » seulement si League n'est pas au premier plan : sur Mac, l'appli au premier plan
    est lue avec `lsappinfo` (fourni avec macOS, aucune autorisation à donner) ;
  - démarrage réduit à l'ouverture de session (toujours actif, ce n'est plus un réglage depuis le 17/10/2026) : macOS
    ne passe pas d'argument aux applis lancées à l'ouverture de session ; l'appli se fie à
    ce que dit macOS, ou à un Mac allumé depuis moins de 3 minutes (sinon la fenêtre s'ouvre normalement) ;
  - texte adapté : « macOS » au lieu de « Windows » (attribut `data-mac` dans `src/index.html`) ;
  - **stats des augments** : la carte est capturée avec `screencapture` puis lue par **Vision**, l'OCR de macOS,
    appelé avec `osascript -l JavaScript` (tous deux fournis avec macOS : rien à installer). `screencapture` compte
    en points (écran Retina : pixels ÷ 2) et Vision donne des fractions de l'image depuis le BAS : `ocr.js` remet tout
    en pixels depuis le haut, comme sous Windows. macOS demande l'autorisation **« Enregistrement de l'écran »**
    (Réglages Système → Confidentialité et sécurité) ; tant qu'elle manque, l'onglet Build l'explique ;
  - **mise à jour** : sans signature Apple, electron-updater ne peut rien installer. L'appli Mac vérifie donc
    seulement (15 s après le démarrage puis toutes les 6 h, même case « Mises à jour ») : elle lit `latest.yml` de
    la dernière Release et, si la version est plus récente, un bandeau propose **« Télécharger la nouvelle
    version »**, qui ouvre la page des Releases (adresse fixe dans le code). Il reste à installer le `.dmg` à la main.
  Tout cela est testé sous Windows avec de faux résultats Mac. Seul le vrai OCR Vision est testé sur un Mac de
  GitHub (`test/ocr-mac.test.js`, sauté sous Windows) ; rien n'a encore été essayé sur un vrai Mac.
