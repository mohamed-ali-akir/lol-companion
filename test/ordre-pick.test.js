// Tests de l'ordre de pick entre alliés : survols lus dans la session, conseil d'échange (fonctions pures).
const test = require("node:test");
const assert = require("node:assert");
const O = require("../lol/ordre-pick.js");

/** Session : toi (cellule 2, milieu) et 3 alliés ; picks dans l'ordre des actions. */
function session({ actions = [], intentions = {}, bans = [] } = {}) {
  const postes = { 0: "top", 1: "jungle", 2: "middle", 3: "bottom" };
  return {
    gameId: 1,
    localPlayerCellId: 2,
    myTeam: [0, 1, 2, 3].map((cellId) => ({ cellId, assignedPosition: postes[cellId], championId: 0, championPickIntent: intentions[cellId] || 0, summonerId: 999, gameName: "Pseudo" })),
    theirTeam: [{ cellId: 5, championId: 0 }],
    actions,
    bans: { myTeamBans: bans, theirTeamBans: [] },
  };
}
const pick = (actorCellId, championId = 0, completed = false) => ({ id: actorCellId + 100, actorCellId, championId, type: "pick", completed });

test("survols : ordre de pick restant, toi compris, intention ou pick en cours ; jamais de pseudo", () => {
  const s = session({
    actions: [[pick(0, 86, true)], [pick(5, 238, true)], [pick(3, 0), pick(1, 64)], [pick(2)]],
    intentions: { 3: 222, 2: 103 },
  });
  const survols = O.survolsAllies(s);
  assert.deepStrictEqual(survols, [
    { cellId: 3, role: "bottom", championId: 222, rang: 0, moi: false },
    { cellId: 1, role: "jungle", championId: 64, rang: 1, moi: false },
    { cellId: 2, role: "middle", championId: 103, rang: 2, moi: true },
  ]);
  assert.doesNotMatch(JSON.stringify(survols), /Pseudo|999/);
});

test("survols : champion banni ou déjà pris ignoré (le rang compte quand même), poste inconnu ignoré, données abîmées", () => {
  const s = session({ actions: [[pick(0, 86, true)], [pick(3), pick(1), pick(2)]], intentions: { 3: 86, 1: 7, 2: 103 }, bans: [7] });
  assert.deepStrictEqual(O.survolsAllies(s), [{ cellId: 2, role: "middle", championId: 103, rang: 2, moi: true }]);
  const sansPoste = session({ actions: [[pick(1)]], intentions: { 1: 64 } });
  sansPoste.myTeam[1].assignedPosition = "";
  assert.deepStrictEqual(O.survolsAllies(sansPoste), []);
  assert.deepStrictEqual(O.survolsAllies(null), []);
  assert.deepStrictEqual(O.survolsAllies({ myTeam: "x", actions: [] }), []);
  assert.deepStrictEqual(O.survolsAllies({ ...session(), actions: [null, "x", [null, { type: "pick" }]] }), []);
});

test("survols : un allié avec deux actions pick ne compte qu'une fois", () => {
  const s = session({ actions: [[pick(1)], [pick(1)], [pick(3)]], intentions: { 1: 64, 3: 222 } });
  assert.deepStrictEqual(O.survolsAllies(s).map((x) => [x.cellId, x.rang]), [[1, 0], [3, 1]]);
});

const S = (cellId, championId, rang) => ({ cellId, role: "middle", championId, rang, moi: false });

const R = (paires) => new Map(paires.map(([id, risque, role = "middle"]) => [O.cleRisque(id, role), risque]));

test("conseil : le plus exposé pick avant le plus sûr (écart ≥ 10 points) -> échange proposé", () => {
  const c = O.conseilOrdre([S(1, 157, 0), S(2, 103, 1)], R([[157, 0.41], [103, 0.14]]));
  assert.strictEqual(c.bon, false);
  assert.strictEqual(c.echange.avant.championId, 103);
  assert.strictEqual(c.echange.apres.championId, 157);
  assert.ok(Math.abs(c.echange.ecart - 0.27) < 1e-9);
});

test("conseil : écart sous 10 points, ou ordre déjà bon -> pas d'échange", () => {
  assert.strictEqual(O.conseilOrdre([S(1, 157, 0), S(2, 103, 1)], R([[157, 0.2], [103, 0.15]])).echange, null);
  const bon = O.conseilOrdre([S(1, 103, 0), S(2, 157, 1)], R([[157, 0.41], [103, 0.14]]));
  assert.strictEqual(bon.echange, null);
  assert.strictEqual(bon.bon, true);
});

test("conseil : la paire au plus grand écart gagne ; risques manquants ou abîmés exclus ; moins de 2 -> null", () => {
  const c = O.conseilOrdre([S(1, 1, 0), S(2, 2, 1), S(3, 3, 2), S(4, 4, 3)], R([[1, 0.3], [2, 0.5], [3, 0.1], [4, NaN]]));
  assert.deepStrictEqual([c.echange.avant.championId, c.echange.apres.championId], [3, 2]);
  assert.strictEqual(c.survols.length, 3);
  assert.strictEqual(O.conseilOrdre([S(1, 1, 0)], R([[1, 0.3]])), null);
  assert.strictEqual(O.conseilOrdre([S(1, 1, 0), S(2, 2, 1)], R([[1, 0.3]])), null);
  assert.strictEqual(O.conseilOrdre([], new Map()), null);
  assert.strictEqual(O.conseilOrdre(undefined, undefined), null);
  assert.strictEqual(O.conseilOrdre([S(1, 1, 0), S(2, 2, 1)], R([[1, 2], [2, -1]])), null);
});

test("conseil : 24 % contre 14 % -> 10 points (virgule flottante tolérée) ; même champion à deux postes, deux risques", () => {
  assert.notStrictEqual(O.conseilOrdre([S(1, 157, 0), S(2, 103, 1)], R([[157, 0.24], [103, 0.14]])).echange, null);
  const top = { cellId: 1, role: "top", championId: 157, rang: 0, moi: false };
  const mid = { cellId: 2, role: "middle", championId: 157, rang: 1, moi: false };
  const c = O.conseilOrdre([top, mid], R([[157, 0.5, "top"], [157, 0.1, "middle"]]));
  assert.deepStrictEqual([c.echange.avant.role, c.echange.apres.role], ["middle", "top"]);
});

test("survols : pendant son tour, le champion de l'action en cours passe avant l'intention déclarée ; rang = ordre réel des tours", () => {
  const s = session({ actions: [[pick(3)], [pick(1, 64)], [pick(0, 86, true)]], intentions: { 1: 157, 3: 222 } });
  assert.deepStrictEqual(O.survolsAllies(s).map((x) => [x.cellId, x.championId, x.rang]), [[3, 222, 0], [1, 64, 1]]);
});
