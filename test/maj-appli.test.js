// Mise à jour côté Electron (maj-appli.js), avec un faux Electron : la logique elle-même est testée dans
// test/mise-a-jour.test.js. Ici, on vérifie les garde-fous : lancée depuis le projet (npm start) ou case décochée,
// l'appli ne cherche aucune mise à jour et n'ouvre aucune fenêtre.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const { creerMajAppli, ECRAN_DEMARRAGE } = require("../appli/maj-appli.js");

function fauxElectron({ isPackaged }) {
  const fenetres = [];
  class BrowserWindow {
    constructor(options) {
      this.options = options;
      fenetres.push(this);
    }
    loadFile() {}
    once() {}
    isDestroyed() {
      return false;
    }
    destroy() {}
  }
  return {
    fenetres,
    electron: { app: { isPackaged, getVersion: () => "1.0.0" }, BrowserWindow, shell: { openExternal: () => {} } },
  };
}

function creer({ isPackaged = false, actif = true } = {}) {
  const faux = fauxElectron({ isPackaged });
  const envoyes = [];
  const maj = creerMajAppli({
    electron: faux.electron,
    actif: () => actif,
    envoyer: (etat) => envoyes.push(etat),
    journal: () => {},
    lanceeReduite: () => false,
    icone: "icone.png",
  });
  return { maj, fenetres: faux.fenetres, envoyes };
}

test("lancée depuis le projet (npm start) : aucune mise à jour cherchée, aucune fenêtre", async () => {
  const { maj, fenetres, envoyes } = creer({ isPackaged: false });
  assert.strictEqual(await maj.installerAuDemarrage(), false);
  maj.demarrer();
  assert.strictEqual(maj.suivi(), null);
  assert.deepStrictEqual(fenetres, []);
  assert.deepStrictEqual(envoyes, []);
});

test("appli installée mais case « Mises à jour » décochée : rien au lancement", async () => {
  const { maj, fenetres } = creer({ isPackaged: true, actif: false });
  assert.strictEqual(await maj.installerAuDemarrage(), false);
  assert.deepStrictEqual(fenetres, []);
});

test("fermerEcran sans petite fenêtre ouverte : sans erreur, plusieurs fois", () => {
  const { maj } = creer();
  maj.fermerEcran();
  maj.fermerEcran();
});

test("petite fenêtre « Mise à jour… » : le chemin mène bien à src/maj-demarrage.html, même rangé dans appli/", () => {
  assert.ok(fs.existsSync(ECRAN_DEMARRAGE), ECRAN_DEMARRAGE);
  assert.match(ECRAN_DEMARRAGE.replaceAll("\\", "/"), /\/src\/maj-demarrage\.html$/);
});
