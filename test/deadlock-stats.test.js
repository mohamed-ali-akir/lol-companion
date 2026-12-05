// Mode Deadlock : calculs (deadlock-stats.js) sur des extraits au format réel de deadlock-api.com (27/10/2026),
// lignes abîmées comprises : une API de la communauté, un jeu en bêta, des champs qui changent.
const test = require("node:test");
const assert = require("node:assert");
const S = require("../deadlock/deadlock-stats.js");

const HEROS_API = [
  { id: 1, name: "Infernus", player_selectable: true, disabled: false, in_development: false },
  { id: 2, name: "Seven", player_selectable: true },
  { id: 3, name: "Vindicta", player_selectable: true },
  { id: 50, name: "Héros en test", player_selectable: true, in_development: true },
  { id: 51, name: "Désactivé", disabled: true },
  { id: 52, name: "Pas jouable", player_selectable: false },
  { id: 0, name: "Zéro" },
  { id: 4, name: "  " },
  null,
  "abîmé",
];
const HEROS = S.normaliserHeros(HEROS_API);

test("héros : seulement les jouables, données abîmées ignorées", () => {
  assert.deepStrictEqual([...HEROS.values()], [{ id: 1, nom: "Infernus" }, { id: 2, nom: "Seven" }, { id: 3, nom: "Vindicta" }]);
  assert.strictEqual(S.normaliserHeros(null).size, 0);
  assert.strictEqual(S.normaliserHeros({ pas: "une liste" }).size, 0);
  assert.deepStrictEqual([...S.normaliserHeros(HEROS_API, { tous: true }).keys()], [1, 2, 3, 50, 51, 52], "tous : pour nommer les héros d'une partie");
});

test("objets : améliorations de la boutique, emplacement traduit, le reste ignoré", () => {
  const objets = S.normaliserObjets([
    { id: 1548066885, name: "Extended Magazine", type: "upgrade", item_slot_type: "weapon", item_tier: 1, cost: 800, shopable: true },
    { id: 2, name: "Extra Spirit", type: "upgrade", item_slot_type: "spirit", item_tier: 1, cost: 800 },
    { id: 3, name: "Arme du héros", type: "weapon", item_slot_type: "weapon" }, // pas un objet de la boutique
    { id: 4, name: "Retiré", type: "upgrade", shopable: false },
    { id: 5, name: "Inconnu", type: "upgrade", item_slot_type: "nouveau", cost: -3 },
  ]);
  assert.deepStrictEqual(objets.get(1548066885), { id: 1548066885, nom: "Extended Magazine", emplacement: "arme", palier: 1, prix: 800 });
  assert.strictEqual(objets.get(2).emplacement, "esprit");
  assert.deepStrictEqual([...objets.keys()], [1548066885, 2, 5]);
  assert.deepStrictEqual(objets.get(5), { id: 5, nom: "Inconnu", emplacement: null, palier: null, prix: null });
});

test("objets : un emplacement nommé comme une propriété d'Object (constructor, toString...) n'est pas pris pour un emplacement", () => {
  const objets = S.normaliserObjets([
    { id: 1, name: "A", type: "upgrade", item_slot_type: "constructor" },
    { id: 2, name: "B", type: "upgrade", item_slot_type: "toString" },
    { id: 3, name: "C", type: "upgrade", item_slot_type: "__proto__" },
  ]);
  assert.deepStrictEqual([...objets.values()].map((o) => o.emplacement), [null, null, null]);
});

test("rangs et niveau minimal : du plus bas au plus haut, badge = rang x 10", () => {
  assert.deepStrictEqual(S.normaliserRangs([{ tier: 8, name: "Oracle" }, { tier: 0, name: "Obscurus" }, { tier: "x", name: "?" }]), [
    { rang: 0, nom: "Obscurus" },
    { rang: 8, nom: "Oracle" },
  ]);
  assert.strictEqual(S.badgeMinimal(8), 80);
  assert.strictEqual(S.badgeMinimal(null), null);
  assert.strictEqual(S.badgeMinimal(0), null, "Obscurus et plus = tous les niveaux");
  assert.strictEqual(S.badgeMinimal(12), null);
});

// Ligne réelle de /v1/players/{id}/match-history (joueur public du classement, 27/10/2026)
const PARTIE_API = {
  account_id: 415301036, match_id: 125460363, hero_id: 58, hero_level: 20, start_time: 1793052059, game_mode: 1, match_mode: 1,
  player_team: 0, player_kills: 2, player_deaths: 0, player_assists: 4, denies: 3, net_worth: 14206, last_hits: 76,
  abandoned_time_s: 0, match_duration_s: 660, match_result: 0, player_match_outcome: 1,
};

test("partie : victoire = équipe gagnante, type de partie, dates en millisecondes", () => {
  assert.deepStrictEqual(S.partieDepuisApi(PARTIE_API), {
    id: 125460363, heroId: 58, debut: 1793052059000, dureeS: 660, victoire: true, eliminations: 2, morts: 0, assistances: 4,
    ames: 14206, derniersCoups: 76, type: "Normale", abandon: false,
  });
  assert.strictEqual(S.partieDepuisApi({ ...PARTIE_API, match_result: 1 }).victoire, false);
  assert.strictEqual(S.partieDepuisApi({ ...PARTIE_API, match_result: undefined }).victoire, null);
  assert.strictEqual(S.partieDepuisApi({ ...PARTIE_API, game_mode: 4 }).type, "Street Brawl");
  assert.strictEqual(S.partieDepuisApi({ ...PARTIE_API, match_mode: 4 }).type, "Classée");
  assert.strictEqual(S.partieDepuisApi({ ...PARTIE_API, match_mode: 99 }).type, "Autre");
  // Valeur venue du site : un nom hérité d'Object (« constructor ») n'est pas un type de partie (ré-audit, 04/12/2026).
  for (const mode of ["constructor", "toString", "__proto__"]) assert.strictEqual(S.typePartie(1, mode), "Autre", mode);
  assert.strictEqual(S.partieDepuisApi({ ...PARTIE_API, abandoned_time_s: 300 }).abandon, true);
  assert.strictEqual(S.partieDepuisApi({ ...PARTIE_API, player_kills: -1 }).eliminations, null);
  for (const abime of [null, {}, { ...PARTIE_API, match_id: "x" }, { ...PARTIE_API, hero_id: 1.5 }, { ...PARTIE_API, start_time: null }]) {
    assert.strictEqual(S.partieDepuisApi(abime), null);
  }
});

test("historique : plus récente d'abord, sans doublons ni lignes abîmées", () => {
  const parties = S.partiesDepuisApi([
    { ...PARTIE_API, match_id: 1, start_time: 100 },
    { ...PARTIE_API, match_id: 2, start_time: 300 },
    { ...PARTIE_API, match_id: 1, start_time: 100 },
    { match_id: 3 },
  ]);
  assert.deepStrictEqual(parties.map((p) => p.id), [2, 1]);
  assert.deepStrictEqual(S.partiesDepuisApi("pas une liste"), []);
});

test("résumé : taux de victoire, KDA (0 mort compté 1), héros les plus joués", () => {
  const parties = [
    { id: 3, heroId: 1, debut: 3, victoire: true, eliminations: 10, morts: 0, assistances: 5 },
    { id: 2, heroId: 2, debut: 2, victoire: false, eliminations: 2, morts: 4, assistances: 3 },
    { id: 1, heroId: 1, debut: 1, victoire: true, eliminations: 4, morts: 2, assistances: 6 },
    { id: 0, heroId: 1, debut: 0, victoire: null, eliminations: null, morts: null, assistances: null },
  ];
  const r = S.resumeParties(parties, HEROS, { combien: 2 });
  assert.strictEqual(r.nombre, 4);
  assert.strictEqual(r.victoires, 2);
  assert.strictEqual(r.tauxVictoire, 2 / 3, "parties au résultat inconnu non comptées");
  assert.strictEqual(r.kda, (10 + 5 + 2 + 3 + 4 + 6) / (1 + 4 + 2));
  assert.deepStrictEqual(r.dernieres.map((p) => [p.id, p.nomHeros]), [[3, "Infernus"], [2, "Seven"]]);
  assert.deepStrictEqual(r.parHeros.map((h) => [h.nom, h.parties, h.victoires]), [["Infernus", 2, 2], ["Seven", 1, 0]]);
  const vide = S.resumeParties([], HEROS);
  assert.deepStrictEqual([vide.nombre, vide.tauxVictoire, vide.kda, vide.dernieres, vide.parHeros], [0, null, null, [], []]);
  assert.strictEqual(S.resumeParties([{ id: 9, heroId: 77, debut: 0, victoire: true }]).dernieres[0].nomHeros, "Héros n° 77");
});

test("tes stats par héros (/v1/players/hero-stats) : du plus joué au moins joué", () => {
  const mes = S.mesStatsParHeros([
    { hero_id: 1, matches_played: 177, wins: 102, kills: 1341, deaths: 1180, assists: 1620, time_played: 326620, last_played: 1785777952 },
    { hero_id: 2, matches_played: 3, wins: 9, kills: 1, deaths: 0, assists: 1 },
    { hero_id: 3, matches_played: 0, wins: 0 },
    { hero_id: "x", matches_played: 4 },
  ], HEROS);
  assert.deepStrictEqual(mes.map((h) => h.nom), ["Infernus", "Seven"]);
  assert.strictEqual(mes[0].tauxVictoire, 102 / 177);
  assert.strictEqual(mes[0].kda, (1341 + 1620) / 1180);
  assert.strictEqual(mes[0].derniere, 1785777952000);
  assert.strictEqual(mes[1].victoires, 3, "plus de victoires que de parties : ramené au nombre de parties");
  assert.strictEqual(mes[1].kda, 2, "0 mort compté 1");
});

test("tier list : taux prudent (un héros peu joué ne passe pas devant), popularité, héros non jouables écartés", () => {
  const tl = S.tierListe([
    { hero_id: 1, wins: 5500, losses: 4500, matches: 10000 }, // 55 % sur 10 000
    { hero_id: 2, wins: 342, losses: 258, matches: 600 }, // 57 % sur 600 : moins sûr que 55 % sur 10 000
    { hero_id: 3, wins: 100, losses: 50, matches: 150 }, // trop peu de parties
    { hero_id: 50, wins: 9000, losses: 1000, matches: 10000 }, // pas jouable
    { hero_id: 2, wins: "?", matches: "?" },
  ], HEROS);
  assert.deepStrictEqual(tl.map((h) => h.nom), ["Infernus", "Seven"]);
  assert.strictEqual(tl[1].tauxVictoire, 0.57);
  assert.ok(tl[1].prudent < tl[0].prudent);
  const total = (10000 + 600 + 150 + 10000) / 12;
  assert.ok(Math.abs(tl[0].popularite - Math.min(1, 10000 / total)) < 1e-12);
  assert.ok(tl.every((h) => h.popularite <= 1), "jamais plus de 100 %");
  assert.deepStrictEqual(S.tierListe(null), []);
});

// Extrait de /v1/analytics/item-stats?hero_id=1 (27/10/2026, chiffres arrondis)
const OBJETS = S.normaliserObjets([
  { id: 11, name: "Extended Magazine", type: "upgrade", item_slot_type: "weapon", cost: 800 },
  { id: 12, name: "Extra Spirit", type: "upgrade", item_slot_type: "spirit", cost: 800 },
  { id: 13, name: "Titanic Magazine", type: "upgrade", item_slot_type: "weapon", cost: 3200 },
  { id: 14, name: "Boundless Spirit", type: "upgrade", item_slot_type: "spirit", cost: 6400 },
  { id: 15, name: "Rare", type: "upgrade", item_slot_type: "spirit", cost: 1600 },
]);

test("build : par moment de la partie, les plus achetés, ★ au plus sûr de sa période, objets rares écartés", () => {
  const b = S.buildDuHeros([
    { item_id: 11, wins: 49000, losses: 51000, matches: 100000, avg_buy_time_s: 360 },
    { item_id: 12, wins: 40000, losses: 38000, matches: 78000, avg_buy_time_s: 240 },
    { item_id: 13, wins: 41000, losses: 41000, matches: 82000, avg_buy_time_s: 660 },
    { item_id: 14, wins: 26000, losses: 22000, matches: 48000, avg_buy_time_s: 1860 },
    { item_id: 15, wins: 300, losses: 100, matches: 400, avg_buy_time_s: 300 }, // 0,3 % des parties : écarté
    { item_id: 99, wins: 1, losses: 1, matches: 2, avg_buy_time_s: 300 }, // objet inconnu
    { item_id: 11, wins: 1, matches: 0 },
  ], OBJETS, { partiesHeros: 120000 });
  assert.strictEqual(b.parties, 120000);
  assert.deepStrictEqual(b.phases.map((p) => p.cle), ["debut", "milieu", "fin"]);
  const [debut, milieu, fin] = b.phases;
  assert.deepStrictEqual(debut.objets.map((o) => o.nom), ["Extra Spirit", "Extended Magazine"], "rangés par minute d'achat");
  assert.deepStrictEqual(debut.objets.map((o) => o.conseille), [true, false], "51,3 % sur 78 000 > 49 % sur 100 000");
  assert.strictEqual(debut.objets[1].achat, 100000 / 120000);
  assert.strictEqual(debut.objets[0].minute, 4);
  assert.deepStrictEqual(debut.objets.map((o) => o.essentiel), [true, true], "65 % et 83 % des parties : presque toujours");
  assert.strictEqual(fin.objets[0].essentiel, false, "40 % des parties : selon la partie");
  assert.deepStrictEqual([debut.titre, debut.quand], ["Début de partie", "avant 10 min"]);
  assert.strictEqual("prudent" in debut.objets[0], false, "le score de classement n'est pas envoyé à la page");
  assert.deepStrictEqual(milieu.objets.map((o) => [o.nom, o.conseille]), [["Titanic Magazine", false]], "un seul objet : pas d'étoile");
  assert.deepStrictEqual(fin.objets.map((o) => o.nom), ["Boundless Spirit"]);
  // Sans le total du héros : le plus acheté sert d'estimation
  assert.strictEqual(S.buildDuHeros([{ item_id: 11, wins: 50, losses: 50, matches: 1000, avg_buy_time_s: 60 }], OBJETS).parties, 1000);
  assert.deepStrictEqual(S.buildDuHeros(null, OBJETS).phases.map((p) => p.objets), [[], [], []]);
});

test("contres : difficiles sous 50 %, faciles au-dessus, duels trop rares écartés, jamais lui-même", () => {
  const c = S.contresDuHeros([
    { hero_id: 1, enemy_hero_id: 2, wins: 4190, matches_played: 10000 },
    { hero_id: 1, enemy_hero_id: 3, wins: 5460, matches_played: 10000 },
    { hero_id: 1, enemy_hero_id: 1, wins: 5000, matches_played: 10000 },
    { hero_id: 1, enemy_hero_id: 50, wins: 1000, matches_played: 10000 }, // héros pas jouable
    { hero_id: 2, enemy_hero_id: 1, wins: 5810, matches_played: 10000 }, // un autre héros
    { hero_id: 1, enemy_hero_id: 3, wins: 10, matches_played: 20 },
  ], 1, HEROS);
  assert.deepStrictEqual(c.difficiles.map((d) => [d.nom, d.tauxVictoire]), [["Seven", 0.419]]);
  assert.deepStrictEqual(c.faciles.map((d) => [d.nom, d.tauxVictoire]), [["Vindicta", 0.546]]);
  assert.deepStrictEqual(S.contresDuHeros(undefined, 1, HEROS), { difficiles: [], faciles: [] });
});

test("temps de jeu : aujourd'hui depuis minuit, 7 jours, total, session en cours comprise", () => {
  const maintenant = new Date(2026, 9, 27, 12, 0).getTime(); // 27/10/2026 à midi (heure du PC)
  const h = 3600 * 1000;
  const sessions = [
    { debut: new Date(2026, 9, 26, 23, 0).getTime(), fin: new Date(2026, 9, 27, 1, 0).getTime() }, // à cheval sur minuit
    { debut: maintenant - 10 * 24 * h, fin: maintenant - 10 * 24 * h + 2 * h }, // il y a 10 jours
    { debut: 5, fin: 1 }, // abîmée
  ];
  const t = S.tempsDeJeu(sessions, maintenant - 0.5 * h, maintenant);
  assert.strictEqual(t.aujourdhui, 1 * h + 0.5 * h);
  assert.strictEqual(t.septJours, 2 * h + 0.5 * h);
  assert.strictEqual(t.total, 4 * h + 0.5 * h);
  assert.deepStrictEqual(S.tempsDeJeu(null, null, maintenant), { aujourdhui: 0, septJours: 0, total: 0 });
});

// --- Mise à jour et détail d'une partie (31/10/2026) -----------------------------------------------------------

test("dernière grosse mise à jour : la plus récente déjà passée, dates abîmées ignorées", () => {
  const maintenant = Date.parse("2026-10-31T12:00:00Z");
  const brut = ["2026-05-22T21:51:02Z", "2026-09-29T20:25:11Z", "2026-12-01T00:00:00Z", "pas une date", 42, null];
  assert.strictEqual(S.dernierGrosPatch(brut, maintenant), Date.parse("2026-09-29T20:25:11Z"));
  assert.strictEqual(S.dernierGrosPatch([], maintenant), null);
  assert.strictEqual(S.dernierGrosPatch({ pas: "une liste" }, maintenant), null);
});

test("évolution : comparée seulement si assez de parties avant ET après, plus grands écarts d'abord", () => {
  const avant = [
    { hero_id: 1, wins: 500, matches: 1000 },
    { hero_id: 2, wins: 520, matches: 1000 },
    { hero_id: 3, wins: 500, matches: 1000 },
    { hero_id: 50, wins: 100, matches: 1000 }, // pas jouable
    { hero_id: "x", wins: 1, matches: 1000 },
  ];
  const apres = [
    { hero_id: 1, wins: 540, matches: 1000 }, // +4 points
    { hero_id: 2, wins: 490, matches: 1000 }, // -3 points
    { hero_id: 3, wins: 100, matches: 200 }, // trop peu après
    { hero_id: 50, wins: 900, matches: 1000 },
  ];
  const e = S.evolution(avant, apres, "hero_id", HEROS, { partiesMin: 500 });
  assert.deepStrictEqual(e.montent.map((c) => [c.nom, Math.round(c.ecart * 1000) / 10]), [["Infernus", 4]]);
  assert.deepStrictEqual(e.baissent.map((c) => [c.nom, Math.round(c.ecart * 1000) / 10]), [["Seven", -3]]);
  assert.deepStrictEqual(Object.keys(e.montent[0]).sort(), ["apres", "avant", "ecart", "id", "nom", "parties"]);
  assert.deepStrictEqual(S.evolution(null, undefined, "hero_id", HEROS), { montent: [], baissent: [] });
  const objets = new Map([[7, { id: 7, nom: "Extra Spirit" }]]);
  const items = S.evolution([{ item_id: 7, wins: 600, matches: 1200 }], [{ item_id: 7, wins: 700, matches: 1200 }], "item_id", objets, { partiesMin: S.PARTIES_MIN_EVOLUTION_OBJET });
  assert.deepStrictEqual(items.montent.map((c) => c.nom), ["Extra Spirit"]);
});

// Extrait au format réel de /v1/matches/{id}/metadata (31/10/2026), réduit à 3 joueurs.
const DETAIL_API = {
  match_info: {
    match_id: 125339571,
    start_time: 1793040291,
    duration_s: 1911,
    winning_team: 1,
    players: [
      {
        account_id: 123, team: 1, hero_id: 1, kills: 9, deaths: 6, assists: 12, net_worth: 34710, last_hits: 123,
        items: [
          { game_time_s: 10, item_id: 548943648, sold_time_s: 0 }, // un sort du héros
          { game_time_s: 91, item_id: 2, sold_time_s: 1018 }, // vendu
          { game_time_s: 400, item_id: 11, sold_time_s: 0 },
          { game_time_s: 200, item_id: 2, sold_time_s: 0 }, // racheté plus tôt : l'ordre d'achat compte
        ],
        stats: [{ player_damage: 10, player_healing: 1 }, { player_damage: 39059, player_healing: 2680 }],
        pings: [{ ping_type: 8 }],
      },
      { account_id: 456, team: 0, hero_id: 2, kills: 13, deaths: 9, assists: 7, net_worth: 40727, items: "abîmé", stats: null },
      { account_id: 789, team: 1, hero_id: 3, kills: 1, deaths: 2, assists: 3, net_worth: 40000, items: [], stats: [] },
      { account_id: 1, team: 5, hero_id: 1 }, // équipe inconnue
      null,
    ],
  },
};
const OBJETS_PARTIE = new Map([[11, { id: 11, nom: "Extended Magazine", emplacement: "arme" }], [2, { id: 2, nom: "Extra Spirit", emplacement: "esprit" }]]);

test("partie : l'essentiel extrait (objets gardés jusqu'à la fin, dans l'ordre d'achat), réponse abîmée -> null", () => {
  const p = S.extrairePartie(DETAIL_API);
  assert.deepStrictEqual([p.id, p.debut, p.dureeS, p.gagnante], [125339571, 1793040291000, 1911, 1]);
  assert.strictEqual(p.joueurs.length, 3);
  assert.deepStrictEqual(p.joueurs[0], {
    accountId: 123, heroId: 1, equipe: 1, eliminations: 9, morts: 6, assistances: 12, ames: 34710, derniersCoups: 123, degats: 39059, soins: 2680,
    objets: [548943648, 2, 11],
  });
  assert.deepStrictEqual([p.joueurs[1].objets, p.joueurs[1].degats], [[], null], "champs abîmés : vides, pas d'erreur");
  for (const abime of [null, {}, { match_info: { match_id: "x", players: [] } }, { match_info: { match_id: 1, players: [{ team: 0 }] } }]) {
    assert.strictEqual(S.extrairePartie(abime), null, JSON.stringify(abime));
  }
});

test("détail d'une partie : ton équipe d'abord, toi repéré, plus riche d'abord, seuls les objets de la boutique", () => {
  const d = S.detailPartie(S.extrairePartie(DETAIL_API), HEROS, OBJETS_PARTIE, 123);
  assert.strictEqual(d.victoire, true);
  assert.deepStrictEqual(d.equipes.map((e) => [e.titre, e.gagnante, e.joueurs.map((j) => j.nom)]), [
    ["Ton équipe", true, ["Vindicta", "Infernus"]],
    ["Adversaires", false, ["Seven"]],
  ]);
  const moi = d.equipes[0].joueurs[1];
  assert.strictEqual(moi.toi, true);
  assert.strictEqual(d.equipes[0].joueurs[0].toi, false);
  assert.deepStrictEqual(moi.objets, [{ nom: "Extra Spirit", emplacement: "esprit" }, { nom: "Extended Magazine", emplacement: "arme" }]);
  assert.strictEqual("accountId" in moi, false, "les numéros de compte des autres joueurs ne vont pas à la page");
  const pasDedans = S.detailPartie(S.extrairePartie(DETAIL_API), HEROS, OBJETS_PARTIE, 555);
  assert.deepStrictEqual([pasDedans.victoire, pasDedans.equipes.map((e) => e.titre)], [null, ["Équipe 1", "Équipe 2"]]);
  assert.strictEqual(pasDedans.equipes.flatMap((e) => e.joueurs).some((j) => j.toi), false);
  assert.strictEqual(S.detailPartie(null), null);
});

// --- En partie : partie en direct et conseils contre l'équipe adverse (31/10/2026) --------------------------------

test("partie en direct : ta partie trouvée dans /v1/matches/active, alliés et ennemis séparés ; sinon null", () => {
  const brut = [
    { match_id: 1, players: [{ account_id: 9, team: 0, hero_id: 1 }] },
    {
      match_id: 128475834, start_time: 1793458417,
      players: [
        { account_id: 123, team: 1, hero_id: 2 }, { account_id: 5, team: 1, hero_id: 3 }, { account_id: 6, team: 0, hero_id: 1 },
        { account_id: 7, team: 0, hero_id: 13 }, { account_id: 8, team: 4, hero_id: 6 }, null,
      ],
    },
  ];
  assert.deepStrictEqual(S.partieEnCours(brut, 123), { matchId: 128475834, debut: 1793458417000, heroId: 2, allies: [3], ennemis: [1, 13] });
  assert.strictEqual(S.partieEnCours(brut, 999), null);
  assert.strictEqual(S.partieEnCours([], 123), null);
  assert.strictEqual(S.partieEnCours({ pas: "une liste" }, 123), null);
});

test("profils des héros : esprit ou balles (type), tank (mot ou dégâts encaissés), soins et contrôles (mots du jeu)", () => {
  const herosBrut = [
    { id: 1, hero_type: "mystic", tags: ["Arsonist"] },
    { id: 4, hero_type: "mystic", tags: ["Lifesteal", "Self Damage"] },
    { id: 6, hero_type: "brawler", tags: ["Tank", "Brawler"] },
    { id: 13, hero_type: "assassin", tags: ["Assassin"] },
    { id: 18, hero_type: "brawler", tags: ["Initiator"] },
    { id: 20, tags: "abîmé" },
  ];
  const stats = [
    { hero_id: 1, matches: 1000, total_player_damage_taken: 33_000_000 },
    { hero_id: 13, matches: 1000, total_player_damage_taken: 30_000_000 },
    { hero_id: 4, matches: 1000, total_player_damage_taken: 34_000_000 },
    { hero_id: 18, matches: 1000, total_player_damage_taken: 50_000_000 }, // encaisse beaucoup : tank
    { hero_id: 20, matches: 10, total_player_damage_taken: 90_000_000 }, // trop peu de parties : ignoré
  ];
  const p = S.profilsHeros(herosBrut, stats);
  assert.deepStrictEqual(p.get(1), { esprit: true, balles: false, tank: false, soins: false, controles: false });
  assert.deepStrictEqual(p.get(4), { esprit: true, balles: false, tank: false, soins: true, controles: false });
  assert.strictEqual(p.get(6).tank, true, "mot « Tank »");
  assert.deepStrictEqual(p.get(13), { esprit: false, balles: true, tank: false, soins: false, controles: false });
  assert.deepStrictEqual(p.get(18), { esprit: false, balles: false, tank: true, soins: false, controles: true });
  assert.deepStrictEqual(p.get(20), { esprit: false, balles: false, tank: false, soins: false, controles: false });
  assert.strictEqual(S.profilsHeros(null, null).size, 0);
});

test("familles d'objets : reconnues à leurs effets (seuils), objets spéciaux et hors boutique écartés", () => {
  const effet = (value) => ({ value: String(value) });
  const familles = S.famillesObjets([
    { id: 1, type: "upgrade", cost: 1600, properties: { TechResist: effet(15) } }, // Spirit Shielding
    { id: 2, type: "upgrade", cost: 1600, properties: { TechResist: effet(6) } }, // petit bonus : non
    { id: 3, type: "upgrade", cost: 1600, properties: { HealAmpReceivePenaltyPercent: effet(-35), BulletResist: effet(18) } }, // deux familles
    { id: 4, type: "upgrade", cost: 3200, properties: { CurrentHealthDamage: effet(7.5) } }, // Tankbuster
    { id: 5, type: "upgrade", cost: 1600, properties: { MagicResistReduction: effet(0), StatusResistancePercent: effet(25) } },
    { id: 6, type: "upgrade", cost: 9999, properties: { HealAmpReceivePenaltyPercent: effet(-40) } }, // objet spécial
    { id: 7, type: "upgrade", cost: 1600, shopable: false, properties: { TechResist: effet(30) } },
    { id: 8, type: "ability", cost: 0, properties: { TechResist: effet(30) } },
    { id: 9, type: "upgrade", cost: 800, properties: { TechResist: "abîmé", BulletResist: { value: "x" } } },
    { id: 10, type: "upgrade", cost: 6400, properties: { TechResist: effet(17), TechArmorDamageReduction: effet(-8) } }, // Escalating Exposure : malus pour l'ennemi
    { id: 11, type: "upgrade", cost: 6400, properties: { ImmunityDuration: effet(20) } }, // Spirit Burn : durée d'un effet sur l'ennemi
  ]);
  assert.deepStrictEqual([...familles], [[1, ["esprit"]], [3, ["balles", "antisoin"]], [4, ["antitank"]], [5, ["controles"]]]);
});

test("conseils contre l'équipe : seuils par menace, objets les plus achetés par ton héros, raison avec les noms", () => {
  const heros = new Map([[1, { nom: "Infernus" }], [2, { nom: "Seven" }], [4, { nom: "Lady Geist" }], [6, { nom: "Abrams" }], [13, { nom: "Haze" }], [18, { nom: "Mo & Krill" }]]);
  const profils = new Map([
    [1, { esprit: true }], [2, { esprit: true }], [4, { esprit: true, soins: true }],
    [6, { tank: true, soins: true }], [13, { balles: true }], [18, { tank: true, controles: true }],
  ]);
  const objets = new Map([
    [10, { nom: "Spirit Shielding", emplacement: "vitalite", prix: 1600 }], [11, { nom: "Spirit Resilience", emplacement: "vitalite", prix: 3200 }],
    [12, { nom: "Ethereal Shift", emplacement: "esprit", prix: 6400 }], [13, { nom: "Witchmail", emplacement: "vitalite", prix: 6400 }],
    [20, { nom: "Healbane", emplacement: "vitalite", prix: 1600 }], [30, { nom: "Tankbuster", emplacement: "esprit", prix: 3200 }],
    [40, { nom: "Bullet Resilience", emplacement: "vitalite", prix: 3200 }],
  ]);
  const familles = new Map([[10, ["esprit"]], [11, ["esprit"]], [12, ["esprit"]], [13, ["esprit"]], [20, ["antisoin"]], [30, ["antitank"]], [40, ["balles"]]]);
  const statsObjets = [
    { item_id: 10, matches: 5000, avg_buy_time_s: 480 }, { item_id: 11, matches: 3000 }, { item_id: 12, matches: 1000 }, { item_id: 13, matches: 2000 },
    { item_id: 20, matches: 150 }, // trop peu acheté par ce héros : pas conseillé
    { item_id: 30, matches: 900 }, { item_id: 40, matches: 4000 },
  ];
  const r = S.conseilsContreEquipe({ ennemis: [1, 2, 4, 6, 13, 18, 1, "x"], profils, familles, objets, heros, statsObjets, partiesHeros: 10000 });
  assert.strictEqual(r.manque, 0);
  assert.deepStrictEqual(r.conseils.map((c) => [c.titre, c.objets.map((o) => o.nom)]), [
    ["Résistance à l'esprit", ["Spirit Shielding", "Spirit Resilience", "Witchmail"]],
    ["Contre les tanks", ["Tankbuster"]],
  ], "balles : 1 seul ennemi ; soins : 2, mais Healbane trop peu acheté ; contrôles : 1 seul");
  assert.strictEqual(r.conseils[0].raison, "3 ennemis à dégâts d'esprit : Infernus, Seven, Lady Geist");
  assert.deepStrictEqual(r.conseils[0].objets[0], { id: 10, nom: "Spirit Shielding", emplacement: "vitalite", prix: 1600, parties: 5000, achat: 0.5, minute: 8 });
  assert.deepStrictEqual(r.menaces.map((m) => [m.cle, m.heros.length]), [["esprit", 3], ["balles", 1], ["soins", 2], ["tank", 2], ["controles", 1]]);
  const peu = S.conseilsContreEquipe({ ennemis: [1, 2], profils, familles, objets, heros, statsObjets });
  assert.deepStrictEqual(peu, { menaces: [], conseils: [], manque: 1 });
  assert.strictEqual(S.conseilsContreEquipe({ ennemis: null }).manque, 3);
});
