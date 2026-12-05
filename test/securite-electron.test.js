// Durcissement d'Electron (audit OWASP, docs/OWASP.md, 05/12/2026)
// -----------------------------------------------------------------
// La fenêtre du jeu est testée (en-jeu.test.js), mais la fenêtre principale, l'écran de mise à jour et les
// Content-Security-Policy des pages ne l'étaient que par l'essai de bout en bout. Ces tests lisent les fichiers :
// un réglage affaibli par mégarde (nodeIntegration, sandbox, 'unsafe-eval'...) est vu tout de suite.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const RACINE = path.join(__dirname, "..");
const lire = (fichier) => fs.readFileSync(path.join(RACINE, fichier), "utf8");

/** Blocs webPreferences: { ... } d'un fichier source (sans accolade imbriquée). */
function blocsWebPreferences(source) {
  return [...source.matchAll(/webPreferences:\s*\{([^}]*)\}/g)].map((m) => m[1]);
}

test("fenêtres : isolées (contextIsolation, sandbox, sans Node) partout où une fenêtre est créée", () => {
  for (const fichier of ["main.js", "appli/maj-appli.js", "en-jeu/en-jeu.js"]) {
    const blocs = blocsWebPreferences(lire(fichier));
    assert.ok(blocs.length > 0, `${fichier} : webPreferences attendu`);
    for (const bloc of blocs) {
      assert.match(bloc, /contextIsolation:\s*true/, `${fichier} : contextIsolation`);
      assert.match(bloc, /nodeIntegration:\s*false/, `${fichier} : nodeIntegration`);
      assert.match(bloc, /sandbox:\s*true/, `${fichier} : sandbox`);
    }
  }
});

test("fenêtres : aucune option qui désactive une protection d'Electron", () => {
  const interdites = /webSecurity:\s*false|allowRunningInsecureContent:\s*true|nodeIntegrationIn(SubFrames|Worker):\s*true|experimentalFeatures:\s*true|webviewTag:\s*true/;
  for (const fichier of ["main.js", "appli/maj-appli.js", "en-jeu/en-jeu.js"]) assert.doesNotMatch(lire(fichier), interdites, fichier);
});

test("pages : Content-Security-Policy stricte (aucun script extérieur, en ligne ou eval)", () => {
  for (const page of fs.readdirSync(path.join(RACINE, "src")).filter((f) => f.endsWith(".html"))) {
    const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(lire(path.join("src", page)));
    assert.ok(m, `src/${page} : Content-Security-Policy attendue`);
    const csp = m[1];
    assert.match(csp, /default-src '(self|none)'/, `src/${page} : default-src`);
    assert.doesNotMatch(csp, /unsafe-eval|https?:|\*/, `src/${page} : rien d'extérieur ni d'eval`);
    const script = /script-src ([^;]+)/.exec(csp);
    if (script) assert.strictEqual(script[1].trim(), "'self'", `src/${page} : scripts du dossier de l'appli seulement`);
  }
});
