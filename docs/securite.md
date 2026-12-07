# Sécurité et données

[Retour au README](../README.md)

Ce que l'appli fait et ne fait pas, ce qu'elle envoie sur Internet, et ce qu'elle garde sur ton PC.

## Sécurité

- La page n'a pas accès à Node.js (`contextIsolation`, `sandbox`, pas de `nodeIntegration`) : elle passe uniquement
  par les fonctions exposées dans `preload.js`. Une Content-Security-Policy bloque tout script ou contenu extérieur.
- **Origine des messages vérifiée** (`messages.js`, 17/10/2026) : le processus principal n'accepte une question que de
  la page de l'appli, et les clics du panneau des sorts que de la fenêtre transparente du jeu (recommandation de
  sécurité d'Electron). Une erreur inattendue dans un message est écrite dans `journal.txt` au lieu de passer inaperçue.
- L'appli parle au client League sur `127.0.0.1`. Le certificat auto-signé du client est accepté **seulement** pour
  ces appels (agent HTTPS dédié), jamais pour le reste.
- **Seules connexions à Internet** (décision du propriétaire, 02/10/2026) : les statistiques de builds d'OP.GG et de
  Lolalytics et celles du conseiller de draft (Lolalytics ; depuis le 07/12/2026, aussi la page du build de 10
  candidats au plus par draft, pour le risque d'être contré, et celle des champions survolés par ton équipe, 5 au plus,
  pour l'ordre de pick ; jamais un pseudo), seulement si tu les actives (désactivé par défaut), et
  celles des augments (arammayhem.com en ARAM Mayhem, Lolalytics en Arena), actives d'office pendant ces modes (décisions du 17/10/2026 et du 19/10/2026). Lecture seule, depuis le processus principal, certificats vérifiés
  normalement, et seuls le champion, le rôle, le mode et la langue sont envoyés : jamais ton Riot ID ni rien de
  personnel (le set « Champion Rank 1 » n'envoie plus ni ton serveur ni le Riot ID des meilleurs joueurs depuis le
  17/10/2026 : il lit Lolalytics comme le reste du build). La page web de l'appli, elle, ne se connecte
  à rien (Content-Security-Policy inchangée).
- **Mode Deadlock** (décision du propriétaire, 27/10/2026) : deadlock-api.com (`deadlock-api.js`), quand tu
  ouvres un onglet Deadlock, et aussi au lancement de l'appli et à la fermeture de Deadlock (envoi des parties
  trouvées dans le cache de Steam). Envoyé : ton numéro de compte Steam (public, pour TON historique), le héros, la période et
  le niveau choisis ; et, automatiquement (depuis la 1.5.1), le numéro, le serveur et la clé des parties trouvées dans
  le cache de Steam. Jamais ton pseudo. Sur le PC, l'appli ne regarde que la liste des programmes, ton
  compte Steam et ce cache : jamais la mémoire de Deadlock, jamais d'affichage par-dessus (anti-triche).
  Onglet En partie (31/10/2026) : ta partie en cours (ton numéro de compte, toutes les 30 s tant que Deadlock tourne, onglet ouvert ou non) ; les icônes des héros
  (`assets-bucket.deadlock-api.com`, rien n'y est envoyé) ; la bande du haut de ton écran, analysée sur le PC, jamais
  enregistrée ni envoyée (case pour couper).
- **Mise à jour automatique** (décision du propriétaire, 11/10/2026) : l'appli installée lit la dernière Release de
  github.com/mohamed-ali-akir/lol-companion (activé par défaut, désactivable). Elle ne fait que télécharger des fichiers
  publics, et refuse un fichier dont l'empreinte sha512 ne correspond pas à `latest.yml`. La sécurité repose sur le
  compte GitHub du propriétaire : double authentification (2FA) indispensable.
- Ce qui modifie le client (accepter une partie, pick et ban automatiques, page de runes, set d'objets, sorts
  d'invocateur) est désactivé par défaut et ne s'applique qu'au compte connecté. Le set d'objets n'a plus de case : il
  suit « Récupérer le build de mon champion » (désactivé par défaut).
- Interdit par les règles de Riot, donc absent : révéler les pseudos en sélection des champions, donner une info en
  jeu que les joueurs n'ont pas normalement.
- **Chronos des sorts adverses** : exception décidée par le propriétaire (10/10/2026), comme Porofessor ou Blitz. C'est
  le joueur qui clique quand il voit un sort utilisé ; l'appli ne fait que compter. Même case, les **pings** des sorts
  adverses sont lus dans le chat du jeu : chaque seconde de partie, la zone du chat est capturée et lue sur le PC
  (OCR de Windows ou du Mac), puis la capture est effacée ; rien n'est envoyé (`en-jeu/pings.js`). Les chronos des **ultimes**
  adverses sont absents : Riot les interdit depuis le 13/03/2025, même manuels.
- **Pick et ban automatiques** : les règles de Riot interdisent aussi de choisir ou bannir à la place du joueur. Le
  propriétaire du projet a choisi de l'ajouter quand même (02/10/2026), en connaissance du risque pour son compte
  (faible mais pas nul). Garde-fous : désactivé par défaut, délai avant d'agir, seulement ton action, et rien si tu
  choisis toi-même. Le pick automatique du **challenge Arena** (20/10/2026) utilise le même code et les mêmes
  garde-fous, avec sa propre case (désactivée par défaut), seulement en Arena.

## Données enregistrées sur ton PC

Tout reste dans `%APPDATA%\lol-level-calculator\` (jamais dans le projet ni dans Git) :

| Fichier | Contenu |
|---|---|
| `journal.txt` | Journal de l'appli : connexions au client, parties trouvées, acceptations, builds, erreurs (200 Ko au plus, puis `journal.ancien.txt`) |
| `config.json` | Dossier du jeu, dernier compte lu, dernier onglet ouvert, réglages de l'acceptation automatique, du conseiller de draft, du pick et du ban automatiques (`selectionAuto` : cases, délais, listes de picks et de bans par rôle), du pick automatique du challenge Arena (`challenge` : case, délai), du build (`buildAuto` : stats Lolalytics/OP.GG, runes, set Rank 1, sorts d'invocateur, chronos des sorts), page de runes créée la fois d'avant (`pageRunes`), place du panneau des sorts en jeu (`positionSorts`), message « l'appli continue en arrière-plan » déjà montré (`prevenuReduction`), case des mises à jour (`arrierePlan.majAuto`), assistant de première ouverture déjà vu (`assistantVu`), mode Deadlock (`deadlock` : niveau des stats, héros repérés sur l'écran ; l'envoi des parties n'a plus de réglage) |
| `deadlock.json` | Mode Deadlock : tes sessions de jeu (`{ debut, fin }`, ouverture et fermeture de Deadlock ; moins de 30 s ignorées, 5 000 au plus) et les parties déjà envoyées à deadlock-api.com (pour ne jamais les renvoyer, 20 000 au plus) |
| `sets-sauvegarde.json` | Tes sets d'objets retirés du client quand l'appli crée les siens (`{ "summonerId": [sets] }`), pour le bouton « Remettre mes anciens sets » |
| `parties.json` | Tes parties (Stats, session, maîtrise) : `{ riotId, id, date, dureeS, file, championId, championNom, victoire, kills, deaths, assists }`, plus `cs`, `or`, `degats`, `vision` quand le client les donne (résumé d'après-partie) et `place` en Arena (onglet Challenge, dont la progression est recalculée depuis ce fichier), sans doublons, 25 000 au maximum par compte |
| `progression.json` | Les points de ta courbe : `{ date, riotId, niveau, progression, xpTotale }`, 1 000 au maximum par compte |
| `maitrise.json` | Dernière lecture des points de maîtrise de chaque champion et échantillons « N points en M parties » (30 au maximum par champion) |

Chaque fichier est écrit de façon **sûre** (`fichiers.js`, depuis le 17/10/2026) : d'abord dans `fichier.tmp`, puis l'ancien
devient `fichier.bak` et le nouveau prend sa place. Si le PC s'éteint pendant une écriture, l'appli relit la copie `.bak`
au lieu de repartir de zéro (avant, tout l'historique pouvait être perdu sans un mot). Un fichier abîmé est signalé dans `journal.txt` et gardé à part (`fichier.abime`) pour pouvoir récupérer ses données.

**Version du format** (`migrations.js`, depuis le 17/10/2026) : `config.json` note `versionDonnees` (1 aujourd'hui).
Le jour où un format change, une migration le convertit une seule fois au démarrage, après une copie de sécurité
des fichiers dans `sauvegarde-avant-vN`. Des fichiers écrits par une version plus récente (retour à une ancienne
appli) sont copiés dans `sauvegarde-donnees-vN` avant d'être réécrits. Une migration qui échoue est notée dans le
journal, l'appli continue, et l'étape est refaite au lancement suivant.

Pour effacer la courbe ou les parties, supprime ce dossier (appli quittée).
