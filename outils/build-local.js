/*
 * Installateur de TEST fabriqué sur ce PC : npm run build:local
 * ---------------------------------------------------------------
 * Pourquoi (20/10/2026) : les installateurs faits sur le PC portaient le même numéro que la version publiée (1.3.1 et
 * « 1.3.1 » local étaient deux appli différentes) : impossible de savoir laquelle était installée, et la mise à jour
 * automatique pouvait se tromper. Ici, le numéro est la version SUIVANTE + « -local.N » (1.4.0 publiée -> 1.4.1-local.1,
 * puis -local.2...) :
 *  - plus grand que la version publiée : la mise à jour au lancement ne remplace pas ce build de test ;
 *  - plus petit que la vraie version suivante (1.4.1) : quand elle sera publiée, elle le remplacera.
 * package.json n'est pas modifié (le numéro est passé à electron-builder) ; N est gardé dans dist/numero-local.txt.
 * Rien n'est publié.
 */
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const PROJET = path.join(__dirname, "..");
const version = require(path.join(PROJET, "package.json")).version;

/** "1.4.0" -> "1.4.1" (les versions de test se rangent juste avant la vraie version suivante). */
function versionSuivante(v) {
  const [majeure, mineure, correctif] = String(v).split("-")[0].split(".").map(Number);
  return `${majeure}.${mineure}.${correctif + 1}`;
}

/**
 * Numéro du build local suivant, d'après le contenu de dist/numero-local.txt (« 1.4.0 3 ») : 1 pour une autre version,
 * et 1 aussi si le fichier est abîmé (avant : « 1.4.0 x » donnait « -local.NaN », ré-audit du 04/12/2026).
 */
function numeroSuivant(contenu, versionPubliee) {
  const [base, n] = String(contenu ?? "").trim().split(" ");
  const precedent = Number(n);
  return base === versionPubliee && Number.isInteger(precedent) && precedent >= 1 ? precedent + 1 : 1;
}

/**
 * Commande qui lance electron-builder : le script de sa CLI exécuté par Node lui-même, sans shell (ré-audit du
 * 04/12/2026). Avant, « npx.cmd » passait par cmd.exe avec shell: true et une liste d'arguments : Node 24+ le signale
 * comme déprécié (DEP0190), car les arguments ne sont alors pas protégés, seulement collés à la suite.
 */
function commandeBuild(versionLocale) {
  return {
    fichier: process.execPath,
    args: [require.resolve("electron-builder/cli.js"), "--publish", "never", `-c.extraMetadata.version=${versionLocale}`],
    options: { cwd: PROJET, stdio: /** @type {"inherit"} */ ("inherit") },
  };
}

/** Fabrique l'installateur de test (seulement quand le script est lancé, pas quand les tests le chargent). */
function fabriquer() {
  const fichierNumero = path.join(PROJET, "dist", "numero-local.txt");
  fs.mkdirSync(path.dirname(fichierNumero), { recursive: true });
  let contenu = null;
  try {
    contenu = fs.readFileSync(fichierNumero, "utf8");
  } catch {
    // premier build local pour cette version
  }
  const numero = numeroSuivant(contenu, version);
  const versionLocale = `${versionSuivante(version)}-local.${numero}`;
  console.log(`Build local ${versionLocale} (version publiée : ${version}), rien n'est publié.`);
  const { fichier, args, options } = commandeBuild(versionLocale);
  execFileSync(fichier, args, options);
  fs.writeFileSync(fichierNumero, `${version} ${numero}`);
  console.log(`Installateur : dist/LoL Companion Setup ${versionLocale}.exe`);
}

if (require.main === module) fabriquer();

module.exports = { versionSuivante, numeroSuivant, commandeBuild };
