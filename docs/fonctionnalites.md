# Fonctionnalités de LoL Companion

[Retour au README](../README.md)

Le détail de chaque onglet et de chaque fonction, avec une capture par onglet.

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

<details>
<summary><strong>Voir une capture de chaque onglet</strong></summary>

### Niveau
![Onglet Niveau](captures/niveau.png)

### Stats
![Onglet Stats](captures/stats.png)

### Maîtrise
![Onglet Maîtrise](captures/maitrise.png)

### Sélection
![Onglet Sélection](captures/selection.png)

### Build
![Onglet Build](captures/build.png)

### Challenge
![Onglet Challenge](captures/challenge.png)

### Augments en jeu (ARAM Mayhem, Arena)
![Stats des augments sous chaque carte, en jeu](captures/apercu-augments.png)

### Paramètres
![Onglet Paramètres](captures/parametres.png)

### Mode Deadlock : Accueil, Héros, Build
![Mode Deadlock : Accueil](captures/deadlock-accueil.png)
![Mode Deadlock : Héros](captures/deadlock-heros.png)
![Mode Deadlock : Build](captures/deadlock-build.png)

### Petite fenêtre (420 px de large)
![Accueil dans une petite fenêtre](captures/petite-fenetre.png)

</details>

## Fonctionnalités en détail

### Suivi du compte
- **Bilan de session** (Accueil) : parties, victoires / défaites, XP gagnée (estimée, hors missions), temps de jeu et
  meilleur champion. La session commence à ta première partie du jour ; une soirée sans vraie pause (moins de
  45 min entre deux parties) continue après minuit.
- **Résumé d'après-partie** (Accueil, carte « Ta dernière partie ») : KDA, CS, or, dégâts et vision par minute de ta
  dernière partie, comparés à la moyenne de tes 20 parties précédentes **du même genre** (Faille, ARAM ou Arena :
  pas de vision hors de la Faille, pas de CS en Arena). Flèche verte au-dessus de ta moyenne, rouge en dessous,
  « comme d'habitude » à moins de 5 %. Les détails viennent de l'historique du client (aucun appel à Internet) ; les
  parties enregistrées avant cette version sont complétées dès que le client les relit (ses 20 dernières).
- **Assistant de première ouverture** : 3 questions (build tout prêt, chronos des sorts, acceptation automatique),
  une par écran, réponse Oui / Non. Les réponses proposées sont tes réglages actuels ; « Passer » (ou Échap) ne change
  rien. Il ne revient plus ensuite, sauf avec Paramètres → « Relancer l'assistant ».
- **Niveau** : niveau visé (30 proposé pour la classée, sinon le prochain palier de 25) et temps de jeu par jour.
  Calcul pour ARAM du Chaos, ARAM, Swiftplay et Draft avec **ta** durée moyenne et **ton** taux de victoire (valeurs
  moyennes si tu n'as pas assez de parties), le mode le plus rapide mis en avant, 2 min d'attente comptées par partie,
  boosts d'XP (l'XP des missions n'est pas comptée). Courbe de ton XP dans le temps, rythme réel sur 7 jours et date
  estimée. Fonctionne au-delà du niveau 50.
- **Stats** : par champion (tableau triable) et par mode, 3 meilleurs champions, taux de victoire selon le moment de
  la journée et le jour de la semaine, série en cours. Périodes **30 derniers jours** et **Tout**. Les parties sont
  gardées sur ton PC, et **« Importer tout mon historique »** remonte l'historique du client aussi loin qu'il le permet.
- **Temps passé sur LoL** (Stats et Accueil, comme wol.gg mais sans clé API ni site extérieur) : le client ne garde
  qu'une vingtaine de parties et n'a plus de statistiques de carrière. Le temps est donc **compté** sur les parties
  enregistrées par l'appli (durée exacte + 2 min d'attente par partie) et **estimé** depuis la création du compte
  (XP totale divisée par l'XP d'une partie moyenne pour toi : un ordre de grandeur). On affiche le plus grand des
  deux, avec quelques stats amusantes (films de 2 h, heures par semaine, plus longue partie, modes et champions où tu
  as passé le plus de temps). Fonction `tempsDeJeu` de `src/calculs.js`.
- **Maîtrise** : points restants et **marques de maîtrise** manquantes (système de 2024), avec la note à obtenir pour
  en gagner. Estimation « ≈ N parties » à partir de ta moyenne de points par partie sur ce champion, mesurée par
  l'appli après tes parties. Recherche et tri (par points ou par proximité du niveau suivant).

### Sélection des champions
- **Acceptation automatique** (Paramètres, une seule case, désactivée par défaut) : accepte la partie trouvée après
  2 s, jamais si tu as déjà répondu, jamais deux fois la même. Notification « Partie trouvée ! » si League n'est pas au
  premier plan.
- **Conseiller de draft** (Sélection, désactivé par défaut, comme iTero.gg en plus simple) : l'appli classe **les
  champions que tu peux jouer** à ton poste et affiche les 5 meilleurs, mis à jour à chaque champion verrouillé :
  « Nasus 57,6 % · +3,1 contre Zed · +2,1 contre Yasuo · +0,7 avec Lee Sin ». Le score part du taux de victoire du
  champion à ton poste (Lolalytics, Émeraude et plus), corrigé par chaque **adversaire** (matchup) et chaque **allié**
  (synergie) verrouillés, plus un petit bonus selon **tes** parties sur ce champion (± 2 points au plus). Jamais un
  champion banni ou déjà pris. Il ne fait que proposer.
  **Risque d'être contré** (07/12/2026) : tant que des adversaires n'ont pas choisi, un champion dont les résultats
  varient beaucoup d'un adversaire à l'autre risque d'être contré (Yasuo milieu : 21 % par adversaire, Ahri : 8 %).
  Le conseiller l'ajoute au score (± 3 points au plus) et l'affiche : « +1,2 sûr en premier pick (8 % de risque) ».
  Idée et méthode : vidéos de MachineLoLing sur la « blindabilité » ; détail dans [technique.md](technique.md).
  **Ordre de pick** (07/12/2026) : avec les champions que ton équipe **survole**, le conseiller dit qui devrait
  verrouiller d'abord : « Ahri (Milieu, 14 % de risque) devrait verrouiller avant Yasuo (Haut, 27 %) : proposez un
  échange de pick ». La vidéo montre que la règle « jungle et bot d'abord » est fausse : c'est le **champion** le plus
  sûr qui doit choisir tôt. Échange proposé seulement à partir de 10 points d'écart ; aucun pseudo lu ni affiché.
- **Pick et ban automatiques** (Sélection, désactivés par défaut, ⚠ contraires aux règles de Riot : voir
  [Sécurité](securite.md#sécurité)) : quand c'est **ton** tour, l'appli verrouille ton champion après **10 s** (ban : **5 s**),
  réglables. 3 choix dans l'ordre (si le 1er est banni ou déjà pris, le 2e, puis le 3e), une liste par rôle (Haut,
  Jungle, Milieu, Bas, Support) **pour les picks comme pour les bans**, plus une liste « Par défaut ». Jamais un
  champion banni, déjà pris, survolé ou déclaré par un coéquipier ; rien si tu choisis toi-même pendant le délai.

### Challenge Arena (onglet Challenge)
- **Le challenge** (20/10/2026) : finir une Arena dans les **3 premiers** avec **chaque champion du jeu**, dans l'ordre
  alphabétique (noms lus dans le client, tri à la française : accents et majuscules ignorés). L'onglet affiche le nombre
  de champions faits, restants et le total, une barre de progression, le **prochain champion** (icône + nom) et les deux
  listes (restants dans l'ordre ; faits, avec la meilleure place et sa date).
- **Pas de champions en double** (20/10/2026) : le client liste aussi 77 copies des champions (numéros 60001 et plus,
  nom interne « Jade_Annie »...) avec le même nom que le vrai. Chaque nom n'est gardé qu'une fois, avec son numéro
  d'origine (173 champions au lieu de 250).
- **Compteur de parties** (20/10/2026) : pour chaque champion, le nombre de parties d'Arena jouées avec lui
  **avant de réussir** : « top 2 le 18/10 · en 3 parties » pour un champion fait (jusqu'au premier top 3 compris),
  « 2 parties sans top 3 » pour un champion pas encore fait, rappelé sous le prochain champion ; et la moyenne
  « Parties par réussite » (`essaisParChampion` dans `challenge.js`).
- **Ce qui compte** : une partie d'Arena (files 1700, 1710, et 1750 « Arena 3x6 ») finie à la place 1, 2 ou 3. **Un top 3
  avec un champion joué hors ordre compte quand même** (tu l'as fait, c'est honnête) ; le prochain champion reste
  toujours le **premier de la liste pas encore fait**. La place vient de l'historique du client : les Arenas enregistrées
  avant le 20/10/2026 la reçoivent dès que le client les relit (pour les plus anciennes, « Importer » dans l'onglet Stats).
  Rien n'est enregistré à part : la progression est recalculée depuis `parties.json`.
- **Pick automatique du prochain champion** (case de l'onglet, **désactivée par défaut**, ⚠ contraire aux règles de
  Riot comme le pick de l'onglet Sélection) : en sélection d'une **Arena seulement**, l'appli verrouille le prochain
  champion du challenge après un délai (10 s, réglable). S'il est banni, déjà pris, survolé ou déclaré par ton
  coéquipier, ou que tu ne l'as pas, elle prend le suivant dans l'ordre. Mêmes garde-fous que l'onglet Sélection :
  seulement ton action, rien si tu survoles ou choisis toi-même pendant le délai.
- **Avec l'onglet Sélection** : en Arena, quand la case du challenge est cochée, la liste du challenge **remplace** les
  listes de picks de l'onglet Sélection (et son délai). Hors Arena, ou quand tous les champions sont faits, l'onglet
  Sélection marche comme avant. Les bans ne changent pas.

### Build automatique (onglet Build)
Chaque option est désactivée par défaut ; c'est autorisé par Riot, comme Blitz ou Porofessor. Quand ton champion est
verrouillé (ou attribué en ARAM), l'appli lit les **vraies statistiques** de **Lolalytics** (objets emplacement par
emplacement) et d'**OP.GG** (runes, sorts) pour ce champion et ton rôle, **toujours celles de la Faille**, même en
ARAM (choix du 17/10/2026 ; en ARAM, le rôle est le rôle principal du champion, et seuls les sorts d'invocateur
viennent des stats ARAM, puisque Téléportation ou Châtiment n'y existent pas). **En Arena** (19/10/2026), les objets
de la Faille n'existent pas (l'Arena a ses propres versions) : le build vient de la page **Arena** de Lolalytics, avec
**Départ (les bottes), Objet prismatique, Objets 1 à 5** ; OP.GG n'a pas l'Arena, donc ni runes ni sorts de sa part
(et l'appli ne le signale plus comme une erreur depuis le 20/10/2026 : ni page de runes, ni sorts, ni set Rank 1 en
Arena, et aucun message). **Si Lolalytics n'a pas de build Arena pour ce champion**, l'appli prend le build de la
**Faille** (à son rôle principal) et le convertit : chaque objet de la Faille existe en Arena sous le numéro
**220000 + son numéro** (Dent de Nashor 3115 → 223115, vérifié dans la liste des objets du client) ; les objets sans
version Arena (départ de la Faille, bottes de base) sont retirés. L'onglet Build l'indique (« build de la Faille
converti pour l'Arena »).
« Objet de mage légendaire » ou « Objet prismatique » dans le build sont les enclumes de la boutique Arena (on les
achète, puis on choisit l'objet). L'onglet Build peut aussi afficher le build Arena de n'importe quel champion. Puis :
- compose le build comme Lolalytics : **Départ, Objet 1, Bottes, Objets 2 à 5**, chacun avec **3 choix** (le
  recommandé + 2 pour t'adapter), avec taux de victoire, part des achats et minute d'achat (pastille
  « peu de données » sous 200 parties ; le nombre de parties du build entier est affiché en tête). Si Lolalytics ne répond pas, le build d'OP.GG prend le relais ;
- crée la **page de runes** « Hwei · Mid · LoL Companion » (runes d'OP.GG, ou celles recommandées par Riot en secours) :
  **une seule** page de l'appli à la fois. La page de la partie d'avant (Hwei) est remplacée par celle du nouveau
  champion (Akshan), retrouvée par son nom **ou par son identifiant**, gardé dans `config.json` (`pageRunes`), même
  si son nom a changé (20/10/2026). Tes propres pages ne sont jamais touchées : s'il n'y a plus de place et aucune page
  de l'appli, elle le dit ;
- crée le **set d'objets** « LoL Companion - Champion (Rôle) », visible et sélectionné d'office dans la boutique en
  jeu ; un champion qui se joue de plusieurs façons (Vi combattant ou létalité, Kayn rouge ou bleu...) a un set par
  façon (`familles.js`). Le meilleur set (le build général, ou la façon la plus jouée) finit par **« · Recommandé »**.
  **Seuls les sets LoL Companion restent dans le client** (19/10/2026) : tes autres sets (les tiens, Porofessor...)
  sont d'abord copiés sur ton PC (`sets-sauvegarde.json`), puis retirés, pour que la boutique ne propose que les
  nôtres. Le bouton **« Remettre mes anciens sets »** de l'onglet Build les renvoie au client (ils sont de nouveau
  rangés au prochain set créé) ;
- **adapte le set à l'équipe adverse** (26/10/2026, idée reprise du « Build Picker » de Mino, its-mino.com) dès que
  3 ennemis ont verrouillé leur champion, et le refait quand un autre verrouille (seulement si ça change quelque chose ;
  ni les runes, ni les sorts, ni le set Rank 1 ne bougent). Le profil de chaque ennemi vient du client, sans Internet
  (`/lol-game-data/assets/v1/champions/<id>.json` : résistance et contrôles de 1 à 3, type de dégâts) :
  3 ennemis magiques ou plus, ou 3 gros contrôles ou plus → **Sandales de Mercure** ; 3 physiques ou plus (et au plus
  1 magique) → **Coques en acier** ; 2 tanks ou plus → un **objet anti-tank** (Dominik, Couperet noir, Bâton du vide,
  Liandry...) remonte en objet 3, 4 ou 5 (deux avec 3 tanks), sauf si le build en a déjà. Seulement des objets que les
  joueurs du champion achètent vraiment à cet emplacement (200 parties au moins). Chaque changement est expliqué dans
  l'onglet Build, dans la carte de l'étape changée (« Adapté à l'équipe adverse : 3 ennemis à dégâts magiques
  (Malphite, Ornn, Ahri), au lieu de … ») et
  dans le titre du bloc de la boutique (« Bottes (contre 3 magiques) ») ; l'ancien choix reste proposé dans le bloc
  (`adversaires.js`, numéros des objets dans `donnees-jeu.js`) ;
- choisit tes **sorts d'invocateur** (sa case) : les plus joués d'après OP.GG, chaque sort gardé sur ta touche
  habituelle (si Flash est sur F, il y reste) ;
- ajoute le **set « Champion Rank 1 »** (sa case) : le build des **meilleurs joueurs** du champion, rangé comme le
  build classique (Départ, Objet 1, Bottes, Objets 2 à 5, 3 choix chacun avec taux de victoire et part des achats).
  Il vient de Lolalytics, filtre « 1trick » (jusqu'à 50 des meilleurs joueurs du champion par région, Diamant IV et
  plus, 50 parties au moins dessus), ou Maître et plus s'il y a moins de 300 parties. Avant le 17/10/2026, il venait
  du n° 1 du classement d'OP.GG, qui ne donne que l'inventaire de fin de partie : pas d'ordre d'achat, donc pas
  d'Objet 1, 2, 3.

Tes autres pages de runes ne sont jamais modifiées. Tes autres sets d'objets (Porofessor...) sont copiés puis retirés
du client, pour que la boutique ne propose que ceux de LoL Companion : le bouton **« Remettre mes anciens sets »** les
remet. Tu peux aussi **consulter le build** de
n'importe quel champion, rôle et mode, sans rien appliquer.

### En jeu
Le jeu doit être en mode **« Sans bordure »** (Échap → Vidéo → Mode de la fenêtre) : en plein écran, Windows ne
peut rien afficher par-dessus. L'onglet Build le rappelle.
- **Augments ARAM Mayhem** (toujours actif) : quand les 3 augments sont proposés, l'appli affiche **sous chaque carte**
  son **classement** et son **taux de choix** d'arammayhem.com (« Top 3 · choisi 64 % »), avec **ton champion** si l'augment est dans
  ses meilleurs, et met en avant la meilleure carte (cadre doré), d'après la note du site (S+, S, A...). Le site ne
  publie plus de taux de victoire par augment depuis octobre 2026 (ni sur ses pages, ni dans son serveur MCP). Depuis
  le 25/10/2026, il ne note plus les augments par champion : le classement est celui **tous champions**, et l'appli
  indique en plus si l'augment fait partie des plus pris avec ton champion.
  Appli lancée en pleine partie : le champion est lu dans la partie en cours. Elle ne choisit jamais à ta place ([aperçu](captures/apercu-augments.png)).
- **Augments Arena** (toujours actif, 19/10/2026) : le même système en Arena. Sous chaque carte, le vrai **taux de
  victoire** de l'augment **avec ton champion**, d'après Lolalytics (« 63 % de victoires », puis « +4 pts » par rapport à
  la moyenne de ton champion et le taux de choix). La meilleure carte est mise en avant si elle a au moins 1 point
  d'avance et 100 parties. Marche aussi avec le jeu en français (cartes reliées par le numéro de l'augment).
  **Objets prismatiques** : pareil quand l'enclume « Objet prismatique » te propose des objets prismatiques (taux de
  victoire de chaque objet avec ton champion).
- **Chronos des sorts d'invocateur adverses** (Build, désactivé par défaut, ⚠ voir [Sécurité](securite.md#sécurité)) : un petit
  panneau avec les 5 adversaires et leurs 2 sorts. Quand tu vois un sort utilisé, **tu cliques dessus** : le compte à
  rebours démarre (bottes de lucidité comptées, TP déchaînée après 10:00) ; un 2e clic l'annule. Le chrono démarre
  aussi tout seul quand un allié (ou toi) **pingue** le sort dans le chat. Le panneau se déplace en le glissant par sa
  poignée (« ⠿ ⠿ ⠿ ») ; sa place est gardée ; double-clic sur la poignée pour le remettre en haut à gauche.
  Jamais les ultimes : Riot les interdit.

### Mode Deadlock (27/10/2026)
Quand **Deadlock** (Valve) est lancé, l'appli passe toute seule en **mode Deadlock** et s'appelle alors **Deadlock Companion**
(titre et nom de la fenêtre) : autres onglets (Accueil, En partie, Héros, Build), couleurs du jeu. Elle revient à League of Legends quand League se connecte (et que Deadlock est fermé), ou avec
les boutons **« League of Legends / Deadlock »** en haut, qui marchent aussi jeu fermé. Le dernier onglet ouvert de
chaque jeu est retenu.

![Mode Deadlock : Accueil](captures/deadlock-accueil.png)

![Mode Deadlock : détail d'une partie](captures/deadlock-partie.png)

- **Ce que l'appli regarde sur ton PC, et rien d'autre** (`deadlock-jeu.js`) : la liste des programmes de Windows
  (`deadlock.exe` tourne-t-il ? toutes les 5 s, `tasklist`), ton compte Steam (registre de Windows, sinon
  `Steam\config\loginusers.vdf`) et le cache web de Steam (pour envoyer tes parties). **Jamais** la mémoire du jeu, jamais
  d'affichage par-dessus, jamais un fichier du jeu modifié : Deadlock a un anti-triche, et il n'a pas d'API locale (pas
  de « Game State Integration » comme CS2 ou Dota 2, vérifié dans les fichiers du jeu le 27/10/2026).
- **Accueil** : ton compte Steam, ton **temps de jeu** mesuré par l'appli (aujourd'hui, 7 jours, total : de l'ouverture
  à la fermeture du jeu, gardé dans `deadlock.json`, sans Internet), puis **tes parties** : nombre, taux de victoire,
  KDA, et les 20 dernières (héros, résultat, K/D/A, âmes, durée, type : normale, classée, Street Brawl...).
  **Bouton « Détail »** sur chaque partie (31/10/2026, idée reprise de Statlocker) : les 12 joueurs, ton équipe
  d'abord et ta ligne surlignée, avec K/D/A, âmes, dégâts aux héros, soins et les objets gardés jusqu'à la fin (en
  pastilles colorées par emplacement). Lu sur `/v1/matches/{id}/metadata` : environ 1 Mo par partie, réduit tout de
  suite à quelques Ko (`extrairePartie`) avant d'être gardé 3 h ; les numéros de compte des autres joueurs ne vont pas
  à la page, et leurs pseudos ne sont pas demandés.
- **En partie** (31/10/2026) : les **objets à acheter contre l'équipe adverse**.
  - **Ta partie en direct** : pendant que Deadlock tourne, l'appli demande toutes les 30 s à deadlock-api.com si ton
    compte est dans une partie en cours (`/v1/matches/active?account_id=`, 20 s de cache). Trouvée : ton héros et les
    héros adverses sont remplis tout seuls et l'onglet s'ouvre (une fois par partie). **Limite** : le site ne voit que les
    parties de l'onglet « Regarder » du jeu (les 200 mieux classées du moment, vérifié le 31/10/2026). Le jeu n'écrit
    nulle part sur le PC qui sont tes adversaires (fichiers du dossier du jeu vérifiés le 31/10/2026).
  - **Héros repérés sur ton écran** (`deadlock-ecran.js`, accord du propriétaire du 31/10/2026, case « Repérer les héros
    sur mon écran » cochée d'office) : pour toutes les autres parties, l'appli capture la **bande du haut** de ton écran
    principal (11 % de la hauteur : la barre des 12 portraits ; comme un partage d'écran ou OBS, rien n'est lu dans le
    jeu) et compare chaque portrait aux petites icônes des héros de deadlock-api.com (`icon_image_small`, téléchargées
    une fois par jour depuis `assets-bucket.deadlock-api.com`). La capture reste en mémoire le temps du calcul, n'est
    jamais enregistrée ni envoyée. Ton équipe est à gauche, l'équipe adverse à droite.
    - Mesure : corrélation des couleurs moins l'écart des couleurs, à plusieurs tailles et autour de la place attendue
      (`DEADLOCK.barreHaut` dans `donnees-jeu.js`, en fraction de la hauteur de l'écran), puis « ajustée » : moins le
      score habituel du même héros sur toute la barre (une icône neutre comme Sinclair ressemblait un peu à tout).
    - Décision : la barre n'est « vue » que si 4 portraits sont reconnus sans aucun doute (jamais sur le menu) ; alors
      chaque portrait assez net est gardé. Un héros mort (en gris) ou sous « CRITICAL » reste vide : il est trouvé à
      l'analyse suivante (les héros s'ajoutent tant que c'est la même partie), ou tu le cliques.
    - Réglé et vérifié le 31/10/2026 sur de vraies captures en 2560×1440 (2 parties, le menu, et une partie en direct) :
      aucune erreur, 4 à 6 ennemis sur 6 trouvés par capture. Autres résolutions : la géométrie suit la hauteur de
      l'écran (à vérifier) ; plein écran exclusif : la capture peut être noire (alors rien n'est trouvé).
    - Coût : une analyse prend une quinzaine de secondes de calcul, découpé en petits morceaux (l'appli reste fluide) ;
      toutes les 30 s tant que l'équipe adverse n'est pas complète, puis toutes les 3 min (partie suivante).
  - Sinon, tu cliques sur les héros adverses (3 au moins).
  - **Profil de chaque héros adverse** (`profilsHeros`) : dégâts d'esprit (type « mystic » du jeu) ou de balles
    (« marksman », « assassin »), tank (mot « Tank », ou au moins 15 % de dégâts encaissés de plus par partie que le
    héros médian), soins et contrôles (mots du jeu sur chaque héros : « Lifesteal », « Support »... « Disruptor »,
    « Initiator »...). Listes dans `donnees-jeu.js` (`DEADLOCK`).
  - **Familles d'objets** (`famillesObjets`) reconnues à leurs **effets** (`/v1/assets/items`, `properties`) et non à
    leur nom, qui change avec les mises à jour : résistance à l'esprit ou aux balles (15 % ou plus), anti-soin, réduction
    de résistance ou dégâts selon la vie (contre les tanks), résistance aux effets ou aux ralentissements (contre les
    contrôles). Un objet qui affaiblit l'ennemi n'est pas pris pour une protection (vérifié sur Escalating Exposure).
  - **Règles** (`conseilsContreEquipe`, comme le build de LoL adapté à l'équipe adverse) : 3 ennemis à dégâts d'esprit
    -> résistance à l'esprit ; 3 à balles -> résistance aux balles ; 2 qui soignent -> anti-soin ; 2 tanks -> objets
    contre les tanks ; 2 qui contrôlent -> résistance aux effets. Dans chaque famille, les 3 objets que **ton héros**
    achète le plus (200 parties au moins sur 30 jours, au niveau choisi dans l'onglet Héros), avec vers quelle minute,
    dans combien de parties et le prix. Chaque conseil dit pourquoi (« 3 ennemis à dégâts d'esprit : Seven, Lady
    Geist, McGinnis »). Pourquoi des règles et pas « le taux de victoire de chaque objet contre chaque héros » (essayé le
    31/10/2026 avec `enemy_hero_ids`) : les écarts trouvés étaient de quelques dixièmes de point, trop faibles pour
    conseiller quoi que ce soit, et chaque héros adverse coûtait une lecture de 15 s.

![Mode Deadlock : En partie](captures/deadlock-direct.png)

- **Héros** : les **meilleurs héros du moment** (tous les joueurs, 2 dernières semaines), classés au taux de victoire
  prudent (même formule que le build de LoL, `statistiques.js` : un héros peu joué ne passe pas devant), avec leur
  popularité ; filtre **« Niveau des parties »** (Initiate et plus... Eternus, gardé dans `config.json`). En dessous,
  **tes héros** : parties, victoires, KDA, temps joué.
  **« Depuis la mise à jour du … »** (31/10/2026, idée reprise de Statlocker) : les 5 héros et les 5 objets qui ont le
  plus gagné, et le plus perdu, en taux de victoire depuis la dernière grosse mise à jour (date tenue par le site,
  `/v1/patches/big-days`). Comparé : les 2 semaines avant la mise à jour et la période depuis, au même niveau de
  parties ; seuls les héros joués au moins 500 fois (objets : 1 000 fois) sur chaque période. Le taux avant et après
  s'affiche au survol. Lu après la tier list, à part : ces stats peuvent mettre une vingtaine de secondes à venir du
  site quand personne ne les a demandées avant (45 s au plus pour elles et pour le détail d'une partie, 20 s ailleurs).
- **Build** : pour un héros (ton plus joué choisi d'office), les **objets les plus achetés**, rangés par **moment de la
  partie** (avant 10 min, 10 à 20 min, après 20 min, d'après le temps d'achat moyen). Ce n'est pas un ordre à suivre à
  la lettre : dans chaque période, les objets sont groupés en **« Presque toujours »** (achetés dans au moins 60 % des
  parties du héros) et **« Selon la partie »** (objets de situation). Chaque objet est une carte colorée comme dans le
  jeu (arme, vitalité, esprit) avec trois pastilles : vers quelle minute, dans combien de parties, son prix ;
  ★ « le plus sûr » marque le meilleur taux de victoire prudent de sa période (le taux exact s'affiche au survol : il
  tourne presque toujours autour de 50 %, et un objet de fin de partie gagne plus souvent parce que l'équipe qui gagne
  a plus d'âmes pour l'acheter). Puis les héros contre lesquels il gagne le moins (sous 50 %) et le plus (au-dessus).
  À lire avant la partie ou sur un 2e écran : l'appli ne met rien dans le jeu (Deadlock a son propre navigateur de builds).
- **Interface sans petits textes** (27/10/2026, choix du propriétaire) : plus de paragraphes d'explication en petit gris
  dans aucun onglet (ni de pied de page) ; les explications sont dans le README et dans docs/. Les builds (LoL et Deadlock) gardent
  leurs chiffres, en cartes et en pastilles lisibles.
- **Les données viennent de deadlock-api.com** (`deadlock-api.js`, décision du propriétaire du 27/10/2026) : l'API
  gratuite de la communauté (code ouvert, licence MIT), sans clé, non liée à Valve. Mêmes règles que les autres sites
  (`internet.js`) : identification honnête, cache (3 h pour les stats, 5 min pour ton historique), 20 s au plus,
  message clair si le site est surchargé (codes 429 et 503). Formats vérifiés sur le vrai site le 27/10/2026
  (2 700 parties d'un joueur public ; victoire = `match_result` égal à `player_team`).
- **Envoi automatique de tes parties** (sans case depuis la 1.5.1, décision du propriétaire du 27/10/2026) : le site ne
  connaît une partie que si quelqu'un la lui envoie. Quand tu ouvres une partie dans l'historique du jeu, Steam garde
  son adresse dans son cache (`Steam\appcache\httpcache`,
  `http://replay<serveur>.valve.net/1422450/<partie>_<clé>.meta.bz2`). L'appli lit le début de ces fichiers (sans rien
  modifier) et envoie **seulement** le numéro de chaque partie, son serveur et sa clé (`POST /v1/matches/salts`), au
  lancement de l'appli et à chaque fermeture de Deadlock, une seule fois par partie. Même méthode que l'outil officiel du site (`deadlock-api-ingest`, licence MIT), mais sans sa
  lecture de la mémoire du jeu.
- **Ton compte** (accord du propriétaire, 27/10/2026) : son numéro Steam (public) est envoyé à deadlock-api.com pour lire
  TON historique et TES stats. Ton pseudo reste sur le PC.
- Sur Mac : pas de mode Deadlock automatique (le jeu n'existe que sur Windows) ; les onglets restent consultables.

![Mode Deadlock : Héros](captures/deadlock-heros.png)

![Mode Deadlock : Build](captures/deadlock-build.png)

### Arrière-plan et mises à jour
- **Icône près de l'horloge** (Ouvrir, Acceptation auto à cocher, Quitter). L'appli installée **se lance avec
  Windows**, réduite, et se connecte toute seule dès que League s'ouvre ; notification **« LoL Companion est prêt »**
  quand League est détecté et que la fenêtre est cachée. Une seule copie tourne à la fois.
  `"LoL Companion.exe" --quitter` ferme l'appli déjà ouverte **proprement**, comme « Quitter » (une mise à jour prête
  s'installe alors), au lieu de la tuer.
- **Mises à jour automatiques** depuis les Releases GitHub (voir [Mises à jour](installation.md#mises-à-jour)) : la nouvelle version
  se télécharge en arrière-plan, puis le bouton « Vérifier maintenant » devient **« Redémarrer l'appli »**.


## Onglets retirés

- **Classée**, **Missions** et **Butin** (17/10/2026) : supprimés par choix du propriétaire, avec tout leur code
  (lecture de l'Essence bleue, des prix, des champions possédés et des missions ; événements du client associés).
