# Fonctionnement technique

[Retour au README](../README.md)

Technologies, dialogue avec le client League, choix techniques, calcul d'XP et structure du projet.

## Technologies

- **Electron 44** : l'interface web devient une appli de bureau (passé de la 38, plus maintenue, à la 44 le
  17/10/2026 ; aucune fonction supprimée entre-temps n'était utilisée par l'appli ; 44.11.6 depuis le 29/11/2026)
- **HTML / CSS / JavaScript** sans framework ; graphiques en **SVG dessinés à la main**
- **ws** : connexion WebSocket au client League
- **electron-updater** : mise à jour automatique depuis les Releases GitHub (ajoutée le 11/10/2026 avec l'accord du propriétaire)
- **node:test** : tests intégrés à Node.js, avec un faux client League (HTTPS + WebSocket) sur `127.0.0.1` ; la page
  (scripts classiques qui partagent leurs noms) est vérifiée par `test/page.test.js` : fichiers chargés, identifiants,
  fonctions appelées, ponts `preload.js` et canaux vers `main.js`, sans lancer Electron
- **electron-builder** : installateur ; **GitHub Actions** : publication des versions

## Comment l'appli parle au client League

Quand il est lancé, le client League ouvre une API sur ton propre PC (le « LCU »). Il écrit le port et un mot de passe
temporaire dans le fichier `lockfile` de son dossier d'installation. L'appli lit ce fichier, puis appelle
`https://127.0.0.1:<port>` avec l'utilisateur `riot` et ce mot de passe. C'est la même technique que Blitz ou Porofessor.
Chaque appel se termine au plus tard après 15 s (5 s sans aucune donnée), et une réponse de plus de 32 Mo est refusée.

| Route | Utilisée pour |
|---|---|
| `GET /lol-summoner/v1/current-summoner` | Riot ID, niveau, progression |
| `GET /lol-match-history/v1/products/lol/current-summoner/matches?begIndex&endIndex` | Parties : durée, victoire, mode, champion, K/D/A (pages de 50 pour l'import) |
| `GET /lol-game-data/assets/v1/champion-summary.json` | Noms des champions |
| `GET /lol-game-data/assets/v1/champions/<id>.json` | Fiche d'un champion ennemi (résistance, contrôles, type de dégâts) : set d'objets adapté à l'équipe adverse |
| `GET /lol-game-data/assets/v1/champion-icons/<id>.png` | Icônes des champions |
| `GET /lol-champion-mastery/v1/local-player/champion-mastery` (secours : `/lol-champion-mastery/v1/<puuid>/champion-mastery`) | Maîtrise |
| `POST /lol-matchmaking/v1/ready-check/accept` | Accepter la partie (modifie le client, désactivé par défaut) |
| `GET /lol-champ-select/v1/pickable-champion-ids`, `.../bannable-champion-ids` | Champions que le client te laisse choisir / bannir |
| `PATCH /lol-champ-select/v1/session/actions/<id>` `{ championId, completed: true }` (secours : `POST .../actions/<id>/complete`) | Choisir et verrouiller (pick et ban auto : modifie le client, désactivé par défaut), puis relecture de `GET /lol-champ-select/v1/session` pour vérifier le verrouillage |
| `GET /lol-perks/v1/recommended-pages/champion/<id>/position/<rôle ou none>/map/<11 ou 12>` | Runes recommandées par Riot (3 pages ; vérifié sur le client) |
| `GET /lol-gameflow/v1/session` | Carte et mode de la partie (Faille / Abîme hurlant, classée / ARAM / URF) pour le build |
| `GET /lol-perks/v1/pages`, `GET /lol-perks/v1/inventory` | Tes pages de runes, place disponible |
| `POST /lol-perks/v1/pages`, `DELETE /lol-perks/v1/pages/<id>` | Créer / remplacer la page « LoL Companion » (modifie le client, désactivé par défaut ; jamais tes autres pages) |
| `GET` / `PUT /lol-item-sets/v1/item-sets/<summonerId>/sets` | Sets d'objets : on garde seulement les sets « LoL Companion - Champion » du champion actuel (un par façon de le jouer) et son set « Champion Rank 1 » (reconnu par son identifiant) ; tes autres sets sont d'abord copiés dans `sets-sauvegarde.json`, puis retirés du client (bouton « Remettre mes anciens sets » pour les remettre) (modifie le client, désactivé par défaut) |

**Connexions à Internet du mode League : les statistiques de builds (OP.GG, Lolalytics, arammayhem.com).** Les autres :
deadlock-api.com pour le mode Deadlock, et les Releases GitHub pour la mise à jour. Le client ne fournit aucune
statistique d'objets (`recommendedItemDefaults` est vide). Si tu coches « Récupérer le build de mon champion »
(onglet Build), l'appli envoie **seulement** le champion, le rôle et le mode (jamais ton Riot ID), avec les
certificats vérifiés normalement et les réponses gardées 3 h en mémoire. Ces règles communes (User-Agent honnête,
cache de 3 h, 20 s d'attente au plus, réponse de 16 Mo au plus, messages d'erreur) sont écrites une seule fois, dans
`internet.js`, et utilisées par OP.GG, Lolalytics, arammayhem.com, deadlock-api.com et la vérification Mac des versions :
- `opgg.js` interroge le serveur public qu'OP.GG met à disposition des applis
  ([OP.GG MCP Server](https://github.com/opgginc/opgg-mcp)) : `POST https://mcp-api.op.gg/mcp`, outil
  `lol_get_champion_analysis` (runes, sorts, et objets si Lolalytics ne répond pas). Il ne donne qu'une combinaison
  pour les objets 1 à 3 et une paire de bottes. (Le set Rank 1 ne passe plus par OP.GG depuis le 17/10/2026 : il
  lit la page Lolalytics du champion avec le filtre `tier=1trick`, même format que le build classique.) ;
- `lolalytics.js` lit la page publique du build : `GET https://lolalytics.com/lol/<champion>/build/?lane=<voie>`
  (ARAM : `/aram/build/`, URF : `/urf/build/`, avec `?tier=all`). C'est la seule source trouvée avec les objets **emplacement par emplacement**
  (recherche du 02/10/2026 : u.gg et dpm.lol n'ont pas d'accès prévu pour les applis non plus). Lolalytics n'a pas
  d'API pour ces données : l'appli lit la page comme un navigateur, en se présentant honnêtement
  (`User-Agent: LoLCompanion/1.0`), et au plus une fois par champion / voie / mode toutes les 3 h. Son `robots.txt`
  n'interdit rien et aucune condition d'utilisation trouvée ne vise l'accès automatique. Si le site change, l'appli
  revient au build d'OP.GG et le signale.
- le **conseiller de draft** (case de l'onglet Sélection) lit aussi Lolalytics, avec les mêmes règles :
  la tier list de ton poste (`/lol/tierlist/?lane=<voie>` : taux de victoire et parties de chaque champion), la page
  de chaque adversaire verrouillé (son tableau `enemy` : ses matchups par voie) et, pour chaque allié verrouillé,
  `GET https://a1.lolalytics.com/mega/?ep=build-team&patch=<patch>&c=<champion>&lane=<voie>…` (ses synergies).
  Pour le risque d'être contré (07/12/2026, accord du propriétaire) : la page du build des **candidats** qui peuvent
  encore entrer dans le top 5, sur ton poste (`/lol/<champion>/build/?lane=<voie>`, la même que l'onglet Build), 10
  au plus par draft et 3 à la fois, cache de 3 h. Ordre de pick (07/12/2026) : la même page pour chaque champion
  survolé par ton équipe (5 au plus), dans la même file de 3 lectures.
  Seuls des noms de champions, de postes et le patch sont envoyés ; aucun pseudo n'est lu.

En plus, l'appli s'abonne en **WebSocket** (`wss://127.0.0.1:<port>/`, protocole WAMP) aux événements du client :
phase de jeu (`EndOfGame` = une partie vient de finir), compte,
« partie trouvée » (ready-check) et sélection des champions (`lol-champ-select/v1/session` : actions, rôle attribué,
bans, temps restant du tour). Plusieurs événements rapprochés ne déclenchent qu'une relecture ; client fermé,
l'appli réessaie toutes les 5 secondes et se reconnecte toute seule. Un message de plus de 16 Mo n'est pas lu : la
connexion est fermée puis refaite.

Les formats ont été vérifiés dans le schéma publié par la communauté
([lcu-schema](https://github.com/MingweiSamuel/lcu-schema)) et, pour la maîtrise (refonte de 2024), dans les types du
projet LeagueAkari et la doc `champion-mastery-v4` de Riot. Chaque lecture est **tolérante** : un champ manquant ou
inattendu n'est jamais une raison de planter, l'appli affiche ce qu'elle a.

### Quelques choix techniques

- **Icônes** : le client demande son mot de passe même pour les images. La page affiche `<img src="lcu-image://champion/266">`,
  un protocole maison géré par `main.js` qui va chercher l'image et la garde en cache. Seules les icônes de champions
  passent : la page ne peut pas s'en servir pour appeler une autre route.
- **Import de l'historique** : pages de 50 parties ; arrêt quand la page est vide, quand elle ne contient que des
  parties déjà vues (certains clients renvoient toujours la dernière page) ou après 400 pages. Enregistrement toutes
  les 10 pages : rien n'est perdu si le client se ferme pendant l'import.
- **Estimation de maîtrise** : le client ne dit pas combien de points chaque partie a rapportés. À chaque lecture,
  l'appli compare les points d'un champion avec la lecture précédente et compte les nouvelles parties jouées avec lui
  (« +1 800 points en 2 parties »). Si le client a mis à jour l'un mais pas encore l'autre, elle attend la lecture suivante.
- **Session** : « aujourd'hui » = parties depuis minuit, plus celles de la veille si tu jouais sans pause de plus de
  45 min au moment de minuit.
- **Acceptation automatique** : le ready-check n'a pas d'identifiant, un nouveau commence quand l'état passe à
  « `InProgress` + `playerResponse: None` » (en attente de ta réponse) depuis **n'importe quel** autre état, y compris
  « `InProgress` + `Accepted` » : quand un autre joueur refuse, le client peut enchaîner directement sur la partie
  suivante sans état intermédiaire (auparavant cette nouvelle partie était prise pour l'ancienne et jamais acceptée).
  Les mises à jour du même ready-check (le timer avance) ne déclenchent rien de plus ; `Accepted` ou `Declined`
  annule toujours une acceptation prévue. Juste avant d'accepter, l'appli revérifie tout (même partie, toujours en cours, pas encore de réponse,
  réglage toujours activé). Pour savoir si League est au premier plan, une petite commande PowerShell lit la fenêtre
  active ; en cas de doute, la notification est affichée.
- **Pick et ban automatiques** (`selection.js`) : à chaque changement de la sélection, l'appli cherche **ton** action
  en cours (`actorCellId` = `localPlayerCellId`, `isInProgress`, pas `completed`) et la prend en charge une seule fois
  (oubli à la fin de la sélection ou quand `gameId` change). Si le délai dépasse le temps restant du tour
  (`timer.adjustedTimeLeftInPhase`), elle agit 2 s avant la fin. Juste avant d'agir, elle revérifie tout (même action,
  toujours en cours, pas de champion survolé par toi, option toujours activée), avant ET après avoir lu les champions
  autorisés par le client. Vu sur le vrai client : pendant la phase de préparation (`PLANNING`), ton ban est déjà
  marqué « en cours » mais le client ignore un ban envoyé à ce moment-là, donc l'appli attend la phase `BAN_PICK`.
  Le client a aussi répondu « OK » à un verrouillage sans verrouiller : l'appli relit donc la session pour vérifier,
  essaie l'autre méthode si besoin, et sinon affiche une erreur au lieu d'un faux « OK ».
- **Challenge Arena** (`challenge.js`) : vérifié sur le vrai client le 20/10/2026, la place est dans l'historique
  (`participants[].stats.subteamPlacement`, 1 à 8 en Arena 2 contre 2, 1 à 6 en « Arena 3x6 », file 1750 ; 0 ou absent
  ailleurs). `lcu.js` ne la garde que si c'est un entier plausible ; `parties.js` complète champ par champ les parties
  déjà enregistrées (un détail déjà gardé n'est jamais remplacé). Pour le pick, `main.js` lit une seule fois par
  sélection la session du « gameflow » (`/lol-gameflow/v1/session`, `gameData.queue` : file Arena ou mode `CHERRY`) et
  la liste des champions restants, **avant** de passer la session à `selection.js` (sessions traitées une par une, dans
  l'ordre). `selection.js` reçoit alors un « pick prioritaire » qui remplace seulement la liste essayée et le délai :
  tout le reste (ton action, délai, revérification juste avant d'agir, champions indisponibles) est le même code.
- **Conseiller de draft** (`draft.js`) : pour chaque champion C que tu peux choisir (`pickable-champion-ids` :
  possédés + rotation gratuite), score = taux de victoire de C à ton poste + Σ effets des champions **verrouillés**
  (un survol ne compte pas, il peut changer) + confort. L'effet d'un duo est le « delta 2 » de Lolalytics : l'écart
  du duo par rapport à ce qu'on attendrait des deux champions seuls (contre un adversaire, on prend l'opposé de son
  delta, puisqu'il est vu de son côté). Prudence : chaque effet est multiplié par n / (n + 1 000) (n = parties du
  duo), et le taux de base est ramené vers 50 % par n / (n + 5 000), sinon un champion joué par quelques spécialistes
  passe devant (Fiddlesticks milieu : 1 670 parties à 54 %, devant Ahri à 52,5 % sur 199 182 parties). Les champions
  à moins de 1 000 parties à ce poste ne sont pas proposés. Confort : ton taux de victoire sur le champion, lissé
  par 5 victoires + 5 défaites fictives, + 0,05 point par partie jouée (20 au plus), borné à ± 2 points. Recalcul
  seulement quand la draft change (nouveau pick, ban) ; un calcul plus ancien et plus lent n'écrase jamais le
  nouveau. Si les données d'un adversaire manquent, il n'est pas compté et l'appli le dit.
- **Risque d'être contré** (`blindabilite.js`, 07/12/2026, d'après les vidéos de MachineLoLing sur la
  « blindabilité ») : deuxième temps du calcul, tant que des adversaires n'ont pas choisi. Pour chaque rôle adverse
  encore à venir (les 5 moins la voie habituelle des adversaires verrouillés), on lit les matchups du candidat sur ton
  poste (tableau `enemy` : delta 2 d_i, taux p_i, parties n_i, popularité w_i) :
  σ²_vrai = Σ w_i (d_i − μ)² / Σ w_i − Σ w_i p_i (1 − p_i) / n_i / Σ w_i (on retire le bruit de la loi binomiale ;
  jamais négatif). Risque affiché = 1 − Π (1 − Φ((−2 % − μ) / σ_vrai)) sur les rôles à venir. Effet sur le score :
  si l'adversaire choisit, parmi 3 champions, celui qui te contre le mieux, il gagne en moyenne
  σ_vrai × 3 / (2 √π) (espérance du maximum de 3 lois normales) ; on en prend la moitié (tous les joueurs ne
  contre-choisissent pas), on additionne les rôles, puis on centre sur la médiane des candidats lus et on borne à
  ± 3 points. Seuls les candidats qui peuvent encore entrer dans le top 5 sont lus (score ≥ 5e − 6 points, 10 au
  plus, 3 à la fois). Les propositions s'affichent d'abord sans ce risque, puis sont mises à jour ; une page
  illisible n'enlève rien au candidat. Vérifié sur les vraies pages (07/12/2026) : σ_vrai d'Ahri milieu 1,35 %,
  Yasuo 2,53 %.
- **Ordre de pick** (`ordre-pick.js`, suivi `creerConseilOrdre` de `draft.js`, 07/12/2026, d'après la vidéo de
  MachineLoLing « who should pick first ») : survols de ton équipe pas encore verrouillés (`championPickIntent`, ou
  champion d'une action pick en cours), avec leur rang dans l'ordre de pick restant ; champion banni ou déjà pris
  ignoré. Risque d'être contré de chacun sur son poste (même calcul que ci-dessus). On cherche la paire « A pick avant
  B mais A a le plus de risque en plus » ; échange proposé si l'écart atteint 10 points (`SEUIL_ECHANGE`). Suivi
  séparé du conseiller (les survols changent souvent : un survol ne relance pas tout le calcul), canal en lecture
  seule `draft:ordre` (main vers la page), compteur de génération contre les résultats périmés. Aucun pseudo lu.
- **Lecture de la partie** (`jeu.js`) : pendant une partie sur la Faille (carte 11 dans `/lol-gameflow/v1/session`),
  les chronos des sorts lisent le jeu toutes les secondes avec l'API officielle « Live Client Data » que le jeu ouvre
  sur ton PC (`GET https://127.0.0.1:2999/liveclientdata/allgamedata` → `gameData.gameTime`, `allPlayers`, sans mot de
  passe ; certificat de Riot accepté seulement pour cet appel, comme pour le client). La lecture est **partagée**
  (`creerLectureJeuPartagee`) : plusieurs lectures dans la même seconde n'interrogent le jeu qu'une fois.
  L'**alerte des objectifs** (bandeau avant le dragon, le Baron... et leurs réapparitions) a été supprimée le
  17/10/2026.
- **Chronos des sorts** (`sorts.js`) : temps de recharge vérifiés le 10/10/2026 (Flash 300 s, Ignite 180, TP 300 puis
  330 → 240 selon le niveau après 10:00, Heal/Exhaust/Ghost/Cleanse 240, Barrière 180) ; accélération : Bottes
  ioniennes de lucidité +10, Lucidité pourpre +20 (la rune Perspicacité cosmique est invisible pour l'adversaire,
  donc pas comptée) ; temps = base / (1 + accélération / 100). Le temps de jeu entre deux lectures est estimé avec
  l'horloge du PC, pour qu'un clic tombe à la bonne seconde. La fenêtre transparente laisse passer les clics
  (`setIgnoreMouseEvents(true, { forward: true })`) et ne les prend que quand la souris est sur le panneau ; elle ne
  prend jamais le clavier au jeu (`focusable: false`). Le panneau partage la fenêtre transparente des augments,
  cachée quand il n'y a rien.
- **Pings des sorts lus dans le chat** (`pings.js`, `image.js` ; même case que les chronos, désactivée par défaut, exception
  décidée le 16/10/2026) : quand un allié (ou toi) clique sur le sort d'un adversaire dans le tableau des scores, le
  jeu écrit « Pseudo (Champion): ChampionEnnemi Sort » (ex. « wDark (Ashe): Vex Flash »), sans heure ni temps
  restant. Aucune API ne donne le chat : chaque seconde, l'appli capture la zone du chat (en bas à gauche, à sa place
  par défaut), la **nettoie** (agrandie 3 fois, seuls les pixels du texte gardés, en noir sur blanc : sans ça, l'OCR
  lisait « V c y Rash » pour « Vex Flash »). Un pixel est gardé s'il a une **teinte du chat** (rouge, orange, jaune ou bleu :
  le vert de l'herbe ne passe jamais ; le nom du sort est parfois jaune pur) et s'il est assez vif par rapport aux pixels les plus vifs de la
  zone : ce **seuil adaptatif** suit la lumière du décor (le texte paraît terne sur un fond sombre ; avec un seuil
  fixe, plus aucun ping n'était retrouvé une fois les captures assombries). Puis l'appli la lit avec l'OCR du système et cherche à la FIN de
  chaque ligne un des 5 adversaires suivi d'un de SES sorts. Les erreurs de lecture courantes sont tolérées
  (« Karnna », « K a I-nn a » pour « Karma ») ; jamais les lignes « Wait For… » (ses propres sorts), les runes ni les
  alliés. Le chrono démarre au moment du ping, jamais relancé s'il tourne déjà ; un clic l'annule. Un message pouvant
  rester plus de 30 s à l'écran, l'appli **compte** les lignes de chaque sort : un ping n'est nouveau que si une ligne
  de plus apparaît (un chrono annulé n'est donc jamais relancé par un vieux message). Essai sur 7 vraies captures,
  normales et assombries jusqu'à 30 % : 5 pings retrouvés sur 5, aucune fausse détection, environ 100 ms par lecture
  sous Windows. Les captures
  sont effacées aussitôt ; seuls les pings reconnus (champion + sort, jamais de pseudo) vont dans le journal.
- **Build** (`build.js`, `lolalytics.js`, `opgg.js`, `runes.js`) : l'appli attend que ton pick soit verrouillé
  (`completed`) ; en ARAM, où il n'y a pas d'action « pick », le champion attribué suffit, et une relance de champion
  refait tout. Une seule fois par champion et par sélection ; un champion changé **pendant** le calcul (échange en
  ARAM) est traité juste après (avant le 19/10/2026, il restait sans set : Viego). Sans rôle attribué, elle prend le
  rôle principal du champion : celui des runes recommandées par Riot, sinon la **voie habituelle donnée par
  Lolalytics** (en-tête de la page du champion, `defaultLane`). Depuis octobre 2026, Riot répond « NONE » pour tous
  les champions : l'appli prenait alors le Milieu pour tout le monde, et Kha'Zix en ARAM avait le build de Kha'Zix
  Milieu (318 parties, presque au hasard) au lieu de Jungle (166 000 parties). En ARAM, le départ ne contient jamais
  un bébé de la jungle ni l'Atlas du monde (introuvables dans la boutique) : le départ suivant est pris, ou pas de
  départ. Le résultat de chaque build (runes, sets, sorts, erreurs) est noté dans `journal.txt`.
  Lolalytics et OP.GG sont lus en parallèle (quelques secondes).
  - **3 choix par emplacement (Lolalytics)** : le choix **recommandé** est l'option **fiable** (au moins 10 % des
    achats de cet emplacement **et** 200 parties) la **plus achetée**, comme le build affiché par Lolalytics : il suit
    le chemin de la majorité des joueurs, donc reste cohérent d'un emplacement à l'autre. Les 2 autres choix (pour
    t'adapter) : les options fiables, puis celles à au moins 2 % et 200 parties, puis le reste ; dans chaque groupe,
    classement par **borne basse de Wilson** à 95 % (voir ci-dessous). Jusqu'au 17/10/2026, le recommandé était lui
    aussi classé à la borne de Wilson : un objet un peu moins acheté mais avec 1 point de victoire en plus passait
    devant, et le build changeait de style (Kayle en ARAM : Dent de Nashor puis Terminus et Tueur de krakens, au lieu
    de Lame du roi déchu, Guinsoo, Fin de l'esprit). Un objet recommandé à un emplacement n'est plus proposé ensuite. Lolalytics donne un % de sélection sur TOUTES les parties, qui
    baisse forcément pour les derniers objets : l'appli le ramène à la part des achats de l'emplacement. L'avertissement
    « peu de données » ne dépend que du nombre de parties (aux derniers emplacements, les achats sont trop variés
    pour qu'un objet atteigne 10 %). En ARAM/URF, tous les rangs sont pris (Hwei : 48 019 parties au lieu de 3 460
    en Émeraude+). Attention aux objets « boule de neige » comme le Voleur d'âmes de Mejai : achetés quand on gagne
    déjà, leur taux de victoire est gonflé.
  - **Familles de builds** (`familles.js`) : la page Lolalytics donne les combinaisons des 3 premiers achats
    (`itemBootSet3`, bottes comprises). Chaque combinaison est rangée d'après son premier objet et ses catégories dans
    le client : AP, À l'impact, Létalité / Critique, Combattant, Tank. Les objets hybrides AD + AP à l'impact (Guinsoo,
    Statikk) et Terminus comptent « À l'impact » (avant le 17/10/2026 : Kalista avait un faux set « AP » à cause de
    Statikk). Une famille doit peser 10 % des builds et 300 parties (3 au plus). Bottes retirées, il reste souvent
    2 objets : l'objet 3 (et les suivants) du set d'une famille est pris dans **toutes** les options de l'emplacement,
    celles du style de la famille d'abord, sans les objets d'une autre famille (il manquait souvent avant).
    Si une famille **perd des objets** quand même (Viego « À l'impact » : Kraken, puis plus rien, car son vrai build
    continue en critique), ce n'est pas un vrai build à part : un seul set, celui du build général (19/10/2026).
  - **Format de Lolalytics** : la page contient ses données dans un bloc `<script type="qwik/json">` ; les valeurs
    renvoient à d'autres cases par un numéro en base 36 (`"4c6"` → case 5622). Chaque option d'objet vaut
    `[objet, % victoire, % sélection, parties, minute]`, chaque départ `["1056_2003_2003", % victoire, % sélection, parties]`.
    Noms : alias du client en minuscules, sauf `MonkeyKing` → `wukong`. Testé avec une fausse page au même format.
  - **Classement « taux de victoire + taux de sélection » (OP.GG, en secours)** : pour le 4e, 5e et 6e objet, OP.GG propose 3 options
    (pour les objets 1 à 3, il ne donne qu'une combinaison : vérifié). Une option n'est retenue que si elle est
    **fiable** : prise dans au moins **10 %** des parties **et** sur au moins **200** parties. On classe ensuite par
    **borne basse de Wilson** à 95 % (un taux de victoire « prudent » : marge d'autant plus grande qu'il y a peu de
    parties). Exemple : 59 % sur 9 000 parties passe devant 62 % sur 24 parties. Si aucune option d'un emplacement
    n'est fiable (souvent le 6e : pour Hwei, 5, 4 et 4 parties), on prend le meilleur objet fiable restant parmi les
    options des emplacements précédents. Un objet déjà dans le build n'est jamais reproposé. Les 2 autres choix de
    chaque emplacement sont affichés (« Pour t'adapter ») et regroupés dans un bloc du set d'objets en jeu.
  - **Format d'OP.GG** : la réponse n'est pas du JSON mais un texte (`class Nom: champ1,champ2` puis
    `Nom(valeur1, valeur2)`), lu par un petit analyseur testé (`analyserTexteOpgg`). Vérifié en direct : `position`
    est obligatoire et `all` / `none` sont refusés, donc en ARAM on envoie `mid` (les stats ARAM ne dépendent pas
    du rôle) ; les noms sont tolérants (`MONKEYKING`, `MONKEY_KING` et `WUKONG` marchent).
  - **Runes** : la page de l'appli (nom qui finit par « LoL Companion » ou « LoLC », comme « Hwei · Mid · LoL Companion »,
    ou page créée la fois d'avant, retrouvée par son identifiant) est supprimée puis recréée (plus simple et plus fiable
    qu'une modification) ; les pages du joueur ne sont jamais touchées (`lol/runes.js`).
  - **Set d'objets** : le `PUT` du client remplace TOUTE la liste des sets. Depuis le 19/10/2026, l'appli n'y écrit
    que les sets du champion actuel ; tes autres sets sont d'abord copiés dans `sets-sauvegarde.json` (si la copie
    échoue, rien n'est retiré), par compte, sans jamais en oublier un (`sauvegarde-sets.js`).
- **Augments ARAM Mayhem** (`augments.js`, `ocr.js`, fenêtre `src/overlay.html`) : Riot ne dit pas quels augments te
  sont proposés (ni le client, ni l'API du jeu ; seul Overwolf le fournit). Comme ezlol ou aram-mayhem-tracker, l'appli
  lit donc leurs noms à l'écran, seulement pendant une partie ARAM Mayhem (file 2400, détectée par la phase
  `InProgress` du client), toujours (plus de case depuis le 17/10/2026) :
  - une fois par seconde, capture de la **bande des titres** (36 % à 47 % de la hauteur de l'écran), lue par l'**OCR
    de Windows** (`Windows.Media.Ocr`) via un seul processus PowerShell resté ouvert (script passé en `-EncodedCommand`,
    aucun fichier à installer, aucune dépendance) : 10 à 95 ms par lecture, mesuré sur des captures en 2560x1440 ;
  - on ne garde que les textes qui sont de **vrais noms d'augments** (liste complète du client :
    `/lol-game-data/assets/v1/cherry-augments.json`, dans la langue du jeu), alignés à la même hauteur ; une erreur
    d'une lettre sur huit est tolérée (distance d'édition) ; il faut au moins 2 cartes reconnues ;
  - stats : **arammayhem.com** (`arammayhem.js`) : page de ton champion (retenu pendant la sélection ; appli lancée en
    pleine partie : lu dans l'API « Live Client Data », `monAlias` de `jeu.js`) avec ses 6 meilleurs augments par
    rareté (**note** S+ à D et rang avec lui, taux d'apparition), et page de tous les augments (notes tous champions) en
    secours. Vu le 17/10/2026 : le site n'affiche plus de taux de victoire par augment, seulement ces notes. Vu le
    26/10/2026 (sonde en échec depuis le 25/10) : la page du champion n'a plus de note, seulement les augments les plus
    pris avec lui ; ils gardent alors la note et le rang tous champions (`noteGlobale`, étiquette « top tous champions
    · pris 12 % avec ton champion »), et un augment sans note tous champions n'est pas noté. Les deux formats sont lus. Mise en
    avant : meilleure note parmi les augments du top de ton champion, sinon parmi les notes tous champions ; jamais
    sous 3 % d'apparition ni si les deux meilleures ont la même note. Choix fait le
    02/10/2026 après comparaison : l'outil d'OP.GG (`lol_list_aram_augments`) ne donnait qu'une « popularité » sans taux
    de victoire (total de plus de 360 % pour Hwei : pas un vrai taux de sélection), et la carte « la plus prise » était
    rarement la bonne ; League of Graphs (source de Porofessor) refuse les accès automatiques. Pas d'API : pages
    publiques (robots.txt « Allow: / »), User-Agent honnête, cache 3 h. Noms en anglais : jeu en anglais requis ;
  - affichage : fenêtre transparente toujours au premier plan, qui **laisse passer les clics** (`setIgnoreMouseEvents`)
    et ne prend jamais la main au jeu (`focusable: false`, `showInactive`), avec son propre pont (`preload-overlay.js` :
    étiquettes, panneau des sorts et souris, rien d'autre) ; étiquette à 19 % de la hauteur de l'écran sous le titre, dans le bas vide de la carte.
- **Augments Arena** (19/10/2026, mêmes fichiers) : même lecture d'écran pendant une Arena (files 1700 / 1710 / 1750, mode
  `CHERRY` : le nom interne de l'Arena, dont l'ARAM Mayhem reprend les cartes). Seule la source des stats change :
  - **Lolalytics** (`lolalytics.js`, `donneesArena`) : page Arena de ton champion
    (`https://lolalytics.com/lol/<champion>/arena/build/`), même lecture que le build (bloc `qwik/json`). Elle donne,
    pour chaque augment, `[numéro, % de victoire, % de choix, parties]` (tous emplacements confondus, « aucun
    augment » ignoré) et le taux de victoire moyen du champion. « Victoire » chez Lolalytics = finir dans la première
    moitié (top 3 sur 6 équipes). Arena absente d'OP.GG et d'arammayhem.com (vérifié le 19/10/2026) ;
  - les **numéros** de Lolalytics sont ceux du client (`cherry-augments.json` : les 227 augments d'Ahri retrouvés, un
    par un) : la carte lue à l'écran (dans la langue du jeu) donne son numéro, qui donne ses stats. Un nom présent en
    version Arena et Mayhem garde la version qui a des stats ;
  - mise en avant (`etiquettesArena`) : meilleur taux de victoire, au moins 100 parties, au moins 1 point d'avance sur
    la deuxième ; une seule carte assez jouée n'est mise en avant que si les autres n'ont aucune stat ;
  - **objets prismatiques** : l'enclume « Objet prismatique » (objet 220007 de la boutique) propose des objets
    prismatiques sur les mêmes cartes. On reconnaît aussi leurs noms (les 49 objets 440000 à 449999 de `items.json`,
    dans la langue du client) et leurs stats viennent de `prismatic` sur la même page (une seule lecture, cache 3 h) ;
  - build Arena (`analyseArena`, `stats-build.js`) : `startItem` (départ : les bottes), `prismatic`, puis `item2` à
    `item6` (`item1` est le même achat que le départ) ; mêmes règles de choix que sur la Faille ;
  - à vérifier en jeu : la position des titres des cartes (même bande que l'ARAM Mayhem, mesurée sur Mayhem), pour
    les augments comme pour les objets prismatiques.
    Elle se cache après 2 lectures sans cartes (tu as choisi). En plein écran exclusif, Windows ne peut rien afficher
    par-dessus le jeu : mode « Sans bordure » obligatoire.
- **Deux canaux vers le client** (`sondage.js`) : la connexion en direct (WebSocket, `surveillance.js`) s'établissait
  parfois très tard après un redémarrage du PC (vu le 02/10/2026 : appli lancée à 20:12, League à 20:13, connexion
  plusieurs minutes après), et l'acceptation automatique ne voyait pas la partie trouvée. Maintenant, en plus,
  l'appli **interroge elle-même le client toutes les secondes** (phase de jeu ; ready-check en file ; session en
  sélection des champions) et donne les réponses à la même logique (acceptation, pick/ban, build). Une réponse en
  retard d'un canal (« None » juste après « Accepted ») est reconnue grâce au timer du client, qui repart de 0 à
  chaque nouvelle partie trouvée : jamais de double acceptation ni de double notification (testé).
  **Chien de garde** : si le client répond mais que la connexion en direct est absente, ou n'a pas transmis le dernier
  changement de phase, depuis plus de 15 s, elle est refaite (`reconnecter()`). La vérification « client prêt » a un
  temps limite (8 s) pour ne jamais bloquer les tentatives.
  **Vieux lockfile** : après un plantage ou un arrêt du PC, League peut laisser son `lockfile` ; l'appli vérifie que le
  processus dont le numéro y est écrit existe encore (`process.kill(pid, 0)`, qui n'arrête rien), sinon League est
  considéré comme fermé (vu le 04/10/2026 : « League démarre… » restait affiché alors que League était fermé).
  **Bandeau** en haut de la fenêtre tant que l'appli n'est pas prête (« League démarre… », « Connexion à League en
  cours… (l'acceptation automatique fonctionne déjà) ») ; il disparaît tout seul dès qu'elle est prête.
  **Journal** (`journal.js`) : `%APPDATA%\lol-level-calculator\journal.txt` (200 Ko au plus, puis `journal.ancien.txt`)
  note les connexions, l'état du client, les parties trouvées, les acceptations et les erreurs rattrapées. Rien de
  personnel (ni mot de passe du client, ni Riot ID).
- **Cloisons de sécurité** : chaque fonctionnalité qui réagit au client (acceptation, pick/ban, build, relectures du
  compte) est appelée dans sa propre bulle (`proteger` dans `surveillance.js` et `main.js`). Si
  l'une plante, l'erreur est écrite dans le terminal (« Erreur dans « pick et ban automatiques » ... ») et les autres
  continuent : une erreur ailleurs ne peut plus empêcher l'acceptation de recevoir « partie trouvée ». Un filet global
  (`uncaughtException`, `unhandledRejection`) écrit aussi dans le terminal les erreurs qui passeraient entre les mailles.
  (Vu le 02/10/2026 : l'appli restait connectée au client mais ne réagissait plus, alors que le même code, lancé hors
  de l'appli, aurait accepté.)
- **Client lancé après l'appli** : abonnée pendant que le client démarrait encore, l'appli ne recevait plus aucun
  événement (ni partie trouvée, ni sélection). Elle attend donc que le client réponde normalement
  (`GET /lol-gameflow/v1/gameflow-phase` en 200) avant d'ouvrir le WebSocket et de s'abonner, et réessaie toutes les
  5 s sinon.
- **Arrière-plan** : les décisions (que fait la croix, quoi donner à `app.setLoginItemSettings`, contenu du menu de
  l'icône) sont des fonctions pures testées (`arriere-plan.js`) ; `main.js` ne fait que les appliquer avec Electron
  (`Tray`, `requestSingleInstanceLock`, `setLoginItemSettings`). « Quitter » arrête la surveillance (WebSocket et
  minuteries), l'acceptation et l'icône : rien ne garde l'appli en mémoire. La croix ne cache la fenêtre que si
  l'icône existe (sinon on ne pourrait plus la rouvrir), et jamais pendant l'arrêt de Windows.
- **Graphiques** : SVG dessinés à la largeur réelle de la fenêtre (les textes restent lisibles sur une petite fenêtre),
  couleurs vérifiées pour être lisibles sur le fond sombre, y compris par les personnes daltoniennes. La courbe a un
  tableau « Voir les données » qui donne les mêmes valeurs en texte.


## Comment fonctionne le calcul d'XP

L'XP d'une partie dépend de sa durée et du résultat (formules du
[wiki League of Legends](https://leagueoflegends.fandom.com/wiki/Experience_(summoner))) : victoire
`0,11 × secondes + 6,6`, défaite `0,09 × secondes + 5,4`, réduite contre les bots selon le niveau, rien sous 7 minutes.
Il faut **39 936 XP** du niveau 1 au niveau 30. L'appli simule les parties une par une, car l'XP contre les bots change
selon le niveau atteint.

## Structure du projet

```
lol-companion/
├── main.js             # Processus principal : fenêtre, surveillance, notifications ; branche les autres modules
├── preload.js          # Pont sécurisé entre la page et main.js (contextBridge)
├── preload-overlay.js  # Pont de la fenêtre transparente par-dessus le jeu : augments, chronos des sorts (src/overlay.html)
├── appli/              # Fonctionnement de l'appli de bureau : réglages, fichiers, Internet, journal, mises à jour, messages
│   ├── messages.js       # Messages de la page et de la fenêtre du jeu (ipcMain) : origine vérifiée, erreurs notées
│   ├── stockage.js       # Réglages (config.json)
│   ├── fichiers.js       # Écriture sûre des fichiers de données (temporaire + renommage, copie .bak relue si abîmé)
│   ├── migrations.js     # Version du format des fichiers de données, migrations au démarrage (copie de sécurité avant)
│   ├── journal.js        # Journal sur le disque (journal.txt), taille limitée
│   ├── internet.js       # Règles communes des appels à Internet : User-Agent honnête, cache de 3 h, délai, erreurs
│   ├── mise-a-jour.js    # Mise à jour automatique (electron-updater, Releases GitHub) : vérification, bandeau, installation
│   ├── maj-appli.js      # Mise à jour côté Electron : au lancement (petite fenêtre), puis en arrière-plan ; Mac : vérification
│   ├── arriere-plan.js   # Arrière-plan : la croix, le démarrage de Windows, le menu de l'icône (fonctions pures)
│   └── statistiques.js   # Taux de victoire prudent (Wilson), partagé par le build de LoL et le mode Deadlock
├── lol/                # League of Legends : lecture du client, onglets, build, sélection
│   ├── lcu.js            # Lecture du client League (lockfile, API locale, historique, import)
│   ├── surveillance.js   # Écoute du client en direct (WebSocket)
│   ├── sondage.js        # Deuxième canal : interroge le client toutes les secondes ; état « prête / pas prête »
│   ├── progression.js    # Courbe de progression (progression.json)
│   ├── parties.js        # Historique local des parties (parties.json)
│   ├── sauvegarde-sets.js # Copie de tes sets d'objets avant qu'ils soient retirés du client (sets-sauvegarde.json)
│   ├── champions.js      # Noms et icônes des champions (protocole lcu-image), pour plusieurs onglets et l'overlay
│   ├── maitrise.js       # Maîtrise : lecture tolérante, mesure des points par partie (maitrise.json)
│   ├── acceptation.js    # Acceptation automatique + détection du premier plan
│   ├── selection.js      # Pick et ban automatiques (rôle, listes, champions disponibles, délais)
│   ├── challenge.js      # Challenge Arena : top 3 avec tous les champions (progression, prochain champion, liste du pick)
│   ├── draft.js          # Conseiller de draft : picks verrouillés, score (matchups, synergies, confort, risque), suivi
│   ├── blindabilite.js   # Risque d'être contré : écart-type débruité des matchups, loi normale, effet centré (testé)
│   ├── ordre-pick.js     # Ordre de pick entre alliés : survols, rangs, échange conseillé (testé)
│   ├── build.js          # Build : classement des objets, page de runes, set d'objets, logique automatique
│   ├── stats-build.js    # Stats de build d'un champion : mode (la Faille, sauf en Arena), rôle, OP.GG, Lolalytics, set Rank 1 (testé)
│   ├── runes.js          # Runes : page « LoL Companion », runes recommandées par Riot (secours)
│   ├── familles.js       # Familles de builds d'un champion (combattant, létalité...) : un set d'objets chacune ; Kayn rouge / bleu
│   ├── adversaires.js    # Build adapté à l'équipe adverse : profils des ennemis (client), bottes et objets anti-tank (testé)
│   └── donnees-jeu.js    # Données du jeu qui changent avec les patchs (files, recharges des sorts, objets Arena) : une seule source datée
├── en-jeu/             # Par-dessus le jeu : fenêtre transparente, augments, chronos des sorts, OCR
│   ├── en-jeu.js         # Par-dessus le jeu : fenêtre transparente, stats des augments, chronos des sorts (branchement)
│   ├── jeu.js            # Lecture de la partie en cours (API locale « Live Client Data ») : temps de jeu, joueurs
│   ├── augments.js       # Augments ARAM Mayhem et Arena, objets prismatiques : reconnaissance des cartes, étiquettes, surveillance
│   ├── sorts.js          # Chronos des sorts d'invocateur adverses : recharges, accélération, clics du panneau en jeu
│   ├── pings.js          # Pings des sorts lus dans le chat : capture, OCR, reconnaissance « ChampionEnnemi Sort »
│   ├── image.js          # Images PNG (lecture, écriture) et nettoyage de la zone du chat avant l'OCR
│   └── ocr.js            # Lecture de texte à l'écran : OCR de Windows (PowerShell) ou de macOS (screencapture + Vision)
├── sites/              # Sites lus sur Internet (lecture seule, cache)
│   ├── opgg.js           # Statistiques d'OP.GG (Internet) : runes, sorts, objets en secours ; lecture du format, cache
│   ├── lolalytics.js     # Lolalytics (Internet) : objets emplacement par emplacement, tier list, matchups, synergies, augments Arena ; cache
│   └── arammayhem.js     # Notes des augments ARAM Mayhem (arammayhem.com, Internet) : lecture des pages, cache
├── deadlock/           # Mode Deadlock
│   ├── deadlock.js       # Mode Deadlock : le service (jeu lancé, historique, héros, build, envoi des parties) (testé)
│   ├── deadlock-jeu.js   # Deadlock sur ce PC : jeu lancé (tasklist), compte Steam, parties du cache de Steam (testé)
│   ├── deadlock-api.js   # deadlock-api.com (Internet) : historique, détail d'une partie, stats des héros et des objets, envoi des parties
│   ├── deadlock-ecran.js # Mode Deadlock : héros de la partie reconnus sur la bande du haut de l'écran (testé)
│   ├── deadlock-stats.js # Mode Deadlock : calculs purs (tes parties, détail d'une partie, tier list, mise à jour, build, contres, temps de jeu)
│   └── deadlock-donnees.js # deadlock.json : tes sessions de jeu et les parties déjà envoyées (écriture sûre)
├── assets/            # Icône de l'appli (icon.ico, icon.png, tray.png) : fenêtre, zone de notification, installateur
├── outils/reparer-electron.ps1 # Dépannage de l'installation d'Electron sous Windows (voir Installation)
├── outils/build-local.js # Fabrication de l'installateur sur ce PC (npm run build:local)
├── outils/essai-complet.js # Essai de bout en bout sur un faux client (npm run essai) ; refait aussi les captures du README
├── outils/sonde.js    # Sonde des sites lus par l'appli (npm run sonde, et chaque jour sur GitHub)
├── docs/              # Documentation détaillée (fonctionnalités, installation, technique, sécurité) et captures
├── docs/prompt-selection-auto.md # Cahier des charges du pick et ban automatiques
├── src/
│   ├── index.html     # Interface : carte "Ton compte", barre d'onglets, un panneau par onglet
│   ├── overlay.html, overlay.js, overlay.css # Fenêtre transparente par-dessus le jeu (étiquettes, panneau des sorts)
│   ├── maj-demarrage.html # Petite fenêtre affichée pendant l'installation d'une mise à jour au lancement
│   ├── style.css      # Design
│   ├── calculs.js     # Calculs purs (XP, modes, stats, maîtrise, session, dernière partie) : page, main.js et tests
│   ├── commun.js      # État partagé, petits outils, mettreAJour() qui redessine tous les onglets
│   ├── onglets/       # Un fichier par onglet (+ compte.js : carte du compte, session.js : session,
│   │                  #   derniere-partie.js : résumé d'après-partie, assistant.js : assistant de première ouverture,
│   │                  #   challenge.js : onglet Challenge ; deadlock-accueil.js, deadlock-direct.js (En partie),
│   │                  #   deadlock-heros.js, deadlock-build.js : mode Deadlock ; onglets.js : barre d'onglets et choix du jeu)
│   └── app.js         # Démarrage : branche tout (explique l'ordre de chargement)
└── test/              # Un fichier de tests par module, faux client dans chaque test réseau, certificat de test
```

Les calculs sont des fonctions pures (`src/calculs.js`) séparées du code qui manipule la page : on les teste sans
ouvrir l'appli. Les fichiers de la page sont des scripts classiques chargés dans l'ordre par `index.html`, pour que
`calculs.js` puisse aussi être chargé tel quel par Node (`require`) dans les tests et dans `main.js`. Chaque onglet
s'inscrit avec `surRendu()` et est redessiné par `mettreAJour()`.
