const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

// L'essai complet tourne sous Electron (npm run essai, en CI) : ici, on vérifie seulement l'ordre des étapes.
test("essai complet : les erreurs de la page sont écoutées avant le chargement de l'appli", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "outils", "essai-complet.js"), "utf8");
  const ecoute = source.indexOf('app.on("web-contents-created"');
  const chargement = source.indexOf('require(path.join(PROJET, "main.js"))');
  assert.ok(ecoute >= 0, "écouteur web-contents-created absent");
  assert.ok(chargement > ecoute, "l'écouteur doit être posé avant require(main.js)");
  assert.ok(!/fenetre\.webContents\.on\("console-message"/.test(source), "plus d'écouteur posé après l'attente");
});
