// Onglets de la page (src/onglets/) : le comportement de leurs fonctions, sans fenêtre ni Electron.
// ------------------------------------------------------------------------------------------------
// Les fichiers de la page sont des <script> classiques qui partagent leurs noms globaux (voir page.test.js, qui vérifie
// seulement qu'ils se chargent). Ici, on les charge dans un contexte `vm` avec un faux document minimal, puis on appelle
// leurs fonctions avec un faux pont `window.appli` dont les réponses sont maîtrisées par le test.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = path.join(__dirname, "..", "src");

/** Faux élément : garde ce que la page y écrit (texte, classes, enfants, valeur...), sans rien dessiner. */
function fauxElement(nom) {
  const classes = new Set();
  const e = {
    nom,
    textContent: "",
    className: "",
    value: "",
    hidden: false,
    disabled: false,
    checked: false,
    title: "",
    dataset: {},
    style: {},
    options: [],
    enfants: [],
    attributs: {},
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, force) => (force === undefined ? !classes.delete(c) && classes.add(c) : force ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    append: (...enfants) => e.enfants.push(...enfants),
    replaceChildren: (...enfants) => (e.enfants = enfants),
    setAttribute: (cle, valeur) => (e.attributs[cle] = valeur),
    getAttribute: (cle) => e.attributs[cle],
    addEventListener: () => {},
    querySelectorAll: () => [],
  };
  return e;
}

/**
 * Charge dans l'ordre les fichiers de la page demandés (calculs.js et commun.js d'abord, toujours) et rend le contexte.
 * - appli : le faux pont window.appli ; - jeu : "deadlock" pour que jeuAffiche() réponde « deadlock » ;
 * Dans le contexte : `elements` (id -> faux élément) et `onglets` (noms passés à activerOnglet, remplacé par un espion).
 */
function charger(fichiers, { appli = {}, jeu = "lol" } = {}) {
  const elements = new Map();
  const element = (id) => (elements.has(id) ? elements.get(id) : elements.set(id, fauxElement(id)).get(id));
  const corps = fauxElement("body");
  if (jeu === "deadlock") corps.classList.add("mode-deadlock");
  const document = {
    body: corps,
    title: "",
    getElementById: element,
    createElement: fauxElement,
    querySelectorAll: () => [],
    querySelector: () => null,
    addEventListener: () => {},
    dispatchEvent: () => {},
  };
  const contexte = {
    console,
    document,
    elements,
    onglets: [],
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    CustomEvent: function (type, init) {
      return { type, ...init };
    },
    getComputedStyle: () => ({}),
  };
  contexte.window = contexte;
  contexte.appli = appli;
  vm.createContext(contexte);
  for (const f of ["calculs.js", "commun.js", ...fichiers]) vm.runInContext(fs.readFileSync(path.join(SRC, f), "utf8"), contexte, { filename: `src/${f}` });
  vm.runInContext("activerOnglet = (nom) => onglets.push(nom);", contexte); // on regarde seulement quel onglet serait ouvert
  return contexte;
}
const executer = (contexte, code) => vm.runInContext(code, contexte);
const differee = () => {
  let ok;
  let ko;
  const promesse = new Promise((resolve, reject) => ((ok = resolve), (ko = reject)));
  return { promesse, ok, ko };
};

// --- Stats : import de tout l'historique --------------------------------------------------------

test("stats : si l'import échoue (le pont rejette), le message d'attente disparaît, le bouton revient, rien ne remonte en rejet", async () => {
  const c = charger(["onglets/onglets.js", "onglets/stats.js"], {
    appli: { importerHistorique: () => Promise.reject(new Error("Error invoking remote method 'stats:importer'")) },
  });
  await executer(c, "importerHistorique()"); // ne doit pas rejeter : l'écouteur du bouton ne l'attrape pas
  const etat = c.elements.get("etatImport");
  assert.doesNotMatch(etat.textContent, /Import en cours/);
  assert.match(etat.textContent, /import/i);
  assert.match(etat.className, /erreur/);
  assert.strictEqual(c.elements.get("boutonImport").disabled, false);
});

// --- Deadlock, onglet En partie : l'onglet ne s'ouvre qu'une fois par partie ----------------------

const HEROS = [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, nom: `Héros ${id}` }));
function chargerDirect(jeu) {
  return charger(
    ["onglets/onglets.js", "onglets/deadlock-accueil.js", "onglets/deadlock-heros.js", "onglets/deadlock-direct.js"],
    {
      jeu,
      appli: {
        listeHerosDeadlock: async () => ({ ok: true, heros: HEROS }),
        conseilsDeadlock: async () => ({ ok: true, heros: { nom: "Héros 1" }, menaces: [], conseils: [], manque: 0 }),
      },
    },
  );
}
const ecran = (ennemis) => ({ partie: { source: "ecran", matchId: null, heroId: null, allies: [1], ennemis } });

test("En partie : repérée sur l'écran, la liste des ennemis grandit d'une analyse à l'autre sans rouvrir l'onglet à chaque fois", async () => {
  const c = chargerDirect("deadlock");
  executer(c, "etatDeadlock = { lance: true, reglages: { ecran: true }, partie: null }");
  await executer(c, "surEtatDirect({ partie: " + JSON.stringify(ecran([2, 3, 4]).partie) + " })");
  assert.deepStrictEqual(c.onglets, ["deadlockdirect"], "la partie est nouvelle : l'onglet s'ouvre une fois");
  // Tu es passé sur un autre onglet ; l'analyse suivante trouve 2 ennemis de plus (même partie)
  await executer(c, "surEtatDirect({ partie: " + JSON.stringify(ecran([2, 3, 4, 5, 6]).partie) + " })");
  await executer(c, "surEtatDirect({ partie: " + JSON.stringify(ecran([2, 3, 4, 5, 6, 7]).partie) + " })");
  assert.deepStrictEqual(c.onglets, ["deadlockdirect"], "même partie : l'onglet n'est pas rouvert");
  assert.deepStrictEqual([...executer(c, "ennemisDirect")], [2, 3, 4, 5, 6, 7], "mais la liste des ennemis est à jour");
});

test("En partie : une autre partie (autre numéro, ou ennemis tout autres) rouvre l'onglet", async () => {
  const c = chargerDirect("deadlock");
  executer(c, "etatDeadlock = { lance: true, reglages: { ecran: true }, partie: null }");
  await executer(c, 'surEtatDirect({ partie: { source: "site", matchId: 10, heroId: 1, allies: [], ennemis: [2, 3, 4] } })');
  await executer(c, 'surEtatDirect({ partie: { source: "site", matchId: 11, heroId: 1, allies: [], ennemis: [2, 3, 4] } })');
  await executer(c, "surEtatDirect({ partie: " + JSON.stringify(ecran([5, 6, 7]).partie) + " })");
  await executer(c, "surEtatDirect({ partie: " + JSON.stringify(ecran([5, 6, 7, 2]).partie) + " })");
  assert.deepStrictEqual(c.onglets, ["deadlockdirect", "deadlockdirect", "deadlockdirect"]);
});

// --- Deadlock, onglet Héros : une réponse plus ancienne n'écrase pas la plus récente ---------------

test("Héros : deux lectures en même temps (niveau changé deux fois) -> la dernière demandée gagne, même si l'ancienne répond après", async () => {
  const attentes = [differee(), differee()];
  const file = [...attentes];
  const c = charger(["onglets/onglets.js", "onglets/deadlock-accueil.js", "onglets/deadlock-heros.js"], {
    appli: {
      lireHerosDeadlock: () => file.shift().promesse,
      lirePatchDeadlock: async () => ({ ok: true, date: null }),
    },
  });
  const lecture = (nom) => ({ ok: true, rangs: [], rang: null, tierListe: [{ nom, tauxVictoire: 0.5, popularite: 0.1, parties: 100 }], mesHeros: [] });
  const noms = () => c.elements.get("corpsDeadlockHeros").enfants.map((ligne) => ligne.enfants[1].textContent);
  const premiere = executer(c, "chargerHerosDeadlock({ forcer: true })"); // ancien niveau
  const seconde = executer(c, "chargerHerosDeadlock({ forcer: true })"); // niveau choisi ensuite
  attentes[1].ok(lecture("récent"));
  await seconde;
  attentes[0].ok(lecture("ancien"));
  await premiere;
  assert.deepStrictEqual(noms(), ["récent"], "la réponse la plus ancienne arrivée en retard est ignorée");
});
