// Tests de l'enregistrement des réglages (dans un dossier temporaire, sans Electron).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { creerStockage, ErreurStockage, DOSSIER_JEU_PAR_DEFAUT } = require("../appli/stockage.js");

function nouveauStockage() {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "config-test-"));
  const stockage = creerStockage({ dossier });
  const contenuFichier = () => fs.readFileSync(path.join(dossier, "config.json"), "utf-8");
  return { dossier, stockage, contenuFichier };
}

test("dossier du jeu : défaut, changement, retour au défaut", () => {
  const { stockage } = nouveauStockage();
  assert.strictEqual(stockage.dossierJeu(), DOSSIER_JEU_PAR_DEFAUT);

  stockage.enregistrerDossierJeu("D:\\Jeux\\Riot Games\\League of Legends");
  assert.strictEqual(stockage.dossierJeu(), "D:\\Jeux\\Riot Games\\League of Legends");

  assert.throws(() => stockage.enregistrerDossierJeu("dossier-relatif"), ErreurStockage);

  stockage.enregistrerDossierJeu("");
  assert.strictEqual(stockage.dossierJeu(), DOSSIER_JEU_PAR_DEFAUT);
});

test("dossier du jeu : un chemin réseau ou spécial de Windows est refusé, et ignoré s'il était déjà enregistré", () => {
  const { dossier, stockage } = nouveauStockage();
  for (const chemin of ["\\\\serveur\\partage\\League of Legends", "//serveur/partage/LoL", "\\\\?\\C:\\Riot Games", "\\\\.\\pipe\\x"]) {
    assert.throws(() => stockage.enregistrerDossierJeu(chemin), /dossier réseau/, chemin);
  }
  assert.strictEqual(stockage.dossierJeu(), DOSSIER_JEU_PAR_DEFAUT);
  // Réglage écrit par une ancienne version : on revient au dossier par défaut au lieu de lire sur le réseau.
  fs.writeFileSync(path.join(dossier, "config.json"), JSON.stringify({ dossierJeu: "\\\\serveur\\partage\\LoL" }));
  assert.strictEqual(creerStockage({ dossier }).dossierJeu(), DOSSIER_JEU_PAR_DEFAUT);
});

test("fichier de réglages abîmé -> réglages par défaut, sans planter", () => {
  const { stockage, dossier } = nouveauStockage();
  fs.writeFileSync(path.join(dossier, "config.json"), "{ pas du json");
  assert.strictEqual(stockage.dossierJeu(), DOSSIER_JEU_PAR_DEFAUT);
  // Dossier du jeu mal typé : un nombre ou une liste étaient rendus tels quels.
  for (const abime of [42, ["D:\\LoL"], { chemin: "D:\\LoL" }]) {
    fs.writeFileSync(path.join(dossier, "config.json"), JSON.stringify({ dossierJeu: abime }));
    assert.strictEqual(stockage.dossierJeu(), DOSSIER_JEU_PAR_DEFAUT, JSON.stringify(abime));
  }
  // JSON valide mais pas un objet (« null », une liste, un nombre) : lu comme vide, au lieu d'un TypeError à chaque
  // lecture d'un réglage (ré-audit, 04/12/2026).
  for (const contenu of ["null", "[]", "42", '"texte"']) {
    fs.writeFileSync(path.join(dossier, "config.json"), contenu);
    assert.strictEqual(stockage.dossierJeu(), DOSSIER_JEU_PAR_DEFAUT, contenu);
    assert.strictEqual(stockage.nettoyerAnciensReglages(), false, contenu);
    stockage.enregistrerDossierJeu("D:\\LoL");
    assert.strictEqual(stockage.dossierJeu(), "D:\\LoL", contenu);
  }
});

test("l'ancienne clé API est effacée du disque, les autres réglages sont gardés", () => {
  const { stockage, dossier, contenuFichier } = nouveauStockage();
  const CLE = "RGAPI-12345678-abcd-efgh-ijkl-000000000000";
  fs.writeFileSync(
    path.join(dossier, "config.json"),
    JSON.stringify({ cleApi: CLE, cleApiChiffree: "abc", dernierRiotId: "Test#EUW", region: "euw", dossierJeu: "D:\\LoL" })
  );

  assert.strictEqual(stockage.nettoyerAnciensReglages(), true);
  assert.ok(!contenuFichier().includes(CLE));
  assert.deepStrictEqual(stockage.lire(), { dossierJeu: "D:\\LoL" });

  // Deuxième appel : rien à nettoyer, le fichier n'est pas réécrit.
  assert.strictEqual(stockage.nettoyerAnciensReglages(), false);
});

test("dernier compte : enregistré, relu, remplacé par un autre compte", () => {
  const { stockage } = nouveauStockage();
  assert.strictEqual(stockage.dernierCompte(), null);

  const date = new Date("2026-09-30T16:05:00Z");
  stockage.enregistrerDernierCompte(
    { nom: "wDark", tag: "Amumu", niveau: 24, progression: 63, stats: { total: 3 }, avertissement: null },
    date
  );
  assert.deepStrictEqual(stockage.dernierCompte(), {
    nom: "wDark",
    tag: "Amumu",
    niveau: 24,
    progression: 63,
    stats: { total: 3 },
    date: "2026-09-30T16:05:00.000Z",
  });

  // Autre compte : il remplace le premier. Le dossier du jeu est gardé.
  stockage.enregistrerDossierJeu("D:\\LoL");
  stockage.enregistrerDernierCompte({ nom: "Autre", tag: "EUW", niveau: 80, progression: 5 }, date);
  assert.strictEqual(stockage.dernierCompte().nom, "Autre");
  assert.strictEqual(stockage.dossierJeu(), "D:\\LoL");
});

test("dernier compte abîmé dans le fichier -> ignoré", () => {
  const { stockage, dossier } = nouveauStockage();
  fs.writeFileSync(path.join(dossier, "config.json"), JSON.stringify({ dernierCompte: { nom: "x", niveau: "vingt" } }));
  assert.strictEqual(stockage.dernierCompte(), null);
});

test("onglet actif : mémorisé, noms bizarres refusés", () => {
  const { stockage, dossier } = nouveauStockage();
  assert.strictEqual(stockage.ongletActif(), null);
  stockage.enregistrerOngletActif("stats");
  assert.strictEqual(stockage.ongletActif(), "stats");
  assert.throws(() => stockage.enregistrerOngletActif("../../etc"), ErreurStockage);
  assert.throws(() => stockage.enregistrerOngletActif(42), ErreurStockage);
  // Valeur abîmée dans le fichier : ignorée.
  fs.writeFileSync(path.join(dossier, "config.json"), JSON.stringify({ ongletActif: "<script>" }));
  assert.strictEqual(stockage.ongletActif(), null);
});

test("acceptation automatique : désactivée par défaut, réglages enregistrés et nettoyés", () => {
  const { stockage, dossier } = nouveauStockage();
  assert.deepStrictEqual(stockage.reglagesAcceptation(), { actif: false, delaiSecondes: 2, notifier: true });
  stockage.enregistrerReglagesAcceptation({ actif: true, delaiSecondes: 3, notifier: false, bizarre: "x" });
  assert.deepStrictEqual(stockage.reglagesAcceptation(), { actif: true, delaiSecondes: 3, notifier: false });
  // Fichier modifié à la main avec des valeurs folles : bornées.
  fs.writeFileSync(path.join(dossier, "config.json"), JSON.stringify({ acceptationAuto: { actif: 1, delaiSecondes: 500 } }));
  assert.deepStrictEqual(stockage.reglagesAcceptation(), { actif: false, delaiSecondes: 8, notifier: true });
});

test("dossier du jeu par défaut : Windows ou Mac selon le système (Windows si inconnu)", () => {
  const { dossierJeuParDefaut } = require("../appli/stockage.js");
  assert.strictEqual(dossierJeuParDefaut("win32"), "C:\\Riot Games\\League of Legends");
  assert.strictEqual(dossierJeuParDefaut("darwin"), "/Applications/League of Legends.app/Contents/LoL");
  assert.strictEqual(dossierJeuParDefaut("linux"), "C:\\Riot Games\\League of Legends");
});

test("dossier du jeu mal écrit : l'exemple du message correspond au système (Windows ou Mac)", () => {
  const fsTest = require("fs");
  const osTest = require("os");
  const pathTest = require("path");
  const dossier = fsTest.mkdtempSync(pathTest.join(osTest.tmpdir(), "lol-stockage-"));
  try {
    assert.throws(() => creerStockage({ dossier, plateforme: "win32" }).enregistrerDossierJeu("Jeux"), /D:\\Jeux/);
    assert.throws(() => creerStockage({ dossier, plateforme: "darwin" }).enregistrerDossierJeu("Jeux"), /\/Applications\/League of Legends\.app/);
  } finally {
    fsTest.rmSync(dossier, { recursive: true, force: true });
  }
});

test("place du panneau des sorts : gardée dans config.json, retour à la place par défaut avec null", () => {
  const { stockage, contenuFichier } = nouveauStockage();
  assert.strictEqual(stockage.positionSorts(), null, "place par défaut");
  assert.deepStrictEqual(stockage.enregistrerPositionSorts({ x: 0.8, y: 1.5 }), { x: 0.8, y: 0.97 });
  assert.deepStrictEqual(stockage.positionSorts(), { x: 0.8, y: 0.97 });
  assert.deepStrictEqual(JSON.parse(contenuFichier()).positionSorts, { x: 0.8, y: 0.97 });
  stockage.enregistrerPositionSorts(null); // double-clic sur la poignée
  assert.strictEqual(stockage.positionSorts(), null);
  assert.ok(!("positionSorts" in JSON.parse(contenuFichier())));
});

test("assistant de première ouverture : pas vu au départ, vu pour toujours ensuite (une seule écriture)", () => {
  const { stockage, contenuFichier } = nouveauStockage();
  assert.strictEqual(stockage.assistantVu(), false);
  stockage.noterAssistantVu();
  assert.strictEqual(stockage.assistantVu(), true);
  const avant = contenuFichier();
  stockage.noterAssistantVu();
  assert.strictEqual(contenuFichier(), avant);
});

test("dossier du jeu non réglé : celui de la plateforme donnée au stockage", () => {
  const { dossierJeuParDefaut } = require("../appli/stockage.js");
  for (const plateforme of ["win32", "darwin"]) {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "lol-stockage-"));
    const stockage = creerStockage({ dossier, plateforme });
    assert.strictEqual(stockage.dossierJeu(), dossierJeuParDefaut(plateforme), plateforme);
  }
});
