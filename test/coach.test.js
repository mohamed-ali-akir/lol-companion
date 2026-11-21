// Tests de la liaison avec LoL Coach IA (coach.js), avec un faux coach (aucun appel réseau).
const test = require("node:test");
const assert = require("node:assert");
const { creerCoach, normaliserReglagesCoach, ErreurCoach, PORT_PAR_DEFAUT, TAILLE_MAX } = require("../coach.js");

const JETON = "jeton-du-coach-0123456789";
const PUUID = "p".repeat(40);
const MOI = { nom: "Moi", tag: "EUW" };

/** Faux coffre du système : « chiffre » en base64 (les tests ne vérifient pas le chiffrement d'Electron). */
const chiffrer = (texte) => Buffer.from(`coffre:${texte}`).toString("base64");
const dechiffrer = (base64) => {
  const clair = Buffer.from(base64, "base64").toString();
  return clair.startsWith("coffre:") ? clair.slice(7) : null;
};

/**
 * Faux coach : routes = { "GET /status": corps | { status, corps } | Error | fonction(options) }.
 * appels garde chaque demande reçue (adresse, méthode, en-têtes, corps).
 */
function fauxCoach(routes = {}) {
  const appels = [];
  const appeler = async (adresse, options) => {
    const url = new URL(adresse);
    appels.push({ adresse, hote: url.hostname, port: url.port, chemin: url.pathname + url.search, options });
    let reponse = routes[`${options.method} ${url.pathname}`];
    if (typeof reponse === "function") reponse = reponse(options);
    if (reponse instanceof Error) throw reponse;
    if (reponse === undefined) reponse = { status: 404, corps: { detail: "Not Found" } };
    const { status = 200, corps = reponse, brut = null, taille = null } = reponse && reponse.status ? reponse : {};
    const texte = brut !== null ? brut : JSON.stringify(corps);
    return { ok: status >= 200 && status < 300, status, headers: { get: (nom) => (nom === "content-length" && taille !== null ? String(taille) : null) }, text: async () => texte };
  };
  return { appels, appeler };
}

/** Coach branché sur un faux coach, avec des réglages en mémoire. */
function nouveauCoach(routes = {}, { reglages = { jetonChiffre: chiffrer(JETON), joueur: { riotId: "Moi#EUW", puuid: PUUID } }, coffre = true } = {}) {
  const site = fauxCoach(routes);
  let enregistres = normaliserReglagesCoach(reglages);
  const coach = creerCoach({
    reglages: () => enregistres,
    enregistrerReglages: (r) => (enregistres = normaliserReglagesCoach(r)),
    chiffrer: coffre ? chiffrer : () => null,
    dechiffrer,
    appeler: site.appeler,
  });
  return { coach, appels: site.appels, reglages: () => enregistres };
}

const STATUT = { api_version: "1", models: { reperes: true, victoire: true }, llm: null, riot_sync: true };
const CONSTAT = { metric: "cs_per_min", label: "Farm par minute", family_label: "Farm", value_text: "4,6 /min", reference_text: "6,1 /min", percentile: 7.4, advice: "Reviens sur une vague.", drill: "10 minutes par jour." };
const ROUTES_BILAN = {
  "GET /status": STATUT,
  [`GET /players/${PUUID}/diagnostic`]: { text: "Diagnostic au poste de mid : 30 parties.\nFiabilité : bonne.", diagnostic: { role: "MIDDLE", n_games: 30, wins: 10, reliability: "bonne", priorities: [CONSTAT], strengths: [] } },
  [`GET /players/${PUUID}/goals`]: [{ id: 3, label: "Farm par minute", baseline_text: "4,6 /min", target_text: "5,3 /min", window_games: 10, games_played: 4, current_text: "5,1 /min", status: "actif", on_track: false }],
  [`GET /players/${PUUID}/goals/proposals`]: [{ metric: "deaths_per_10", label: "Morts par 10 minutes", baseline_text: "1,3", target_text: "1,1", window_games: 10 }],
  [`GET /players/${PUUID}/matches`]: [{ match_id: "EUW1_7", game_creation: 1780000000000, duration: "29:12", champion: "Ahri", win: false, kills: 1, deaths: 7, assists: 3 }, { match_id: "../evasion" }],
};

test("réglages : port par défaut, valeurs folles ignorées, jeton chiffré et compte gardés seulement s'ils sont bien formés", () => {
  assert.deepStrictEqual(normaliserReglagesCoach(undefined), { port: PORT_PAR_DEFAUT, jetonChiffre: null, joueur: null });
  assert.deepStrictEqual(normaliserReglagesCoach({ port: 80, jetonChiffre: "pas du base64 !", joueur: { riotId: "SansTag", puuid: PUUID } }), { port: 8765, jetonChiffre: null, joueur: null });
  assert.deepStrictEqual(normaliserReglagesCoach({ port: 9000, jetonChiffre: "YWJj", joueur: { riotId: "Moi#EUW", puuid: PUUID, autre: 1 }, bizarre: true }), {
    port: 9000,
    jetonChiffre: "YWJj",
    joueur: { riotId: "Moi#EUW", puuid: PUUID },
  });
  assert.strictEqual(normaliserReglagesCoach({ joueur: { riotId: "Moi#EUW", puuid: "../../etc" } }).joueur, null);
});

test("jeton : chiffré avant d'être enregistré, jamais renvoyé à la page, gardé si le champ est laissé vide", () => {
  const { coach, reglages } = nouveauCoach({}, { reglages: {} });
  assert.deepStrictEqual(coach.lire(), { port: 8765, jetonEnregistre: false });

  const reponse = coach.enregistrer({ port: 9100, jeton: `  ${JETON}  ` });
  assert.deepStrictEqual(reponse, { port: 9100, jetonEnregistre: true, jetonProtege: true });
  assert.ok(!JSON.stringify(reponse).includes(JETON), "le jeton ne revient jamais vers la page");
  assert.ok(!JSON.stringify(reglages()).includes(JETON), "le jeton n'est jamais écrit en clair");
  assert.strictEqual(dechiffrer(reglages().jetonChiffre), JETON);

  coach.enregistrer({ port: 9200, jeton: "" }); // champ vide : on ne change que le port
  assert.strictEqual(dechiffrer(reglages().jetonChiffre), JETON);
  assert.strictEqual(reglages().port, 9200);

  for (const mauvais of [{ port: 80, jeton: JETON }, { port: "abc" }, { port: 9000, jeton: "court" }, { port: 9000, jeton: "avec espace au milieu du jeton" }, null]) {
    assert.throws(() => coach.enregistrer(mauvais), ErreurCoach);
  }
});

test("système sans coffre : le jeton n'est pas écrit sur le disque, mais sert jusqu'à la fermeture de l'appli", async () => {
  const { coach, reglages, appels } = nouveauCoach({ "GET /status": STATUT }, { reglages: {}, coffre: false });
  assert.deepStrictEqual(coach.enregistrer({ port: 8765, jeton: JETON }), { port: 8765, jetonEnregistre: true, jetonProtege: false });
  assert.strictEqual(reglages().jetonChiffre, null);
  await coach.bilan(MOI);
  assert.strictEqual(appels[0].options.headers.Authorization, `Bearer ${JETON}`);
});

test("appels : toujours vers 127.0.0.1, avec le jeton, sans jamais suivre une redirection, avec un délai maximal", async () => {
  const { coach, appels } = nouveauCoach(ROUTES_BILAN, { reglages: { port: 9100, jetonChiffre: chiffrer(JETON), joueur: { riotId: "Moi#EUW", puuid: PUUID } } });
  await coach.bilan(MOI);
  assert.strictEqual(appels.length, 5);
  for (const appel of appels) {
    assert.strictEqual(appel.hote, "127.0.0.1");
    assert.strictEqual(appel.port, "9100");
    assert.strictEqual(appel.options.headers.Authorization, `Bearer ${JETON}`);
    assert.strictEqual(appel.options.redirect, "error");
    assert.ok(appel.options.signal instanceof AbortSignal);
  }
});

test("bilan : diagnostic, objectifs, propositions et parties relus champ par champ", async () => {
  const { coach } = nouveauCoach(ROUTES_BILAN);
  const bilan = await coach.bilan(MOI);
  assert.deepStrictEqual(bilan.etat, { modeles: true, ia: null, synchro: true });
  assert.strictEqual(bilan.synchronise, true);
  assert.strictEqual(bilan.diagnostic.parties, 30);
  assert.deepStrictEqual(bilan.diagnostic.priorites, [
    { statistique: "cs_per_min", nom: "Farm par minute", theme: "Farm", valeur: "4,6 /min", repere: "6,1 /min", rang: 7.4, conseil: "Reviens sur une vague.", exercice: "10 minutes par jour." },
  ]);
  assert.deepStrictEqual(bilan.objectifs, [{ id: 3, nom: "Farm par minute", depart: "4,6 /min", cible: "5,3 /min", surParties: 10, jouees: 4, actuel: "5,1 /min", statut: "actif", tenu: false }]);
  assert.deepStrictEqual(bilan.propositions, [{ statistique: "deaths_per_10", nom: "Morts par 10 minutes", depart: "1,3", cible: "1,1", surParties: 10 }]);
  // La partie à l'identifiant suspect est écartée.
  assert.deepStrictEqual(bilan.parties, [{ id: "EUW1_7", date: 1780000000000, duree: "29:12", champion: "Ahri", victoire: false, kda: "1/7/3" }]);
});

test("bilan : réponse abîmée ou piégée du coach -> valeurs neutres, jamais d'erreur ni de champ inattendu", async () => {
  const { coach } = nouveauCoach({
    ...ROUTES_BILAN,
    [`GET /players/${PUUID}/diagnostic`]: { text: 42, diagnostic: { n_games: "beaucoup", priorities: [null, "x", { label: "x".repeat(5000), percentile: "NaN", __proto__: { piege: 1 } }], strengths: "non" } },
  });
  const bilan = await coach.bilan(MOI);
  assert.strictEqual(bilan.diagnostic.texte, "");
  assert.strictEqual(bilan.diagnostic.parties, 0);
  assert.strictEqual(bilan.diagnostic.priorites.length, 1);
  assert.strictEqual(bilan.diagnostic.priorites[0].nom.length, 120); // texte borné
  assert.strictEqual(bilan.diagnostic.priorites[0].rang, null);
  assert.deepStrictEqual(Object.keys(bilan.diagnostic.priorites[0]).sort(), ["conseil", "exercice", "nom", "rang", "repere", "statistique", "theme", "valeur"]);
  assert.deepStrictEqual(bilan.diagnostic.pointsForts, []);
});

test("bilan : pas assez de parties -> message du coach, le reste s'affiche quand même", async () => {
  const { coach } = nouveauCoach({ ...ROUTES_BILAN, [`GET /players/${PUUID}/diagnostic`]: { status: 409, corps: { detail: "Seulement 2 parties à ce rôle : il en faut au moins 5." } } });
  const bilan = await coach.bilan(MOI);
  assert.strictEqual(bilan.diagnostic, null);
  assert.strictEqual(bilan.messageDiagnostic, "Seulement 2 parties à ce rôle : il en faut au moins 5.");
  assert.strictEqual(bilan.parties.length, 1);
});

test("bilan : compte jamais synchronisé (ou autre compte) -> on le dit, sans rien demander sur le joueur", async () => {
  const { coach, appels } = nouveauCoach(ROUTES_BILAN);
  assert.deepStrictEqual(await coach.bilan({ nom: "Autre", tag: "EUW" }), { etat: { modeles: true, ia: null, synchro: true }, synchronise: false });
  assert.deepStrictEqual(appels.map((a) => a.chemin), ["/status"]);
  // Le Riot ID se compare sans tenir compte des majuscules.
  assert.strictEqual((await coach.bilan({ nom: "MOI", tag: "euw" })).synchronise, true);
});

test("erreurs : coach arrêté, jeton absent ou refusé, réponse illisible, trop grosse ou trop lente -> messages clairs", async () => {
  const cas = [
    [{ "GET /status": new TypeError("fetch failed") }, /lance « lolcoach-api »/, "arrete"],
    [{ "GET /status": { status: 401, corps: { detail: "Jeton d'accès absent ou invalide." } } }, /refuse ce jeton/, "jeton"],
    [{ "GET /status": { status: 200, brut: "<html>autre programme</html>" } }, /Réponse illisible/, null],
    [{ "GET /status": { status: 200, corps: {}, taille: TAILLE_MAX + 1 } }, /anormalement grosse/, null],
    [{ "GET /status": { status: 200, brut: `"${"x".repeat(TAILLE_MAX)}"` } }, /anormalement grosse/, null],
    [{ "GET /status": Object.assign(new Error("délai"), { name: "TimeoutError" }) }, /trop de temps/, null],
    [{ "GET /status": { status: 500, corps: { detail: [{ msg: "interne" }] } } }, /code 500/, null],
  ];
  for (const [routes, message, probleme] of cas) {
    const { coach } = nouveauCoach(routes);
    await assert.rejects(coach.bilan(MOI), (erreur) => erreur instanceof ErreurCoach && message.test(erreur.message) && erreur.probleme === probleme, String(message));
  }
  const sansJeton = nouveauCoach({}, { reglages: {} });
  await assert.rejects(sansJeton.coach.bilan(MOI), (erreur) => erreur instanceof ErreurCoach && erreur.probleme === "jeton");
  assert.strictEqual(sansJeton.appels.length, 0, "sans jeton, rien n'est envoyé");
  const jetonAbime = nouveauCoach({}, { reglages: { jetonChiffre: "YWJj" } });
  await assert.rejects(jetonAbime.coach.bilan(MOI), /illisible : colle-le à nouveau/);
  // Une panne pendant le bilan (pas un simple refus du coach) remonte, au lieu d'afficher un onglet à moitié vide.
  const panne = nouveauCoach({ ...ROUTES_BILAN, [`GET /players/${PUUID}/goals`]: new TypeError("fetch failed") });
  await assert.rejects(panne.coach.bilan(MOI), /lance « lolcoach-api »/);
});

test("synchronisation : envoie le Riot ID, retient l'identifiant du compte chez le coach", async () => {
  const { coach, appels, reglages } = nouveauCoach({ "POST /players/sync": { puuid: PUUID, saved: 12, already_known: 8, rejected: 1 } }, { reglages: { jetonChiffre: chiffrer(JETON) } });
  assert.deepStrictEqual(await coach.synchroniser(MOI), { nouvelles: 12, connues: 8, ecartees: 1 });
  assert.deepStrictEqual(JSON.parse(appels[0].options.body), { riot_id: "Moi#EUW", count: 20 });
  assert.strictEqual(appels[0].options.headers["Content-Type"], "application/json");
  assert.deepStrictEqual(reglages().joueur, { riotId: "Moi#EUW", puuid: PUUID });

  for (const compte of [null, {}, { nom: "Moi" }, { nom: "x".repeat(40), tag: "EUW" }, { nom: 42, tag: "EUW" }]) {
    await assert.rejects(coach.synchroniser(compte), /Ouvre le client League/);
  }
  const bizarre = nouveauCoach({ "POST /players/sync": { puuid: "../../ailleurs", saved: 1 } });
  await assert.rejects(bizarre.coach.synchroniser(MOI), /Réponse inattendue/);
  const refuse = nouveauCoach({ "POST /players/sync": { status: 404, corps: { detail: "Joueur introuvable chez Riot." } } });
  await assert.rejects(refuse.coach.synchroniser(MOI), /Joueur introuvable chez Riot\./);
});

test("rapport : dernière partie ou partie choisie, réécriture par l'IA sur demande, identifiant vérifié", async () => {
  const corps = { text: "Partie du 13/06/2026 : Ahri (mid), défaite en 29:12, 1/7/3.", rewritten: false, note: null };
  const { coach, appels } = nouveauCoach({ [`GET /players/${PUUID}/report`]: corps, [`GET /players/${PUUID}/matches/EUW1_7/report`]: { ...corps, rewritten: true } });
  assert.deepStrictEqual(await coach.rapport({ compte: MOI }), { texte: corps.text, reecrit: false, note: null });
  assert.strictEqual((await coach.rapport({ compte: MOI, partie: "EUW1_7", ia: true })).reecrit, true);
  assert.deepStrictEqual(appels.map((a) => a.chemin), [`/players/${PUUID}/report?rewrite=false`, `/players/${PUUID}/matches/EUW1_7/report?rewrite=true`]);

  for (const partie of ["../../secret", "EUW1_7/../x", "euw1_7", 42, ""]) {
    if (partie === "") continue; // chaîne vide : traitée comme « dernière partie »
    await assert.rejects(coach.rapport({ compte: MOI, partie }), /Partie inconnue/);
  }
  await assert.rejects(coach.rapport({ compte: { nom: "Autre", tag: "EUW" } }), /Synchroniser mes parties/);
  await assert.rejects(coach.rapport(null), /Ouvre le client League/);
  assert.strictEqual(appels.length, 2, "aucune demande invalide n'est partie");
});

test("objectifs : création et abandon, demandes vérifiées avant d'être envoyées", async () => {
  const { coach, appels } = nouveauCoach({ [`POST /players/${PUUID}/goals`]: { status: 201, corps: { id: 5 } }, [`DELETE /players/${PUUID}/goals/5`]: { dropped: true } });
  assert.deepStrictEqual(await coach.creerObjectif({ compte: MOI, statistique: "cs_per_min" }), { id: 5 });
  assert.deepStrictEqual(JSON.parse(appels[0].options.body), { metric: "cs_per_min" });
  assert.deepStrictEqual(await coach.abandonnerObjectif({ compte: MOI, id: 5 }), { abandonne: true });
  assert.strictEqual(appels[1].options.method, "DELETE");

  for (const statistique of ["CS", "a/b", "x".repeat(40), null]) await assert.rejects(coach.creerObjectif({ compte: MOI, statistique }), /Statistique inconnue/);
  for (const id of [0, -1, 1.5, "5", null]) await assert.rejects(coach.abandonnerObjectif({ compte: MOI, id }), /Objectif inconnu/);
  assert.strictEqual(appels.length, 2);
  const refuse = nouveauCoach({ [`POST /players/${PUUID}/goals`]: { status: 400, corps: { detail: "Un objectif est déjà en cours sur « Farm par minute »." } } });
  await assert.rejects(refuse.coach.creerObjectif({ compte: MOI, statistique: "cs_per_min" }), /déjà en cours/);
});

test("bilan : une panne d'une partie de l'onglet est dite, pas transformée en liste vide", async () => {
  const joueur = `/players/${PUUID}`;
  const pannes = [
    [{ [`GET ${joueur}/goals`]: { status: 500, brut: "Internal Server Error" } }, /code 500/],
    [{ [`GET ${joueur}/goals`]: { pas: "une liste" } }, /Réponse illisible/],
    [{ [`GET ${joueur}/matches`]: Object.assign(new Error("délai"), { name: "TimeoutError" }) }, /trop de temps/],
    [{ [`GET ${joueur}/goals/proposals`]: { status: 200, brut: "null" } }, /Réponse illisible/],
    [{ [`GET ${joueur}/diagnostic`]: { status: 500, corps: { erreur: "sans explication" } } }, /code 500/],
  ];
  for (const [routes, message] of pannes) {
    const { coach } = nouveauCoach({ ...ROUTES_BILAN, ...routes });
    await assert.rejects(coach.bilan(MOI), (erreur) => erreur instanceof ErreurCoach && message.test(erreur.message), String(message));
  }
  // Un refus que le coach explique, lui, laisse le reste s'afficher (ici : pas de proposition possible).
  const refus = nouveauCoach({ ...ROUTES_BILAN, [`GET ${joueur}/goals/proposals`]: { status: 409, corps: { detail: "Seulement 2 parties à ce rôle." } } });
  const bilan = await refus.coach.bilan(MOI);
  assert.deepStrictEqual(bilan.propositions, []);
  assert.strictEqual(bilan.objectifs.length, 1);
});

test("réponses inattendues : jamais d'erreur technique, le code de la réponse passe avant son contenu", async () => {
  // « null » est du JSON valide : il ne doit pas devenir « Cannot read properties of null ».
  for (const [route, appel] of [
    ["GET /status", (c) => c.bilan(MOI)],
    ["POST /players/sync", (c) => c.synchroniser(MOI)],
    [`GET /players/${PUUID}/report`, (c) => c.rapport({ compte: MOI })],
    [`POST /players/${PUUID}/goals`, (c) => c.creerObjectif({ compte: MOI, statistique: "cs_per_min" })],
  ]) {
    const { coach } = nouveauCoach({ [route]: { status: 200, brut: "null" } });
    await assert.rejects(appel(coach), (erreur) => erreur instanceof ErreurCoach && /Réponse illisible/.test(erreur.message), route);
  }
  // Refus du jeton ou panne du serveur en texte brut (pas en JSON) : le bon message quand même.
  const refuse = nouveauCoach({ "GET /status": { status: 401, brut: "Unauthorized" } });
  await assert.rejects(refuse.coach.bilan(MOI), (erreur) => erreur.probleme === "jeton" && /refuse ce jeton/.test(erreur.message));
  const panne = nouveauCoach({ "GET /status": { status: 500, brut: "Internal Server Error" } });
  await assert.rejects(panne.coach.bilan(MOI), /Le coach a répondu une erreur \(code 500\)/);
  // Refus expliqué : le message du coach, marqué « refus ».
  const explique = nouveauCoach({ "GET /status": { status: 503, corps: { detail: "Modèles absents : lance lolcoach-entrainer." } } });
  await assert.rejects(explique.coach.bilan(MOI), (erreur) => erreur.probleme === "refus" && erreur.message === "Modèles absents : lance lolcoach-entrainer.");
});

test("objectifs finis : les derniers atteints ou manqués restent affichés, pas les abandonnés", async () => {
  const objectif = (id, status) => ({ id, label: `Objectif ${id}`, baseline_text: "1", target_text: "2", window_games: 10, games_played: 10, current_text: "2", status, on_track: true });
  const { coach, appels } = nouveauCoach({
    ...ROUTES_BILAN,
    [`GET /players/${PUUID}/goals`]: [objectif(1, "atteint"), objectif(2, "manque"), objectif(3, "abandonne"), objectif(4, "atteint"), objectif(5, "atteint"), objectif(6, "actif")],
  });
  const bilan = await coach.bilan(MOI);
  assert.deepStrictEqual(bilan.objectifs.map((o) => [o.id, o.statut]), [[6, "actif"], [2, "manque"], [4, "atteint"], [5, "atteint"]]);
  assert.ok(appels.some((a) => a.chemin === `/players/${PUUID}/goals?history=true`), "l'historique est demandé au coach");
});

test("réponse sans fin : la lecture est coupée à la limite, la mémoire ne se remplit pas", async () => {
  const http = require("http");
  let envoyes = 0;
  let coupee = false;
  const bloc = Buffer.alloc(64 * 1024, "x");
  // Vrai serveur local qui envoie un flux infini, sans annoncer de taille (comme un programme malveillant sur le port).
  const serveur = http.createServer((requete, reponse) => {
    reponse.writeHead(200, { "Content-Type": "application/json" });
    const envoyer = () => {
      while (!coupee && reponse.write(bloc)) envoyes += bloc.length;
      envoyes += bloc.length;
    };
    reponse.on("drain", envoyer);
    reponse.on("close", () => (coupee = true));
    envoyer();
  });
  await new Promise((pret) => serveur.listen(0, "127.0.0.1", pret));
  try {
    let reglages = normaliserReglagesCoach({ port: serveur.address().port, jetonChiffre: chiffrer(JETON) });
    const coach = creerCoach({ reglages: () => reglages, enregistrerReglages: (r) => (reglages = normaliserReglagesCoach(r)), chiffrer, dechiffrer });
    await assert.rejects(coach.bilan(MOI), /anormalement grosse/);
    await new Promise((suite) => setTimeout(suite, 200));
    assert.strictEqual(coupee, true, "la connexion est fermée dès la limite dépassée");
    assert.ok(envoyes < 20 * TAILLE_MAX, `lecture coupée tôt (${Math.round(envoyes / 1024 / 1024)} Mo envoyés avant la coupure)`);
  } finally {
    serveur.closeAllConnections();
    await new Promise((ferme) => serveur.close(ferme));
  }
});
