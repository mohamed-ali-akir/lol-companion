// Tests de la lecture de la partie en cours (jeu.js), avec un faux jeu sur 127.0.0.1.
const test = require("node:test");
const assert = require("node:assert");
const https = require("https");
const J = require("../en-jeu/jeu.js");
const certificat = require("./fixtures/certificat-test.js");

test("monAlias : ton champion dans la partie en cours (appli lancée en pleine partie)", () => {
  const joueurs = [
    { riotId: "Allie#EUW", summonerName: "Allie", rawChampionName: "game_character_displayname_Ahri", team: "ORDER" },
    { riotId: "Moi#EUW", riotIdGameName: "Moi", summonerName: "Moi", rawChampionName: "game_character_displayname_MonkeyKing", team: "ORDER" },
  ];
  assert.strictEqual(J.monAlias({ riotId: "Moi#EUW" }, joueurs), "MonkeyKing");
  assert.strictEqual(J.monAlias({ summonerName: "moi" }, joueurs), "MonkeyKing"); // majuscules ignorées
  assert.strictEqual(J.monJoueur({ riotId: "Moi#EUW" }, joueurs).team, "ORDER");
  assert.strictEqual(J.monAlias({ riotId: "Inconnu#EUW" }, joueurs), null);
  assert.strictEqual(J.monAlias(null, joueurs), null);
  assert.strictEqual(J.monAlias({ riotId: "Moi#EUW" }, null), null);
  assert.strictEqual(J.monAlias({ riotId: "Allie#EUW" }, [{ riotId: "Allie#EUW" }]), null); // pas de champion
});

test("carte : Faille (11) oui, ARAM (12) non, données abîmées non", () => {
  assert.strictEqual(J.estFaille({ map: { id: 11 } }), true);
  assert.strictEqual(J.estFaille({ gameData: { queue: { mapId: 11 } } }), true);
  assert.strictEqual(J.estFaille({ map: { id: 12 }, gameData: { queue: { mapId: 12 } } }), false);
  assert.strictEqual(J.estFaille(null), false);
  assert.strictEqual(J.estFaille({ map: "?" }), false);
});

const JOUEURS = [
  { riotId: "Moi#EUW", riotIdGameName: "Moi", summonerName: "Moi#EUW", team: "ORDER" },
  { riotId: "Lui#EUW", riotIdGameName: "Lui", summonerName: "Lui#EUW", team: "CHAOS" },
];

test("mon équipe : retrouvée par le Riot ID du joueur de ce PC", () => {
  assert.strictEqual(J.monEquipe({ riotId: "Moi#EUW" }, JOUEURS), "ORDER");
  assert.strictEqual(J.monEquipe({ summonerName: "lui#euw" }, JOUEURS), "CHAOS");
  assert.strictEqual(J.monEquipe(null, JOUEURS), null);
  assert.strictEqual(J.monEquipe({ riotId: "Inconnu" }, JOUEURS), null);
});

// --- Lecture du jeu (faux jeu) ------------------------------------------------------------------

async function fauxJeu(repondre) {
  const serveur = https.createServer(certificat, repondre);
  await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
  return { port: serveur.address().port, serveur, fermer: () => new Promise((ok) => serveur.close(ok)) };
}

test("lectures répétées du jeu : une seule connexion TLS réutilisée (suivi des sorts toutes les secondes)", async () => {
  let connexions = 0;
  const jeu = await fauxJeu((_q, reponse) => {
    reponse.writeHead(200, { "Content-Type": "application/json" });
    reponse.end(JSON.stringify({ gameData: { gameTime: 10 } }));
  });
  jeu.serveur.on("secureConnection", () => connexions++);
  try {
    for (let i = 0; i < 3; i++) assert.strictEqual((await J.lireJeu({ port: jeu.port })).tempsS, 10);
    assert.strictEqual(connexions, 1);
  } finally {
    jeu.serveur.closeAllConnections();
    await jeu.fermer();
  }
});

test("lecture : un jeu qui s'arrête au milieu, répond goutte à goutte ou trop lourd -> null, jamais en suspens", async () => {
  const essai = async (repondre, options) => {
    const jeu = await fauxJeu(repondre);
    const debut = Date.now();
    let garde;
    try {
      const lu = await Promise.race([J.lireJeu({ port: jeu.port, ...options }), new Promise((ok) => (garde = setTimeout(() => ok("en suspens"), 8000)))]);
      return { lu, ms: Date.now() - debut };
    } finally {
      clearTimeout(garde);
      jeu.serveur.closeAllConnections();
      await jeu.fermer();
    }
  };
  // En-têtes envoyés puis plus rien : coupé par le silence de la connexion (2 s), même sans délai total proche.
  const arretee = await essai((_q, r) => {
    r.writeHead(200);
    r.write('{"gameData":');
  }, { delaiTotalMs: 60000 });
  assert.strictEqual(arretee.lu, null);
  // Un octet tous les 100 ms : jamais de silence, coupé par le délai total.
  const goutte = await essai((_q, r) => {
    r.writeHead(200);
    const minuteur = setInterval(() => r.write(" "), 100);
    r.on("close", () => clearInterval(minuteur));
  }, { delaiTotalMs: 600 });
  assert.strictEqual(goutte.lu, null);
  assert.ok(goutte.ms < 3000, `${goutte.ms} ms`);
  // Plus lourd que la limite : coupé sans attendre la fin.
  const lourde = await essai((_q, r) => {
    r.writeHead(200);
    r.end(JSON.stringify({ gameData: { gameTime: 10 }, remplissage: "x".repeat(5000) }));
  }, { tailleMax: 1000 });
  assert.strictEqual(lourde.lu, null);
});

test("lecture : /liveclientdata/allgamedata -> temps, événements, joueurs, moi ; null si pas de partie ou illisible", async () => {
  const chemins = [];
  const jeu = await fauxJeu((requete, reponse) => {
    chemins.push(requete.url);
    reponse.writeHead(200, { "Content-Type": "application/json" });
    reponse.end(JSON.stringify({ gameData: { gameTime: 301.5 }, activePlayer: { riotId: "Moi#EUW" }, allPlayers: JOUEURS, events: { Events: [{ EventName: "GameStart", EventTime: 0 }] } }));
  });
  const lu = await J.lireJeu({ port: jeu.port });
  assert.strictEqual(lu.tempsS, 301.5);
  assert.strictEqual(lu.evenements.length, 1);
  assert.strictEqual(lu.joueurs.length, 2);
  assert.strictEqual(lu.actif.riotId, "Moi#EUW");
  assert.deepStrictEqual(chemins, ["/liveclientdata/allgamedata"]);
  await jeu.fermer();

  const chargement = await fauxJeu((_q, reponse) => {
    reponse.writeHead(404);
    reponse.end();
  });
  assert.strictEqual(await J.lireJeu({ port: chargement.port }), null);
  await chargement.fermer();

  const casse = await fauxJeu((_q, reponse) => reponse.end("pas du json"));
  assert.strictEqual(await J.lireJeu({ port: casse.port }), null);
  await casse.fermer();

  assert.strictEqual(await J.lireJeu({ port: jeu.port }), null); // jeu fermé : pas d'erreur
  assert.deepStrictEqual(J.lireDonneesJeu({ gameData: { gameTime: 12 } }), { tempsS: 12, evenements: [], joueurs: [], actif: null });
  assert.strictEqual(J.lireDonneesJeu({ gameData: {} }), null);
});

// --- Lecture partagée -----------------------------------------------------------------------------

test("lecture partagée : deux lectures dans la même seconde -> une seule lecture du jeu", async () => {
  let maintenant = 0;
  let lectures = 0;
  const lire = J.creerLectureJeuPartagee({ lire: async () => ({ tempsS: 100 + lectures++ }), maintenant: () => maintenant });
  assert.strictEqual((await lire()).tempsS, 100);
  maintenant = 300; // 0,3 s plus tard : même lecture, temps de jeu avancé de 0,3 s
  assert.strictEqual((await lire()).tempsS, 100.3);
  assert.strictEqual(lectures, 1);
  maintenant = 1000; // seconde suivante : nouvelle lecture
  assert.strictEqual((await lire()).tempsS, 101);
  assert.strictEqual(lectures, 2);
});

test("lecture partagée : une lecture en cours est attendue, pas relancée", async () => {
  let lectures = 0;
  let finir;
  const lire = J.creerLectureJeuPartagee({
    lire: () => {
      lectures++;
      return new Promise((r) => (finir = r));
    },
  });
  const a = lire();
  const b = lire();
  await Promise.resolve(); // laisse partir la lecture
  finir({ tempsS: 50 });
  const [ja, jb] = await Promise.all([a, b]);
  assert.strictEqual(lectures, 1);
  assert.ok(Math.abs(ja.tempsS - 50) < 0.1 && Math.abs(jb.tempsS - 50) < 0.1);
});

test("lecture partagée : pas de partie (null) ou erreur -> transmis tel quel, sans planter", async () => {
  let maintenant = 0;
  const vide = J.creerLectureJeuPartagee({ lire: async () => null, maintenant: () => maintenant });
  assert.strictEqual(await vide(), null);
  let essais = 0;
  const enPanne = J.creerLectureJeuPartagee({
    lire: async () => {
      essais++;
      throw new Error("jeu fermé");
    },
    maintenant: () => maintenant,
  });
  await assert.rejects(enPanne(), /jeu fermé/);
  maintenant = 2000;
  await assert.rejects(enPanne(), /jeu fermé/);
  assert.strictEqual(essais, 2, "on réessaie à la seconde suivante");
});
