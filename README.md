# LoL Companion

[![Tests](https://github.com/mohamed-ali-akir/lol-companion/actions/workflows/tests.yml/badge.svg)](https://github.com/mohamed-ali-akir/lol-companion/actions/workflows/tests.yml)
[![Dernière version](https://img.shields.io/github/v/release/mohamed-ali-akir/lol-companion)](https://github.com/mohamed-ali-akir/lol-companion/releases/latest)
[![Licence MIT](https://img.shields.io/github/license/mohamed-ali-akir/lol-companion)](LICENSE)

**Compagnon de bureau pour League of Legends** (Windows, Mac en bêta). Il lit ton compte directement dans le client
lancé sur ton PC, sans clé API ni compte à créer : niveau et progression, session du jour, stats par champion,
maîtrise, conseiller de draft, build automatique (runes, set d'objets, sorts) et aides en jeu.
Et depuis la 1.5.0, un **mode Deadlock** qui s'active tout seul quand le jeu est lancé : tes parties, les meilleurs
héros du moment et leurs builds.

> [!WARNING]
> **Risque pour ton compte Riot.** Le **pick et le ban automatiques** (onglet Sélection, et le pick du challenge
> Arena) choisissent ou bannissent un champion à ta place : c'est contraire aux règles de Riot Games, et ton compte
> peut être sanctionné (risque faible, mais pas nul). Utilise-les en connaissance de cause.
>
> - **État par défaut** : le pick et le ban automatiques sont **désactivés**, comme l'acceptation automatique et tout
>   ce qui modifie le client (runes, set d'objets, sorts). Rien ne se passe tant que tu ne coches pas leur case, et
>   l'assistant de démarrage ne les active pas.
> - **Aucune lecture de la mémoire du jeu** : l'appli n'injecte rien et ne lit jamais la mémoire de League ni de
>   Deadlock. Elle passe par l'API locale du client (`127.0.0.1`), l'API de partie en direct fournie par Riot et des
>   captures d'écran analysées sur ton PC (stats des augments).

> [!NOTE]
> lol-companion isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone
> officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are
> trademarks or registered trademarks of Riot Games, Inc.

**[⬇ Télécharger la dernière version](https://github.com/mohamed-ali-akir/lol-companion/releases/latest)** ![Téléchargements de la dernière version](https://img.shields.io/github/downloads/mohamed-ali-akir/lol-companion/latest/total)
(`LoL-Companion-Setup-x.y.z.exe`) · les versions suivantes s'installent toutes seules. · [Nouveautés de chaque version](CHANGELOG.md)

![Accueil : bilan de session et résumé](docs/captures/accueil.png)

*Captures faites avec un compte fictif et un faux client League (les icônes des champions n'y apparaissent pas ;
avec le vrai client, ce sont celles du jeu). Le build de l'onglet Build vient des vraies statistiques publiques
(Lolalytics, OP.GG).*

## En bref

- **Rien à taper** : dès que League est ouvert, l'appli lit ton Riot ID, ton niveau et tes parties, puis se met à jour
  toute seule après chaque partie. Client fermé, elle affiche tes dernières données.
- **Toujours là** : l'appli installée se lance avec Windows, réduite près de l'horloge, et te prévient quand League
  est détecté. La croix cache la fenêtre ; pour quitter : clic droit sur l'icône → Quitter.
- **Rien d'imposé** : tout ce qui agit sur le client (acceptation, pick/ban, runes, sorts) est **désactivé par
  défaut** et s'active d'une case.
- **Prise en main en 3 questions** : à la première ouverture, un assistant demande si tu veux ton build tout prêt,
  les chronos des sorts adverses et l'acceptation automatique, puis coche les bonnes cases pour toi.
- **Conseiller de draft chiffré** : les 5 meilleurs champions pour ta draft (matchups, synergies, tes parties) et,
  quand tu choisis tôt, le **risque d'être contré** : écart-type des matchups débruité, loi normale, espérance du
  meilleur counter adverse, et **qui de ton équipe doit verrouiller d'abord** (le champion le plus sûr, pas « jungle et
  bot d'abord ») ; méthode tirée des vidéos de MachineLoLing, détail dans [technique.md](docs/technique.md).
- **Deadlock aussi** : quand Deadlock est lancé, l'appli passe en mode Deadlock (tes parties, ton temps de jeu, les
  meilleurs héros, leurs builds), sans jamais toucher au jeu (voir [Mode Deadlock](docs/fonctionnalites.md#mode-deadlock-27102026)).
- **Respect de ta vie privée** : tes données restent sur ton PC ; les seuls appels à Internet envoient des noms de
  champions, de postes et de modes, jamais ton Riot ID (voir [Sécurité](#sécurité)).

## Les onglets

| Onglet | Ce qu'il montre |
|---|---|
| **Accueil** | Le bilan de ta session (parties, V/D, XP gagnée, temps de jeu, meilleur champion), le résumé de ta dernière partie (comparée à tes habitudes), puis une carte par sujet : niveau, objectif, rythme, acceptation auto, stats, temps passé sur LoL, maîtrise. Chaque carte ouvre l'onglet détaillé |
| **Niveau** | Le calculateur : parties, heures et jours restants avant ton niveau visé, pour 4 modes, et ta courbe de progression |
| **Stats** | Taux de victoire et KDA par champion et par mode, meilleurs champions, moments où tu gagnes le plus (30 jours ou tout), import de tout ton historique, temps passé sur LoL depuis la création du compte |
| **Maîtrise** | Les champions les plus proches du niveau suivant (points et marques manquants, ≈ parties restantes), tes plus joués, la liste complète |
| **Sélection** | Conseiller de draft (les 5 meilleurs champions pour la draft en cours, avec la raison, le **risque d'être contré** quand tu choisis tôt et l'**ordre de pick** conseillé à ton équipe) et pick/ban automatiques par rôle |
| **Challenge** | Challenge Arena : faire un top 3 avec tous les champions, dans l'ordre alphabétique. Faits, restants, barre de progression, prochain champion, et pick automatique du prochain champion en Arena |
| **Build** | Build de ton champion (Lolalytics + OP.GG) : page de runes, set d'objets et sorts créés pour toi, set « Champion Rank 1 », chronos des sorts adverses, consultation du build de n'importe quel champion |
| **Paramètres** | Accepter automatiquement les parties, mises à jour, dossier du jeu, relancer l'assistant de démarrage |
| **Deadlock · Accueil** | Mode Deadlock (quand le jeu est lancé, ou bouton « Deadlock » en haut) : ton compte Steam, ton temps de jeu, tes dernières parties (envoyées automatiquement à deadlock-api.com), avec le détail de chacune (les 12 joueurs, leurs objets) |
| **Deadlock · En partie** | Ta partie en direct (détectée quand le site la voit, sinon tu cliques sur les héros adverses) et les objets à acheter contre l'équipe adverse, avec la raison |
| **Deadlock · Héros** | Les meilleurs héros du moment (taux de victoire prudent, popularité, filtre de niveau), ce qui monte et baisse depuis la dernière mise à jour, et tes stats par héros |
| **Deadlock · Build** | Les objets les plus achetés d'un héros, par moment de la partie, et les héros qui le contrent |

Une capture de chaque onglet et le détail de chaque fonction : [docs/fonctionnalites.md](docs/fonctionnalites.md).

## Stack

| Couche | Outil | Version |
|---|---|---|
| Appli de bureau | Electron | 44.11.6 |
| Exécution et tests | Node.js (`node:test`, sans framework de test) | 24 ou plus (`.nvmrc`) |
| Interface | HTML, CSS et JavaScript sans framework, graphiques SVG dessinés à la main | — |
| Connexion en direct au client | ws | 8.23.1 |
| Mise à jour automatique | electron-updater (Releases GitHub) | 6.8.12 |
| Installateur | electron-builder (NSIS sous Windows, `.dmg` sur Mac) | 26.18.1 |
| CI et publication | GitHub Actions (tests, essai de bout en bout, sonde quotidienne, publication sur étiquette) | — |

## Installer et démarrer

**Pour utiliser l'appli** : télécharge `LoL-Companion-Setup-x.y.z.exe` sur la page
[Releases](https://github.com/mohamed-ali-akir/lol-companion/releases/latest) et lance-le. Windows peut afficher une alerte
SmartScreen (l'appli n'est pas signée) : voir [ci-dessous](#alerte-smartscreen--pourquoi-et-comment-continuer).
Les versions suivantes arrivent toutes seules. Mac (bêta) : voir la [section Mac](docs/installation.md#sur-mac-bêta-pas-encore-testée).

**Pour travailler sur le code** : [Node.js](https://nodejs.org) 24 ou plus, et League of Legends installé sur le même PC.

```bash
git clone https://github.com/mohamed-ali-akir/lol-companion.git
cd lol-companion
npm install
npm start
```

Lance le client League et connecte-toi : l'appli récupère tout automatiquement. Le jeu est installé ailleurs que
`C:\Riot Games\League of Legends` ? Change le dossier dans **Paramètres**. Commandes, dépannage, publication d'une
version et version Mac : [docs/installation.md](docs/installation.md).

### Alerte SmartScreen : pourquoi et comment continuer

L'installateur Windows n'est **pas signé** : une signature de code coûte un certificat payant, et sans elle Windows
SmartScreen affiche « Windows a protégé votre ordinateur » pour tout fichier peu téléchargé. Ce n'est pas un signe
de fichier modifié : tu peux vérifier que le `.exe` vient bien de la page Releases de ce dépôt (publié par la CI,
voir [Sécurité](#sécurité)). Pour continuer : « Informations complémentaires » puis « Exécuter quand même ».

Piste pour supprimer l'alerte : la [SignPath Foundation](https://signpath.org/) offre la signature de code gratuite
aux projets libres. Elle n'est **pas activée** : aucune demande n'est faite et le workflow de publication ne change
pas. Elle figure comme constat ouvert dans l'[audit OWASP](docs/OWASP.md#constats-ouverts-et-pistes).

## Tests

```bash
npm test        # 698 tests node:test (dont 2 seulement sur Mac), sans lancer Electron
npm run typecheck # vérification des types (checkJs + JSDoc, sans TypeScript dans le code ; lancée aussi par npm test)
npm run essai   # la vraie appli sur un faux client League, chaque onglet ouvert, aucune erreur tolérée
npm run sonde   # les vrais Lolalytics, OP.GG, arammayhem.com et deadlock-api.com répondent-ils comme prévu ?
```

Les tests utilisent un faux client League (HTTPS et WebSocket sur `127.0.0.1`, certificat fabriqué au lancement) et
des copies enregistrées des sites. Ils couvrent la lecture du client, les calculs d'XP et de stats, l'acceptation et
la sélection automatiques, les builds, la mise à jour, les fichiers de données, la page (scripts, identifiants, ponts
vers le processus principal) et les workflows. GitHub lance tests et essai à chaque envoi sur `main` et sur chaque pull request (`tests.yml`) et la sonde
chaque jour (`sonde.yml`, qui ouvre une issue si un site a changé).

## Architecture

```
Client League (lockfile, API locale 127.0.0.1) --HTTPS + WebSocket--> processus principal (main.js et ses modules)
Partie en cours (API de Riot, 127.0.0.1:2999)  --HTTPS-------------->        |            |
Lolalytics, OP.GG, arammayhem.com, deadlock-api.com <--HTTPS (voir Sécurité)-+            | IPC (preload.js)
                                                                                          v
                                          page (src/index.html, src/onglets/) et fenêtre transparente du jeu
```

Le processus principal fait tout le travail (un module par sujet, rangés par dossier : `appli/` pour le fonctionnement
de l'appli, `lol/` pour le client League, `en-jeu/` pour ce qui s'affiche par-dessus le jeu, `sites/` pour OP.GG,
Lolalytics et arammayhem.com, `deadlock/` pour le mode Deadlock) ; la page n'a pas accès à Node.js et ne parle
qu'à travers `preload.js`. Routes du client utilisées, choix techniques, calcul d'XP et rôle de chaque fichier : [docs/technique.md](docs/technique.md).

## Sécurité

- La page n'a pas accès à Node.js (`contextIsolation`, `sandbox`) ; une Content-Security-Policy bloque tout contenu
  extérieur ; le processus principal vérifie l'origine de chaque message ; aucune fenêtre ne peut changer de page.
- Le certificat auto-signé du client League n'est accepté que pour `127.0.0.1`, dans un agent HTTPS dédié.
- Internet : seulement des noms de champions, de postes et de modes vers les sites de statistiques, jamais ton
  Riot ID. Le mode Deadlock envoie ton numéro de compte Steam (public) et, automatiquement, les numéros et clés des
  parties trouvées dans le cache de Steam à deadlock-api.com.
- Mise à jour : fichier refusé si son empreinte sha512 ne correspond pas à `latest.yml` ; publication seulement depuis
  une étiquette de version, actions GitHub épinglées par empreinte.
- Ce qui modifie le client est désactivé par défaut ; les fonctions contraires aux règles de Riot sont listées dans
  l'avertissement en haut de cette page.
- Audit OWASP Top 10 (2025) assisté par IA : [docs/OWASP.md](docs/OWASP.md), revue IA sur chaque PR (`audit-ia.yml`).

Détail complet, décisions et données gardées sur ton PC : [docs/securite.md](docs/securite.md).

## Limites connues

- L'API du client League n'est **pas officielle** : une mise à jour du jeu peut changer une route ou un champ. Les
  routes de maîtrise n'ont été vérifiées que dans la documentation de la communauté, pas sur toutes les versions du client.
- L'import de l'historique ne remonte que ce que le client accepte de donner : pas forcément jusqu'à la création
  du compte.
- L'XP de session et les estimations utilisent les formules du wiki : ce sont des estimations.
- Les données sont rangées par Riot ID (`pseudo#tag`) : si tu changes de Riot ID, l'historique repart de zéro.
- **Mode Deadlock** : deadlock-api.com est faite par la communauté ; si elle change ou ferme, les onglets Deadlock
  affichent un message clair (la sonde quotidienne le voit le jour même), seul le temps de jeu reste. Tes parties n'y
  apparaissent que si quelqu'un les a envoyées (l'appli, une fois la partie ouverte dans l'historique du jeu, ou un
  joueur de la partie qui utilise l'outil du site). Deadlock n'a pas d'API locale : l'onglet En partie ne connaît ta
  partie que si deadlock-api.com la voit, ou par les héros reconnus sur l'écran (ou cliqués).
- Le code de la page (`src/onglets/`) n'a pas de tests unitaires : il est vérifié par l'essai de bout en bout
  (`npm run essai`, lancé par GitHub), qui ouvre chaque onglet. La partie Electron de l'arrière-plan (icône, fenêtre
  cachée, démarrage de Windows) n'a aucun test automatique : elle est vérifiée en lançant l'appli.
- L'appli n'est signée ni pour Windows ni pour Apple ; la version Mac n'a pas encore été essayée sur un vrai Mac.

## Documentation

- [Fonctionnalités](docs/fonctionnalites.md) : chaque onglet en détail, avec ses captures, et les onglets retirés
- [Installation](docs/installation.md) : développement, commandes, mises à jour, publication, version Mac
- [Fonctionnement technique](docs/technique.md) : routes du client, choix techniques, calcul d'XP, structure du projet
- [Sécurité et données](docs/securite.md) : règles suivies, appels à Internet, fichiers enregistrés sur ton PC
- [Audit OWASP Top 10 (2025)](docs/OWASP.md) : protections par catégorie, constats ouverts et pistes
- [Nouveautés de chaque version](CHANGELOG.md)

## Licence

[MIT](LICENSE).

---

*Projet non officiel, non affilié à Riot Games ni à Valve.*
