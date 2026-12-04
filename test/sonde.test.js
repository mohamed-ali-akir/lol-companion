// Tests de la sonde des sites (outils/sonde.js) : seulement sa boucle d'essais, avec de fausses vérifications.
// Rien n'est lu sur Internet (la sonde ne lance ses vraies vérifications que si on l'exécute directement).
const test = require("node:test");
const assert = require("node:assert");
const { lancer, joueursAttendus } = require("../outils/sonde.js");

test("sonde : le 2e essai repart avec des lecteurs neufs (caches vides), pas avec la réponse du 1er", async () => {
  let lecteurs = 1; // numéro des lecteurs en service
  const lignes = [];
  const code = await lancer(
    [["Site passager", async () => {
      if (lecteurs === 1) throw new Error("joueur sans historique ce jour-là"); // réponse 200 gardée en cache
      return "lisible";
    }]],
    { attendre: async () => {}, lecteursNeufs: () => lecteurs++, ecrire: (l) => lignes.push(l) },
  );
  assert.strictEqual(code, 0);
  assert.strictEqual(lecteurs, 2, "un seul jeu de lecteurs neufs, juste avant le 2e essai");
  assert.match(lignes[0], /^OK {5}Site passager : lisible \(2e essai ; 1er : joueur sans historique/);
});

test("sonde : un vrai changement échoue deux fois et donne le code 1 ; rien d'autre n'est réessayé", async () => {
  let neufs = 0;
  const lignes = [];
  const code = await lancer(
    [["Format changé", async () => { throw new Error("champ absent"); }], ["Site sain", async () => "ok"]],
    { attendre: async () => {}, lecteursNeufs: () => neufs++, ecrire: (l) => lignes.push(l) },
  );
  assert.strictEqual(code, 1);
  assert.strictEqual(neufs, 1);
  assert.deepStrictEqual(lignes.slice(0, 2), ["ÉCHEC  Format changé : champ absent", "OK     Site sain : ok"]);
});

test("sonde Deadlock : 12 joueurs dans une partie normale, 8 en Street Brawl (4 contre 4)", () => {
  assert.strictEqual(joueursAttendus("Classée"), 12);
  assert.strictEqual(joueursAttendus("Normale"), 12);
  assert.strictEqual(joueursAttendus("Street Brawl"), 8);
});
