// Mode Deadlock : lecteur de deadlock-api.com (faux Internet), fichier deadlock.json, et le service (deadlock.js)
// avec un faux jeu, un faux lecteur et un faux disque : sans Deadlock, sans Steam et sans Internet.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const A = require("../deadlock/deadlock-api.js");
const D = require("../deadlock/deadlock-donnees.js");
const { creerDeadlock, normaliserReglagesDeadlock, MESSAGE_AUCUNE_PARTIE } = require("../deadlock/deadlock.js");
const { IDENTITE } = require("../appli/internet.js");
const { ecrirePngGris } = require("../en-jeu/image.js");

// --- Lecteur de deadlock-api.com -----------------------------------------------------------------------

/** Faux Internet : répond selon le chemin de l'adresse, et garde chaque demande. */
function fauxInternet(reponses) {
  const demandes = [];
  const appeler = async (adresse, options) => {
    const url = new URL(adresse);
    demandes.push({ url, options });
    const r = reponses[url.pathname];
    if (r instanceof Error) throw r;
    if (typeof r === "number") return new Response("", { status: r });
    return new Response(typeof r === "string" ? r : JSON.stringify(r === undefined ? [] : r));
  };
  return { demandes, appeler };
}

const MAINTENANT = Date.UTC(2026, 9, 27, 15, 30); // 27/10/2026 15:30 UTC

test("lecteur : bonnes adresses, User-Agent honnête, période arrondie au jour, rien de personnel en trop", async () => {
  const net = fauxInternet({ "/v1/assets/heroes": [{ id: 1, name: "Infernus" }], "/v1/players/123/match-history": [{ match_id: 9, hero_id: 1, start_time: 100 }] });
  const l = A.creerLecteurDeadlock({ appeler: net.appeler, maintenant: () => MAINTENANT });
  assert.deepStrictEqual([...(await l.heros()).values()], [{ id: 1, nom: "Infernus" }]);
  assert.deepStrictEqual((await l.historique(123)).map((p) => p.id), [9]);
  await l.statsHeros({ rang: 8 });
  await l.statsObjets(1);
  await l.mesStatsHeros(123);
  const [heros, historique, stats, objets, mes] = net.demandes;
  assert.strictEqual(heros.url.origin, "https://api.deadlock-api.com");
  assert.strictEqual(heros.options.headers["User-Agent"], IDENTITE);
  assert.ok(heros.options.signal, "délai maximal");
  assert.strictEqual(historique.url.pathname, "/v1/players/123/match-history");
  const minuitUtc = Date.UTC(2026, 9, 27) / 1000;
  assert.strictEqual(stats.url.searchParams.get("min_unix_timestamp"), String(minuitUtc - 14 * 86400), "14 jours, depuis minuit : le cache sert toute la journée");
  assert.strictEqual(stats.url.searchParams.get("min_average_badge"), "80");
  assert.strictEqual(objets.url.searchParams.get("hero_id"), "1");
  assert.strictEqual(objets.url.searchParams.get("min_unix_timestamp"), String(minuitUtc - 30 * 86400));
  assert.strictEqual(objets.url.searchParams.has("min_average_badge"), false, "tous les niveaux : pas de paramètre");
  assert.strictEqual(mes.url.searchParams.get("account_ids"), "123");
});

test("lecteur : cache de 3 h pour les stats, 5 min pour ton historique", async () => {
  let heure = MAINTENANT;
  const net = fauxInternet({});
  const l = A.creerLecteurDeadlock({ appeler: net.appeler, maintenant: () => heure });
  await l.heros();
  await l.historique(123);
  heure += 4 * 60 * 1000;
  await l.heros();
  await l.historique(123);
  assert.strictEqual(net.demandes.length, 2, "rien de relu après 4 min");
  heure += 2 * 60 * 1000;
  await l.heros();
  await l.historique(123);
  assert.deepStrictEqual(net.demandes.map((d) => d.url.pathname), ["/v1/assets/heroes", "/v1/players/123/match-history", "/v1/players/123/match-history"]);
});

test("lecteur : erreurs claires (pas d'Internet, site surchargé, réponse illisible, compte ou héros invalide)", async () => {
  const l = (r) => A.creerLecteurDeadlock({ appeler: fauxInternet({ "/v1/assets/heroes": r }).appeler, maintenant: () => MAINTENANT });
  const cas = [[new TypeError("fetch failed"), /ne répond pas/], [503, /surchargé/], [500, /code 500/], ["<html>", /illisible/]];
  for (const [reponse, attendu] of cas) {
    await assert.rejects(l(reponse).heros(), (e) => e instanceof A.ErreurDeadlockApi && attendu.test(e.message), String(attendu));
  }
  await assert.rejects(l([]).historique(0), /Compte Steam introuvable/);
  await assert.rejects(l([]).historique("123"), /Compte Steam introuvable/);
  await assert.rejects(l([]).statsObjets(-1), /Héros inconnu/);
  // Un échec n'est pas gardé : la demande suivante réessaie
  let fois = 0;
  const lecteur = A.creerLecteurDeadlock({ appeler: async () => (++fois === 1 ? new Response("", { status: 503 }) : new Response("[]")), maintenant: () => MAINTENANT });
  await assert.rejects(lecteur.heros());
  assert.strictEqual((await lecteur.heros()).size, 0);
});

test("envoi des parties : POST JSON au format de l'outil du site, par paquets de 1 000, jamais en cache", async () => {
  const net = fauxInternet({ "/v1/matches/salts": {} });
  const l = A.creerLecteurDeadlock({ appeler: net.appeler, maintenant: () => MAINTENANT });
  const cles = Array.from({ length: 1500 }, (_, i) => ({ match_id: i + 1, cluster_id: 404, metadata_salt: 7 }));
  assert.strictEqual(await l.envoyerParties([...cles, { match_id: "x" }, null]), 1500);
  assert.strictEqual(net.demandes.length, 2);
  const [premier] = net.demandes;
  assert.strictEqual(premier.options.method, "POST");
  assert.strictEqual(premier.options.headers["Content-Type"], "application/json");
  const corps = JSON.parse(premier.options.body);
  assert.strictEqual(corps.length, 1000);
  assert.deepStrictEqual(corps[0], { match_id: 1, cluster_id: 404, metadata_salt: 7, replay_salt: null }, "ni pseudo ni compte : seulement la partie");
  assert.strictEqual(await l.envoyerParties([]), 0);
  assert.strictEqual(net.demandes.length, 2, "rien à envoyer : aucune demande");
});

test("lecteur : mise à jour (date, stats avant et après) et détail d'une partie réduit à l'essentiel, gardé en cache", async () => {
  const patch = Date.parse("2026-09-29T20:25:11Z");
  const net = fauxInternet({
    "/v1/patches/big-days": ["2026-09-29T20:25:11Z", "2026-05-22T21:51:02Z", "2027-01-01T00:00:00Z"],
    "/v1/matches/42/metadata": { match_info: { match_id: 42, duration_s: 1800, winning_team: 1, players: [{ account_id: 123, team: 1, hero_id: 1, kills: 3, items: [], stats: [] }] }, pings: "énorme" },
    "/v1/matches/43/metadata": 404,
    "/v1/matches/44/metadata": { pas: "le bon format" },
  });
  const l = A.creerLecteurDeadlock({ appeler: net.appeler, maintenant: () => MAINTENANT });
  assert.strictEqual(await l.dernierGrosPatch(), patch, "la date future est ignorée");
  await l.statsAutourDuPatch(patch, { rang: 8 });
  const stats = net.demandes.slice(1);
  assert.deepStrictEqual(stats.map((d) => d.url.pathname), ["/v1/analytics/hero-stats", "/v1/analytics/hero-stats", "/v1/analytics/item-stats", "/v1/analytics/item-stats"]);
  const date = Math.floor(patch / 1000);
  assert.strictEqual(stats[0].url.searchParams.get("min_unix_timestamp"), String(date - 14 * 86400), "avant : les 2 semaines qui précèdent");
  assert.strictEqual(stats[0].url.searchParams.get("max_unix_timestamp"), String(date));
  assert.strictEqual(stats[1].url.searchParams.get("min_unix_timestamp"), String(date), "après : depuis la mise à jour");
  assert.strictEqual(stats[1].url.searchParams.has("max_unix_timestamp"), false);
  assert.strictEqual(stats[2].url.searchParams.has("hero_id"), false, "objets de tous les héros");
  assert.ok(stats.every((d) => d.url.searchParams.get("min_average_badge") === "80"), "niveau choisi");

  const partie = await l.partie(42);
  assert.strictEqual(partie.joueurs[0].eliminations, 3);
  assert.strictEqual(JSON.stringify(partie).includes("énorme"), false, "seul l'essentiel est gardé");
  await l.partie(42);
  assert.strictEqual(net.demandes.filter((d) => d.url.pathname === "/v1/matches/42/metadata").length, 1, "gardée en cache");
  await assert.rejects(l.partie(43), /pas encore le détail de cette partie/);
  await assert.rejects(l.partie(44), /illisible/);
  await assert.rejects(l.partie(44), /illisible/);
  assert.strictEqual(net.demandes.filter((d) => d.url.pathname === "/v1/matches/44/metadata").length, 2, "une réponse illisible n'est pas gardée");
  await assert.rejects(l.partie(0), /Partie inconnue/);
  await assert.rejects(l.partie("42"), /Partie inconnue/);
});

test("lecteur : icônes des héros (site d'images seulement, en octets, gardées 24 h), adresses étrangères ignorées", async () => {
  const demandes = [];
  const herosBrut = [
    { id: 1, name: "Infernus", images: { icon_image_small: "https://assets-bucket.deadlock-api.com/assets-api-res/images/heroes/inferno_sm.png" } },
    { id: 2, name: "Seven", images: { icon_image_small: "https://pirate.example.com/seven.png" } }, // autre site : jamais lu
    { id: 3, name: "Vindicta", images: { icon_image_small: "http://assets-bucket.deadlock-api.com/x.png" } }, // pas https
    { id: 4, name: "Lady Geist", images: { icon_image_small: "https://assets-bucket.deadlock-api.com/geist.png" } },
    { id: 5, name: "Désactivé", disabled: true, images: { icon_image_small: "https://assets-bucket.deadlock-api.com/d.png" } },
    { id: 6, name: "Sans image" },
    { id: 7, name: "Géante", images: { icon_image_small: "https://assets-bucket.deadlock-api.com/geante.png" } },
    { id: 8, name: "Mo and Krill", images: { icon_image_small: "https://assets-bucket.deadlock-api.com/krill.png" } },
    { id: 9, name: "Pas un PNG", images: { icon_image_small: "https://assets-bucket.deadlock-api.com/texte.png" } },
    { id: 10, name: "Paradox", images: { icon_image_small: "https://assets-bucket.deadlock-api.com/paradox.png" } },
  ];
  const iconeNormale = ecrirePngGris({ largeur: 128, hauteur: 128, pixels: Buffer.alloc(128 * 128) });
  // En-tête qui annonce 100 000 × 100 000 pixels : sautée sans être décodée.
  const iconeGeante = Buffer.from(iconeNormale);
  iconeGeante.writeUInt32BE(100000, 16);
  iconeGeante.writeUInt32BE(100000, 20);
  const appeler = async (adresse) => {
    const url = new URL(adresse);
    demandes.push(url.toString());
    if (url.pathname === "/v1/assets/heroes") return new Response(JSON.stringify(herosBrut));
    if (url.pathname.endsWith("geist.png")) return new Response("", { status: 500 }); // illisible : sautée
    if (url.pathname.endsWith("geante.png")) return new Response(iconeGeante);
    if (url.pathname.endsWith("texte.png")) return new Response("<html>pas une image</html>");
    return new Response(iconeNormale);
  };
  let heure = MAINTENANT;
  const l = A.creerLecteurDeadlock({ appeler, maintenant: () => heure });
  const icones = await l.icones();
  assert.deepStrictEqual(icones.map((i) => i.id), [1, 8, 10]);
  assert.ok(Buffer.isBuffer(icones[0].png) && icones[0].png[1] === 80, "octets de l'image");
  assert.ok(demandes.every((d) => d.startsWith("https://api.deadlock-api.com/") || d.startsWith("https://assets-bucket.deadlock-api.com/")), "aucun autre site");
  const avant = demandes.length;
  heure += 23 * 60 * 60 * 1000;
  await l.icones();
  assert.strictEqual(demandes.length, avant, "gardées 24 h");
  const vide = A.creerLecteurDeadlock({ appeler: async () => new Response("[]"), maintenant: () => MAINTENANT });
  await assert.rejects(vide.icones(), /aucune icône/);
});

test("lecteur : une entrée vide (null) dans la liste des héros est sautée, pas une erreur (ré-audit, 04/12/2026)", async () => {
  const iconeNormale = ecrirePngGris({ largeur: 128, hauteur: 128, pixels: Buffer.alloc(128 * 128) });
  const herosBrut = [null, 7, { id: 1, images: { icon_image_small: "https://assets-bucket.deadlock-api.com/a.png" } }];
  const appeler = async (adresse) =>
    new URL(adresse).pathname === "/v1/assets/heroes" ? new Response(JSON.stringify(herosBrut)) : new Response(iconeNormale);
  const l = A.creerLecteurDeadlock({ appeler, maintenant: () => MAINTENANT });
  assert.deepStrictEqual((await l.icones()).map((i) => i.id), [1]);
});

// --- deadlock.json ---------------------------------------------------------------------------------

test("deadlock.json : sessions et parties envoyées, lecture tolérante, sessions trop courtes ignorées", () => {
  assert.deepStrictEqual(D.normaliserDonnees({ sessions: [{ debut: 100000, fin: 200000 }, { debut: 0, fin: 1000 }, "x", { debut: 5 }], partiesEnvoyees: [1, 1, "2", 3] }), {
    sessions: [{ debut: 100000, fin: 200000 }],
    partiesEnvoyees: [1, 3],
  });
  assert.deepStrictEqual(D.normaliserDonnees("abîmé"), { sessions: [], partiesEnvoyees: [] });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "lol-deadlock-"));
  try {
    const donnees = D.creerDonneesDeadlock({ dossier });
    assert.deepStrictEqual(donnees.sessions(), [], "pas encore de fichier");
    assert.strictEqual(donnees.ajouterSession({ debut: 0, fin: 10000 }), false, "10 s : ignorée");
    assert.strictEqual(donnees.ajouterSession({ debut: 0, fin: 3600000 }), true);
    donnees.noterEnvoyees([5, 6, "x"]);
    const relu = D.creerDonneesDeadlock({ dossier });
    assert.deepStrictEqual(relu.sessions(), [{ debut: 0, fin: 3600000 }]);
    assert.deepStrictEqual([...relu.partiesEnvoyees()], [5, 6]);
    fs.writeFileSync(path.join(dossier, "deadlock.json"), "{ abîmé");
    fs.rmSync(path.join(dossier, "deadlock.json.bak"), { force: true });
    assert.deepStrictEqual(D.creerDonneesDeadlock({ dossier }).sessions(), [], "fichier illisible : repart de zéro sans planter");
  } finally {
    fs.rmSync(dossier, { recursive: true, force: true });
  }
});

test("réglages : niveau entre 1 et 11 ou tous ; l'ancienne case de l'envoi des parties est ignorée", () => {
  assert.deepStrictEqual(normaliserReglagesDeadlock(undefined), { rang: null, ecran: true }, "écran : oui par défaut");
  assert.deepStrictEqual(normaliserReglagesDeadlock({ envoyerParties: false, rang: 0 }), { rang: null, ecran: true });
  assert.deepStrictEqual(normaliserReglagesDeadlock({ envoyerParties: true, rang: 8 }), { rang: 8, ecran: true });
  assert.deepStrictEqual(normaliserReglagesDeadlock({ rang: 12, ecran: false }), { rang: null, ecran: false });
  assert.deepStrictEqual(normaliserReglagesDeadlock({ ecran: "non" }), { rang: null, ecran: true }, "seul false coupe");
});

// --- Le service ------------------------------------------------------------------------------------------

const HEROS = new Map([[1, { id: 1, nom: "Infernus" }], [2, { id: 2, nom: "Seven" }]]);

function service({ lance = false, compte = { accountId: 123, pseudo: "Joueur" }, cache = [], historique = [], echecEnvoi = null, patch = Date.UTC(2026, 8, 29), enDirect = null, ecran = null, surEtat = null } = {}) {
  const trace = { envoyees: [], etats: [], journal: [], sessions: [], notees: [], patchs: [], direct: [], reglages: { rang: null } };
  const etatJeu = { lance };
  let heure = 1_000_000;
  const jeu = {
    deadlockLance: async () => etatJeu.lance,
    compteSteam: async () => compte,
    dossierSteam: async () => "C:\\Steam",
    dossierCacheSteam: (s) => `${s}\\appcache\\httpcache`,
    partiesDuCache: async () => cache,
  };
  const lecteur = {
    heros: async () => HEROS,
    nomsHeros: async () => new Map([...HEROS, [3, { id: 3, nom: "Vindicta" }], [86, { id: 86, nom: "Violet" }]]),
    objets: async () => new Map([[11, { id: 11, nom: "Extended Magazine", emplacement: "arme", prix: 800 }], [12, { id: 12, nom: "Healbane", emplacement: "vitalite", prix: 1600 }]]),
    rangs: async () => [{ rang: 8, nom: "Oracle" }],
    historique: async () => historique,
    mesStatsHeros: async () => [{ hero_id: 1, matches_played: 2, wins: 1 }],
    statsHeros: async () => [{ hero_id: 1, wins: 600, matches: 1000 }, { hero_id: 2, wins: 500, matches: 1000 }],
    statsHerosBuild: async () => [{ hero_id: 1, wins: 600, matches: 1000 }],
    statsObjets: async (heroId, { rang } = {}) => {
      trace.statsObjets = [heroId, rang];
      return [{ item_id: 11, wins: 500, matches: 900, avg_buy_time_s: 300 }, { item_id: 12, wins: 300, matches: 400, avg_buy_time_s: 900 }];
    },
    duels: async () => [{ hero_id: 1, enemy_hero_id: 2, wins: 300, matches_played: 1000 }],
    dernierGrosPatch: async () => patch,
    partieEnCours: async (accountId) => {
      trace.direct.push(accountId);
      if (enDirect.attente) await enDirect.attente;
      if (enDirect.erreur) throw new Error(enDirect.erreur);
      return enDirect.partie;
    },
    profils: async () => new Map([[1, { esprit: true, soins: true }], [2, { esprit: true, soins: true }], [3, { esprit: true }], [86, { esprit: true }]]),
    familles: async () => new Map([[11, ["esprit"]], [12, ["antisoin"]]]),
    statsAutourDuPatch: async (date, { rang }) => {
      trace.patchs.push([date, rang]);
      return {
        heros: { avant: [{ hero_id: 1, wins: 500, matches: 1000 }, { hero_id: 2, wins: 500, matches: 1000 }], apres: [{ hero_id: 1, wins: 530, matches: 1000 }, { hero_id: 2, wins: 480, matches: 1000 }] },
        objets: { avant: [{ item_id: 11, wins: 1000, matches: 2000 }], apres: [{ item_id: 11, wins: 1100, matches: 2000 }] },
      };
    },
    partie: async (id) => ({
      id, debut: 5000, dureeS: 1800, gagnante: 0,
      joueurs: [
        { accountId: 999, heroId: 2, equipe: 0, eliminations: 5, morts: 1, assistances: 4, ames: 30000, objets: [11] },
        { accountId: 123, heroId: 1, equipe: 1, eliminations: 2, morts: 6, assistances: 3, ames: 20000, objets: [11, 404] },
        { accountId: 5, heroId: 86, equipe: 1, eliminations: 0, morts: 0, assistances: 0, ames: 100, objets: [] },
      ],
    }),
    envoyerParties: async (cles) => {
      if (echecEnvoi) throw new Error(echecEnvoi);
      trace.envoyees.push(...cles.map((c) => c.match_id));
      return cles.length;
    },
  };
  const envoyees = new Set();
  const donnees = {
    sessions: () => trace.sessions,
    ajouterSession: (s) => trace.sessions.push(s),
    partiesEnvoyees: () => new Set(envoyees),
    noterEnvoyees: (ids) => ids.forEach((id) => {
      envoyees.add(id);
      trace.notees.push(id);
    }),
  };
  enDirect = enDirect || { partie: null, erreur: null };
  const dl = creerDeadlock({
    lecteur,
    ecran,
    donnees,
    jeu,
    reglages: () => trace.reglages,
    enregistrerReglages: (r) => (trace.reglages = r),
    maintenant: () => heure,
    intervalleMs: 60 * 60 * 1000, // les tests vérifient eux-mêmes (verifier), la minuterie ne sonne jamais
    journal: (...m) => trace.journal.push(m.join(" ")),
    surEtat: (e) => {
      trace.etats.push(e);
      if (surEtat) return surEtat(e);
    },
  });
  return { dl, trace, etatJeu, enDirect, avancer: (ms) => (heure += ms) };
}

test("service : état (jeu, compte, temps de jeu), lancement puis fermeture enregistrée", async () => {
  const { dl, trace, etatJeu, avancer } = service();
  dl.demarrer();
  await dl.verifier();
  assert.deepStrictEqual(await dl.etat(), {
    lance: false, compte: { accountId: 123, pseudo: "Joueur" }, temps: { aujourdhui: 0, septJours: 0, total: 0 }, reglages: { rang: null, ecran: true }, dernierEnvoi: { date: 1_000_000, envoyees: 0, erreur: null }, // cache vide, vérifié au démarrage
    partie: null,
  });
  etatJeu.lance = true;
  await dl.verifier();
  assert.strictEqual(trace.etats.at(-1).lance, true, "la page est prévenue du lancement");
  avancer(40 * 60 * 1000);
  assert.strictEqual((await dl.etat()).temps.total, 40 * 60 * 1000, "la session en cours compte");
  etatJeu.lance = false;
  await dl.verifier();
  assert.deepStrictEqual(trace.sessions, [{ debut: 1_000_000, fin: 1_000_000 + 40 * 60 * 1000 }]);
  assert.strictEqual(trace.etats.at(-1).lance, false);
  dl.arreter();
});

test("service : parties du cache envoyées d'office (au démarrage, à la fermeture du jeu), jamais deux fois, erreur dite", async () => {
  const cache = [{ match_id: 1, cluster_id: 4, metadata_salt: 5 }, { match_id: 2, cluster_id: 4, replay_salt: 6 }];
  const { dl, trace, etatJeu } = service({ cache });
  dl.demarrer();
  await new Promise((ok) => setTimeout(ok, 10)); // au démarrage : ce qui est déjà dans le cache
  assert.deepStrictEqual(trace.envoyees, [1, 2]);
  assert.strictEqual(trace.etats.at(-1).dernierEnvoi.envoyees, 2, "la page est prévenue");
  cache.push({ match_id: 3, cluster_id: 4, metadata_salt: 7 });
  etatJeu.lance = true;
  await dl.verifier();
  etatJeu.lance = false;
  await dl.verifier(); // fermeture du jeu : la nouvelle partie part
  assert.deepStrictEqual(trace.envoyees, [1, 2, 3]);
  dl.arreter();
  assert.deepStrictEqual((await dl.envoyerNouvellesParties()).envoyees, 0, "déjà envoyées : rien de plus");
  assert.deepStrictEqual(trace.envoyees, [1, 2, 3]);
  assert.ok(trace.journal.some((ligne) => ligne.includes("parties du cache de Steam")));
  // Arrêté puis relancé : le suivi repart (avant, demarrer() ne faisait plus rien après arreter()).
  cache.push({ match_id: 4, cluster_id: 4, metadata_salt: 8 });
  dl.demarrer();
  await new Promise((ok) => setTimeout(ok, 10));
  assert.deepStrictEqual(trace.envoyees, [1, 2, 3, 4], "relancé : le cache est relu au démarrage");
  etatJeu.lance = true;
  await dl.verifier();
  assert.strictEqual(trace.etats.at(-1).lance, true, "relancé : le lancement du jeu est vu");
  dl.arreter();
  const panne = service({ cache, echecEnvoi: "deadlock-api.com est surchargé" });
  const r = await panne.dl.envoyerNouvellesParties();
  assert.deepStrictEqual([r.envoyees, r.erreur], [0, "deadlock-api.com est surchargé"]);
  assert.deepStrictEqual(panne.trace.notees, [], "échec : rien n'est noté comme envoyé (réessayé la prochaine fois)");
});

test("service : Accueil (tes parties, message si aucune), Héros et Build calculés pour la page", async () => {
  const vide = service();
  assert.deepStrictEqual((await vide.dl.accueil()).message, MESSAGE_AUCUNE_PARTIE);
  const sansCompte = service({ compte: null });
  assert.match((await sansCompte.dl.accueil()).message, /Aucun compte Steam/);
  assert.deepStrictEqual((await sansCompte.dl.heros()).mesHeros, [], "sans compte : la tier list s'affiche quand même");

  const { dl } = service({ historique: [{ id: 7, heroId: 1, debut: 5, victoire: true, eliminations: 3, morts: 1, assistances: 2 }] });
  const accueil = await dl.accueil();
  assert.strictEqual(accueil.message, null);
  assert.strictEqual(accueil.resume.dernieres[0].nomHeros, "Infernus");
  const heros = await dl.heros();
  assert.deepStrictEqual(heros.tierListe.map((h) => h.nom), ["Infernus", "Seven"]);
  assert.strictEqual(heros.mesHeros[0].nom, "Infernus");
  assert.strictEqual(heros.periodeJours, A.JOURS_TIER_LISTE);
  assert.deepStrictEqual((await dl.listeHeros()).map((h) => h.nom), ["Infernus", "Seven"]);
  const build = await dl.build(1);
  assert.strictEqual(build.heros.nom, "Infernus");
  assert.strictEqual(build.build.parties, 1000, "part des achats calculée sur les parties du héros");
  assert.deepStrictEqual(build.build.phases[0].objets.map((o) => o.nom), ["Extended Magazine"]);
  assert.deepStrictEqual(build.contres.difficiles.map((c) => c.nom), ["Seven"]);
  assert.strictEqual((await dl.build(77)).heros.nom, "Héros n° 77");
});

test("service : gagnants et perdants de la mise à jour (au niveau choisi), détail d'une partie avec ton équipe d'abord", async () => {
  const { dl, trace } = service();
  trace.reglages = { rang: 8 };
  const p = await dl.patch();
  assert.strictEqual(p.date, Date.UTC(2026, 8, 29));
  assert.deepStrictEqual(trace.patchs, [[Date.UTC(2026, 8, 29), 8]]);
  assert.deepStrictEqual(p.heros.montent.map((h) => h.nom), ["Infernus"]);
  assert.deepStrictEqual(p.heros.baissent.map((h) => h.nom), ["Seven"]);
  assert.deepStrictEqual(p.objets.montent.map((o) => o.nom), ["Extended Magazine"]);
  const sansDate = service({ patch: null });
  assert.deepStrictEqual(await sansDate.dl.patch(), { date: null, joursAvant: A.JOURS_AVANT_PATCH, rang: null, heros: { montent: [], baissent: [] }, objets: { montent: [], baissent: [] } });
  assert.deepStrictEqual(sansDate.trace.patchs, [], "sans date : aucune stat demandée");

  const partie = await dl.partie(42);
  assert.strictEqual(partie.victoire, false);
  assert.deepStrictEqual(partie.equipes.map((e) => [e.titre, e.gagnante]), [["Ton équipe", false], ["Adversaires", true]]);
  assert.deepStrictEqual(partie.equipes[0].joueurs[0], {
    nom: "Infernus", toi: true, eliminations: 2, morts: 6, assistances: 3, ames: 20000, derniersCoups: undefined, degats: undefined, soins: undefined,
    objets: [{ nom: "Extended Magazine", emplacement: "arme" }],
  });
  assert.strictEqual(partie.equipes[0].joueurs[1].nom, "Violet", "héros encore « en développement » : nommé quand même");
  const sansCompte = service({ compte: null });
  assert.deepStrictEqual((await sansCompte.dl.partie(42)).equipes.map((e) => e.titre), ["Équipe 1", "Équipe 2"]);
});

test("service : partie en direct cherchée seulement jeu lancé, page prévenue au changement, panne passagère sans effacer", async () => {
  const PARTIE = { matchId: 77, debut: 5, heroId: 1, allies: [3], ennemis: [2] };
  const { dl, trace, etatJeu, enDirect } = service();
  dl.demarrer();
  await dl.verifier();
  assert.strictEqual(await dl.chercherPartie(), null);
  assert.deepStrictEqual(trace.direct, [], "jeu fermé : rien demandé au site");
  etatJeu.lance = true;
  await dl.verifier(); // lancement : cherche tout de suite
  assert.deepStrictEqual(trace.direct, [123]);
  const avant = trace.etats.length;
  enDirect.partie = PARTIE;
  await dl.chercherPartie();
  assert.deepStrictEqual(trace.etats.at(-1).partie, { source: "site", ...PARTIE }, "la page est prévenue");
  assert.ok(trace.journal.some((l) => l.includes("partie en direct trouvée")));
  const prevenue = trace.etats.length;
  await dl.chercherPartie();
  assert.strictEqual(trace.etats.length, prevenue, "même partie : la page n'est pas prévenue encore");
  enDirect.erreur = "deadlock-api.com ne répond pas";
  await dl.chercherPartie();
  await dl.chercherPartie();
  assert.deepStrictEqual((await dl.etat()).partie, { source: "site", ...PARTIE }, "panne passagère : la partie est gardée");
  assert.strictEqual(trace.journal.filter((l) => l.includes("illisible")).length, 1, "la panne n'est écrite qu'une fois");
  enDirect.erreur = null;
  etatJeu.lance = false;
  await dl.verifier(); // fermeture du jeu : plus de partie
  assert.strictEqual(trace.etats.at(-1).partie, null);
  assert.ok(trace.etats.length > avant);
  dl.arreter();
});

test("service : conseils contre l'équipe adverse, au niveau choisi, sur les objets de TON héros", async () => {
  const { dl, trace } = service();
  trace.reglages = { rang: 8 };
  const r = await dl.conseils(2, [1, 3, 86]);
  assert.deepStrictEqual(trace.statsObjets, [2, 8]);
  assert.strictEqual(r.heros.nom, "Seven");
  assert.strictEqual(r.rang, 8);
  assert.deepStrictEqual(r.conseils.map((c) => [c.titre, c.objets.map((o) => o.nom)]), [["Résistance à l'esprit", ["Extended Magazine"]]]);
  assert.deepStrictEqual(r.menaces.map((m) => m.cle), ["esprit", "soins"]);
  assert.strictEqual((await dl.conseils(2, [1])).manque, 2);
});

test("service : partie repérée sur l'écran si le site ne la voit pas ; case respectée ; rythme ralenti quand l'équipe est complète", async () => {
  const vues = [];
  let vue = null;
  const ecran = { analyser: async () => { vues.push(1); if (vue instanceof Error) throw vue; return vue; } };
  const { dl, trace, etatJeu, avancer } = service({ ecran });
  dl.demarrer();
  await dl.chercherPartie();
  assert.strictEqual(vues.length, 0, "jeu fermé : l'écran n'est pas regardé");
  etatJeu.lance = true;
  await dl.verifier();
  assert.strictEqual(vues.length, 1, "jeu lancé, partie inconnue du site : l'écran est regardé");
  assert.strictEqual((await dl.etat()).partie, null, "rien sur l'écran (menu)");
  vue = { allies: [3], ennemis: [2, 86, 4] };
  await dl.chercherPartie();
  assert.deepStrictEqual(trace.etats.at(-1).partie, { source: "ecran", matchId: null, debut: null, heroId: null, allies: [3], ennemis: [2, 86, 4] });
  assert.ok(trace.journal.some((l) => l.includes("partie en direct trouvée (écran)")));
  vue = null; // tableau des scores ouvert, mort... : on garde ce qu'on avait
  await dl.chercherPartie();
  assert.deepStrictEqual((await dl.etat()).partie.ennemis, [2, 86, 4]);
  vue = { allies: [8], ennemis: [2, 4, 5, 6] }; // même partie (2 ennemis en commun) : les héros s'ajoutent
  await dl.chercherPartie();
  assert.deepStrictEqual((await dl.etat()).partie.ennemis, [2, 86, 4, 5, 6]);
  assert.deepStrictEqual((await dl.etat()).partie.allies, [3, 8]);
  vue = { allies: [3], ennemis: [2, 86, 4, 5, 6, 7] }; // équipe complète : prochaine analyse dans 3 min
  await dl.chercherPartie();
  const n = vues.length;
  await dl.chercherPartie();
  assert.strictEqual(vues.length, n, "équipe complète : pas de nouvelle analyse tout de suite");
  avancer(3 * 60 * 1000);
  vue = new Error("capture impossible");
  await dl.chercherPartie();
  assert.strictEqual(vues.length, n + 1);
  assert.strictEqual((await dl.etat()).partie.ennemis.length, 6, "erreur : on garde ce qu'on avait");
  vue = { allies: [], ennemis: [11, 12, 13] }; // autre partie (aucun ennemi en commun) : on repart de zéro
  avancer(3 * 60 * 1000);
  await dl.chercherPartie();
  assert.deepStrictEqual((await dl.etat()).partie.ennemis, [11, 12, 13]);
  vue = new Error("capture impossible");
  assert.ok(trace.journal.some((l) => l.includes("écran illisible")));
  trace.reglages = { rang: null, ecran: false };
  avancer(3 * 60 * 1000);
  await dl.chercherPartie();
  assert.strictEqual(vues.length, n + 2, "case décochée : l'écran n'est plus regardé");
  etatJeu.lance = false;
  await dl.verifier();
  assert.strictEqual(trace.etats.at(-1).partie, null, "jeu fermé : plus de partie");
  dl.arreter();

  // Le site voit la partie : l'écran n'est pas regardé.
  const vuesSite = [];
  const site = service({ ecran: { analyser: async () => vuesSite.push(1) && null }, enDirect: { partie: { matchId: 9, heroId: 1, allies: [], ennemis: [2, 3, 4] }, erreur: null } });
  site.dl.demarrer();
  await site.dl.verifier(); // première vérification (jeu fermé), lancée par demarrer
  site.etatJeu.lance = true;
  await site.dl.verifier();
  assert.strictEqual((await site.dl.etat()).partie.source, "site");
  assert.strictEqual(vuesSite.length, 0);
  site.dl.arreter();
});

test("service : une partie trouvée après la fermeture du jeu est ignorée (la recherche avait démarré jeu lancé)", async () => {
  const enDirect = { partie: null, erreur: null, attente: null };
  const { dl, etatJeu, trace } = service({ lance: true, enDirect });
  dl.demarrer();
  await dl.verifier(); // jeu lancé
  await dl.chercherPartie(); // terminée : rien de trouvé
  let finir;
  enDirect.attente = new Promise((ok) => (finir = ok));
  enDirect.partie = { matchId: 77, debut: 1, heroId: 1, allies: [], ennemis: [2, 3] };
  const recherche = dl.chercherPartie(); // en attente de la réponse du site...
  await new Promise((ok) => setTimeout(ok, 5));
  etatJeu.lance = false;
  await dl.verifier(); // ...et le jeu se ferme pendant ce temps
  finir();
  assert.strictEqual(await recherche, null, "la partie trouvée trop tard n'est pas gardée");
  assert.strictEqual((await dl.etat()).partie, null);
  assert.strictEqual(trace.etats.at(-1).partie, null, "la page n'est pas prévenue d'une partie en cours");
  dl.arreter();
});

test("service : un échec de publication après l'envoi des parties du démarrage ne laisse pas de rejet non attrapé", async () => {
  const rejets = [];
  const ecouteur = (raison) => rejets.push(raison);
  process.on("unhandledRejection", ecouteur);
  try {
    const cache = [{ match_id: 1, cluster_id: 4, metadata_salt: 5 }];
    const { dl } = service({
      cache,
      surEtat: (e) => {
        if (e.dernierEnvoi && e.dernierEnvoi.envoyees > 0) throw new Error("page fermée");
      },
    });
    dl.demarrer();
    await new Promise((ok) => setTimeout(ok, 20));
    dl.arreter();
    assert.deepStrictEqual(rejets.map((r) => r.message), []);
  } finally {
    process.off("unhandledRejection", ecouteur);
  }
});
