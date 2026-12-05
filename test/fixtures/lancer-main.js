// Lance main.js (le point d'entrée Electron) avec un FAUX module « electron » : aucune fenêtre, aucune icône, rien ne
// démarre vraiment (whenReady ne se résout jamais). Affiche en JSON ce que main.js a demandé à Electron.
// Usage : node lancer-main.js <paquet|projet> <verrou|pas-de-verrou> [arguments de la ligne de commande...]
// Lancé dans un processus à part par test/main.test.js : main.js installe des gestionnaires process.on(...) globaux.
const Module = require("module");
const path = require("path");

const [paquet, verrou, ...arguments_] = process.argv.slice(2);
const appels = [];
const souple = (nom) =>
  new Proxy(function () {}, {
    get: (_c, cle) => (cle === Symbol.toPrimitive ? () => "" : cle === "then" ? undefined : souple(`${nom}.${String(cle)}`)),
    apply: () => souple(`${nom}()`),
    construct: () => souple(`new ${nom}`),
  });
const app = {
  isPackaged: paquet === "paquet",
  getPath: () => path.join(require("os").tmpdir(), "lol-companion-faux-userdata"),
  getName: () => "lol-companion",
  getVersion: () => "0.0.0",
  requestSingleInstanceLock: () => (appels.push("requestSingleInstanceLock"), verrou === "verrou"),
  quit: () => appels.push("quit"),
  on: (evenement) => appels.push(`on:${evenement}`),
  whenReady: () => (appels.push("whenReady"), new Promise(() => {})),
  setPath() {},
  setAppUserModelId() {},
};
const electron = new Proxy({ app }, { get: (cible, cle) => (cle in cible ? cible[cle] : souple(String(cle))) });
const chargerModule = Module._load;
Module._load = function (demande, ...reste) {
  return demande === "electron" ? electron : chargerModule.call(this, demande, ...reste);
};
process.argv = [process.argv[0], path.join(__dirname, "..", "..", "main.js"), ...arguments_];
require("../../main.js");
console.log(JSON.stringify(appels));
process.exit(0);
