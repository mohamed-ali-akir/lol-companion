/*
 * Essai de bout en bout : la VRAIE appli, branchée sur un FAUX client League (compte fictif)
 * ------------------------------------------------------------------------------------------
 *   npm run essai                     (ou : electron outils/essai-complet.js)
 *   CAPTURES=docs/captures npm run essai   -> refait aussi les captures du README
 *   ESSAI_INTERNET=1 npm run essai         -> consulte aussi un vrai build (Lolalytics, OP.GG) dans l'onglet Build
 *
 * Pourquoi (17/10/2026) : la page (src/onglets/) et main.js n'ont pas de tests unitaires ; ils n'étaient vérifiés
 * qu'à la main. Cet essai lance l'appli complète avec des réglages TEMPORAIRES (jamais ceux du joueur), un faux client
 * HTTPS + WebSocket sur 127.0.0.1 (certificat de test/fixtures), ouvre chaque onglet et vérifie :
 *   - qu'il n'y a aucune erreur, ni dans la page (console) ni dans le processus principal ;
 *   - que le compte fictif est bien lu (niveau, session, stats, maîtrise) ;
 *   - le mode Deadlock (27/10/2026) : un FAUX Deadlock « lancé » fait passer l'appli en mode Deadlock, avec une FAUSSE
 *     deadlock-api.com (aucun appel à Internet, le vrai jeu n'est jamais regardé).
 * Code de sortie : 0 si tout va bien, 1 sinon. Lancé aussi sur GitHub à chaque envoi (tests.yml).
 */
const { app, BrowserWindow } = require("electron");
const fs = require("fs");
const os = require("os");
const path = require("path");
const https = require("https");

const PROJET = path.join(__dirname, "..");
const { WebSocketServer } = require(path.join(PROJET, "node_modules", "ws"));
const certificat = require(path.join(PROJET, "test", "fixtures", "certificat-test.js"));
const { xpDuCompte } = require(path.join(PROJET, "src", "calculs.js"));

const SORTIE = process.env.CAPTURES ? path.resolve(PROJET, process.env.CAPTURES) : null;
const AVEC_INTERNET = process.env.ESSAI_INTERNET === "1";
const attendre = (ms) => new Promise((ok) => setTimeout(ok, ms));
const JOUR = 24 * 3600 * 1000;
const maintenant = Date.now();
const problemes = [];

// Toute erreur du processus principal (signalerErreur, filets globaux...) passe par console.error : on la relève.
const consoleErreurOrigine = console.error;
console.error = (...morceaux) => {
  problemes.push(`processus principal : ${morceaux.map(String).join(" ")}`);
  consoleErreurOrigine(...morceaux);
};

// --- Compte fictif ------------------------------------------------------------------------------
const CHAMPIONS = [
  [103, "Ahri", "Ahri"], [1, "Annie", "Annie"], [22, "Ashe", "Ashe"], [86, "Garen", "Garen"], [222, "Jinx", "Jinx"],
  [99, "Lux", "Lux"], [25, "Morgana", "Morgana"], [412, "Thresh", "Thresh"], [64, "Lee Sin", "LeeSin"], [157, "Yasuo", "Yasuo"],
  [238, "Zed", "Zed"], [910, "Hwei", "Hwei"], [145, "Kai'Sa", "Kaisa"], [62, "Wukong", "MonkeyKing"], [10, "Kayle", "Kayle"],
];
let graine = 7;
const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647); // toujours les mêmes « hasards »
const FILES = [2400, 2400, 2400, 450, 480, 400];
const JOUES = [103, 910, 222, 99, 86, 145, 62, 412, 157, 25];
const parties = [];
for (let i = 0; i < 50; i++) {
  const date = i < 6 ? maintenant - (i + 1) * 40 * 60 * 1000 : maintenant - (1 + Math.floor(hasard() * 25)) * JOUR - Math.floor(hasard() * 10) * 3600 * 1000;
  const file = FILES[Math.floor(hasard() * FILES.length)];
  const minutes = file === 400 ? 26 + hasard() * 10 : file === 480 ? 18 + hasard() * 6 : 14 + hasard() * 8;
  const victoire = hasard() < (i < 6 ? 0.5 : 0.56);
  parties.push({
    gameId: 7000000 + i, queueId: file, gameDuration: Math.round(minutes * 60), gameCreation: date,
    participants: [{ participantId: 1, championId: JOUES[Math.floor(hasard() * JOUES.length)],
      stats: { win: victoire, kills: Math.floor(hasard() * 12), deaths: 1 + Math.floor(hasard() * 8), assists: Math.floor(hasard() * 18),
        totalMinionsKilled: Math.round(minutes * (file === 400 ? 5 + hasard() * 3 : 2 + hasard() * 2)), neutralMinionsKilled: Math.floor(hasard() * 10),
        goldEarned: Math.round(minutes * (330 + hasard() * 120)), totalDamageDealtToChampions: Math.round(minutes * (500 + hasard() * 900)),
        visionScore: Math.round(minutes * hasard() * 1.2) } }],
    participantIdentities: [{ participantId: 1, player: { puuid: "puuid-demo" } }],
  });
}
// Deux Arenas anciennes (onglet Challenge) : Ahri 2e (top 3, fait), Annie 5e (pas fait) -> prochain champion : Annie.
for (const [i, championId, place] of [[0, 103, 2], [1, 1, 5]]) {
  parties.push({
    gameId: 7100000 + i, queueId: 1700, gameDuration: 1200, gameCreation: maintenant - (30 + i) * JOUR,
    participants: [{ participantId: 1, championId, stats: { win: place <= 4, kills: 4, deaths: 3, assists: 5, subteamPlacement: place, playerSubteamId: 1,
      totalMinionsKilled: 0, neutralMinionsKilled: 0, goldEarned: 9000, totalDamageDealtToChampions: 20000, visionScore: 0 } }],
    participantIdentities: [{ participantId: 1, player: { puuid: "puuid-demo" } }],
  });
}
const maitrise = (championId, niveau, points, avant, apres, grades) => ({
  championId, championLevel: niveau, championPoints: points, championPointsSinceLastLevel: avant, championPointsUntilNextLevel: apres,
  markRequiredForNextLevel: niveau >= 4 ? 1 : 0, tokensEarned: 0, championSeasonMilestone: 0, milestoneGrades: grades,
  nextSeasonMilestone: { requireGradeCounts: { "A-": 1 }, rewardMarks: 1, bonus: false, rewardConfig: { rewardValue: "", maximumReward: 0 } },
  highestGrade: grades[0] || "B", lastPlayTime: maintenant - 2 * JOUR, puuid: "puuid-demo",
});
const OBJETS = { 1056: "Anneau de Doran", 2003: "Potion de soin", 3020: "Chaussures de sorcier", 3158: "Bottes de lucidité ionienne",
  2503: "Torche noire", 6655: "Écho de Luden", 4645: "Flamme-ombre", 3089: "Coiffe de Rabadon", 3157: "Sablier de Zhonya",
  3135: "Bâton du vide", 3115: "Dent de Nashor", 3118: "Malfaisance" };

const ROUTES = {
  "/lol-summoner/v1/current-summoner": { gameName: "Joueur", tagLine: "EUW", summonerLevel: 27, percentCompleteForNextLevel: 46, puuid: "puuid-demo", summonerId: 1 },
  "/lol-gameflow/v1/gameflow-phase": "Lobby",
  "/lol-game-data/assets/v1/champion-summary.json": [{ id: -1, name: "None", alias: "None" }, ...CHAMPIONS.map(([id, name, alias]) => ({ id, name, alias }))],
  "/lol-game-data/assets/v1/items.json": Object.entries(OBJETS).map(([id, name]) => ({ id: Number(id), name, categories: [] })),
  "/lol-champion-mastery/v1/local-player/champion-mastery": [
    maitrise(103, 7, 61200, 8000, 3800, ["S", "A"]), maitrise(910, 5, 30100, 4300, 2900, ["A"]), maitrise(222, 4, 18400, 5800, 4200, ["B"]),
    maitrise(99, 3, 9800, 1200, 2700, []), maitrise(86, 6, 44100, 9000, 2100, ["A-"]), maitrise(145, 2, 4200, 2400, 1600, []),
  ],
  "/riotclient/region-locale": { locale: "fr_FR", region: "EUW" },
};

function demarrerFauxClient() {
  return new Promise((ok) => {
    const serveur = https.createServer(certificat, (req, res) => {
      const url = req.url.split("?")[0];
      const corps = url === "/lol-match-history/v1/products/lol/current-summoner/matches"
        ? { games: { games: req.url.includes("begIndex=0") ? parties : [] } }
        : ROUTES[url];
      res.writeHead(corps === undefined ? 404 : 200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(corps === undefined ? {} : corps));
    });
    new WebSocketServer({ server: serveur }); // connexion en direct : abonnements acceptés, rien envoyé
    serveur.listen(0, "127.0.0.1", () => ok(serveur.address().port));
  });
}

// --- Réglages temporaires (jamais ceux du joueur) -------------------------------------------------------
const base = fs.mkdtempSync(path.join(os.tmpdir(), "lol-essai-"));
const jeu = path.join(base, "jeu");
function preparer() {
  const userData = path.join(base, "reglages");
  fs.mkdirSync(jeu);
  fs.mkdirSync(userData);
  fs.writeFileSync(path.join(userData, "config.json"), JSON.stringify({
    dossierJeu: jeu,
    ongletActif: "accueil",
    acceptationAuto: { actif: true, delaiSecondes: 2, notifier: true },
    arrierePlan: { majAuto: true },
    selectionAuto: { pickActif: true, banActif: true, delaiPickSecondes: 10, delaiBanSecondes: 5,
      picks: { defaut: [99], top: [86], jungle: [62], middle: [103, 910], bottom: [222, 145], utility: [412] }, bans: [157, 238] },
    buildAuto: { stats: true, runes: true },
  }));
  const points = [];
  for (let j = 21; j >= 1; j--) {
    const niveau = 24 + Math.floor((21 - j) / 7);
    const progression = Math.min(99, ((21 - j) % 7) * 14);
    points.push({ date: new Date(maintenant - j * JOUR).toISOString(), riotId: "Joueur#EUW", niveau, progression, xpTotale: Math.round(xpDuCompte({ niveau, progression })) });
  }
  fs.writeFileSync(path.join(userData, "progression.json"), JSON.stringify(points));
  return userData;
}

/** Photographie la page entière (des onglets au bas du panneau visible), seulement si CAPTURES est donné. */
async function photographier(fenetre, nom) {
  if (!SORTIE) return;
  fs.mkdirSync(SORTIE, { recursive: true });
  const zone = await fenetre.webContents.executeJavaScript(`(() => {
    const g = document.querySelector('.onglets').getBoundingClientRect();
    const panneau = [...document.querySelectorAll('.panneau')].find((p) => !p.hidden);
    const haut = g.top + window.scrollY, bas = panneau.getBoundingClientRect().bottom + window.scrollY;
    return { x: Math.max(0, g.left - 16), y: Math.max(0, haut - 16), width: g.width + 32, height: bas - haut + 32 };
  })()`);
  const dbg = fenetre.webContents.debugger;
  if (!dbg.isAttached()) dbg.attach("1.3");
  const { data } = await dbg.sendCommand("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { ...zone, scale: 1 } });
  fs.writeFileSync(path.join(SORTIE, `${nom}.png`), Buffer.from(data, "base64"));
  console.log("capture :", nom);
}

// --- Faux Deadlock et fausse deadlock-api.com (mode Deadlock, 27/10/2026) -------------------------------------
// Le vrai jeu n'est jamais regardé (même s'il tourne sur ce PC) et rien n'est demandé à Internet : les fonctions de
// deadlock-jeu.js sont remplacées (deadlock.js les appelle au moment voulu), et fetch répond pour api.deadlock-api.com.
let deadlockLanceFaux = false;
const deadlockJeu = require(path.join(PROJET, "deadlock-jeu.js"));
deadlockJeu.deadlockLance = async () => deadlockLanceFaux;
deadlockJeu.compteSteam = async () => ({ accountId: 123456, pseudo: "Joueur" });
deadlockJeu.dossierSteam = async () => path.join(os.tmpdir(), "lol-essai-steam-absent");
const S_ = (s) => Math.floor(maintenant / 1000) - s;
const API_DEADLOCK = {
  "/v1/assets/heroes": [
    { id: 1, name: "Infernus", player_selectable: true, hero_type: "mystic", tags: ["Arsonist"] },
    { id: 2, name: "Seven", player_selectable: true, hero_type: "mystic", tags: ["High Voltage"] },
    { id: 3, name: "Vindicta", player_selectable: true, hero_type: "marksman", tags: ["Sniper"] },
    { id: 4, name: "Lady Geist", player_selectable: true, hero_type: "mystic", tags: ["Lifesteal"] },
    { id: 8, name: "McGinnis", player_selectable: true, hero_type: "mystic", tags: ["Support"] },
    { id: 99, name: "Héros en test", player_selectable: true, in_development: true },
  ],
  "/v1/assets/items": [
    { id: 11, name: "Extended Magazine", type: "upgrade", item_slot_type: "weapon", item_tier: 1, cost: 800, shopable: true },
    { id: 12, name: "Extra Spirit", type: "upgrade", item_slot_type: "spirit", item_tier: 1, cost: 800, shopable: true },
    { id: 13, name: "Extra Regen", type: "upgrade", item_slot_type: "vitality", item_tier: 1, cost: 800, shopable: true },
    { id: 14, name: "Toxic Bullets", type: "upgrade", item_slot_type: "weapon", item_tier: 3, cost: 3200, shopable: true, properties: { HealAmpReceivePenaltyPercent: { value: "-40" } } },
    { id: 15, name: "Spirit Shielding", type: "upgrade", item_slot_type: "vitality", item_tier: 2, cost: 1600, shopable: true, properties: { TechResist: { value: "15" } } },
  ],
  "/v1/assets/ranks": [{ tier: 0, name: "Obscurus" }, { tier: 1, name: "Initiate" }, { tier: 8, name: "Oracle" }],
  "/v1/players/123456/match-history": [
    { match_id: 3, hero_id: 1, start_time: S_(3600), match_duration_s: 1980, player_team: 0, match_result: 0, player_kills: 9, player_deaths: 3, player_assists: 12, net_worth: 41000, last_hits: 180, game_mode: 1, match_mode: 4 },
    { match_id: 2, hero_id: 2, start_time: S_(90000), match_duration_s: 2100, player_team: 1, match_result: 0, player_kills: 4, player_deaths: 7, player_assists: 8, net_worth: 30000, last_hits: 150, game_mode: 1, match_mode: 1 },
    { match_id: 1, hero_id: 1, start_time: S_(200000), match_duration_s: 1500, player_team: 0, match_result: 0, player_kills: 6, player_deaths: 2, player_assists: 10, net_worth: 28000, last_hits: 120, game_mode: 4, match_mode: 1 },
  ],
  "/v1/players/hero-stats": [{ hero_id: 1, matches_played: 2, wins: 2, kills: 15, deaths: 5, assists: 22, time_played: 3480 }, { hero_id: 2, matches_played: 1, wins: 0, kills: 4, deaths: 7, assists: 8, time_played: 2100 }],
  "/v1/analytics/hero-stats": [{ hero_id: 1, wins: 6000, losses: 5000, matches: 11000 }, { hero_id: 2, wins: 5200, losses: 5300, matches: 10500 }, { hero_id: 3, wins: 4000, losses: 4800, matches: 8800 }],
  "/v1/analytics/item-stats": [
    { item_id: 11, wins: 5000, losses: 4800, matches: 9800, avg_buy_time_s: 330 }, { item_id: 12, wins: 4000, losses: 3900, matches: 7900, avg_buy_time_s: 280 },
    { item_id: 13, wins: 2600, losses: 2500, matches: 5100, avg_buy_time_s: 410 }, { item_id: 14, wins: 3900, losses: 3100, matches: 7000, avg_buy_time_s: 1500 },
    { item_id: 15, wins: 1200, losses: 1100, matches: 2300, avg_buy_time_s: 700 },
  ],
  "/v1/analytics/hero-counter-stats": [{ hero_id: 1, enemy_hero_id: 2, wins: 400, matches_played: 1000 }, { hero_id: 1, enemy_hero_id: 3, wins: 600, matches_played: 1000 }],
  // Ta partie en cours (onglet « Regarder » du jeu) : Infernus contre Seven, Vindicta, Lady Geist, McGinnis.
  "/v1/matches/active": [{ match_id: 4, start_time: S_(600), game_mode: 1, match_mode: 1, players: [
    { account_id: 123456, team: 0, hero_id: 1 }, { account_id: 20, team: 1, hero_id: 2 }, { account_id: 21, team: 1, hero_id: 3 },
    { account_id: 22, team: 1, hero_id: 4 }, { account_id: 23, team: 1, hero_id: 8 },
  ] }],
  "/v1/patches/big-days": [new Date(maintenant - 10 * 86400000).toISOString()],
  "/v1/matches/3/metadata": {
    match_info: {
      match_id: 3, start_time: S_(3600), duration_s: 1980, winning_team: 0,
      players: [
        { account_id: 123456, team: 0, hero_id: 1, kills: 9, deaths: 3, assists: 12, net_worth: 41000, last_hits: 180, items: [{ item_id: 11, game_time_s: 330, sold_time_s: 0 }, { item_id: 14, game_time_s: 1500, sold_time_s: 0 }], stats: [{ player_damage: 42000, player_healing: 3000 }] },
        { account_id: 2, team: 0, hero_id: 3, kills: 5, deaths: 4, assists: 9, net_worth: 35000, items: [{ item_id: 13, game_time_s: 400, sold_time_s: 0 }], stats: [{ player_damage: 30000, player_healing: 9000 }] },
        { account_id: 3, team: 1, hero_id: 2, kills: 6, deaths: 7, assists: 5, net_worth: 33000, items: [{ item_id: 12, game_time_s: 280, sold_time_s: 0 }], stats: [{ player_damage: 28000, player_healing: 1000 }] },
      ],
    },
  },
};
// Stats d'AVANT la mise à jour (demandes avec max_unix_timestamp) : Infernus et Extended Magazine montent, Vindicta baisse.
const API_DEADLOCK_AVANT = {
  "/v1/analytics/hero-stats": [{ hero_id: 1, wins: 5500, losses: 5500, matches: 11000 }, { hero_id: 2, wins: 5200, losses: 5300, matches: 10500 }, { hero_id: 3, wins: 4600, losses: 4200, matches: 8800 }],
  "/v1/analytics/item-stats": [{ item_id: 11, wins: 4700, losses: 5100, matches: 9800 }, { item_id: 14, wins: 3900, losses: 3100, matches: 7000 }],
};
// Jamais de capture du vrai écran pendant l'essai (onglet En partie, deadlock-ecran.js) : aucune source d'écran.
let capturesEcran = 0;
require("electron").desktopCapturer.getSources = async () => {
  capturesEcran++;
  return [];
};
const appelsDeadlock = [];

// Faux LoL Coach IA (onglet Coach, 21/11/2026) : répond comme « lolcoach-api » sur 127.0.0.1:8765, sans rien lancer.
const JETON_COACH = "jeton-essai-0123456789abcdef";
const PUUID_COACH = "essai".padEnd(40, "0");
const PARTIE_COACH = "EUW1_7000000001";
const appelsCoach = [];
function fauxCoach(url, options) {
  const methode = options.method || "GET";
  appelsCoach.push({ chemin: url.pathname, methode, jeton: (options.headers || {}).Authorization, redirection: options.redirect });
  const joueur = `/players/${PUUID_COACH}`;
  const constat = (metric, label, famille, valeur, repere, rang) => ({
    metric, label, family_label: famille, value_text: valeur, reference_text: repere, percentile: rang,
    advice: "Entre deux actions, reviens toujours sur une vague de sbires.", drill: "10 minutes par jour en outil d'entraînement.",
  });
  const reponses = {
    "GET /status": { api_version: "1", models: { reperes: true, victoire: true }, llm: null, riot_sync: true },
    "POST /players/sync": { puuid: PUUID_COACH, saved: 12, already_known: 0, rejected: 1 },
    [`GET ${joueur}/diagnostic`]: {
      text: "Diagnostic au poste de mid : 30 parties (10 victoires), comparé aux joueurs Or.\nFiabilité : bonne.",
      diagnostic: {
        role: "MIDDLE", n_games: 30, wins: 10, reliability: "bonne",
        priorities: [constat("cs_per_min", "Farm par minute", "Farm", "4,6 /min", "6,1 /min", 7.4), constat("deaths_per_10", "Morts par 10 minutes", "Survie", "1,3", "0,9", 37)],
        strengths: [constat("objective_participation", "Présence aux objectifs pris par ton équipe", "Jeu en équipe", "75 %", "60 %", 71)],
      },
    },
    [`GET ${joueur}/goals`]: [{ id: 1, label: "Farm par minute", baseline_text: "4,6 /min", target_text: "5,3 /min", window_games: 10, games_played: 4, current_text: "5,1 /min", status: "actif", on_track: false }],
    [`GET ${joueur}/goals/proposals`]: [{ metric: "deaths_per_10", label: "Morts par 10 minutes", baseline_text: "1,3", target_text: "1,1", window_games: 10 }],
    [`GET ${joueur}/matches`]: [{ match_id: PARTIE_COACH, game_creation: maintenant - JOUR, duration: "29:12", champion: "Ahri", win: false, kills: 1, deaths: 7, assists: 3 }],
    [`GET ${joueur}/matches/${PARTIE_COACH}/report`]: {
      text: "Partie du 13/06/2026 : Ahri (mid), défaite en 29:12, 1/7/3.\n\nLes moments qui ont coûté le plus cher\n- 6:28, duel perdu : 1 adversaire sur toi. Les chances de victoire de ton équipe passent de 55 % à 46 % (coût estimé : 9 points).",
      rewritten: false, note: null,
    },
  };
  const corps = reponses[`${methode} ${url.pathname}`];
  return new Response(JSON.stringify(corps === undefined ? { detail: "Not Found" } : corps), { status: corps === undefined ? 404 : 200, headers: { "Content-Type": "application/json" } });
}

const fetchOrigine = globalThis.fetch;
globalThis.fetch = async (adresse, options = {}) => {
  const url = new URL(String(adresse));
  if (url.hostname === "127.0.0.1" && url.port === "8765") return fauxCoach(url, options);
  if (url.hostname !== "api.deadlock-api.com") return fetchOrigine(adresse, options);
  appelsDeadlock.push({ chemin: url.pathname, methode: options.method || "GET" });
  const donnees = url.searchParams.has("max_unix_timestamp") ? API_DEADLOCK_AVANT : API_DEADLOCK;
  const corps = url.pathname === "/v1/matches/salts" ? {} : donnees[url.pathname];
  return new Response(JSON.stringify(corps === undefined ? { erreur: "inconnu" } : corps), { status: corps === undefined ? 404 : 200, headers: { "Content-Type": "application/json" } });
};

// Ce que chaque onglet doit montrer avec le compte fictif (texte cherché dans le panneau).
const ATTENDU = {
  accueil: ["Niveau 27", "Ta session", "Ta dernière partie", "ta moyenne"],
  niveau: ["parties"],
  stats: ["Par champion", "Ahri"],
  maitrise: ["Ahri"],
  selection: ["Conseiller de draft"],
  build: ["Consulter un build"],
  challenge: ["PROCHAIN CHAMPION", "Annie", "Faits (1)", "Ashe", "Pick automatique du challenge"], // titre en majuscules (CSS)
  coach: ["Ton diagnostic", "Liaison avec LoL Coach IA", "Colle le jeton d'accès du coach"], // au départ : pas de jeton, un message clair
  parametres: ["Accepter automatiquement", "Dossier du jeu"],
};
// Mode Deadlock : ce que chaque onglet doit montrer avec la fausse deadlock-api.com.
const ATTENDU_DEADLOCK = {
  deadlockdirect: ["Repérer les héros sur mon écran", "Partie détectée : tu joues Infernus", "4 / 6", "Résistance à l'esprit", "3 ennemis à dégâts d'esprit : Seven, Lady Geist, McGinnis", "Spirit Shielding", "Anti-soin", "Toxic Bullets"],
  deadlock: ["Ton compte Steam", "Joueur", "Deadlock est lancé", "Infernus", "Classée", "Street Brawl"],
  deadlockheros: ["Infernus", "Seven", "Vindicta", "Tes héros", "Depuis la mise à jour du", "Héros en hausse", "Extended Magazine", "+4,5 points"],
  deadlockbuild: ["Build Infernus", "Début de partie", "Extended Magazine", "Toxic Bullets", "Plus dur contre", "Seven"],
};

app.setPath("userData", preparer());
app.setVersion(require(path.join(PROJET, "package.json")).version); // sinon Electron lancé sur ce script donne SA version
require(path.join(PROJET, "main.js"));

(async () => {
  const port = await demarrerFauxClient();
  fs.writeFileSync(path.join(jeu, "lockfile"), `LeagueClient:${process.pid}:${port}:mdp:https`); // le client « démarre »
  await app.whenReady();
  await attendre(9000); // lecture du faux client, rendu
  // Fenêtre principale : celle de src/index.html (son titre change en mode Deadlock ; la petite fenêtre du jeu est à part).
  const fenetre = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith("/src/index.html"));
  if (!fenetre) throw new Error("fenêtre principale introuvable");
  fenetre.webContents.on("console-message", (...args) => {
    const details = args[1] && typeof args[1] === "object" ? args[1] : { level: args[1], message: args[2] };
    if (details.level === "error" || details.level === 3) problemes.push(`page : ${details.message}`);
  });
  fenetre.setSize(900, 950);
  // Page vraiment prête (scripts chargés, compte affiché) : une attente fixe ne suffisait pas toujours sur un PC chargé
  // (« Script failed to execute » une fois sur cinq, 19/10/2026).
  for (let essai = 0; essai < 60; essai++) {
    const prete = await fenetre.webContents.executeJavaScript(`typeof $ === "function" && Boolean($("assistant")) && !$("accueilCartes").hidden`).catch(() => false);
    if (prete) break;
    await attendre(500);
  }
  // Première ouverture : l'assistant pose ses 3 questions et règle les cases ; il ne revient plus ensuite.
  const page = (code) => fenetre.webContents.executeJavaScript(code);
  const config = () => JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "config.json"), "utf8"));
  const assistant = await page(`({ ouvert: $("assistant").open, titre: $("assistantTitre").textContent })`);
  if (!assistant.ouvert || !assistant.titre.includes("Bienvenue")) problemes.push("assistant de première ouverture : pas affiché");
  const repondre = async (bouton, etape) => {
    await page(`$("assistantBoutons").querySelectorAll("button")[${bouton}].click(); true`);
    await attendre(400);
    if (SORTIE && etape) {
      // La fenêtre de l'assistant est par-dessus la page : on photographie ce qui est à l'écran.
      fs.mkdirSync(SORTIE, { recursive: true });
      fs.writeFileSync(path.join(SORTIE, `assistant-${etape}.png`), (await fenetre.webContents.capturePage()).toPNG());
    }
  };
  await repondre(0, "question"); // « C'est parti »
  await repondre(1); // build : non
  await repondre(0); // chronos : oui
  await repondre(1, "fin"); // accepter : non
  const reglages = config();
  if (reglages.buildAuto.stats !== false || reglages.buildAuto.sorts !== true || reglages.acceptationAuto.actif !== false || reglages.assistantVu !== true) {
    problemes.push(`assistant : réponses mal enregistrées (${JSON.stringify({ build: reglages.buildAuto, acceptation: reglages.acceptationAuto })})`);
  }
  if (!(await page(`$("buildSorts").checked && !$("buildStats").checked && !$("autoAccepter").checked`))) problemes.push("assistant : cases des onglets pas mises à jour");
  await repondre(0); // « Terminer »
  // Relancé depuis Paramètres, puis « Passer » : fermé sans rien changer.
  await page(`$("assistantRelancer").click(); true`);
  await attendre(400);
  await page(`$("assistantPasser").click(); true`);
  await attendre(400);
  if (await page(`$("assistant").open`)) problemes.push("assistant : « Passer » ne le ferme pas");
  if (JSON.stringify(config().buildAuto) !== JSON.stringify(reglages.buildAuto)) problemes.push("assistant : « Passer » a changé des réglages");
  const aller = (onglet) => fenetre.webContents.executeJavaScript(`activerOnglet(${JSON.stringify(onglet)}, { memoriser: false }); window.scrollTo(0, 0); true`);
  const texteDuPanneau = (onglet) => fenetre.webContents.executeJavaScript(`document.getElementById(${JSON.stringify(`panneau-${onglet}`)}).innerText`);
  for (const [onglet, mots] of Object.entries(ATTENDU)) {
    await aller(onglet);
    await attendre(1200);
    const texte = await texteDuPanneau(onglet);
    for (const mot of mots) if (!texte.includes(mot)) problemes.push(`onglet ${onglet} : « ${mot} » introuvable`);
    if (onglet === "parametres") {
      // Comme dans l'appli installée (à jour, dossier du jeu par défaut), pas le dossier temporaire de l'essai.
      await fenetre.webContents.executeJavaScript(`$("dossierJeu").value = "C:\\\\Riot Games\\\\League of Legends";
        $("majVersion").textContent = "Version ${app.getVersion()} · à jour ✓"; $("majVerifier").disabled = false; true`);
    }
    if (onglet === "build") {
      // Build d'exemple (format de resumeBuild, build.js), dessiné par le vrai code de la page : l'affichage est vérifié
      // même sans Internet (cartes, pastilles, adaptation, autres choix, familles).
      const option = (noms, v, s, parties) => ({ noms, tauxVictoire: v, selection: s, parties, minute: null });
      const exemple = {
        source: "Lolalytics", stats: { parties: 103479, tauxVictoire: 0.512 }, runes: null, sorts: null,
        adaptation: ["Bottes : Sandales de Mercure, contre 3 ennemis à dégâts magiques (Malphite, Ornn, Ahri)"],
        etapes: [
          { titre: "Départ", ...option(["Anneau de Doran", "Potion de soin", "Potion de soin"], 0.51, 0.98, 63197), fiable: true, note: null, autres: [] },
          { titre: "Objet 1", ...option(["Malfaisance"], 0.52, 0.86, 54627), fiable: true, note: null, autres: [option(["Écho de Luden"], 0.5, 0.13, 8105)] },
          { titre: "Bottes", ...option(["Sandales de Mercure"], 0.5, 0.08, 4645), fiable: true, note: "Adapté à l'équipe adverse : 3 ennemis à dégâts magiques, au lieu de Chaussures de sorcier.", autres: [option(["Chaussures de sorcier"], 0.53, 0.62, 38026), option(["Bottes de lucidité ionienne"], 0.52, 0.3, 120)] },
          { titre: "Objet 5", ...option(["Bâton du vide"], 0.55, 0.05, 150), minute: 31, fiable: false, note: null, autres: [] },
        ],
        familles: [
          { nom: "AP", part: 0.7, objets: ["Malfaisance", "Flamme-ombre", ""] },
          { nom: "Tank", part: 0.3, objets: ["Égide solaire", "Cotte épineuse", "Masque abyssal"] },
        ],
      };
      await page(`dessinerBuild($("buildResultat"), { titre: "Build Ahri · Milieu (exemple)", build: ${JSON.stringify(exemple)} }); true`);
      const dessin = await texteDuPanneau("build");
      for (const mot of ["Malfaisance", "Sandales de Mercure", "Adapté à l'équipe adverse", "Sinon :", "peu de données", "70 % des builds"]) {
        if (!dessin.includes(mot)) problemes.push(`onglet build : « ${mot} » absent du build d'exemple`);
      }
    }
    if (onglet === "build" && AVEC_INTERNET) {
      await fenetre.webContents.executeJavaScript(`$("buildChampion").value = "Ahri"; $("buildRole").value = "middle"; $("formConsulterBuild").requestSubmit(); true`);
      await attendre(15000);
      if (!(await texteDuPanneau("build")).includes("Objet 1")) problemes.push("onglet build : le build consulté d'Ahri ne s'affiche pas");
    }
    if (onglet === "challenge") {
      // Case du pick automatique : décochée par défaut, enregistrée quand on la coche, puis remise comme avant.
      const pickChallenge = () => (config().challenge || {}).pickActif;
      if (await page(`$("challengePick").checked`)) problemes.push("onglet challenge : pick automatique coché par défaut");
      await page(`$("challengePick").click(); true`);
      await attendre(400);
      if (pickChallenge() !== true) problemes.push("onglet challenge : case du pick automatique pas enregistrée");
      await page(`$("challengePick").click(); true`);
      await attendre(400);
      if (pickChallenge() !== false) problemes.push("onglet challenge : case du pick automatique pas décochée");
    }
    if (onglet === "coach") {
      // Sans jeton, rien n'est parti vers le coach. On colle le jeton : il n'est jamais écrit en clair.
      if (appelsCoach.length > 0) problemes.push("onglet coach : une demande est partie sans jeton");
      await page(`$("coachJeton").value = ${JSON.stringify(JETON_COACH)}; $("formCoach").requestSubmit(); true`);
      await attendre(1200);
      if (fs.readFileSync(path.join(app.getPath("userData"), "config.json"), "utf8").includes(JETON_COACH)) problemes.push("onglet coach : jeton écrit en clair dans config.json");
      if (await page(`$("coachJeton").value !== ""`)) problemes.push("onglet coach : le jeton reste affiché après l'enregistrement");
      if (!(await texteDuPanneau("coach")).includes("Synchroniser mes parties")) problemes.push("onglet coach : compte pas encore synchronisé, mais pas d'invitation à le faire");
      // Synchronisation, puis affichage du diagnostic, des objectifs et de la liste des parties.
      await page(`$("coachSynchroniser").click(); true`);
      await attendre(2000);
      const bilan = await texteDuPanneau("coach");
      for (const mot of ["12 nouvelles parties analysées", "Tes 2 priorités", "1. Farm · Farm par minute", "toi : 4,6 /min", "Tes points forts", "objectif : 5,3 /min", "après 4 parties : 5,1 /min", "Le coach te propose", "Me fixer cet objectif"]) {
        if (!bilan.includes(mot)) problemes.push(`onglet coach : « ${mot} » introuvable après la synchronisation`);
      }
      if ((config().coach || {}).joueur?.puuid !== PUUID_COACH) problemes.push("onglet coach : compte synchronisé pas retenu");
      await page(`$("formCoachRapport").requestSubmit(); true`);
      await attendre(1200);
      for (const mot of ["Partie du 13/06/2026", "6:28, duel perdu"]) {
        if (!(await texteDuPanneau("coach")).includes(mot)) problemes.push(`onglet coach : « ${mot} » absent du rapport`);
      }
      // Autre compte affiché pendant que l'onglet est ouvert : l'onglet se vide et suit ce compte (jamais le
      // diagnostic d'un compte sous le nom d'un autre), puis revient quand le premier compte revient.
      const compteEssai = await page(`({ nom: identite.nom, tag: identite.tag })`);
      await page(`identite = { nom: "Autre", tag: "EUW" }; mettreAJour(); true`);
      await attendre(1000);
      const autreCompte = await texteDuPanneau("coach");
      if (autreCompte.includes("Farm par minute") || autreCompte.includes("Partie du 13/06/2026")) problemes.push("onglet coach : le bilan du compte précédent reste affiché après un changement de compte");
      if (!autreCompte.includes("Clique sur « Synchroniser mes parties »")) problemes.push("onglet coach : autre compte, mais pas d'invitation à le synchroniser");
      await page(`identite = ${JSON.stringify(compteEssai)}; mettreAJour(); true`);
      await attendre(1200);
      if (!(await texteDuPanneau("coach")).includes("Tes 2 priorités")) problemes.push("onglet coach : le bilan ne revient pas quand le premier compte revient");
      // Chaque demande porte le jeton, et aucune ne suit de redirection.
      if (appelsCoach.length < 7 || appelsCoach.some((a) => a.jeton !== `Bearer ${JETON_COACH}` || a.redirection !== "error")) {
        problemes.push(`onglet coach : demandes inattendues (${JSON.stringify(appelsCoach.map((a) => `${a.methode} ${a.chemin}`))})`);
      }
    }
    await photographier(fenetre, onglet);
    console.log(`onglet ${onglet} : vu`);
  }
  // --- Mode Deadlock : le faux jeu démarre -> l'appli passe en mode Deadlock toute seule (vérification toutes les 5 s).
  if (await page(`document.body.classList.contains("mode-deadlock")`)) problemes.push("mode Deadlock affiché alors que Deadlock n'est pas lancé");
  deadlockLanceFaux = true;
  let enModeDeadlock = false;
  for (let i = 0; i < 20 && !enModeDeadlock; i++) {
    await attendre(500);
    // Partie détectée tout de suite (fausse /v1/matches/active) : l'appli ouvre l'onglet En partie.
    enModeDeadlock = await page(`document.body.classList.contains("mode-deadlock") && !$("panneau-deadlockdirect").hidden`);
  }
  if (!enModeDeadlock) problemes.push("mode Deadlock : pas affiché, ou onglet En partie pas ouvert, quand le jeu est lancé avec une partie en cours");
  if (await page(`getComputedStyle($("onglet-stats")).display !== "none"`)) problemes.push("mode Deadlock : les onglets de LoL restent visibles");
  if ((await page(`document.querySelector("h1").innerText + " | " + document.title`)) !== "Deadlock Companion | Deadlock Companion") problemes.push("mode Deadlock : le nom n'est pas « Deadlock Companion »");
  for (const [onglet, mots] of Object.entries(ATTENDU_DEADLOCK)) {
    await aller(onglet);
    await attendre(1500);
    const texte = await texteDuPanneau(onglet);
    for (const mot of mots) if (!texte.includes(mot)) problemes.push(`onglet ${onglet} : « ${mot} » introuvable`);
    if (onglet === "deadlock" && (await page(`Boolean(document.querySelector("#panneau-deadlock input[type=checkbox]"))`))) {
      problemes.push("mode Deadlock : il reste une case (l'envoi des parties est automatique depuis la 1.5.1)");
    }
    if (onglet === "deadlockdirect") {
      // Sans partie détectée, on choisit les ennemis à la main : tout enlever, puis 3 clics.
      await photographier(fenetre, "deadlock-direct");
      await page(`$("deadlockDirectVider").click(); true`);
      await attendre(300);
      if (!(await texteDuPanneau(onglet)).includes("Choisis encore 3 héros adverses")) problemes.push("En partie : « Choisis encore 3 héros adverses » absent après « Tout enlever »");
      await page(`for (const id of [2, 4, 8]) document.querySelector('#deadlockDirectEnnemis [data-heros="' + id + '"]').click(); true`);
      await attendre(1000);
      const choisis = await texteDuPanneau(onglet);
      if (!choisis.includes("3 / 6") || !choisis.includes("Résistance à l'esprit")) problemes.push("En partie : choix à la main des ennemis sans conseil");
      if (!(await page(`$("deadlockDirectEcran").checked`))) problemes.push("En partie : la case « Repérer les héros sur mon écran » n'est pas cochée d'office");
      await page(`$("deadlockDirectEcran").click(); true`);
      await attendre(400);
      if (config().deadlock.ecran !== false) problemes.push("En partie : décocher « Repérer les héros sur mon écran » n'est pas enregistré");
      await page(`$("deadlockDirectEcran").click(); true`);
      await attendre(400);
    }
    if (onglet === "deadlock") {
      // Détail de la dernière partie (31/10/2026) : les deux équipes, toi repéré, les objets en pastilles.
      await page(`document.querySelector("#corpsDeadlockParties button").click(); true`);
      await attendre(1500);
      const detail = (await page(`$("deadlockPartieCarte").hidden ? "" : $("deadlockPartieCarte").innerText`)).replace(/\s/g, " "); // espaces fines de « 42 000 »
      for (const mot of ["Ton équipe", "Adversaires", "Infernus (toi)", "Vindicta", "Extended Magazine", "Toxic Bullets", "42 000"]) {
        if (!detail.includes(mot)) problemes.push(`détail d'une partie : « ${mot} » introuvable`);
      }
      await photographier(fenetre, "deadlock-partie");
      await page(`$("deadlockPartieFermer").click(); true`);
      if (!(await page(`$("deadlockPartieCarte").hidden`))) problemes.push("détail d'une partie : le bouton Fermer ne le cache pas");
    }
    await photographier(fenetre, onglet);
    console.log(`onglet ${onglet} : vu`);
  }
  if (appelsDeadlock.some((a) => a.methode === "POST")) problemes.push("mode Deadlock : des parties ont été envoyées (cache de Steam vide)");
  // Retour à League of Legends avec le bouton du haut : l'onglet LoL d'avant revient.
  await page(`document.querySelector('[data-jeu-choix="lol"]').click(); true`);
  await attendre(400);
  if (await page(`document.body.classList.contains("mode-deadlock")`)) problemes.push("bouton League of Legends : toujours en mode Deadlock");
  deadlockLanceFaux = false;

  fenetre.setSize(420, 900); // petite fenêtre
  await aller("accueil");
  await attendre(1500);
  await photographier(fenetre, "petite-fenetre");
})()
  .catch((erreur) => problemes.push(`essai interrompu : ${erreur.message}`))
  .finally(() => {
    console.log(problemes.length === 0 ? "\nEssai réussi : aucun problème." : `\n${problemes.length} problème(s) :\n- ${problemes.join("\n- ")}`);
    process.exitCode = problemes.length === 0 ? 0 : 1;
    app.exit(process.exitCode);
  });
