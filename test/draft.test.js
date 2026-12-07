// Tests du conseiller de draft : picks verrouillés visibles, confort, classement, suivi de la sélection (sans Internet).
const test = require("node:test");
const assert = require("node:assert");
const D = require("../lol/draft.js");

const proche = (a, b) => Math.abs(a - b) < 1e-6; // 1e9 parties : atténuation quasi nulle, mais pas exactement

/** Session de sélection minimale : moi (cellule 2, milieu), 2 alliés, 2 adversaires. */
function session({ actions = [], role = "middle", bans = [] } = {}) {
  return {
    gameId: 1,
    localPlayerCellId: 2,
    myTeam: [
      { cellId: 0, assignedPosition: "top", championId: 0 },
      { cellId: 1, assignedPosition: "utility", championId: 0 },
      { cellId: 2, assignedPosition: role, championId: 0 },
    ],
    theirTeam: [{ cellId: 5, championId: 0 }, { cellId: 6, championId: 0 }],
    actions: [actions],
    bans: { myTeamBans: bans, theirTeamBans: [] },
    timer: { phase: "BAN_PICK" },
  };
}
const pick = (actorCellId, championId, completed = true) => ({ id: actorCellId + 100, actorCellId, championId, type: "pick", completed });

test("picks visibles : seulement les picks verrouillés, alliés avec leur poste, sans moi", () => {
  const s = session({
    actions: [pick(1, 89), pick(0, 24, false), pick(5, 238), pick(6, 157), pick(2, 103), { type: "ban", completed: true, championId: 7, actorCellId: 5 }],
  });
  assert.deepStrictEqual(D.picksVerrouilles(s), { allies: [{ id: 89, role: "utility" }], adversaires: [238, 157] });
  assert.deepStrictEqual(D.picksVerrouilles(null), { allies: [], adversaires: [] });
  assert.deepStrictEqual(D.picksVerrouilles({ actions: "?" }), { allies: [], adversaires: [] });
});

test("confort : borné à ± 2 points, lissé (une partie compte peu), parties ARAM ignorées", () => {
  const parties = [
    ...Array.from({ length: 30 }, () => ({ championId: 1, victoire: true, file: 420 })),
    { championId: 2, victoire: false, file: 420 },
    ...Array.from({ length: 30 }, () => ({ championId: 3, victoire: false, file: 420 })),
    ...Array.from({ length: 10 }, () => ({ championId: 4, victoire: true, file: 450 })), // ARAM
    { championId: "x", victoire: true },
  ];
  const c = D.confortParChampion(parties);
  assert.strictEqual(c.get(1), D.CONFORT_MAX);
  assert.strictEqual(c.get(3), -D.CONFORT_MAX);
  assert.ok(Math.abs(c.get(2)) < 0.005); // une seule défaite : presque rien
  assert.strictEqual(c.has(4), false);
  assert.strictEqual(D.confortParChampion(undefined).size, 0);
});

test("classement : base + matchups (vus de l'adversaire, donc inversés) + synergies, atténués selon les parties", () => {
  const base = new Map([
    [10, { tauxVictoire: 0.52, parties: 1e12 }], // 1e12 : taux de base gardé tel quel
    [20, { tauxVictoire: 0.51, parties: 1e12 }],
    [30, { tauxVictoire: 0.6, parties: 200 }], // trop peu de parties à ce poste : jamais proposé
  ]);
  const adversaires = [{ id: 238, table: new Map([[10, { delta: 0.03, parties: 1000 }], [20, { delta: -0.02, parties: 1e9 }]]) }];
  const allies = [{ id: 89, table: new Map([[20, { delta: 0.005, parties: 1e9 }]]) }];
  const p = D.conseillerDraft({ base, candidats: [10, 20, 30, 99], adversaires, allies });
  assert.deepStrictEqual(p.map((x) => x.id), [20, 10]);
  // 20 : 51 % + 2 (Zed perd contre lui) + 0,5 (synergie) ≈ 53,5 %
  assert.ok(Math.abs(p[0].score - 0.535) < 1e-6);
  assert.deepStrictEqual(p[0].raisons.map((r) => [r.type, r.id]), [["contre", 238], ["avec", 89]]);
  // 10 : 52 % − 3 × 1000 / 2000 = 50,5 %
  assert.ok(proche(p[1].score, 0.505));
  assert.ok(proche(p[1].raisons[0].effet, -0.015));
});

test("classement : un champion peu joué à ce poste est ramené vers 50 % (vrais chiffres du 04/10/2026)", () => {
  const base = new Map([
    [9, { tauxVictoire: 0.5407, parties: 1670 }], // Fiddlesticks milieu, surtout des spécialistes
    [103, { tauxVictoire: 0.5245, parties: 199182 }], // Ahri
  ]);
  const p = D.conseillerDraft({ base, candidats: [9, 103] });
  assert.deepStrictEqual(p.map((x) => x.id), [103, 9]);
  assert.ok(Math.abs(p[1].score - 0.5102) < 0.0005);
  assert.strictEqual(p[1].base, 0.5407); // le vrai taux reste affiché dans l'infobulle
});

test("classement : confort pris en compte, effets minuscules non affichés, 5 propositions au plus", () => {
  const base = new Map(Array.from({ length: 8 }, (_, i) => [i + 1, { tauxVictoire: 0.5 + i / 1000, parties: 5000 }]));
  const p = D.conseillerDraft({ base, candidats: [...base.keys()], confort: new Map([[1, 0.02]]) });
  assert.strictEqual(p.length, 5);
  assert.strictEqual(p[0].id, 1);
  assert.deepStrictEqual(p[0].raisons, [{ type: "confort", id: 1, effet: 0.02 }]);
  const tiny = D.conseillerDraft({ base, candidats: [8], adversaires: [{ id: 5, table: new Map([[8, { delta: 0.0005, parties: 1e6 }]]) }] });
  assert.deepStrictEqual(tiny[0].raisons, []);
  assert.deepStrictEqual(D.conseillerDraft({ base: null, candidats: [1] }), []);
});

// --- Suivi de la sélection (faux lecteur Lolalytics) ----------------------------------------------

function fauxConseiller({ actif = true, echecs = new Set(), jouables = new Set([10, 20]) } = {}) {
  const envois = [];
  const demandes = [];
  const lecteur = {
    tierlist: async (role) => {
      demandes.push(["tierlist", role]);
      if (echecs.has("tierlist")) throw new Error("Lolalytics ne répond pas (pas d'Internet ?).");
      return { patch: "16.19", lignes: new Map([[10, { tauxVictoire: 0.52, parties: 1e12 }], [20, { tauxVictoire: 0.51, parties: 1e12 }], [238, { tauxVictoire: 0.5, parties: 1e12 }]]) };
    },
    matchups: async ({ alias, role }) => {
      demandes.push(["matchups", alias, role]);
      if (echecs.has(alias)) throw new Error("page changée");
      return new Map([[20, { delta: -0.05, parties: 1e9 }]]);
    },
    synergies: async ({ alias, roleAllie, role, patch }) => {
      demandes.push(["synergies", alias, roleAllie, role, patch]);
      return new Map();
    },
  };
  const conseiller = D.creerConseillerDraft({
    actif: () => actif,
    lecteur,
    alias: async () => new Map([[238, "Zed"], [89, "Leona"], [157, "Yasuo"]]),
    jouables: async () => jouables,
    envoyer: (e) => envois.push(e),
  });
  return { conseiller, envois, demandes };
}

test("suivi : calcul à chaque nouveau pick verrouillé, pas de recalcul si rien ne change, effacé à la fin", async () => {
  const { conseiller, envois, demandes } = fauxConseiller();
  await conseiller.surSession(session());
  assert.deepStrictEqual(envois.map((e) => e.etat), ["calcul", "pret"]);
  assert.deepStrictEqual(envois[1].propositions.map((p) => p.id), [10, 20]); // 238 : pas jouable
  await conseiller.surSession(session()); // même draft : rien
  assert.strictEqual(envois.length, 2);
  await conseiller.surSession(session({ actions: [pick(5, 238), pick(1, 89)] }));
  assert.deepStrictEqual(envois.at(-1).propositions.map((p) => p.id), [20, 10]); // Zed verrouillé : 20 passe devant
  assert.ok(proche(envois.at(-1).propositions[0].score, 0.56)); // 51 % + 5 points contre Zed
  assert.deepStrictEqual(demandes.filter((d) => d[0] !== "tierlist"), [["matchups", "Zed", "middle"], ["synergies", "Leona", "utility", "middle", "16.19"]]);
  conseiller.surSession(null);
  assert.strictEqual(envois.at(-1), null);
});

test("suivi : champion banni ou pris jamais proposé ; adversaire sans données signalé ; erreur claire", async () => {
  const a = fauxConseiller({ echecs: new Set(["Yasuo"]) });
  await a.conseiller.surSession(session({ actions: [pick(6, 157)], bans: [10] }));
  const pret = a.envois.at(-1);
  assert.deepStrictEqual(pret.propositions.map((p) => p.id), [20]);
  assert.deepStrictEqual(pret.manquants, [157]);

  const b = fauxConseiller({ echecs: new Set(["tierlist"]) });
  await b.conseiller.surSession(session());
  assert.strictEqual(b.envois.at(-1).etat, "erreur");
  assert.match(b.envois.at(-1).message, /Internet/);
});

test("suivi : désactivé -> rien ; mode sans poste -> message ; jamais d'appel à Lolalytics sans poste", async () => {
  const off = fauxConseiller({ actif: false });
  await off.conseiller.surSession(session());
  assert.deepStrictEqual(off.envois, []);
  const aram = fauxConseiller();
  await aram.conseiller.surSession(session({ role: "" }));
  assert.strictEqual(aram.envois.at(-1).etat, "indisponible");
  assert.deepStrictEqual(aram.demandes, []);
});

test("suivi : un ancien calcul plus lent n'écrase pas le nouveau", async () => {
  const { conseiller, envois } = fauxConseiller();
  const lent = conseiller.surSession(session());
  const rapide = conseiller.surSession(session({ bans: [20] }));
  await Promise.all([lent, rapide]);
  const prets = envois.filter((e) => e && e.etat === "pret");
  assert.strictEqual(prets.length, 1);
  assert.deepStrictEqual(prets[0].propositions.map((p) => p.id), [10]);
});

// --- Blindabilité : deuxième temps du calcul (risque d'être contré par les adversaires à venir) -------------

const ROLES_CLIENT = ["top", "jungle", "middle", "bottom", "utility"];
/** Matchups d'un candidat : écart ± ecart sur les 5 rôles adverses (parties énormes : pas de bruit). */
const tablesEcart = (ecart) =>
  new Map(ROLES_CLIENT.map((r) => [r, [1, -1, 1, -1, 1, -1].map((s) => ({ delta: s * ecart, victoire: 0.5, parties: 1e12, poids: 1 }))]));

function conseillerBlind({ echecs = new Set(), ecarts = {}, retard = 0, adversairesConnus = {}, tablesPour = () => null } = {}) {
  const envois = [];
  const lectures = [];
  let enCours = 0;
  let pic = 0;
  const base = new Map(Array.from({ length: 15 }, (_, i) => [i + 1, { tauxVictoire: 0.53 - i * 0.001, parties: 1e12 }]));
  const lecteur = {
    tierlist: async () => ({ patch: "16.23", lignes: base }),
    matchups: async () => new Map(),
    synergies: async () => new Map(),
    roleHabituel: async ({ alias }) => adversairesConnus[alias] || null,
    matchupsCandidat: async ({ alias, role }) => {
      lectures.push([alias, role]);
      enCours += 1;
      pic = Math.max(pic, enCours);
      await new Promise((r) => setTimeout(r, retard));
      enCours -= 1;
      if (echecs.has(alias) || echecs.has("tout")) throw new Error("page changée");
      return tablesPour(alias) || tablesEcart(ecarts[alias] ?? 0.005);
    },
  };
  const noms = new Map([...Array.from({ length: 15 }, (_, i) => [i + 1, `C${i + 1}`]), [238, "Zed"], [157, "Yasuo"], [64, "LeeSin"]]);
  const conseiller = D.creerConseillerDraft({
    actif: () => true,
    lecteur,
    alias: async () => noms,
    jouables: async () => null,
    envoyer: (e) => envois.push(e),
  });
  return { conseiller, envois, lectures, pic: () => pic };
}

test("blind : deux temps (propositions tout de suite, puis risque) ; champion exposé descendu, sûr remonté", async () => {
  const b = conseillerBlind({ ecarts: { C1: 0.04 } }); // C1 : meilleur taux, mais très exposé
  await b.conseiller.surSession(session());
  assert.deepStrictEqual(b.envois.map((e) => e.etat), ["calcul", "pret", "pret"]);
  assert.strictEqual(b.envois[1].blind, "calcul");
  assert.strictEqual(b.envois[1].propositions[0].id, 1);
  const fin = b.envois[2];
  assert.strictEqual(fin.blind, "pret");
  assert.ok(!fin.propositions.slice(0, 3).some((p) => p.id === 1), "C1 doit descendre");
  const raisonC1 = D.conseillerDraft({ base: new Map([[1, { tauxVictoire: 0.53, parties: 1e12 }]]), candidats: [1], blind: new Map([[1, { effet: -0.02, risque: 0.6 }]]) })[0].raisons[0];
  assert.deepStrictEqual(raisonC1, { type: "blind", id: 1, effet: -0.02, risque: 0.6 });
  for (const p of fin.propositions) {
    assert.ok(Number.isFinite(p.score));
    const r = p.raisons.find((x) => x.type === "blind");
    if (r) assert.ok(r.risque >= 0 && r.risque <= 1);
  }
  assert.ok(b.lectures.every(([, role]) => role === "middle"));
});

test("blind : 10 pages au plus par draft, 3 à la fois", async () => {
  const b = conseillerBlind({ retard: 3 });
  await b.conseiller.surSession(session());
  assert.ok(b.lectures.length <= 10 && b.lectures.length >= 5, `${b.lectures.length} pages`);
  assert.ok(b.pic() <= 3, `pic ${b.pic()}`);
});

test("blind : pages en échec -> premier classement gardé, scores finis, rien de « manquant » en plus", async () => {
  const b = conseillerBlind({ echecs: new Set(["tout"]) });
  await b.conseiller.surSession(session());
  const [premier, fin] = b.envois.filter((e) => e && e.etat === "pret");
  assert.strictEqual(fin.blind, "indisponible");
  assert.deepStrictEqual(fin.propositions.map((p) => p.id), premier.propositions.map((p) => p.id));
  assert.ok(fin.propositions.every((p) => Number.isFinite(p.score)));
  assert.deepStrictEqual(fin.manquants, []);

  const une = conseillerBlind({ echecs: new Set(["C1"]), ecarts: { C2: 0.04 } });
  await une.conseiller.surSession(session());
  assert.strictEqual(une.envois.at(-1).blind, "pret");
  assert.ok(!une.envois.at(-1).propositions.find((p) => p.id === 1).raisons.some((r) => r.type === "blind"));
});

test("blind : 5 adversaires verrouillés -> pas de deuxième temps ni de page lue", async () => {
  const s = session({ actions: [pick(5, 238), pick(6, 157)] });
  s.theirTeam = [5, 6, 7, 8, 9].map((cellId) => ({ cellId, championId: 0 }));
  s.actions = [[pick(5, 238), pick(6, 157), pick(7, 64), pick(8, 103), pick(9, 99)]];
  const b = conseillerBlind();
  await b.conseiller.surSession(s);
  assert.deepStrictEqual(b.envois.map((e) => e.etat), ["calcul", "pret"]);
  assert.strictEqual(b.envois[1].blind, null);
  assert.deepStrictEqual(b.lectures, []);
});

test("blind : le rôle déjà pris par un adversaire ne compte plus (son matchup le remplace)", async () => {
  // C1 n'est exposé que face aux milieux adverses. Zed (milieu) est verrouillé : C1 ne doit plus perdre de points.
  const tables = new Map(ROLES_CLIENT.map((r) => [r, tablesEcart(r === "middle" ? 0.04 : 0.005).get(r)]));
  const tablesPour = (alias) => (alias === "C1" ? tables : null);
  const effetC1 = (envoi) => (envoi.propositions.find((p) => p.id === 1)?.raisons.find((r) => r.type === "blind") || { effet: 0 }).effet;
  // Zed reconnu au milieu : le milieu adverse est pris, C1 n'est plus exposé à rien -> pas de malus.
  const connu = conseillerBlind({ adversairesConnus: { Zed: "middle" }, tablesPour });
  await connu.conseiller.surSession(session({ actions: [pick(5, 238)] }));
  assert.strictEqual(connu.envois.at(-1).blind, "pret");
  assert.ok(Math.abs(effetC1(connu.envois.at(-1))) < 1e-9);
  assert.strictEqual(connu.envois.at(-1).propositions[0].id, 1);
  // Rôle de Zed inconnu : les 5 rôles restent à venir (prudence) -> C1 perd des points.
  const inconnu = conseillerBlind({ tablesPour });
  await inconnu.conseiller.surSession(session({ actions: [pick(5, 238)] }));
  assert.ok(effetC1(inconnu.envois.at(-1)) < -0.005 || !inconnu.envois.at(-1).propositions.some((p) => p.id === 1));
});

test("blind : drafts qui changent vite -> 3 lectures à la fois au plus, pages des anciennes drafts non lues", async () => {
  const b = conseillerBlind({ retard: 20 });
  const calculs = [b.conseiller.surSession(session())];
  await new Promise((r) => setTimeout(r, 2));
  calculs.push(b.conseiller.surSession(session({ bans: [1] })));
  await new Promise((r) => setTimeout(r, 2));
  calculs.push(b.conseiller.surSession(session({ bans: [1, 2] })));
  await Promise.all(calculs);
  assert.ok(b.pic() <= 3, `pic ${b.pic()}`);
  assert.ok(b.lectures.length <= 10 + 3 * 2, `${b.lectures.length} pages`); // dernière draft + celles déjà lancées
  assert.strictEqual(b.envois.at(-1).blind, "pret");
});

test("blind : une nouvelle draft pendant le deuxième temps -> l'ancien résultat n'est jamais envoyé", async () => {
  const b = conseillerBlind({ retard: 20 });
  const ancien = b.conseiller.surSession(session());
  await new Promise((r) => setTimeout(r, 5)); // le premier temps est envoyé, les pages sont en cours de lecture
  const nouveau = b.conseiller.surSession(session({ bans: [1] }));
  await Promise.all([ancien, nouveau]);
  const prets = b.envois.filter((e) => e && e.etat === "pret");
  assert.ok(prets.slice(1).every((e) => !e.propositions.some((p) => p.id === 1)), "rien de l'ancienne draft après la nouvelle");
  assert.strictEqual(prets.at(-1).blind, "pret");
});

// --- Ordre de pick entre alliés : suivi séparé, même file que le conseiller ------------------------------------

function sessionOrdre({ intentions = { 1: 157, 3: 103 }, verrouilles = [] } = {}) {
  const postes = { 0: "top", 1: "top", 2: "middle", 3: "middle" };
  return {
    gameId: 7,
    localPlayerCellId: 0,
    myTeam: [0, 1, 2, 3].map((cellId) => ({ cellId, assignedPosition: postes[cellId], championId: 0, championPickIntent: intentions[cellId] || 0 })),
    theirTeam: [5, 6, 7, 8, 9].map((cellId) => ({ cellId, championId: 0 })),
    actions: [[pick(1, 0, false)], [pick(3, 0, false)], ...verrouilles.map(([cell, id]) => [pick(cell, id)])],
    bans: { myTeamBans: [], theirTeamBans: [] },
  };
}

function suiviOrdre({ ecarts = { Yasuo: 0.04, Ahri: 0.005 }, retard = 0, actif = true, file } = {}) {
  const envois = [];
  const lectures = [];
  const lecteur = {
    roleHabituel: async () => null,
    matchupsCandidat: async ({ alias, role }) => {
      lectures.push([alias, role]);
      await new Promise((r) => setTimeout(r, retard));
      if (!(alias in ecarts)) throw new Error("page changée");
      return tablesEcart(ecarts[alias]);
    },
  };
  const suivi = D.creerConseilOrdre({
    actif: () => actif,
    lecteur,
    alias: async () => new Map([[157, "Yasuo"], [103, "Ahri"], [238, "Zed"], [99, "Lux"]]),
    envoyer: (e) => envois.push(e),
    ...(file ? { file } : {}),
  });
  return { suivi, envois, lectures };
}

test("ordre de pick : Yasuo (exposé) pick avant Ahri (sûre) -> échange proposé, une page par survol, sur son poste", async () => {
  const o = suiviOrdre();
  await o.suivi.surSession(sessionOrdre());
  const fin = o.envois.at(-1);
  assert.strictEqual(fin.echange.avant.championId, 103);
  assert.strictEqual(fin.echange.apres.championId, 157);
  assert.ok(fin.echange.ecart >= 0.1);
  assert.deepStrictEqual(o.lectures.sort(), [["Ahri", "middle"], ["Yasuo", "top"]]);
  await o.suivi.surSession(sessionOrdre()); // rien n'a changé : rien de relu, rien de renvoyé
  assert.strictEqual(o.envois.length, 1);
  assert.strictEqual(o.lectures.length, 2);
});

test("ordre de pick : moins de 2 survols, 5 adversaires verrouillés, case décochée -> rien à conseiller, aucune page", async () => {
  const un = suiviOrdre();
  await un.suivi.surSession(sessionOrdre({ intentions: { 1: 157 } }));
  assert.deepStrictEqual(un.envois, [null]);
  const tous = suiviOrdre();
  await tous.suivi.surSession(sessionOrdre({ verrouilles: [[5, 238], [6, 99], [7, 64], [8, 1], [9, 2]] }));
  assert.deepStrictEqual(tous.envois, [null]);
  const off = suiviOrdre({ actif: false });
  await off.suivi.surSession(sessionOrdre());
  assert.deepStrictEqual(off.envois, []);
  assert.deepStrictEqual([...un.lectures, ...tous.lectures, ...off.lectures], []);
});

test("ordre de pick : page en échec -> champion exclu, pas d'erreur ; un survol qui change relance seulement l'ordre", async () => {
  const o = suiviOrdre({ ecarts: { Ahri: 0.005 } }); // la page de Yasuo échoue
  await o.suivi.surSession(sessionOrdre());
  assert.strictEqual(o.envois.at(-1), null); // un seul champion comparable
  await o.suivi.surSession(sessionOrdre({ intentions: { 1: 99, 3: 103 } }));
  assert.ok(o.lectures.some(([alias]) => alias === "Lux"));
});

test("ordre de pick : file partagée avec le conseiller (3 lectures à la fois en tout), aucun résultat périmé", async () => {
  const file = require("../lol/blindabilite.js").creerFile(3);
  const o = { envois: [] };
  let enCours = 0;
  let pic = 0;
  const compter = (fn) => async (...a) => {
    enCours += 1;
    pic = Math.max(pic, enCours);
    try {
      return await fn(...a);
    } finally {
      enCours -= 1;
    }
  };
  const conseiller = D.creerConseillerDraft({
    actif: () => true,
    lecteur: { tierlist: async () => ({ patch: "16.23", lignes: new Map(Array.from({ length: 12 }, (_, i) => [i + 1, { tauxVictoire: 0.53 - i * 0.001, parties: 1e12 }])) }), matchups: async () => new Map(), synergies: async () => new Map(), matchupsCandidat: compter(async () => { await new Promise((r) => setTimeout(r, 15)); return tablesEcart(0.01); }) },
    alias: async () => new Map(Array.from({ length: 12 }, (_, i) => [i + 1, `C${i + 1}`])),
    jouables: async () => null,
    envoyer: () => {},
    file,
  });
  const ordreLecteur = { roleHabituel: async () => null, matchupsCandidat: compter(async ({ alias }) => { await new Promise((r) => setTimeout(r, 15)); return tablesEcart(alias === "Yasuo" ? 0.04 : 0.005); }) };
  const ordre = D.creerConseilOrdre({ actif: () => true, lecteur: ordreLecteur, alias: async () => new Map([[157, "Yasuo"], [103, "Ahri"], [99, "Lux"]]), envoyer: (e) => o.envois.push(e), file });
  const premier = ordre.surSession(sessionOrdre());
  await Promise.all([conseiller.surSession(session()), premier, ordre.surSession(sessionOrdre({ intentions: { 1: 99, 3: 103 } }))]);
  assert.ok(pic <= 3, `pic ${pic}`);
  assert.ok(o.envois.every((e) => !e || !e.survols.some((s) => s.championId === 157)), "rien de l'ancien survol (Yasuo) après le changement");
});

test("ordre de pick : 5 survols (toi compris) -> une page par survol, 5 au plus, chacune sur son poste", async () => {
  const postes = ["top", "jungle", "middle", "bottom", "utility"];
  const ids = [157, 103, 238, 99, 64];
  const noms = ["Yasuo", "Ahri", "Zed", "Lux", "LeeSin"];
  const lectures = [];
  const suivi = D.creerConseilOrdre({
    actif: () => true,
    lecteur: { roleHabituel: async () => null, matchupsCandidat: async ({ alias, role }) => { lectures.push([alias, role]); return tablesEcart(alias === "Yasuo" ? 0.04 : 0.005); } },
    alias: async () => new Map(ids.map((id, i) => [id, noms[i]])),
    envoyer: () => {},
  });
  await suivi.surSession({
    gameId: 8,
    localPlayerCellId: 0,
    myTeam: postes.map((assignedPosition, cellId) => ({ cellId, assignedPosition, championId: 0, championPickIntent: ids[cellId] })),
    theirTeam: [5, 6, 7, 8, 9].map((cellId) => ({ cellId, championId: 0 })),
    actions: [0, 1, 2, 3, 4].map((cell) => [pick(cell, 0, false)]),
    bans: { myTeamBans: [], theirTeamBans: [] },
  });
  assert.deepStrictEqual(lectures.sort(), noms.map((n, i) => [n, postes[i]]).sort());
});
