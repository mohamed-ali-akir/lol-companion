// Revue de sécurité automatique de chaque pull request (.github/workflows/audit-ia.yml, 05/12/2026)
// ---------------------------------------------------------------------------------------------------
// Ce workflow donne un jeton d'abonnement à un agent qui lit du contenu NON FIABLE (le diff d'une pull request) :
// ces tests verrouillent ses garde-fous, pour qu'un changement distrait ne les retire pas sans qu'on le voie.
// js-yaml est déjà installé avec electron-builder (comme pour workflows.test.js) : s'il manque, les tests sont sautés.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

let yaml = null;
try {
  yaml = require("js-yaml");
} catch {
  // pas de js-yaml : tests sautés
}

const FICHIER = path.join(__dirname, "..", ".github", "workflows", "audit-ia.yml");
const sauter = { skip: !yaml && "js-yaml absent" };
const lire = () => yaml.load(fs.readFileSync(FICHIER, "utf8"));
const texte = () => fs.readFileSync(FICHIER, "utf8");

/** L'étape qui lance l'action de revue. */
function etapeRevue(workflow) {
  const etapes = Object.values(workflow.jobs).flatMap((job) => job.steps || []);
  const etape = etapes.find((e) => /^anthropics\/claude-code-action@/.test(e.uses || ""));
  assert.ok(etape, "étape anthropics/claude-code-action introuvable");
  return etape;
}

test("audit-ia.yml : seulement sur pull_request (jamais pull_request_target), aux bons moments", sauter, () => {
  const w = lire();
  assert.deepStrictEqual(Object.keys(w.on), ["pull_request"]);
  assert.deepStrictEqual([...w.on.pull_request.types].sort(), ["opened", "ready_for_review", "reopened", "synchronize"]);
  const sansCommentaires = texte().split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  assert.doesNotMatch(sansCommentaires, /pull_request_target/);
});

test("audit-ia.yml : permissions minimales, aucune écriture du code, pas d'id-token", sauter, () => {
  const w = lire();
  assert.deepStrictEqual(w.permissions, {}, "rien par défaut : chaque job demande ce qu'il lui faut");
  for (const [nom, job] of Object.entries(w.jobs)) {
    const p = job.permissions || {};
    assert.notStrictEqual(p["contents"], "write", `${nom} : contents: write interdit`);
    assert.ok(!("id-token" in p), `${nom} : id-token inutile (jeton GITHUB_TOKEN fourni à l'action)`);
    for (const [droit, niveau] of Object.entries(p)) {
      assert.ok(["contents", "pull-requests"].includes(droit), `${nom} : droit ${droit} non prévu`);
      if (droit === "pull-requests") assert.strictEqual(niveau, "write");
      if (droit === "contents") assert.strictEqual(niveau, "read");
    }
  }
});

test("audit-ia.yml : un premier job vérifie le secret ; sans lui, la revue est sautée (dépôt vert)", sauter, () => {
  const w = lire();
  const verif = Object.entries(w.jobs).find(([, job]) => !job.needs);
  assert.ok(verif, "job de vérification attendu");
  const [nomVerif, jobVerif] = verif;
  assert.ok((jobVerif.steps || []).every((e) => !e.uses), "aucune action tierce dans la vérification du secret");
  assert.match(JSON.stringify(jobVerif), /secrets\.CLAUDE_CODE_OAUTH_TOKEN/);
  const revue = Object.values(w.jobs).find((job) => job.needs);
  assert.ok(revue, "job de revue attendu");
  assert.strictEqual([].concat(revue.needs)[0], nomVerif);
  assert.match(String(revue.if), new RegExp(`needs\\.${nomVerif}\\.outputs\\.\\w+ == 'true'`));
});

test("audit-ia.yml : ni brouillon, ni pull request venue d'un fork", sauter, () => {
  const w = lire();
  for (const [nom, job] of Object.entries(w.jobs)) {
    const condition = String(job.if || "");
    assert.match(condition, /github\.event\.pull_request\.draft == false/, `${nom} : brouillons exclus`);
    assert.match(condition, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/, `${nom} : forks exclus`);
  }
  assert.notStrictEqual(String(etapeRevue(w).with.allow_fork_prs || "false"), "true");
});

test("audit-ia.yml : jeton OAuth de l'abonnement, jamais de clé d'API Anthropic", sauter, () => {
  const revue = etapeRevue(lire());
  assert.strictEqual(revue.with.claude_code_oauth_token, "${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}");
  assert.doesNotMatch(texte(), /anthropic_api_key|ANTHROPIC_API_KEY/);
});

test("audit-ia.yml : actions épinglées par SHA, checkout sans jeton gardé", sauter, () => {
  const w = lire();
  for (const job of Object.values(w.jobs)) {
    for (const e of (job.steps || []).filter((x) => x.uses)) {
      assert.match(e.uses, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, `${e.uses} doit être épinglée par SHA`);
      if (/^actions\/checkout@/.test(e.uses)) assert.strictEqual(e.with["persist-credentials"], false);
    }
  }
});

test("audit-ia.yml : l'agent ne fait que lire (Read, Grep, Glob, git diff, git log), avec plafonds", sauter, () => {
  const w = lire();
  const args = String(etapeRevue(w).with.claude_args);
  const autorises = /--allowedTools\s+"([^"]+)"/.exec(args);
  assert.ok(autorises, "--allowedTools attendu");
  const outils = autorises[1].split(",").map((o) => o.trim());
  assert.deepStrictEqual(outils.sort(), ["Bash(git diff:*)", "Bash(git log:*)", "Glob", "Grep", "Read"]);
  const interdits = /--disallowedTools\s+"([^"]+)"/.exec(args);
  assert.ok(interdits, "--disallowedTools attendu");
  // « Bash » tout court ne peut pas être interdit : une interdiction l'emporte sur une autorisation, et git diff
  // serait bloqué. Ce qui n'est pas autorisé est refusé par le mode dontAsk (l'action met « auto » par défaut, qui
  // laisserait passer une commande jugée sûre par sa propre revue).
  for (const outil of ["Edit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "Bash(git push:*)", "Bash(gh:*)", "Bash(curl:*)"]) {
    assert.ok(interdits[1].split(",").map((o) => o.trim()).includes(outil), `${outil} doit être interdit`);
  }
  assert.match(args, /--permission-mode dontAsk/);
  assert.doesNotMatch(args, /bypassPermissions|dangerously|--permission-mode (auto|acceptEdits|default)/);
  const tours = /--max-turns\s+(\d+)/.exec(args);
  assert.ok(tours && Number(tours[1]) > 0 && Number(tours[1]) <= 40, "--max-turns autour de 30");
  for (const [nom, job] of Object.entries(w.jobs)) {
    assert.ok(Number.isInteger(job["timeout-minutes"]) && job["timeout-minutes"] <= 30, `${nom} : timeout-minutes attendu`);
  }
});

test("audit-ia.yml : le prompt prévient de l'injection, suit OWASP et croise docs/OWASP.md", sauter, () => {
  const prompt = String(etapeRevue(lire()).with.prompt);
  assert.match(prompt, /OWASP Top 10/);
  assert.match(prompt, /A01/);
  assert.match(prompt, /A10/);
  assert.match(prompt, /docs\/OWASP\.md/);
  assert.match(prompt, /non fiable/i);
  assert.match(prompt, /injection de prompt/i);
});

test("audit-ia.yml : un seul commentaire de synthèse, et le job échoue sur un constat critique", sauter, () => {
  const w = lire();
  const etapes = Object.values(w.jobs).flatMap((job) => job.steps || []);
  const revue = etapeRevue(w);
  assert.match(String(revue.with.claude_args), /--json-schema/);
  const publier = etapes.find((e) => /gh api/.test(String(e.run || "")) && /comments/.test(String(e.run || "")));
  assert.ok(publier, "étape qui publie le commentaire attendue");
  // Le texte écrit par l'agent passe par une variable d'environnement, jamais collé dans le script (injection).
  assert.doesNotMatch(String(publier.run), /\$\{\{[^}]*structured_output/);
  assert.match(JSON.stringify(publier.env || {}), /structured_output/);
  assert.match(String(publier.run), /audit-ia/, "marqueur pour retrouver et remplacer le commentaire");
  assert.match(String(publier.run), /exit 1/, "échec sur constat critique");
});
