# Ordre de pick entre alliés

*Plan du 07/12/2026. Source : la vidéo MachineLoLing « The math behind who should pick first in draft » (`research_notes/machineloling/RAPPORT.md`, section 2). Suite de la blindabilité (`docs/SPEC_BLINDABILITE.md`, PR n° 23).*

## Objectif

En soloQ, on demande souvent « qui pick en premier ? ». La règle habituelle (« jungle et bot d'abord ») est fausse, d'après la vidéo : l'écart de sûreté **entre rôles** ne vaut que 16 %, alors qu'**à l'intérieur d'un rôle** il est énorme. Ce qui compte, c'est le **champion** : le plus sûr doit verrouiller tôt, le plus exposé doit attendre que son adversaire de lane ait choisi.

L'onglet Sélection affiche donc, pendant la draft, un **conseil d'ordre de pick pour ton équipe**. Il se base sur les champions que tes alliés (et toi) **survolent** et sur l'ordre de pick réel. Exemple : « Ahri (milieu, 14 % de risque) devrait verrouiller avant Yasuo (haut, 41 %) : proposez un échange de pick. »

## Utilisateurs et cas d'usage

- **Le joueur qui veut coordonner son équipe.** Il lit le conseil et peut le relayer dans le chat. L'appli n'écrit jamais dans le chat.
- **Le joueur qui pick tôt avec un champion exposé.** Il voit qu'il vaut mieux échanger son tour avec un allié qui joue un champion sûr.

## Périmètre

**Inclus :**
- Lecture des survols des alliés pas encore verrouillés : `myTeam[].championPickIntent`, ou `championId` d'une action pick en cours non terminée.
- Lecture de l'ordre de pick restant (`session.actions`).
- Risque de chaque champion survolé, avec `profilBlind` de `lol/blindabilite.js`, sur la page de ce champion à son poste.
- Conseil d'échange quand l'ordre réel met un champion exposé avant un champion sûr.
- Affichage dans l'onglet Sélection.
- Tests, documentation et vitrine.

**Exclu :**
- Toute action sur le client : pas d'échange de pick automatique, pas de message dans le chat.
- Les pseudos : on affiche seulement le champion et le poste.
- L'overlay en jeu.

## Contraintes (CLAUDE.md du projet)

- Lecture seule.
- Case « Conseiller de draft » existante, **désactivée par défaut**. Pas de nouvelle case : le conseil fait partie du conseiller.
- Aucune nouvelle adresse Internet : mêmes pages Lolalytics que la blindabilité, même cache de 3 h, **même file de 3 lectures**.
- Pages en plus : une par champion survolé, donc **5 au plus** (toi compris ; corrigé en codant : le plan disait 4).
- **Interdit par Riot : révéler les pseudos.** On ne lit ni n'affiche aucun nom de joueur. Les survols des alliés sont visibles dans le client par le joueur lui-même : ce n'est pas une information cachée.
- Pas de nouvelle dépendance. Le nouveau module va dans `build.files`.

## Les maths

Notation :
- `h` : un champion survolé par un allié ;
- `r` : le poste de cet allié ;
- `R(h)` : le risque d'être contré de `h` au poste `r`, calculé comme dans la blindabilité. On prend `profilBlind` sur les rôles adverses encore à venir, et on affiche `R(h)`.

Le conseil se calcule en quatre étapes :

1. **Rangs réels** : on lit la position de chaque allié dans la suite des actions pick non terminées.
2. **Rangs idéaux** : on trie les alliés survolés par risque croissant. Le moins exposé doit passer en premier.
3. **Échange suggéré** : on cherche la paire (A, B) où A pick avant B mais `R(A) − R(B)` est le plus grand. Un échange n'est proposé que si l'écart dépasse **10 points** (constante nommée), pour éviter de conseiller des échanges inutiles.
4. **Sinon** : « Ordre déjà bon » s'il y a au moins 2 survols, rien s'il y en a moins.

Pour l'adversaire de lane, la vidéo montre que la lane compte le plus. Le risque reste calculé sur tous les rôles adverses à venir, comme pour la blindabilité.

## Architecture

| Fichier | Changement |
|---|---|
| `lol/ordre-pick.js` (nouveau, pur) | `survolsAllies(session)` donne `[{ cellId, role, championId, rang, moi }]` ; `conseilOrdre(survols, risques)` donne `{ echange: { avant, apres, ecart } \| null, ordre: [...] }` |
| `lol/draft.js` | Un suivi séparé `creerConseilOrdre`, avec sa propre clé : les survols changent souvent, et un changement de survol ne doit pas relancer tout le conseiller. Il partage le lecteur et **la même file** (`creerFile`). La file devient un paramètre commun créé une fois dans `main.js` |
| `main.js`, `preload.js` | Nouveau canal en lecture seule `draft:ordre`, envoyé de main vers la page, et `surOrdreDraft` dans `contextBridge` |
| `src/onglets/selection.js` | Bloc « Ordre de pick » sous le conseiller, en `textContent` uniquement |
| Tests | `test/ordre-pick.test.js` (pur), `test/draft.test.js` (suivi, cache, file, périmés), `test/onglets.test.js` (affichage, nom piégé), `test/securite-electron.test.js` s'il liste les canaux |

## Sécurité

| Risque | Mesure |
|---|---|
| Révéler des pseudos | Aucun champ de nom de joueur lu. Un test vérifie que la sortie ne contient que des ids de champion, des postes et des rangs |
| Trop d'appels | 4 pages au plus, la même file que la blindabilité (3 à la fois), cache de 3 h. Un survol déjà lu ne coûte rien |
| Réponses périmées | Compteur `generation` propre au suivi. Une draft ou un survol qui change annule l'envoi de l'ancien résultat |
| Nouveau canal IPC | Main vers page seulement, données déjà filtrées (ids et noms de champions, postes, pourcentages), même modèle que `draft:conseil` |
| Données abîmées | Survol `0` ou inconnu ignoré, poste inconnu ignoré, risque `null` qui exclut l'allié du conseil. Jamais de `NaN` affiché |

## Définition de « terminé »

1. `npm test` et `npm run typecheck` passent, sortie montrée.
2. Les tests purs couvrent :
   - ordre déjà bon ;
   - échange au-dessus et en dessous de 10 points ;
   - un seul survol ;
   - aucun survol ;
   - survol d'un champion déjà verrouillé ;
   - poste inconnu ;
   - toi parmi les survols ;
   - actions dans le désordre ou abîmées.
3. Les tests du suivi vérifient :
   - une page par survol, 5 au plus ;
   - une file partagée qui limite à 3 lectures simultanées ;
   - un changement de survol qui recalcule l'ordre et ne relit que le nouveau survol ;
   - aucun résultat périmé envoyé.
4. Affichage testé, avec un nom de champion piégé affiché comme du texte.
5. `npm run essai` : aucun problème.
6. Essai sur les vraies données Lolalytics, avec une draft simulée où Yasuo pick avant Ahri : l'échange est proposé.
7. Relecture par un agent neuf, sans défaut de correction restant.

## Jalons

- ✅ **J1 — Branche `ordre-pick` depuis `origin/main`.** État de départ vert.
- ✅ **J2 — `lol/ordre-pick.js` et ses tests purs.**
- ✅ **J3 — Suivi dans `draft.js`, canal `draft:ordre` et file partagée**, avec les tests. Effort : high (asynchrone, IPC).
- ✅ **J4 — Affichage, README, CHANGELOG, docs** (`fonctionnalites.md`, `technique.md`, `securite.md`) **et CLAUDE.md local.**
- **J5 — Vérification réelle, relecture, PR, merge quand la CI est verte.**

## Décisions prises (et pourquoi)

- **Suivi séparé du conseiller.** Les survols changent toutes les secondes : l'ordre a sa propre clé et son propre envoi. Corrigé à la relecture : le conseiller se relance quand même quand un allié change de survol, et c'est voulu. Un champion survolé par un allié devient indisponible et ne doit plus être proposé (règle existante de `championsIndisponibles`). Ses pages restent en cache 3 h, donc la relance ne coûte presque rien.
- **Relecture du 07/12/2026.** Tolérance de 1e-9 sur le seuil (0,24 − 0,14 ne donnait pas 0,1 en virgule flottante). Risques rangés par champion **et** poste. Pendant le tour d'un allié, le champion de son action en cours passe avant son intention. Envois numérotés dans `main.js` : un ancien envoi ne peut plus écraser un plus récent (corrige aussi le conseiller).
- **Seuil de 10 points pour proposer un échange.** En dessous, un échange de pick coûte plus en coordination qu'il ne rapporte.
- **Canal IPC dédié.** Le conseil d'ordre a son propre rythme : il ne faut pas réécrire `dernierConseil`.

## Preuves (07/12/2026)

1. **Tests et types** : `npm test` donne 698 tests, 693 réussis, 0 en échec et 5 ignorés (Mac seulement). `npm run typecheck` sort avec le code 0.
2. **Fonctions pures** : `test/ordre-pick.test.js` réunit 8 tests. Ils couvrent un ordre déjà bon, un échange au-dessus et en dessous de 10 points, un seul survol, aucun survol, un champion banni ou déjà pris, un poste inconnu, toi parmi les survols, des actions abîmées et un allié avec deux actions pick.
3. **Suivi** : `test/draft.test.js` contient 4 tests « ordre de pick ». Ils vérifient une page par survol, sur son poste, et aucune relecture si rien ne change. Quand il n'y a rien à conseiller, aucune page n'est lue. Une page en échec ne provoque pas d'erreur. Avec la file partagée avec le conseiller, on ne dépasse jamais 3 lectures à la fois, et aucun résultat périmé n'est envoyé.
4. **Affichage** : un test vérifie le texte de l'échange, celui d'un ordre déjà bon et le bloc masqué. Un nom piégé (`<b>`) s'affiche comme du texte.
5. **Vraies données** (`scratchpad/essai-ordre.js`) : Yasuo est survolé au haut, au rang 0, et Ahri au milieu, au rang 1. Le résultat donne Yasuo à 27 % et Ahri à 14 %, et propose l'échange « Ahri avant Yasuo » (13 points d'écart), en 292 ms et avec 2 pages lues.
