# Indice de blindabilité dans le conseiller de draft

*Plan rédigé le 07/12/2026, codé le même jour (branche `blindabilite`). Source : les vidéos MachineLoLing « champion blindability » et « who should pick first » (`research_notes/machineloling/RAPPORT.md`).*

## Objectif

Le conseiller de draft (`draft.js`) ne tient compte que des champions **déjà verrouillés**. Quand tu pickes tôt, il ne voit donc aucun adversaire et propose seulement les plus forts winrates, même s'ils se font contrer facilement.

On ajoute à chaque proposition un **risque d'être contré** par les adversaires qui n'ont pas encore choisi. Ce risque entre dans le score et s'affiche comme raison :

- « sûr en blind +0,6 »
- « 21 % de risque de counter −0,9 »

## Utilisateurs et cas d'usage

- **Le joueur qui pickes tôt (1ᵉʳ à 3ᵉ pick).** Le conseiller remonte les champions sûrs (Ahri, Orianna) et descend les champions faciles à contrer (Yasuo).
- **Le joueur qui pickes en dernier.** Son adversaire de lane est déjà verrouillé : le risque ne compte plus pour ce rôle, et les matchups existants prennent le relais.

## Périmètre

**Inclus :**
- Calcul du « vrai » écart-type des matchups, débruité.
- Risque de counter par rôle adverse restant.
- Malus ou bonus centré dans le score.
- Nouvelle raison affichée.
- Tests, README, CLAUDE.md et CHANGELOG.

**Exclu :**
- Conseil d'ordre de pick entre alliés (suite possible, vidéo 2).
- Courbes de scaling (LoL Coach IA).
- Toute action automatique : le pick automatique **ne lit pas** le conseiller, vérifié dans `selection.js`, et ça reste ainsi.

## Ce que j'ai vérifié avant d'écrire ce plan (preuves)

1. **La donnée existe déjà, sans nouvelle source.**
   - La page de build d'un champion pour une voie (`/lol/<champion>/build/?lane=<voie>`) contient `enemy` : ses matchups contre les 5 rôles adverses.
   - Format d'une ligne : `[id, % victoire, delta 1, delta 2, % sélection, parties]`.
   - Exemple vérifié le 07/12/2026 : Ahri, 437 707 parties, 172 lignes par rôle.
   - C'est **la même adresse** que celle que l'onglet Build lit déjà pour ton champion (`adresseBuild`).
2. **Le « delta 2 » de Lolalytics fait déjà la normalisation de la vidéo 1** : c'est l'effet du duo, corrigé du niveau des deux champions. Il ne reste qu'à retirer le bruit.
3. **La formule reproduit la vidéo** (`scratchpad/calc.js`), en lane mid contre les mids adverses :

   | Champion | σ observé | σ bruit | σ vrai | P(matchup < −2 %) |
   |---|---|---|---|---|
   | Ahri | 1,65 % | 0,94 % | **1,35 %** | **8,0 %** |
   | Yasuo | 2,78 % | 1,15 % | **2,53 %** | **20,8 %** |

   La vidéo trouvait 1,1 % contre 2,2 % : même ordre de grandeur et même rapport, environ ×2.
4. **Le pick automatique ne dépend pas du conseiller** : `selection.js` ne lit que le réglage `conseilActif`.
5. **La page affiche les raisons en `textContent`** (`src/onglets/selection.js:216`) : pas d'injection HTML possible.

## Les maths (ce que le code fera)

Pour un candidat **C** au poste **R**, et pour chaque rôle adverse **r** **pas encore verrouillé** :

Notation : chaque ligne i de `enemy[r]` donne :
- `dᵢ` : le delta 2, en fraction ;
- `pᵢ` : le winrate de C dans ce matchup ;
- `nᵢ` : le nombre de parties ;
- `wᵢ` : la part de sélection de l'adversaire, c'est-à-dire sa popularité.

1. **Moyenne pondérée** : `μ = Σ wᵢ dᵢ / Σ wᵢ`. Elle vaut environ 0, puisque le delta 2 est déjà centré.
2. **Variance observée** : `σ²_obs = Σ wᵢ (dᵢ − μ)² / Σ wᵢ`.
3. **Variance due au hasard** : `σ²_bruit = Σ wᵢ · pᵢ(1−pᵢ)/nᵢ / Σ wᵢ`, la variance d'une proportion binomiale. C'est le terme que la vidéo oublie de détailler.
4. **Vrai écart** : `σ_vrai = √max(0, σ²_obs − σ²_bruit)`.
5. **Risque affiché pour le rôle r** : `P_r = Φ((−0,02 − μ) / σ_vrai)`, la queue de la loi normale sous −2 %. Le risque total vient des rôles restants : `P = 1 − ∏(1 − P_r)`.
6. **Effet sur le score.** Si l'adversaire du rôle r choisit, parmi k champions qu'il maîtrise, celui qui te contre le mieux, il gagne en moyenne `σ_vrai × c_k`. Ici `c_k` est l'espérance du maximum de k lois normales centrées réduites (statistique d'ordre) : `c₃ = 0,846`.
   - Malus brut : `m(C) = q × c₃ × Σ_{r restants} σ_vrai,r`.
   - `q = 0,5` est la part des joueurs de soloQ qui contrepickent vraiment. C'est une constante nommée, réglable et testée.
7. **Malus centré** : `effet(C) = moyenne des m − m(C)`. Le score ne baisse donc pas pour tout le monde : un champion plus sûr que la moyenne gagne des points, un champion plus exposé en perd.

Pour Ahri contre Yasuo, avec les 5 rôles restants : m ≈ 1,9 pt contre 3,2 pts. L'écart est d'environ 1,3 pt, du même ordre que les autres raisons (matchups, synergies, confort ±2).

**Rôles adverses restants.** L'API ne donne pas le poste des adversaires en partie classée. On le **déduit** de la voie habituelle de chaque adversaire verrouillé, que la tier list donne déjà (`voieHabituelle`). Les rôles restants sont les 5 rôles moins ceux déduits.

## Volume réseau : pourquoi pas tous les candidats

- **Le problème.** Il y a jusqu'à 93 champions par voie dans la tier list. Une page fait environ 630 Ko : lire tous les candidats coûterait environ 30 Mo et 50 requêtes par draft. C'est trop lent et contraire à la bonne conduite inscrite dans CLAUDE.md.
- **La règle retenue.** On ne lit la page que des candidats qui **peuvent encore entrer dans le top 5**, c'est-à-dire ceux dont le score sans blindabilité est au moins égal à celui du 5ᵉ moins l'écart maximal possible, borné à **10 pages**, avec **3 lectures en même temps** au plus.
- **Ce qui limite le coût.** Le cache de 3 h s'applique. La page lue est la même que celle du build : quand tu verrouilles le champion, l'onglet Build ne retélécharge rien.
- **Deux temps.** Les propositions s'affichent d'abord tout de suite, sans risque et comme aujourd'hui. Elles se mettent à jour quand les pages arrivent. Le compteur `generation` existant ignore déjà les réponses périmées.

## Sécurité (et pourquoi chaque mesure)

| Risque | Mesure | Pourquoi |
|---|---|---|
| Envoyer une donnée personnelle | Seuls le nom du champion et la voie partent dans l'adresse, via `adresseBuild` et `nomLolalytics`, qui ne gardent que `[a-z0-9]` | Règle de CLAUDE.md : jamais de Riot ID ni de puuid |
| Nouvelle adresse Internet | Aucune : même site, même forme d'adresse que l'onglet Build. Tout passe par `internet.js` (User-Agent honnête, délai maximal, cache 3 h) | « Aucune autre adresse Internet » ; l'usage s'élargit seulement aux pages des candidats, ce qui **demande ton accord** (question 1) |
| Trop d'appels à Lolalytics | ≤ 10 pages par draft, ≤ 3 lectures simultanées, cache 3 h, échec non mis en cache comme aujourd'hui | Bonne conduite sur un site sans accès prévu pour les applis, et éviter un blocage par IP |
| Données distantes abîmées ou piégées | Lecture tolérante : nombres finis seulement, `nᵢ > 0`, `wᵢ ≥ 0`, delta borné à ±50 %, ligne invalide ignorée. Moins de 5 lignes valides donne un risque inconnu, sans malus. Jamais de `NaN` dans le score (test dédié) | Une page modifiée ne doit ni planter l'appli ni fausser le classement |
| Injection dans la page | Rendu par `textContent` uniquement, CSP et `preload.js` inchangés, même forme de message `draft:conseil` | `contextIsolation` et `sandbox` restent intacts |
| Règles de Riot | Lecture seule, case désactivée par défaut (existante), aucun pseudo, rien d'automatique ne lit le score | Le conseiller propose, il ne choisit jamais |
| Fuite de mémoire / lenteur | Le cache ne garde que les données extraites, pas les 630 Ko de HTML (déjà le cas). Le calcul est pur et en O(lignes) | Une draft = quelques Mo, puis rien |
| Travail perdu ou mélangé | Nouvelle branche `blindabilite` depuis `main`, pas depuis `skins-moddes` qui est abandonnée. Aucun push sans te demander | Garder `main` propre |

## Outils nécessaires

- **Node 24+** (v26.10.0 installé), `node:test` et `npm test`. Aucune nouvelle dépendance.
- **`npm run sonde`** : il vérifie le format réel de Lolalytics. On y ajoute la vérification de `enemy` avec `?lane=`.
- **`npm start` et `npm run essai`** : l'essai complet avec un faux client, pour voir l'onglet Sélection et prendre une capture.
- **git** : une branche dédiée et des commits locaux.
- **`gh`** : connecté, mais pas utilisé pour pousser sans ton accord.
- **Relecture** : agent `reviewer` neuf et `/code-review` sur chaque jalon.
- **Pas de gemini-scout** : le changement touche 5 fichiers connus, déjà lus.

## Ce que le changement va entraîner

| Fichier | Changement |
|---|---|
| `blindabilite.js` (nouveau) | Fonctions pures : `ecartVrai`, `risqueRole`, `malusBlind`, `rolesRestants`. Pas de réseau |
| `lolalytics.js` | Nouvelle fonction `matchupsCandidat({ alias, role })` : `enemy` complet de la page `?lane=` du candidat, réutilise `donneesChampion` et donc le même cache |
| `draft.js` | Calcul en deux temps, sélection des candidats à lire, nouvelle raison `type: "blind"` avec `risque` (0 à 1) |
| `main.js` | Rien à changer en principe : il fait déjà suivre les raisons avec leur nom |
| `src/onglets/selection.js` | `texteRaison` gère `"blind"`, avec une info-bulle qui explique le calcul en une phrase |
| `outils/sonde.js` | Vérifie `enemy` par voie sur une vraie page |
| `test/blindabilite.test.js` (nouveau), `test/draft.test.js`, `test/lolalytics.test.js` | Nouveaux tests |
| `README.md`, `CHANGELOG.md`, `CLAUDE.md` | La fonctionnalité, et l'élargissement de l'usage Lolalytics noté avec sa date et ton accord |

**Effets visibles pour toi :**
- L'ordre des 5 propositions change quand tu pickes tôt.
- Les propositions se mettent à jour 1 à 3 s après leur premier affichage.
- La première draft d'une session télécharge un peu plus (environ 3 à 6 Mo).

**Pas d'effet sur :**
- le pick et ban automatiques ;
- l'Arena, l'ARAM et le mode Deadlock ;
- les données enregistrées sur ton PC (rien de nouveau n'est stocké).

## Définition de « terminé »

1. `npm test` passe : tests existants plus nouveaux, sortie montrée.
2. Les tests des fonctions pures couvrent :
   - le cas Ahri/Yasuo : sur une fixture extraite de la vraie page, σ_vrai d'Ahri < σ_vrai de Yasuo et les valeurs tombent à ±0,05 point près des chiffres du tableau ci-dessus ;
   - les cas limites : liste vide, `n = 0`, valeurs `NaN`, bruit supérieur au signal (σ = 0), un seul rôle restant, aucun rôle restant (effet nul).
3. Le conseiller ne lit pas plus de 10 pages par draft et pas plus de 3 en même temps. C'est vérifié par un test avec un faux `appeler` qui compte les appels.
4. Une page en échec ne donne pas de malus et le score reste un nombre fini (test). *Changé en codant* : le candidat n'apparaît pas dans `manquants`. Cette liste s'affiche « Pas de données pour : … (non comptés) » et concerne les adversaires ; y mettre un candidat serait trompeur. L'échec est noté dans le journal de l'appli.
5. `npm run sonde` passe sur le vrai site.
6. `npm run essai` : capture de l'onglet Sélection avec une raison « blind » affichée.
7. Relecture par un agent neuf, sans écart de correction restant.

## Jalons

### J1 — Socle ✅
- **Livrable :**
  - branche `blindabilite` depuis `main` ;
  - `npm test` vert au départ (preuve) ;
  - Stop hook projet qui lance `npm test` quand des fichiers ont changé ;
  - agent `reviewer` en lecture seule (selon ta réponse à la question 4).
- **Vérification :** `npm test`.
- **Dépend de :** —. **Effort :** medium.

### J2 — Maths pures ✅ (`blindabilite.js`)
- **Livrable :** les 4 fonctions et leurs tests, dont la fixture réelle Ahri/Yasuo (seulement les tableaux `enemy`, quelques Ko).
- **Vérification :** `node --test test/blindabilite.test.js`.
- **Dépend de :** J1. **Effort :** high (raison : exactitude des formules et absence de `NaN`).

### J3 — Lecture Lolalytics ✅
- **Livrable :**
  - `matchupsCandidat` et une petite file d'attente (3 lectures en même temps au plus), écrite à la main, sans dépendance ;
  - tests du cache partagé avec le build ;
  - vérification de `enemy` dans la sonde.
- **Vérification :** `npm test`, puis `npm run sonde`.
- **Dépend de :** J1. **Parallélisable avec :** J2 (fichiers différents). **Effort :** medium.

### J4 — Intégration au conseiller ✅
- **Livrable :**
  - calcul en deux temps et choix des candidats à lire ;
  - raison `blind` ;
  - tests : bornes de requêtes, échecs, réponses périmées.
- **Vérification :** `npm test`.
- **Dépend de :** J2 et J3. **Effort :** high (raison : réponses asynchrones qui se croisent pendant la draft).

### J5 — Affichage et documentation ✅
- **Livrable :** `texteRaison`, l'info-bulle, README, CHANGELOG et CLAUDE.md.
- **Vérification :** `npm test`, puis `npm run essai` avec une capture.
- **Dépend de :** J4. **Effort :** medium.

### J6 — Vérification finale
- **Livrable :** les critères de « terminé » 1 à 7 avec leurs preuves, et le rapport de relecture.
- **Dépend de :** J5. **Effort :** medium.

## Réponses du propriétaire (07/12/2026)

- **Lolalytics** : lecture des pages des candidats acceptée, 10 pages au plus par draft. Cet accord sera noté dans CLAUDE.md.
- **Affichage** : le risque entre dans le score (malus ou bonus centré), en plus de la raison affichée.
- **Branche** : `blindabilite`, créée depuis `main`.
- **Outillage** : Stop hook, agent relecteur et commits locaux sans demander. Pas d'`APPRENDRE.md`.

## Décisions prises (et pourquoi)

- **Calcul dans Companion, pas dans LoL Coach IA.** La draft se joue en direct dans le client, et seul Companion y est branché.
- **Delta 2 de Lolalytics plutôt qu'une collecte Riot maison.** Companion n'a pas de clé Riot, et la vidéo 2 montre qu'il faut des millions de parties. Lolalytics en a déjà 438 000 pour Ahri, corrigées du niveau des champions.
- **Loi normale débruitée plutôt que compter les counters.** La vidéo 2 montre que compter les counters est biaisé par le hasard : 85 % des matchups ont moins de 10 000 parties.
- **Pas de table précalculée livrée avec l'appli.** Elle serait périmée à chaque patch et demanderait un circuit de mise à jour. C'est une option pour plus tard, si le volume réseau gêne.
- **Malus centré et borné par des constantes nommées (`q`, `k`, seuil −2 %).** Le classement reste explicable et les constantes se règlent sans toucher aux formules.
- **Malus centré sur la médiane, pas la moyenne** (décidé en codant J4). Un test a montré le défaut de la moyenne : un seul champion très exposé faisait monter tous les autres, et un candidat dont la page n'avait pas pu être lue passait derrière des champions ni plus ni moins sûrs que lui.
- **Rôle des adversaires verrouillés** : lu avec `roleHabituel` de `lolalytics.js`, sur la même page que leurs matchups, donc sans requête de plus. Un rôle inconnu laisse les 5 rôles à venir, par prudence.
- **Agent `reviewer`** : créé dans `.claude/agents/`, il ne sera chargé qu'à la prochaine session. La relecture de cette session a été faite par un agent neuf avec la même consigne, en lecture seule.
- **`.claude/` hors de git** (`.git/info/exclude`) : c'est de l'outillage local, pas du contenu pour la vitrine publique.
- **File d'attente unique pour tout le conseiller** (correction après relecture). Avec une limite par draft, trois changements de draft rapprochés donnaient 9 lectures en même temps et 30 pages. Maintenant, il n'y a jamais plus de 3 lectures en même temps, et une tâche dont la draft a changé ne lit pas sa page.
- **Premier affichage sans attendre le rôle des adversaires** (après relecture). La déduction des rôles se fait dans le deuxième temps.
- **Risque extrapolé quand un rôle est illisible**, comme le malus (après relecture) : `1 − (1 − risque des rôles lus)^(rôles à venir / rôles lus)`.
- **Limite connue** : deux adversaires de même voie habituelle ne retirent qu'un rôle. Un rôle déjà pris peut donc rester compté jusqu'au 5ᵉ pick, ce qui rend le calcul un peu plus prudent.
- **Pas de parallélisme entre agents.** Le changement est petit : J2 et J3 se font à la suite dans la même session, ce qui coûte moins de tokens.

## Écarts avec la vidéo (et pourquoi)

- **Le modèle « pool de 7 champions » (`1 − (1−p)^7`) est remplacé** par la pondération par la popularité (`wᵢ`) et l'espérance du meilleur counter parmi 3. Ce sont les données que Lolalytics fournit, et le résultat s'exprime en points de winrate, l'unité du reste du score.
- **Le seuil −2 % est gardé, mais seulement pour le pourcentage affiché.** Le score, lui, utilise σ_vrai, qui est continu et ne saute pas autour d'un seuil.

## Preuves (07/12/2026)

1. **Tests et types** : `npm test` donne 684 tests, 679 réussis, 0 en échec et 5 ignorés (Mac seulement). `npm run typecheck` sort avec le code 0.
2. **Maths** : `test/blindabilite.test.js` vérifie que σ_vrai vaut 1,35 % pour Ahri et 2,53 % pour Yasuo (à ±0,05 point), avec un risque de 8 % et de 21 %. Il couvre aussi les cas limites : liste vide, n = 0, NaN, bruit plus grand que le signal, un seul rôle, aucun rôle.
3. **Volume** : les tests « blind : 10 pages au plus par draft, 3 à la fois » et « drafts qui changent vite » passent. Mesure du relecteur avec 3 changements de draft rapprochés : 9 lectures en même temps et 30 pages avant la correction, 3 et 13 après.
4. **Échecs** : le test « pages en échec » passe. Le premier classement est gardé, les scores restent finis et rien n'est ajouté aux données manquantes.
5. **Sonde réelle** (`npm run sonde`) : « matchups d'Ahri Milieu contre les 5 rôles : 854 matchups, risque 14 % », et toutes les sources répondent.
6. **Essai sur les vraies données**, avec un premier pick au milieu (`scratchpad/essai-draft.js`). Les propositions sont prêtes en 99 ms, puis le risque est ajouté en 930 ms, après lecture de 10 pages. Gwen (41 % de risque) passe de la 1ʳᵉ à la 5ᵉ place, et Ahri (14 %) entre dans le top 5. Il n'y a pas de capture de l'onglet : l'essai Electron (`npm run essai`, 12 onglets, aucune erreur) n'ouvre pas de sélection des champions. L'affichage est vérifié par `test/onglets.test.js`.
