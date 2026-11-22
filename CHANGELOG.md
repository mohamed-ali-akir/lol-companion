# Journal des versions

Ce qui change d'une version à l'autre, du plus récent au plus ancien. Le détail technique de chaque choix est dans
le [README](README.md) et dans l'historique Git.

## 1.6.0 (21/11/2026)
- **Nouvel onglet « Coach »** : ce que [LoL Coach IA](https://github.com/mohamed-ali-akir/lol-coach-ia) dit de tes
  parties classées. Ton **diagnostic** (3 priorités au plus, chacune avec ton chiffre, celui des joueurs de ton rang
  et de ton rôle, un conseil et un exercice), le **rapport d'une partie** (les moments qui ont coûté le plus cher, à
  la minute près) et tes **objectifs** (un chiffre à atteindre sur tes prochaines parties, et où tu en es).
- **Coach · rien ne sort de ton PC par l'appli** : LoL Coach IA est un programme à part que tu lances toi-même
  (`lolcoach-api`). L'appli ne lui parle que sur ton ordinateur, son jeton d'accès est chiffré par Windows ou macOS,
  et tes parties ne sont téléchargées que quand tu cliques sur « Synchroniser mes parties ».
- **Coach · le mot du coach** : la case s'appelle maintenant « Ajouter le mot du coach (IA) ». Le modèle de langage
  n'écrit plus le rapport à ta place : il ajoute quelques phrases après le rapport, qui reste intact.

## 1.5.3 (31/10/2026)
- **Deadlock · nouvel onglet « En partie »** : les objets à acheter contre l'équipe adverse (résistance à l'esprit ou
  aux balles, anti-soin, contre les tanks, contre les contrôles), choisis parmi ceux que ton héros achète le plus, avec
  la raison. Ta partie est détectée toute seule quand deadlock-api.com la voit (parties de l'onglet « Regarder » du
  jeu) ; sinon, tu cliques sur les héros adverses.
- **Deadlock · héros repérés sur ton écran** : pour toutes les autres parties, l'appli reconnaît les portraits de la
  barre du haut de ton écran et remplit l'équipe adverse toute seule (case « Repérer les héros sur mon écran » pour
  couper ; la capture n'est jamais enregistrée ni envoyée).
- **Deadlock · Accueil** : bouton **« Détail »** sur chaque partie : les 12 joueurs (ton équipe d'abord, ta ligne
  surlignée), leurs K/D/A, âmes, dégâts, soins et objets.
- **Deadlock · Héros** : nouvelle carte **« Depuis la mise à jour du … »** : les héros et les objets qui ont le plus
  monté ou baissé en taux de victoire depuis la dernière grosse mise à jour.

## 1.5.2 (27/10/2026)
- **Interface plus propre** : plus aucun petit texte d'explication en gris dans les onglets (ni pied de page).
- **Builds en cartes** (LoL et Deadlock) : chaque étape ou objet dans une carte, les chiffres en pastilles lisibles.
- **Build Deadlock** : plus de numéros ; les objets de chaque période sont groupés en « Presque toujours » (60 % des
  parties ou plus) et « Selon la partie ».

## 1.5.1 (27/10/2026)
- **Mode Deadlock** : tes parties sont envoyées automatiquement à deadlock-api.com (plus de case à cocher), au lancement
  de l'appli et quand tu fermes Deadlock.

## 1.5.0 (27/10/2026)
- **Mode Deadlock** : quand Deadlock est lancé, l'appli passe toute seule en mode Deadlock et s'appelle alors
  **Deadlock Companion** (boutons « League of
  Legends / Deadlock » en haut pour changer à la main).
  - **Accueil** : ton compte Steam, ton temps de jeu, tes dernières parties.
  - **Héros** : les meilleurs héros du moment, avec un filtre de niveau, et tes stats par héros.
  - **Build** : les objets les plus achetés d'un héros, par moment de la partie, et les héros qui le contrent.
  - Les stats viennent de deadlock-api.com (communauté). Case « Envoyer mes parties » (désactivée par défaut) pour
    que le site connaisse tes parties.
  - L'appli ne touche jamais au jeu (anti-triche).
- Site surchargé (codes 429 ou 503) : message clair « réessaie dans quelques minutes » pour tous les sites.
- **Build adapté à l'équipe adverse** : dès 3 ennemis verrouillés, Sandales de Mercure contre les magiques ou les
  contrôles, Coques en acier contre les physiques, objet anti-tank contre 2 tanks ou plus. Chaque changement est
  expliqué dans l'onglet Build et dans la boutique ; le set suit les nouveaux ennemis verrouillés.
- **Augments ARAM Mayhem** : lecture du nouveau format d'arammayhem.com (le site ne note plus les augments par
  champion depuis le 25/10/2026) : classement tous champions, et les augments les plus pris avec ton champion.

## 1.4.1 (20/10/2026)
- **Runes** : une seule page de l'appli à la fois. La page de la partie d'avant (Hwei) est retrouvée par son nom
  **ou par son identifiant** (même renommée) et remplacée par celle du nouveau champion (Akshan). Tes pages ne sont
  jamais touchées.
- **Arena** : si Lolalytics n'a pas de build Arena pour un champion, l'appli prend le build de la **Faille** et le
  convertit en objets Arena. Plus de faux messages d'erreur en Arena (pas de runes, d'OP.GG ni de set Rank 1 dans ce
  mode : ce n'est pas une erreur).
- **Challenge Arena** : compteur de parties pour chaque champion avant de réussir (« en 3 parties », « 2 parties
  sans top 3 »), et la moyenne de parties par réussite. Plus de champions en double dans la liste (173 au lieu de 250).
- Données du jeu (files, recharges des sorts, objets Arena) regroupées dans `donnees-jeu.js`.
- `npm run build:local` : les installateurs de test portent un numéro à part (`1.4.1-local.N`).

## 1.4.0 (20/10/2026)
- **Onglet Challenge** : faire un top 3 en Arena avec tous les champions, pick automatique du prochain.
- **Arena** : build de la page Arena de Lolalytics (avec l'objet prismatique), taux de victoire des augments et des
  objets prismatiques sous chaque carte.
- Assistant de première ouverture et résumé d'après-partie.
- Build : vrai rôle du champion en ARAM ; seuls les sets de LoL Companion restent dans le client.
- Licence MIT. Robustesse : messages de la page et affichage en jeu sortis de `main.js` et testés, version du format
  des fichiers de données, version de Node fixée, Dependabot.

## 1.3.3 (17/10/2026)
- **Electron 44** (la 38 n'était plus maintenue et avait des failles graves connues).
- **Fichiers de données écrits de façon sûre** : plus d'historique perdu si le PC s'éteint pendant une écriture
  (copie `.bak` relue, fichier abîmé gardé à part et signalé dans le journal).
- `--quitter` : fermeture propre de l'appli depuis l'extérieur (une mise à jour prête s'installe).
- Sonde quotidienne des sites lus (Lolalytics, OP.GG, arammayhem) ; tests et essai de bout en bout à chaque envoi.

## 1.3.2 (17/10/2026)
- **Mise à jour installée au lancement**, avant d'ouvrir l'appli.
- **Set Rank 1** : build des meilleurs joueurs du champion (Lolalytics), rangé comme le build classique.
- **Build** : objet recommandé = le plus acheté (comme Lolalytics) ; toujours le build de la Faille, même en ARAM ;
  « · Recommandé » à la fin du meilleur set ; sets par famille complétés.
- Augments : classement et taux de choix d'arammayhem.com (le site ne publie plus les taux de victoire).

## 1.3.1 (17/10/2026)
- Le bouton « Vérifier maintenant » devient « Redémarrer l'appli » quand une mise à jour est prête.

## 1.3.0 (17/10/2026)
- Paramètres et onglet Build allégés ; démarrage avec Windows imposé.
- Onglets Classée, Missions et Butin retirés.
- Chronos des sorts : panneau déplaçable, lancement automatique par les pings du chat.
- Set d'objets « Champion Rank 1 » ; set principal sélectionné d'office dans la boutique.

## 1.2.0 (16/10/2026)
- **Version Mac (bêta)**.
- Temps passé sur LoL (onglet Stats et Accueil).
- Plusieurs sets d'objets pour les champions qui se jouent de plusieurs façons.

## 1.1.1 (14/10/2026)
- Correction du set d'objets refusé par le client (trop gros) ; optimisations.

## 1.1.0 (11/10/2026)
- **Mise à jour automatique** depuis les Releases GitHub.
- Conseiller de draft, bans par rôle, chronos des sorts adverses, page de runes et sorts d'invocateur automatiques.
