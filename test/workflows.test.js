// Les fichiers des workflows GitHub (.github/workflows) doivent être du YAML valide : sinon GitHub ne lance rien,
// et une étiquette de version ne publie rien (vu le 16/10/2026 : un « : » dans un texte cassait publier.yml).
// js-yaml est déjà installé avec electron-builder : aucune dépendance ajoutée. S'il manque, le test est sauté.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

let yaml = null;
try {
  yaml = require("js-yaml");
} catch {
  // pas de js-yaml : test sauté
}

const DOSSIER = path.join(__dirname, "..", ".github", "workflows");

test("workflows GitHub : YAML valide, avec leurs déclencheurs et leurs jobs", { skip: !yaml && "js-yaml absent" }, () => {
  const fichiers = fs.readdirSync(DOSSIER).filter((f) => f.endsWith(".yml"));
  assert.ok(fichiers.includes("publier.yml") && fichiers.includes("mac.yml"));
  for (const fichier of fichiers) {
    let workflow;
    assert.doesNotThrow(() => {
      workflow = yaml.load(fs.readFileSync(path.join(DOSSIER, fichier), "utf8"));
    }, `${fichier} : YAML invalide`);
    assert.ok(workflow && workflow.on && workflow.jobs, `${fichier} : « on » et « jobs » attendus`);
  }
  const publier = yaml.load(fs.readFileSync(path.join(DOSSIER, "publier.yml"), "utf8"));
  assert.deepStrictEqual(publier.on.push.tags, ["v*"]);
  assert.strictEqual(publier.jobs.mac.needs, "publier", "le .dmg après la Release créée par le job Windows");
});

// --- Sûreté des workflows (audit, 29/11/2026) ----------------------------------------------------------
// publier.yml fabrique ce que les applis installées téléchargent toutes seules : une action déplacée, un jeton trop
// large ou une publication lancée hors étiquette arrivent directement chez les utilisateurs.

test("workflows : chaque action est épinglée par empreinte SHA (jamais une étiquette « v7 » déplaçable)", { skip: !yaml && "js-yaml absent" }, () => {
  for (const fichier of fs.readdirSync(DOSSIER).filter((f) => f.endsWith(".yml"))) {
    const workflow = yaml.load(fs.readFileSync(path.join(DOSSIER, fichier), "utf8"));
    for (const [nom, job] of Object.entries(workflow.jobs)) {
      for (const etape of (job.steps || []).filter((e) => e.uses)) {
        assert.match(etape.uses, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, `${fichier} / ${nom} : ${etape.uses} doit être épinglée par SHA`);
      }
    }
  }
});

test("workflows : le jeton n'est jamais laissé dans .git après le checkout (persist-credentials: false)", { skip: !yaml && "js-yaml absent" }, () => {
  // Aucun job ne pousse avec git : le jeton n'a rien à faire dans .git/config pendant npm ci et les tests.
  for (const fichier of fs.readdirSync(DOSSIER).filter((f) => f.endsWith(".yml"))) {
    const workflow = yaml.load(fs.readFileSync(path.join(DOSSIER, fichier), "utf8"));
    for (const [nom, job] of Object.entries(workflow.jobs)) {
      for (const etape of (job.steps || []).filter((e) => /^actions\/checkout@/.test(e.uses || ""))) {
        assert.strictEqual(etape.with?.["persist-credentials"], false, `${fichier} / ${nom} : checkout sans persist-credentials: false`);
      }
    }
  }
});

test("publier.yml : lecture seule par défaut, écriture demandée job par job", { skip: !yaml && "js-yaml absent" }, () => {
  const publier = yaml.load(fs.readFileSync(path.join(DOSSIER, "publier.yml"), "utf8"));
  assert.deepStrictEqual(publier.permissions, { contents: "read" });
  for (const [nom, job] of Object.entries(publier.jobs)) {
    assert.deepStrictEqual(job.permissions, { contents: "write" }, `${nom} : permissions du job attendues`);
  }
});

test("publier.yml : rien n'est publié sans étiquette, ni avec une étiquette qui ne suit pas package.json", { skip: !yaml && "js-yaml absent" }, () => {
  const publier = yaml.load(fs.readFileSync(path.join(DOSSIER, "publier.yml"), "utf8"));
  const etapes = Object.values(publier.jobs).flatMap((job) => job.steps || []);
  const publient = etapes.filter((e) => /--publish always|gh release (create|edit)/.test(String(e.run || "")));
  assert.ok(publient.length >= 3, "création, dépôt Windows, dépôt Mac et publication attendus");
  for (const [nom, job] of Object.entries(publier.jobs)) {
    for (const etape of (job.steps || []).filter((e) => publient.includes(e))) {
      const garde = `${job.if || ""} ${etape.if || ""}`;
      assert.match(garde, /github\.ref_type == 'tag'/, `${nom} / ${etape.name || etape.run} : publication sans garde sur l'étiquette`);
    }
  }
  // Le nom de l'étiquette passe par l'environnement, jamais collé dans une commande.
  for (const etape of etapes) {
    assert.ok(!String(etape.run || "").includes("${{"), `${etape.name || etape.run} : expression collée dans la commande`);
  }
  const verif = publier.jobs.publier.steps.findIndex((e) => /package\.json/.test(String(e.run || "")) && /TAG/.test(String(e.run || "")));
  const creation = publier.jobs.publier.steps.findIndex((e) => /gh release create/.test(String(e.run || "")));
  assert.ok(verif >= 0 && verif < creation, "l'étiquette doit être comparée à package.json avant de créer la Release");
});

// --- Version de Node : une seule source, .nvmrc (17/10/2026) ---------------------------------------
// Avant, le PC de développement avait Node 26 et GitHub Node 24, écrit en dur dans chaque workflow : un code qui marche
// d'un côté pouvait casser de l'autre. Maintenant, .nvmrc fixe la version, les workflows la lisent, et package.json
// (engines) l'annonce.

const RACINE = path.join(__dirname, "..");
const versionNvmrc = () => Number(fs.readFileSync(path.join(RACINE, ".nvmrc"), "utf8").trim());

test("Node : .nvmrc, engines de package.json et Node utilisé pour ces tests sont d'accord", () => {
  const majeure = versionNvmrc();
  assert.ok(Number.isInteger(majeure) && majeure >= 20, ".nvmrc doit contenir une version majeure de Node (ex. 24)");
  const paquet = JSON.parse(fs.readFileSync(path.join(RACINE, "package.json"), "utf8"));
  assert.strictEqual(paquet.engines && paquet.engines.node, `>=${majeure}`, "engines.node doit suivre .nvmrc");
  const actuelle = Number(process.versions.node.split(".")[0]);
  assert.ok(actuelle >= majeure, `Node ${process.versions.node} trop ancien : il faut Node ${majeure} ou plus (.nvmrc)`);
});

test("Node : chaque workflow prend la version de .nvmrc (jamais une version écrite en dur)", { skip: !yaml && "js-yaml absent" }, () => {
  for (const fichier of fs.readdirSync(DOSSIER).filter((f) => f.endsWith(".yml"))) {
    const workflow = yaml.load(fs.readFileSync(path.join(DOSSIER, fichier), "utf8"));
    for (const [nom, job] of Object.entries(workflow.jobs)) {
      for (const etape of (job.steps || []).filter((e) => String(e.uses || "").startsWith("actions/setup-node"))) {
        assert.strictEqual(etape.with && etape.with["node-version-file"], ".nvmrc", `${fichier} / ${nom} : node-version-file: .nvmrc attendu`);
        assert.ok(!("node-version" in etape.with), `${fichier} / ${nom} : pas de node-version écrite en dur`);
      }
    }
  }
});

test("Dependabot : configuration valide, npm et actions GitHub surveillés chaque semaine", { skip: !yaml && "js-yaml absent" }, () => {
  const config = yaml.load(fs.readFileSync(path.join(RACINE, ".github", "dependabot.yml"), "utf8"));
  assert.strictEqual(config.version, 2);
  assert.ok(Array.isArray(config.updates), "updates : liste des paquets à surveiller");
  const ecosystemes = config.updates.map((u) => u["package-ecosystem"]).sort();
  assert.deepStrictEqual(ecosystemes, ["github-actions", "npm"]);
  for (const u of config.updates) {
    assert.strictEqual(u.directory, "/", `${u["package-ecosystem"]} : dossier du projet`);
    assert.ok(["daily", "weekly", "monthly"].includes(u.schedule && u.schedule.interval), `${u["package-ecosystem"]} : fréquence valide`);
  }
  // Les pull requests de Dependabot sont testées comme les autres (tests + essai complet).
  const tests = yaml.load(fs.readFileSync(path.join(DOSSIER, "tests.yml"), "utf8"));
  assert.ok("pull_request" in tests.on, "tests.yml doit tourner sur les pull requests");
});

test("build local : version suivante + « -local.N » (jamais le numéro d'une version publiée)", () => {
  const { versionSuivante } = require("../outils/build-local.js"); // chargé sans rien fabriquer
  assert.strictEqual(versionSuivante("1.4.0"), "1.4.1");
  assert.strictEqual(versionSuivante("1.4.9"), "1.4.10");
  assert.strictEqual(versionSuivante("2.0.0-local.3"), "2.0.1");
});

// --- Ré-audit (04/12/2026) --------------------------------------------------------------------------------

test("build local : electron-builder lancé par Node, sans shell (pas d'avertissement DEP0190, rien d'interprété)", () => {
  const { commandeBuild } = require("../outils/build-local.js");
  const c = commandeBuild("1.4.1-local.2");
  assert.strictEqual(c.fichier, process.execPath, "Node lui-même, jamais npx.cmd par cmd.exe");
  assert.strictEqual(c.args[0], require.resolve("electron-builder/cli.js"), "le script de la CLI d'electron-builder");
  assert.deepStrictEqual(c.args.slice(1), ["--publish", "never", "-c.extraMetadata.version=1.4.1-local.2"]);
  assert.ok(!c.options.shell, "pas de shell : shell: true avec une liste d'arguments est déprécié (DEP0190)");
  assert.strictEqual(c.options.cwd, RACINE);
});

test("build local : numéro du build suivant, et un fichier dist/numero-local.txt abîmé repart à 1", () => {
  const { numeroSuivant } = require("../outils/build-local.js");
  assert.strictEqual(numeroSuivant("1.4.0 3", "1.4.0"), 4);
  assert.strictEqual(numeroSuivant("1.3.9 3", "1.4.0"), 1, "autre version : on repart à 1");
  for (const abime of ["", "1.4.0", "1.4.0 x", "1.4.0 -2", "1.4.0 2.5", null]) {
    assert.strictEqual(numeroSuivant(abime, "1.4.0"), 1, `« ${abime} »`);
  }
});

test("reparer-electron.ps1 : chaque commande npm, npx ou tar est suivie d'un contrôle de $LASTEXITCODE", () => {
  // En PowerShell, $ErrorActionPreference = 'Stop' n'arrête pas le script quand un programme externe échoue :
  // sans contrôle, « npm test » en échec finissait quand même par « Termine. Lance maintenant : npm start ».
  const lignes = fs.readFileSync(path.join(RACINE, "outils", "reparer-electron.ps1"), "utf8").split(/\r?\n/);
  const commandes = lignes.map((l, i) => [l.trim(), i]).filter(([l]) => /^(npm|npx|tar) /.test(l));
  assert.ok(commandes.length >= 4, "npm install-scripts, npm rebuild, npx electron, npm test, tar");
  for (const [commande, i] of commandes) {
    assert.match(lignes[i + 1] || "", /\$LASTEXITCODE -ne 0/, `« ${commande} » sans contrôle du code de sortie`);
  }
});

test("package.json : chaque override est une version exacte, celle du package-lock.json", () => {
  const paquet = JSON.parse(fs.readFileSync(path.join(RACINE, "package.json"), "utf8"));
  const verrou = JSON.parse(fs.readFileSync(path.join(RACINE, "package-lock.json"), "utf8"));
  const entrees = Object.entries(paquet.overrides || {});
  assert.ok(entrees.length > 0);
  for (const [cle, version] of entrees) {
    assert.match(version, /^\d+\.\d+\.\d+$/, `${cle} : version exacte attendue (pas de plage « ^ » ou « ~ »)`);
    const nom = cle.replace(/@[^@/]*$/, "") || cle; // « minimatch@9 » -> « minimatch »
    const installees = Object.entries(verrou.packages)
      .filter(([chemin]) => chemin.endsWith(`node_modules/${nom}`))
      .map(([, p]) => p.version);
    assert.ok(installees.includes(version), `${cle} : ${version} absente du package-lock.json (${installees.join(", ")})`);
  }
});
