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

/** Arguments d'une option à plusieurs valeurs entre guillemets (--disallowedTools "A,B" "C"). */
function valeurs(args, option) {
  const m = new RegExp(`${option}((?:\\s+"[^"]+")+)`).exec(args);
  assert.ok(m, `${option} attendu`);
  return [...m[1].matchAll(/"([^"]+)"/g)].flatMap((x) => x[1].split(",")).map((o) => o.trim());
}

test("audit-ia.yml : l'agent ne fait que lire (Read, Grep, Glob : ni Bash, ni git, ni gh), avec plafonds", sauter, () => {
  const w = lire();
  const etape = etapeRevue(w);
  const args = String(etape.with.claude_args);
  // git diff --output=… écrit un fichier, git diff --no-index /proc/self/environ lit les jetons : aucun Bash.
  assert.deepStrictEqual(valeurs(args, "--allowedTools").sort(), ["Glob", "Grep", "Read"]);
  const interdits = valeurs(args, "--disallowedTools");
  for (const outil of ["Bash", "Edit", "MultiEdit", "Write", "NotebookEdit", "WebFetch", "WebSearch", "Task"]) {
    assert.ok(interdits.includes(outil), `${outil} doit être interdit`);
  }
  // Les jetons restent dans l'environnement du processus de l'agent : /proc et /sys interdits (« // » = chemin absolu).
  assert.ok(interdits.includes("Read(//proc/**)"), "Read(//proc/**) doit être interdit");
  assert.ok(interdits.includes("Read(//sys/**)"), "Read(//sys/**) doit être interdit");
  assert.doesNotMatch(args, /Bash\(/, "aucune règle Bash(...)");
  // dontAsk : ce qui n'est pas autorisé est refusé (l'action met « auto » par défaut, qui laisserait passer une
  // commande jugée sûre par sa propre revue).
  assert.match(args, /--permission-mode dontAsk/);
  assert.doesNotMatch(args, /bypassPermissions|dangerously|--permission-mode (auto|acceptEdits|default)/);
  assert.strictEqual(String((etape.env || {}).CLAUDE_CODE_SUBPROCESS_ENV_SCRUB), "1");
  const tours = /--max-turns\s+(\d+)/.exec(args);
  assert.ok(tours && Number(tours[1]) > 0 && Number(tours[1]) <= 40, "--max-turns autour de 30");
  for (const [nom, job] of Object.entries(w.jobs)) {
    assert.ok(Number.isInteger(job["timeout-minutes"]) && job["timeout-minutes"] <= 30, `${nom} : timeout-minutes attendu`);
  }
});

test("audit-ia.yml : diff et commits préparés par une étape shell, configuration d'agent de la PR retirée", sauter, () => {
  const w = lire();
  const etapes = Object.values(w.jobs).flatMap((job) => job.steps || []);
  const indexRevue = etapes.indexOf(etapeRevue(w));
  const prep = etapes.slice(0, indexRevue).find((e) => /pr\.diff/.test(String(e.run || "")));
  assert.ok(prep, "étape qui prépare pr.diff avant l'action attendue");
  const run = String(prep.run);
  assert.match(run, /git diff --no-ext-diff --no-textconv[^\n]*> \.audit-ia\/pr\.diff/);
  assert.match(run, /git log[^\n]*> \.audit-ia\/pr\.log/);
  assert.match(run, /"\$BASE_SHA\.\.\.\$HEAD_SHA"/, "SHA passés par l'environnement");
  assert.match(JSON.stringify(prep.env || {}), /pull_request\.base\.sha/);
  // À toute profondeur : CLAUDE.md, AGENTS.md, .mcp.json, dossiers .claude, liens symboliques.
  assert.ok(run.includes("find . \\( -name CLAUDE.md -o -name AGENTS.md -o -name .mcp.json \\) -not -path './.git/*' -delete"));
  assert.ok(run.includes("find . -type d -name .claude -not -path './.git/*' -prune -exec rm -rf {} +"));
  assert.ok(run.includes("find . -type l -not -path './.git/*' -delete"));
  const prompt = String(etapeRevue(w).with.prompt);
  assert.match(prompt, /\.audit-ia\/pr\.diff/);
  assert.doesNotMatch(prompt, /git (diff|log) /, "le prompt ne doit pas proposer de commande git");
});

test("audit-ia.yml : aucun texte de la PR ni expression ${{ }} dans un bloc run:", sauter, () => {
  const w = lire();
  assert.doesNotMatch(texte(), /pull_request\.(title|body)|head_ref|head\.ref|head\.label/);
  for (const [nom, job] of Object.entries(w.jobs)) {
    for (const e of job.steps || []) {
      if (e.run) assert.doesNotMatch(String(e.run), /\$\{\{/, `${nom} : ${e.name || e.id} passe ses valeurs par env`);
    }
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

/** L'étape qui publie le commentaire. */
function etapePublier(workflow) {
  const etapes = Object.values(workflow.jobs).flatMap((job) => job.steps || []);
  const publier = etapes.find((e) => /gh api/.test(String(e.run || "")) && /comments/.test(String(e.run || "")));
  assert.ok(publier, "étape qui publie le commentaire attendue");
  return publier;
}

test("audit-ia.yml : un seul commentaire de synthèse, refus des jetons, échec sur résultat invalide ou critique", sauter, () => {
  const w = lire();
  const schema = JSON.parse(/--json-schema\s+'([^']+)'/.exec(String(etapeRevue(w).with.claude_args))[1]);
  assert.strictEqual(schema.additionalProperties, false, "schéma strict");
  assert.deepStrictEqual([...schema.required].sort(), ["critical", "high", "low", "medium", "summary_markdown"]);
  const publier = etapePublier(w);
  const run = String(publier.run);
  // Le texte écrit par l'agent passe par une variable d'environnement, jamais collé dans le script (injection).
  assert.doesNotMatch(run, /\$\{\{/);
  assert.match(JSON.stringify(publier.env || {}), /structured_output/);
  assert.match(run, /<!-- audit-ia -->/, "marqueur pour retrouver et remplacer le commentaire");
  assert.match(run, /\.summary_markdown/);
  for (const motif of ["sk-ant-", "ghp_", "ghs_", "github_pat_"]) assert.ok(run.includes(motif), `refus de ${motif}`);
  assert.match(run, /exit 1/, "échec sur constat critique");
  assert.doesNotMatch(String(publier.if || ""), /always\(\)/);
});

// Exécute le vrai bloc run: avec un faux « gh » : textes piégés (backticks, apostrophes, $( ) publiés tels quels,
// jamais exécutés ; résultat vide, invalide ou contenant un jeton => échec sans publication.
const outilsShell = (() => {
  if (process.platform === "win32") return false;
  const { spawnSync } = require("child_process");
  return ["bash", "jq"].every((o) => spawnSync("sh", ["-c", `command -v ${o}`]).status === 0);
})();

function publierAvec(resultat, commentairesExistants = "[]") {
  const { spawnSync } = require("child_process");
  const os = require("os");
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "audit-ia-"));
  const journal = path.join(dossier, "journal");
  const faux = path.join(dossier, "gh");
  fs.writeFileSync(
    faux,
    `#!/usr/bin/env bash
echo "gh $*" >> "${journal}"
for a in "$@"; do [ "$prev" = "--input" ] && cat "$a" >> "${journal}.corps"; prev="$a"; done
if [ "$2" = "--paginate" ]; then printf '%s' '${commentairesExistants}' | jq -r '.[] | select(.user.login == "github-actions[bot]" and (.body | startswith("<!-- audit-ia -->"))) | .id'; fi
`,
    { mode: 0o755 },
  );
  const sortie = spawnSync("bash", ["-c", String(etapePublier(lire()).run)], {
    env: { PATH: `${dossier}:${process.env.PATH}`, RESULTAT: resultat, PR: "7", GITHUB_REPOSITORY: "a/b", TMPDIR: dossier },
    encoding: "utf8",
    cwd: dossier,
  });
  const lireSi = (f) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
  const r = { code: sortie.status, appels: lireSi(journal), corps: lireSi(`${journal}.corps`), stderr: sortie.stderr, stdout: sortie.stdout, piege: fs.existsSync(path.join(dossier, "piege")) };
  fs.rmSync(dossier, { recursive: true, force: true });
  return r;
}

const sauterShell = { skip: (!yaml && "js-yaml absent") || (!outilsShell && "bash ou jq absent (ou Windows)") };

test("audit-ia.yml (exécution) : texte piégé publié tel quel, jamais exécuté", sauterShell, () => {
  const piege = "Rien à signaler `id` $(touch piege) `touch piege` l'apostrophe \"guillemets\" ${HOME}";
  const r = publierAvec(JSON.stringify({ critical: 0, high: 1, medium: 0, low: 0, summary_markdown: piege }));
  assert.strictEqual(r.code, 0, r.stderr);
  assert.match(r.appels, /-X POST repos\/a\/b\/issues\/7\/comments/);
  const corps = JSON.parse(r.corps).body;
  assert.ok(corps.startsWith("<!-- audit-ia -->\n"));
  assert.ok(corps.includes(piege), "texte publié à l'identique");
  assert.strictEqual(r.piege, false, "rien n'a été exécuté");
});

test("audit-ia.yml (exécution) : commentaire existant mis à jour, constat critique => échec", sauterShell, () => {
  const existants = JSON.stringify([{ id: 42, user: { login: "github-actions[bot]" }, body: "<!-- audit-ia -->\nancien" }]);
  const r = publierAvec(JSON.stringify({ critical: 2, high: 0, medium: 0, low: 0, summary_markdown: "Deux failles" }), existants);
  assert.strictEqual(r.code, 1);
  assert.match(r.appels, /-X PATCH repos\/a\/b\/issues\/comments\/42/);
  assert.doesNotMatch(r.appels, /-X POST/);
});

test("audit-ia.yml (exécution) : vide, invalide ou jeton dans le texte => échec sans publication", sauterShell, () => {
  const cas = [
    "",
    "pas du json",
    JSON.stringify({ critical: -1, high: 0, medium: 0, low: 0, summary_markdown: "x" }),
    JSON.stringify({ critical: 0, high: 0, medium: 0, low: 0 }),
    JSON.stringify({ critical: 0, high: 0, medium: 0, low: 0, summary_markdown: "" }),
    ...["sk-ant-oat01-abc", "ghp_abc", "ghs_abc", "github_pat_abc"].map((j) =>
      JSON.stringify({ critical: 0, high: 0, medium: 0, low: 0, summary_markdown: `fuite ${j}` }),
    ),
  ];
  for (const resultat of cas) {
    const r = publierAvec(resultat);
    assert.notStrictEqual(r.code, 0, `doit échouer : ${resultat}`);
    assert.doesNotMatch(r.appels, /-X (POST|PATCH)/, `rien publié : ${resultat}`);
  }
});
