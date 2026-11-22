/*
 * Onglet Coach : liaison avec LoL Coach IA (21/11/2026)
 * ------------------------------------------------------
 * Tourne dans le processus principal. LoL Coach IA est un programme à part (dépôt lol-coach-ia) que tu lances sur
 * ce PC avec « lolcoach-api » : il analyse tes parties classées (diagnostic, rapport d'après-partie, objectifs).
 * Ici, on ne fait que lui poser des questions et mettre ses réponses en forme pour la page.
 *
 * Règles (les mêmes que lcu.js pour le client League) :
 *  - on ne se connecte JAMAIS ailleurs qu'à ce PC (127.0.0.1) : seul le port se règle, et une redirection est
 *    refusée, pour que le jeton ne puisse pas partir vers une autre machine ;
 *  - le jeton d'accès du coach n'est jamais écrit en clair : il est chiffré par le système (chiffrer / dechiffrer,
 *    fournis par main.js) avant d'aller dans config.json, et la page ne le relit jamais ;
 *  - rien n'est demandé au coach tant que tu n'ouvres pas l'onglet ;
 *  - on n'attend pas indéfiniment, une réponse énorme est refusée, et ce que répond le coach est relu champ par
 *    champ (types, longueurs) avant d'aller à la page ;
 *  - toute erreur devient un message clair (ErreurCoach), jamais une erreur technique.
 *
 * Ce qui part vers le coach : ton Riot ID (pour retrouver tes parties). C'est le coach, pas cette appli, qui parle
 * à l'API de Riot, avec SA clé : LoL Companion n'en a toujours aucune.
 */
const { riotIdDe } = require("./progression.js");

const HOTE_LOCAL = "127.0.0.1"; // on ne se connecte JAMAIS ailleurs qu'à son propre ordinateur
const PORT_PAR_DEFAUT = 8765;
const DELAI_MS = 30 * 1000;
const DELAI_SYNCHRO_MS = 5 * 60 * 1000; // la synchronisation télécharge tes parties chez Riot : c'est long
const DELAI_IA_MS = 3 * 60 * 1000; // le mot du coach est écrit par un modèle de langage, parfois lent
const TAILLE_MAX = 2 * 1024 * 1024; // 2 Mo : bien plus que la plus grosse réponse attendue
const PARTIES_SYNCHRO = 20;
const OBJECTIFS_FINIS_MONTRES = 3; // derniers objectifs atteints ou manqués, gardés sous les yeux

const FORMAT_PUUID = /^[A-Za-z0-9_-]{20,100}$/;
const FORMAT_PARTIE = /^[A-Z0-9]{2,8}_[0-9]{1,20}$/;
const FORMAT_STATISTIQUE = /^[a-z0-9_]{1,32}$/;
const FORMAT_JETON = /^[\x21-\x7E]{16,200}$/; // caractères visibles, sans espace
const FORMAT_JETON_CHIFFRE = /^[A-Za-z0-9+/=]{1,4096}$/; // base64

class ErreurCoach extends Error {
  constructor(message, probleme = null) {
    super(message);
    this.probleme = probleme; // "arrete", "jeton", "synchro", "refus" (le coach dit non et explique pourquoi)
  }
}

const MESSAGE_ARRETE = "Le coach ne répond pas : lance « lolcoach-api » sur ce PC, puis réessaie.";
const MESSAGE_SANS_JETON = "Colle le jeton d'accès du coach dans « Liaison avec LoL Coach IA », en bas de cet onglet.";
const MESSAGE_JETON_REFUSE = "Le coach refuse ce jeton : recopie celui de son fichier « donnees/api-token ».";
const MESSAGE_PAS_SYNCHRONISE = "Clique d'abord sur « Synchroniser mes parties ».";
const MESSAGE_COMPTE = "Ouvre le client League et connecte-toi : l'appli doit connaître ton compte.";

/** Réglages du coach relus et bornés (fichier modifié à la main, anciennes versions...). */
function normaliserReglagesCoach(brut) {
  const r = brut && typeof brut === "object" ? brut : {};
  const j = r.joueur && typeof r.joueur === "object" ? r.joueur : {};
  const joueurValide = typeof j.riotId === "string" && j.riotId.length <= 64 && j.riotId.includes("#") && typeof j.puuid === "string" && FORMAT_PUUID.test(j.puuid);
  return {
    port: Number.isInteger(r.port) && r.port >= 1024 && r.port <= 65535 ? r.port : PORT_PAR_DEFAUT,
    jetonChiffre: typeof r.jetonChiffre === "string" && FORMAT_JETON_CHIFFRE.test(r.jetonChiffre) ? r.jetonChiffre : null,
    // Dernier compte synchronisé : le coach identifie un joueur par un « puuid » qui lui est propre.
    joueur: joueurValide ? { riotId: j.riotId, puuid: j.puuid } : null,
  };
}

// --- Relecture des réponses du coach : on ne garde que les champs attendus, du bon type, de taille bornée ---

const MESSAGE_TROP_GROS = "Réponse anormalement grosse du coach : ignorée.";

/**
 * Lit le corps d'une réponse sans jamais garder plus de TAILLE_MAX en mémoire : la lecture est coupée dès que la
 * limite est dépassée. N'importe quel programme peut écouter sur le port du coach ; un flux sans fin ne doit pas
 * remplir la mémoire de l'appli.
 */
async function lireCorps(reponse) {
  const annonce = Number(reponse.headers && reponse.headers.get ? reponse.headers.get("content-length") : NaN);
  const flux = reponse.body && typeof reponse.body.getReader === "function" ? reponse.body : null;
  if (annonce > TAILLE_MAX) {
    if (flux) await flux.cancel().catch(() => {});
    throw new ErreurCoach(MESSAGE_TROP_GROS);
  }
  if (!flux) {
    const contenu = await reponse.text(); // réponse sans flux (faux coach des tests)
    if (contenu.length > TAILLE_MAX) throw new ErreurCoach(MESSAGE_TROP_GROS);
    return contenu;
  }
  const lecteur = flux.getReader();
  const decodeur = new TextDecoder();
  let contenu = "";
  let octets = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    octets += value.byteLength;
    if (octets > TAILLE_MAX) {
      await lecteur.cancel().catch(() => {});
      throw new ErreurCoach(MESSAGE_TROP_GROS);
    }
    contenu += decodeur.decode(value, { stream: true });
  }
  return contenu + decodeur.decode();
}

const texte = (valeur, max = 400) => (typeof valeur === "string" ? valeur.slice(0, max) : "");
const texteOuNull = (valeur, max = 400) => (typeof valeur === "string" && valeur ? valeur.slice(0, max) : null);
const nombre = (valeur) => (Number.isFinite(valeur) ? valeur : null);
const entier = (valeur) => (Number.isInteger(valeur) && valeur >= 0 ? valeur : 0);
const liste = (valeur, max = 50) => (Array.isArray(valeur) ? valeur.slice(0, max).filter((v) => v && typeof v === "object") : []);

function lireConstat(c) {
  return {
    statistique: texte(c.metric, 32),
    nom: texte(c.label, 120),
    theme: texte(c.family_label, 60),
    valeur: texte(c.value_text, 40),
    repere: texte(c.reference_text, 40),
    rang: nombre(c.percentile), // de 0 à 100 : part des joueurs comparables que tu dépasses
    conseil: texte(c.advice),
    exercice: texte(c.drill),
  };
}

function lireDiagnostic(json) {
  const d = json && typeof json.diagnostic === "object" && json.diagnostic ? json.diagnostic : {};
  return {
    texte: texte(json && json.text, 6000),
    role: texte(d.role, 16),
    parties: entier(d.n_games),
    victoires: entier(d.wins),
    fiabilite: texte(d.reliability, 16),
    priorites: liste(d.priorities, 3).map(lireConstat),
    pointsForts: liste(d.strengths, 3).map(lireConstat),
  };
}

function lireObjectif(o) {
  return {
    id: entier(o.id),
    nom: texte(o.label, 120),
    depart: texte(o.baseline_text, 40),
    cible: texte(o.target_text, 40),
    surParties: entier(o.window_games),
    jouees: entier(o.games_played),
    actuel: texteOuNull(o.current_text, 40),
    statut: texte(o.status, 16), // "actif", "atteint", "manque", "abandonne"
    tenu: typeof o.on_track === "boolean" ? o.on_track : null,
  };
}

function lireProposition(p) {
  return { statistique: texte(p.metric, 32), nom: texte(p.label, 120), depart: texte(p.baseline_text, 40), cible: texte(p.target_text, 40), surParties: entier(p.window_games) };
}

function lirePartie(p) {
  return {
    id: texte(p.match_id, 32),
    date: nombre(p.game_creation),
    duree: texte(p.duration, 8),
    champion: texte(p.champion, 32),
    victoire: p.win === true,
    kda: `${entier(p.kills)}/${entier(p.deaths)}/${entier(p.assists)}`,
  };
}

/**
 * Crée la liaison avec le coach.
 *  reglages(), enregistrerReglages(r) : réglages dans config.json (stockage.js) ;
 *  chiffrer(texte) -> base64, ou null si ce système ne sait pas protéger un secret ; dechiffrer(base64) -> texte ou null ;
 *  appeler : fetch (modifiable pour les tests).
 */
function creerCoach({ reglages, enregistrerReglages, chiffrer, dechiffrer, appeler = (...a) => fetch(...a) }) {
  let jetonEnMemoire = null; // système sans coffre : le jeton vit jusqu'à la fermeture de l'appli, jamais sur le disque

  /** Jeton en clair, pour un appel. Jamais renvoyé à la page. */
  function jeton() {
    if (jetonEnMemoire) return jetonEnMemoire;
    const chiffre = reglages().jetonChiffre;
    if (!chiffre) throw new ErreurCoach(MESSAGE_SANS_JETON, "jeton");
    const clair = dechiffrer(chiffre);
    if (typeof clair !== "string" || !FORMAT_JETON.test(clair)) throw new ErreurCoach("Le jeton enregistré est illisible : colle-le à nouveau.", "jeton");
    return clair;
  }

  /**
   * Pose une question au coach et renvoie sa réponse (JSON). Erreurs claires (ErreurCoach).
   * attendu : "objet" ou "liste" ; une réponse d'une autre forme est refusée ici, pour que la suite n'ait jamais à
   * se méfier (un simple « null » valide en JSON ne doit pas devenir une erreur technique).
   */
  async function demander(chemin, { methode = "GET", corps = null, delaiMs = DELAI_MS, attendu = "objet" } = {}) {
    const entetes = { Accept: "application/json", Authorization: `Bearer ${jeton()}` };
    if (corps) entetes["Content-Type"] = "application/json";
    let reponse;
    let contenu;
    try {
      reponse = await appeler(`http://${HOTE_LOCAL}:${reglages().port}${chemin}`, {
        method: methode,
        headers: entetes,
        body: corps ? JSON.stringify(corps) : undefined,
        redirect: "error", // jamais de redirection : le jeton ne suit pas vers une autre adresse
        signal: AbortSignal.timeout(delaiMs),
      });
      contenu = await lireCorps(reponse);
    } catch (erreur) {
      if (erreur instanceof ErreurCoach) throw erreur;
      if (erreur && erreur.name === "TimeoutError") throw new ErreurCoach("Le coach met trop de temps à répondre : réessaie dans un instant.");
      throw new ErreurCoach(MESSAGE_ARRETE, "arrete");
    }
    // Le code de la réponse d'abord : un refus ou une panne n'a pas à être du JSON pour être compris.
    if (reponse.status === 401) throw new ErreurCoach(MESSAGE_JETON_REFUSE, "jeton");
    let json = null;
    let lisible = true;
    try {
      json = JSON.parse(contenu);
    } catch {
      lisible = false;
    }
    if (!reponse.ok) {
      // Le coach explique ses refus en français (« detail ») : « refus » ; sinon c'est une panne, on donne le code.
      const detail = json && typeof json === "object" && typeof json.detail === "string" ? json.detail.slice(0, 300) : null;
      if (detail) throw new ErreurCoach(detail, "refus");
      throw new ErreurCoach(`Le coach a répondu une erreur (code ${reponse.status}).`);
    }
    const bonneForme = attendu === "liste" ? Array.isArray(json) : Boolean(json) && typeof json === "object" && !Array.isArray(json);
    if (!lisible || !bonneForme) throw new ErreurCoach("Réponse illisible : est-ce bien LoL Coach IA qui écoute sur ce port ?");
    return json;
  }

  /** Riot ID du compte affiché par la page ({ nom, tag }), ou erreur claire. */
  function riotIdDuCompte(compte) {
    const valide = compte && typeof compte.nom === "string" && typeof compte.tag === "string" && compte.nom && compte.tag;
    if (!valide || compte.nom.length > 32 || compte.tag.length > 16) throw new ErreurCoach(MESSAGE_COMPTE);
    return riotIdDe(compte);
  }

  /** Chemin « /players/<puuid> » du compte, s'il a déjà été synchronisé. */
  function cheminJoueur(compte) {
    const riotId = riotIdDuCompte(compte);
    const joueur = reglages().joueur;
    if (!joueur || joueur.riotId.toLowerCase() !== riotId.toLowerCase()) throw new ErreurCoach(MESSAGE_PAS_SYNCHRONISE, "synchro");
    return `/players/${encodeURIComponent(joueur.puuid)}`;
  }

  /** Ce que la page a le droit de savoir des réglages : jamais le jeton lui-même. */
  function lire() {
    const r = reglages();
    return { port: r.port, jetonEnregistre: Boolean(r.jetonChiffre || jetonEnMemoire) };
  }

  /**
   * Enregistre le port et, s'il est fourni, le jeton ({ port, jeton }). Jeton vide : celui déjà enregistré est gardé.
   * Renvoie { ...lire(), jetonProtege } ; jetonProtege = false quand le système n'a pas de coffre (jeton gardé en
   * mémoire seulement, à recoller au prochain lancement).
   */
  function enregistrer(demande) {
    const d = demande && typeof demande === "object" ? demande : {};
    const port = Number(d.port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new ErreurCoach("Le port doit être un nombre entre 1024 et 65535.");
    const actuels = reglages();
    let jetonChiffre = actuels.jetonChiffre;
    let jetonProtege = true;
    const nouveau = typeof d.jeton === "string" ? d.jeton.trim() : "";
    if (nouveau) {
      if (!FORMAT_JETON.test(nouveau)) throw new ErreurCoach("Ce jeton n'a pas la bonne forme : recopie le contenu du fichier « donnees/api-token » du coach.");
      const chiffre = chiffrer(nouveau);
      if (typeof chiffre === "string" && FORMAT_JETON_CHIFFRE.test(chiffre)) {
        jetonChiffre = chiffre;
        jetonEnMemoire = null;
      } else {
        jetonChiffre = null; // pas de coffre sur ce système : on n'écrit rien sur le disque
        jetonEnMemoire = nouveau;
        jetonProtege = false;
      }
    }
    enregistrerReglages({ ...actuels, port, jetonChiffre });
    return { ...lire(), jetonProtege };
  }

  /** Demande au coach de télécharger tes dernières parties classées chez Riot. Retient ton identifiant chez lui. */
  async function synchroniser(compte) {
    const riotId = riotIdDuCompte(compte);
    const json = await demander("/players/sync", { methode: "POST", corps: { riot_id: riotId, count: PARTIES_SYNCHRO }, delaiMs: DELAI_SYNCHRO_MS });
    if (typeof json.puuid !== "string" || !FORMAT_PUUID.test(json.puuid)) throw new ErreurCoach("Réponse inattendue du coach : synchronisation ignorée.");
    enregistrerReglages({ ...reglages(), joueur: { riotId, puuid: json.puuid } });
    return { nouvelles: entier(json.saved), connues: entier(json.already_known), ecartees: entier(json.rejected) };
  }

  /**
   * Tout ce que l'onglet affiche à l'ouverture : état du coach, diagnostic, objectifs, propositions, dernières parties.
   * Compte jamais synchronisé : { synchronise: false } (la page propose le bouton).
   * Diagnostic impossible (trop peu de parties, modèles pas entraînés) : diagnostic null et messageDiagnostic.
   */
  async function bilan(compte) {
    const etatBrut = await demander("/status");
    const modeles = etatBrut && typeof etatBrut.models === "object" && etatBrut.models ? etatBrut.models : {};
    const etat = { modeles: modeles.reperes === true, ia: texteOuNull(etatBrut.llm, 60), synchro: etatBrut.riot_sync === true };
    let base;
    try {
      base = cheminJoueur(compte);
    } catch (erreur) {
      if (erreur instanceof ErreurCoach && erreur.probleme === "synchro") return { etat, synchronise: false };
      throw erreur;
    }
    const [diagnostic, objectifs, propositions, parties] = await Promise.allSettled([
      demander(`${base}/diagnostic`),
      // Avec l'historique : un objectif qui vient d'être atteint ou manqué reste affiché, au lieu de disparaître.
      demander(`${base}/goals?history=true`, { attendu: "liste" }),
      demander(`${base}/goals/proposals`, { attendu: "liste" }),
      demander(`${base}/matches?limit=20`, { attendu: "liste" }),
    ]);
    // Un refus expliqué par le coach (« pas assez de parties ») n'empêche pas d'afficher le reste. Une panne (erreur
    // sans explication, délai dépassé, réponse illisible), si : mieux vaut le dire que montrer un onglet vide.
    for (const r of [diagnostic, objectifs, propositions, parties]) {
      if (r.status === "rejected" && !(r.reason instanceof ErreurCoach && r.reason.probleme === "refus")) throw r.reason;
    }
    const tousObjectifs = objectifs.status === "fulfilled" ? liste(objectifs.value, 1000).map(lireObjectif) : [];
    const finis = tousObjectifs.filter((o) => o.statut === "atteint" || o.statut === "manque").slice(-OBJECTIFS_FINIS_MONTRES);
    return {
      etat,
      synchronise: true,
      diagnostic: diagnostic.status === "fulfilled" ? lireDiagnostic(diagnostic.value) : null,
      messageDiagnostic: diagnostic.status === "rejected" ? diagnostic.reason.message : null,
      objectifs: [...tousObjectifs.filter((o) => o.statut === "actif"), ...finis],
      propositions: propositions.status === "fulfilled" ? liste(propositions.value, 3).map(lireProposition) : [],
      parties: parties.status === "fulfilled" ? liste(parties.value, 20).map(lirePartie).filter((p) => FORMAT_PARTIE.test(p.id)) : [],
    };
  }

  /** Rapport d'une partie ({ compte, partie, ia }) ; sans partie : la dernière. ia : le coach ajoute « le mot du coach », écrit par son modèle de langage, après le texte factuel. */
  async function rapport(demande) {
    const d = demande && typeof demande === "object" ? demande : {};
    const base = cheminJoueur(d.compte);
    if (d.partie != null && (typeof d.partie !== "string" || !FORMAT_PARTIE.test(d.partie))) throw new ErreurCoach("Partie inconnue.");
    const ia = d.ia === true;
    const chemin = `${base}${d.partie ? `/matches/${d.partie}` : ""}/report?rewrite=${ia}`;
    const json = await demander(chemin, { delaiMs: ia ? DELAI_IA_MS : DELAI_MS });
    return { texte: texte(json.text, 8000), reecrit: json.rewritten === true, note: texteOuNull(json.note, 300) };
  }

  /** Nouvel objectif sur une statistique ({ compte, statistique }) : la cible est celle que le coach propose. */
  async function creerObjectif(demande) {
    const d = demande && typeof demande === "object" ? demande : {};
    const base = cheminJoueur(d.compte);
    if (typeof d.statistique !== "string" || !FORMAT_STATISTIQUE.test(d.statistique)) throw new ErreurCoach("Statistique inconnue.");
    const json = await demander(`${base}/goals`, { methode: "POST", corps: { metric: d.statistique } });
    return { id: entier(json.id) };
  }

  /** Abandonne un objectif en cours ({ compte, id }). */
  async function abandonnerObjectif(demande) {
    const d = demande && typeof demande === "object" ? demande : {};
    const base = cheminJoueur(d.compte);
    if (!Number.isInteger(d.id) || d.id <= 0) throw new ErreurCoach("Objectif inconnu.");
    if (d.id > 2147483647) throw new ErreurCoach("Objectif inconnu.");
    await demander(`${base}/goals/${d.id}`, { methode: "DELETE" });
    return { abandonne: true };
  }

  return { lire, enregistrer, synchroniser, bilan, rapport, creerObjectif, abandonnerObjectif };
}

module.exports = { HOTE_LOCAL, PORT_PAR_DEFAUT, TAILLE_MAX, ErreurCoach, normaliserReglagesCoach, creerCoach };
