// Point d'entrée Electron (main.js) : ses décisions de démarrage, vérifiées sans fenêtre ni Electron.
// main.js est lancé dans un processus à part avec un faux module « electron » (test/fixtures/lancer-main.js) :
// on regarde ce qu'il demande à Electron (verrou d'instance unique, quitter, attendre que l'appli soit prête...).
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { spawnSync } = require("child_process");

const FAUX = path.join(__dirname, "fixtures", "lancer-main.js");

function demarrer(paquet, verrou, ...arguments_) {
  const r = spawnSync(process.execPath, [FAUX, paquet ? "paquet" : "projet", verrou ? "verrou" : "pas-de-verrou", ...arguments_], { encoding: "utf8", timeout: 20000 });
  assert.strictEqual(r.status, 0, `main.js a planté au chargement : ${r.stderr}`);
  return JSON.parse(r.stdout.trim().split("\n").at(-1));
}

test("main.js : premier lancement -> prend le verrou, écoute les autres lancements et attend que l'appli soit prête", () => {
  const appels = demarrer(true, true);
  assert.ok(appels.includes("requestSingleInstanceLock"));
  assert.ok(appels.includes("on:second-instance") && appels.includes("whenReady"));
  assert.ok(appels.includes("on:before-quit") && appels.includes("on:window-all-closed"), "arrêt propre branché");
  assert.ok(!appels.includes("quit"));
});

test("main.js : l'appli tourne déjà (verrou refusé) -> la nouvelle copie s'arrête tout de suite, sans rien démarrer", () => {
  const appels = demarrer(true, false);
  assert.ok(appels.includes("quit"));
  assert.ok(!appels.includes("whenReady") && !appels.includes("on:second-instance"));
});

test("main.js : lancé avec --quitter -> ferme (la copie déjà ouverte est prévenue par second-instance), rien ne démarre", () => {
  const appels = demarrer(true, true, "--quitter");
  assert.ok(appels.includes("quit"));
  assert.ok(!appels.includes("whenReady"));
});

test("main.js : copie du projet lancée toute seule (--reduit, démarrage de Windows) -> s'arrête sans prendre le verrou de l'appli installée", () => {
  const appels = demarrer(false, true, "--reduit");
  assert.ok(appels.includes("quit"));
  assert.ok(!appels.includes("requestSingleInstanceLock"), "le verrou n'est même pas demandé");
  assert.ok(!appels.includes("whenReady"));
});

test("main.js : copie du projet lancée à la main (npm start, sans --reduit) -> démarre normalement", () => {
  const appels = demarrer(false, true);
  assert.ok(appels.includes("whenReady") && !appels.includes("quit"));
});

test("main.js : l'appli installée lancée avec --reduit (démarrage de Windows) démarre normalement", () => {
  const appels = demarrer(true, true, "--reduit");
  assert.ok(appels.includes("whenReady") && !appels.includes("quit"));
});
