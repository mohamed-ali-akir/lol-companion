// Taux de victoire prudent (statistiques.js), partagé par les builds LoL et le mode Deadlock.
const test = require("node:test");
const assert = require("node:assert");
const { Z_95, scorePrudent } = require("../appli/statistiques.js");

const proche = (a, b, ecart = 1e-4) => Math.abs(a - b) < ecart;

test("score prudent : borne basse de Wilson à 95 %, 0 sans parties", () => {
  assert.strictEqual(Z_95, 1.96);
  assert.strictEqual(scorePrudent(0, 0), 0);
  assert.strictEqual(scorePrudent(5, -1), 0);
  assert.strictEqual(scorePrudent(5, undefined), 0);
  // Valeurs de référence (formule de Wilson) : 50 % sur 100 parties -> 40,38 %.
  assert.ok(proche(scorePrudent(50, 100), 0.40383), String(scorePrudent(50, 100)));
  assert.ok(proche(scorePrudent(0, 10), 0));
});

test("score prudent : peu de parties tire vers le bas (62 % sur 24 < 59 % sur 9 000)", () => {
  assert.ok(scorePrudent(15, 24) < scorePrudent(5310, 9000));
  // Toujours entre 0 et le taux observé, même avec des chiffres abîmés (plus de victoires que de parties).
  for (const [v, p] of [[1, 1], [30, 40], [999, 1000], [12, 10]]) {
    const s = scorePrudent(v, p);
    assert.ok(s >= 0 && s <= Math.min(1, v / p), `${v}/${p} -> ${s}`);
  }
});
