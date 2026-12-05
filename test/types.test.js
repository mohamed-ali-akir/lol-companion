// Vérification des types (checkJs + JSDoc, sans migrer en TypeScript) : jsconfig.json pour le processus principal,
// src/jsconfig.json pour la page. Le test échoue au moindre écart de type, comme `npm run typecheck`.
// S'il manque (dépendances de développement non installées), il est sauté.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { spawnSync } = require("child_process");

const RACINE = path.join(__dirname, "..");
let tsc = null;
try {
  tsc = path.join(path.dirname(require.resolve("typescript/package.json", { paths: [RACINE] })), "bin", "tsc");
} catch {
  // pas de TypeScript : test sauté
}

for (const config of ["jsconfig.json", path.join("src", "jsconfig.json")]) {
  test(`types : ${config} sans erreur`, { skip: !tsc && "typescript absent", timeout: 120000 }, () => {
    const r = spawnSync(process.execPath, [tsc, "-p", config], { cwd: RACINE, encoding: "utf8" });
    assert.strictEqual(r.status, 0, `${r.stdout}${r.stderr}`);
  });
}
