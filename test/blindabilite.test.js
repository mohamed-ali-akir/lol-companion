// Tests de la blindabilité (risque d'être contré, conseiller de draft) : fonctions pures, sans Internet.
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const B = require("../lol/blindabilite.js");
const { lignesMatchups } = require("../sites/lolalytics.js");

// Vraies données de Lolalytics (07/12/2026, patch 16.23) : Ahri et Yasuo au milieu, leurs matchups par rôle adverse.
const VRAIES = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "blind-ahri-yasuo.json"), "utf8"));
const VOIES = { top: "top", jungle: "jungle", middle: "middle", bottom: "bottom", utility: "support" };
const tables = (champion) => new Map(Object.entries(VOIES).map(([role, voie]) => [role, lignesMatchups(VRAIES[champion].enemy[voie])]));

const ligne = (delta, { victoire = 0.5, parties = 1e9, poids = 1 } = {}) => ({ delta, victoire, parties, poids });
const proche = (a, b, tolerance = 1e-6) => Math.abs(a - b) < tolerance;

test("loi normale : valeurs connues (0, ± 1,96, infinis)", () => {
  assert.ok(proche(B.repartitionNormale(0), 0.5));
  assert.ok(proche(B.repartitionNormale(1.959964), 0.975, 1e-6));
  assert.ok(proche(B.repartitionNormale(-1.959964), 0.025, 1e-6));
  assert.strictEqual(B.repartitionNormale(Infinity), 1);
  assert.strictEqual(B.repartitionNormale(-Infinity), 0);
  assert.strictEqual(B.repartitionNormale(NaN), 0);
});

test("E[max de 3 lois normales] = 3 / (2 √π) ≈ 0,846", () => {
  assert.ok(proche(B.ESPERANCE_MAX_3, 0.8462843753));
});

test("écart vrai : vraies données, Ahri bien plus sûre que Yasuo (chiffres vérifiés à la main)", () => {
  const ahri = B.ecartVrai(tables("ahri").get("middle"));
  const yasuo = B.ecartVrai(tables("yasuo").get("middle"));
  assert.ok(proche(ahri.ecart, 0.0135, 0.0005), `Ahri : ${ahri.ecart}`);
  assert.ok(proche(yasuo.ecart, 0.0253, 0.0005), `Yasuo : ${yasuo.ecart}`);
  assert.ok(proche(B.risqueRole(ahri), 0.08, 0.005));
  assert.ok(proche(B.risqueRole(yasuo), 0.208, 0.005));
});

test("écart vrai : pondéré par la popularité, bruit retiré, jamais négatif", () => {
  // Sans bruit (parties énormes) : deltas ± 0,02 à poids égal -> écart 0,02.
  const net = B.ecartVrai([0.02, -0.02, 0.02, -0.02, 0.02, -0.02].map((d) => ligne(d)));
  assert.ok(proche(net.ecart, 0.02) && proche(net.moyenne, 0));
  // Un adversaire jamais choisi (poids 0) ne compte pas.
  const pondere = B.ecartVrai([...[0, 0, 0, 0, 0].map((d) => ligne(d)), ligne(0.3, { poids: 0 })]);
  assert.strictEqual(pondere.ecart, 0);
  // Tout est du hasard : 100 parties à 50 % -> bruit de 5 points, plus grand que l'écart observé -> 0.
  const bruit = B.ecartVrai([0.01, -0.01, 0.01, -0.01, 0.01].map((d) => ligne(d, { parties: 100 })));
  assert.strictEqual(bruit.ecart, 0);
  // Tous les poids nuls : poids égaux.
  assert.ok(proche(B.ecartVrai([0.02, -0.02, 0.02, -0.02, 0.02, -0.02].map((d) => ligne(d, { poids: 0 }))).ecart, 0.02));
});

test("écart vrai : données abîmées ignorées, moins de 5 lignes -> inconnu", () => {
  const abimees = [ligne(NaN), ligne(0.9), ligne(0.01, { parties: 0 }), ligne(0.01, { victoire: 2 }), ligne(0.01, { poids: -1 }), null, "x"];
  assert.strictEqual(B.ecartVrai(abimees), null);
  assert.strictEqual(B.ecartVrai([]), null);
  assert.strictEqual(B.ecartVrai(undefined), null);
  const r = B.ecartVrai([...abimees, ...[0.01, -0.01, 0.01, -0.01, 0.01].map((d) => ligne(d))]);
  assert.strictEqual(r.lignes, 5);
  assert.ok(Number.isFinite(r.ecart));
});

test("risque d'un rôle : queue sous −2 points ; écart nul -> 0 ou 1 selon la moyenne", () => {
  assert.ok(proche(B.risqueRole({ moyenne: 0, ecart: 0.02 }), B.repartitionNormale(-1)));
  assert.strictEqual(B.risqueRole({ moyenne: 0, ecart: 0 }), 0);
  assert.strictEqual(B.risqueRole({ moyenne: -0.03, ecart: 0 }), 1);
  assert.strictEqual(B.risqueRole({ moyenne: NaN, ecart: 0.01 }), 0);
});

test("rôles restants : les 5 moins ceux des adversaires verrouillés ; inconnus ignorés ; 5 adversaires -> aucun", () => {
  assert.deepStrictEqual(B.rolesRestants([]), B.ROLES);
  assert.deepStrictEqual(B.rolesRestants(["middle", null, "jungle"]), ["top", "bottom", "utility"]);
  assert.deepStrictEqual(B.rolesRestants(["toString", "__proto__"]), B.ROLES);
  assert.deepStrictEqual(B.rolesRestants(["top", "top", null, null, null]), []);
  assert.deepStrictEqual(B.rolesRestants(undefined), B.ROLES);
});

test("profil : vraies données, Yasuo plus exposé qu'Ahri ; un seul rôle ; aucun rôle -> effet nul", () => {
  const ahri = B.profilBlind(tables("ahri"), B.ROLES);
  const yasuo = B.profilBlind(tables("yasuo"), B.ROLES);
  assert.ok(yasuo.risque > ahri.risque && yasuo.malus > ahri.malus);
  assert.strictEqual(ahri.roles, 5);
  // Seulement l'adversaire du milieu à venir : malus = 0,5 × 0,846 × σ du milieu.
  const milieu = B.profilBlind(tables("ahri"), ["middle"]);
  assert.ok(proche(milieu.malus, B.PART_CONTREPICK * B.ESPERANCE_MAX_3 * B.ecartVrai(tables("ahri").get("middle")).ecart));
  assert.ok(proche(milieu.risque, B.risqueRole(B.ecartVrai(tables("ahri").get("middle")))));
  assert.deepStrictEqual(B.profilBlind(tables("ahri"), []), { risque: 0, malus: 0, roles: 0 });
});

test("profil : rôle illisible remplacé par la moyenne des rôles lus ; rien de lisible -> null", () => {
  const cinq = [0.02, -0.02, 0.02, -0.02, 0.02, -0.02].map((d) => ligne(d));
  const complet = B.profilBlind(new Map([["top", cinq], ["jungle", cinq]]), ["top", "jungle"]);
  const troue = B.profilBlind(new Map([["top", cinq], ["jungle", [ligne(NaN)]]]), ["top", "jungle"]);
  assert.ok(proche(complet.malus, troue.malus));
  assert.strictEqual(troue.roles, 1);
  assert.strictEqual(B.profilBlind(new Map(), ["top"]), null);
  assert.strictEqual(B.profilBlind(null, ["top"]), null);
});

test("effets : centrés sur la médiane, bornés à ± 3 points, jamais NaN", () => {
  const e = B.effetsBlind(new Map([[1, { malus: 0.01, risque: 0.1 }], [2, { malus: 0.03, risque: 0.5 }], [3, { malus: NaN, risque: 0 }], [4, null]]));
  assert.deepStrictEqual([...e.keys()], [1, 2]);
  assert.ok(proche(e.get(1).effet, 0.01) && proche(e.get(2).effet, -0.01));
  assert.strictEqual(e.get(2).risque, 0.5);
  const borne = B.effetsBlind(new Map([[1, { malus: 0, risque: 0 }], [2, { malus: 0.2, risque: 1 }]]));
  assert.strictEqual(borne.get(1).effet, B.EFFET_MAX);
  assert.strictEqual(borne.get(2).effet, -B.EFFET_MAX);
  assert.strictEqual(B.effetsBlind(new Map()).size, 0);
  assert.strictEqual(B.effetsBlind(undefined).size, 0);
  assert.strictEqual(B.effetsBlind(new Map([[7, { malus: 0.02, risque: 0.3 }]])).get(7).effet, 0); // seul : rien à comparer
  // Un seul champion très exposé ne fait pas monter les autres (médiane, pas moyenne).
  const yasuo = B.effetsBlind(new Map([[1, { malus: 0.01, risque: 0 }], [2, { malus: 0.01, risque: 0 }], [3, { malus: 0.01, risque: 0 }], [4, { malus: 0.04, risque: 0.6 }]]));
  assert.strictEqual(yasuo.get(1).effet, 0);
  assert.ok(yasuo.get(4).effet < 0);
});

test("candidats à lire : ceux qui peuvent encore entrer dans le top 5, 10 au plus", () => {
  const props = Array.from({ length: 30 }, (_, i) => ({ id: i, score: 0.55 - i * 0.005 }));
  const ids = B.candidatsALire(props);
  // 5e : 0,53 ; seuil 0,53 − 0,06 = 0,47 -> les 17 premiers, limités à 10.
  assert.deepStrictEqual(ids, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const ecartes = [{ id: 1, score: 0.6 }, { id: 2, score: 0.59 }, { id: 3, score: 0.58 }, { id: 4, score: 0.57 }, { id: 5, score: 0.56 }, { id: 6, score: 0.49 }];
  assert.deepStrictEqual(B.candidatsALire(ecartes), [1, 2, 3, 4, 5]); // 0,49 < 0,56 − 0,06
  assert.deepStrictEqual(B.candidatsALire([{ id: 9, score: 0.5 }, { id: 8, score: NaN }]), [9]);
  assert.deepStrictEqual(B.candidatsALire([]), []);
});

test("file : partagée, jamais plus de 3 tâches en même temps, résultats et erreurs rendus à chacune", async () => {
  const file = B.creerFile(3);
  let enCours = 0;
  let pic = 0;
  const tache = (i) => async () => {
    enCours += 1;
    pic = Math.max(pic, enCours);
    await new Promise((r) => setTimeout(r, 3));
    enCours -= 1;
    if (i === 2) throw new Error("page changée");
    return i;
  };
  const r = await Promise.allSettled(Array.from({ length: 9 }, (_, i) => file.executer(tache(i))));
  assert.strictEqual(pic, 3);
  assert.strictEqual(r[2].status, "rejected");
  assert.deepStrictEqual(r.filter((x) => x.status === "fulfilled").map((x) => x.value), [0, 1, 3, 4, 5, 6, 7, 8]);
});

test("profil : rôle illisible -> risque extrapolé comme le malus", () => {
  const cinq = [0.02, -0.02, 0.02, -0.02, 0.02, -0.02].map((d) => ligne(d));
  const complet = B.profilBlind(new Map([["top", cinq], ["jungle", cinq]]), ["top", "jungle"]);
  const troue = B.profilBlind(new Map([["top", cinq]]), ["top", "jungle"]);
  assert.ok(proche(complet.risque, troue.risque));
});
