/*
 * Mode Deadlock : le service du processus principal (27/10/2026)
 * ----------------------------------------------------------------
 * Tourne dans le processus principal (Node). Relie les morceaux, chacun testé à part :
 *   deadlock-jeu.js     sur ce PC : jeu lancé ?, compte Steam, parties du cache de Steam (aucun Internet) ;
 *   deadlock-donnees.js deadlock.json : tes sessions de jeu, les parties déjà envoyées ;
 *   deadlock-api.js     deadlock-api.com : ton historique, les stats des héros et des objets ;
 *   deadlock-stats.js   les calculs (fonctions pures).
 * main.js ne fait que le brancher (messages de la page, prévenir la page quand le jeu démarre ou s'arrête).
 * Testé sans Deadlock ni Internet (test/deadlock.test.js) : tout ce qui touche au PC ou au réseau est donné en paramètre.
 *
 * Ce que le mode Deadlock ne fait jamais (docs/securite.md) : lire la mémoire du jeu, s'afficher par-dessus, modifier
 * un fichier du jeu, envoyer autre chose que ton numéro de compte (pour lire TON historique) et, depuis la 1.5.1, les
 * numéros et clés des parties trouvées dans le cache de Steam.
 */
const J = require("./deadlock-jeu.js");
const S = require("./deadlock-stats.js");
const { JOURS_TIER_LISTE, JOURS_BUILD, JOURS_AVANT_PATCH } = require("./deadlock-api.js");

/**
 * Réglages du mode Deadlock (config.json, clé « deadlock »), toujours valides :
 *  - rang : niveau minimal des parties pour les stats des héros et le build (0 à 11 ; null = tous les niveaux) ;
 *  - ecran : repérer les héros de la partie sur l'écran (deadlock-ecran.js ; oui par défaut, accord du propriétaire du
 *    31/10/2026 ; case de l'onglet En partie).
 * L'envoi des parties du cache de Steam n'a plus de case : il est fait d'office (décision du propriétaire, 27/10/2026,
 * version 1.5.1). L'ancien réglage « envoyerParties » est simplement ignoré.
 */
function normaliserReglagesDeadlock(brut) {
  const r = brut && typeof brut === "object" ? brut : {};
  return {
    rang: Number.isInteger(r.rang) && r.rang >= 1 && r.rang <= 11 ? r.rang : null,
    ecran: r.ecran !== false,
  };
}

const MESSAGE_AUCUNE_PARTIE =
  "Aucune partie connue pour l'instant. Ouvre tes parties dans l'historique du jeu : l'appli les envoie quand tu fermes Deadlock.";

/**
 * lecteur : creerLecteurDeadlock (deadlock-api.js) ; donnees : creerDonneesDeadlock (deadlock-donnees.js) ;
 * reglages() / enregistrerReglages(r) : config.json ; jeu : fonctions de deadlock-jeu.js (modifiables pour les tests) ;
 * surEtat(etat) : appelé quand l'état change (jeu lancé ou fermé, parties envoyées) ; journal(...) : journal.txt.
 */
function creerDeadlock({
  lecteur, donnees, reglages, enregistrerReglages, jeu = J, ecran = null, maintenant = Date.now, intervalleMs = 5000, intervalleDirectMs = 30 * 1000,
  journal = /** @type {Rappel} */ (() => {}), surEtat = /** @type {Rappel} */ (() => {}),
}) {
  let compte; // compte Steam de ce PC (undefined : pas encore lu ; null : aucun)
  let suivi = null;
  let minuterieDirect = null;
  let partieDirect = null; // ta partie en cours trouvée sur deadlock-api.com (partieEnCours de deadlock-stats.js), ou null
  let erreurDirectDite = false; // une panne du site n'est écrite qu'une fois dans le journal
  let rechercheEnCours = null;
  let prochainEcran = 0; // heure de la prochaine analyse de l'écran (elle prend une dizaine de secondes)
  let dernierEnvoi = null; // { date, envoyees, erreur } du dernier envoi des parties du cache
  let envoiEnCours = null;

  const reglagesPropres = () => normaliserReglagesDeadlock(reglages());

  async function compteDuPc({ relire = false } = {}) {
    if (relire || compte === undefined) {
      try {
        compte = await jeu.compteSteam();
      } catch (erreur) {
        journal("Deadlock : compte Steam illisible", erreur.message);
        compte = null;
      }
    }
    return compte;
  }

  /** État pour la page : { lance, compte, temps, reglages, dernierEnvoi, partie (ta partie en direct ou null) }. */
  async function etat() {
    const s = suivi ? suivi.etat() : { lance: false, debut: null };
    const c = await compteDuPc();
    return {
      lance: s.lance,
      compte: c ? { accountId: c.accountId, pseudo: c.pseudo || null } : null,
      temps: S.tempsDeJeu(donnees.sessions(), s.debut, maintenant()),
      reglages: reglagesPropres(),
      dernierEnvoi,
      partie: partieDirect,
    };
  }

  const publier = async () => surEtat(await etat());

  /** Accueil Deadlock : { compte, resume, message } (resume : resumeParties de deadlock-stats.js). */
  async function accueil() {
    const c = await compteDuPc();
    if (!c) return { compte: null, resume: null, message: "Aucun compte Steam trouvé sur ce PC : lance Steam et connecte-toi une fois." };
    const [heros, parties] = await Promise.all([lecteur.heros(), lecteur.historique(c.accountId)]);
    const resume = S.resumeParties(parties, heros);
    return { compte: { accountId: c.accountId, pseudo: c.pseudo || null }, resume, message: resume.nombre === 0 ? MESSAGE_AUCUNE_PARTIE : null };
  }

  /** Héros : { tierListe, mesHeros, rangs, rang, periodeJours }. Tes stats manquantes ne bloquent pas la tier list. */
  async function heros() {
    const { rang } = reglagesPropres();
    const c = await compteDuPc();
    const [liste, stats, rangs, mes] = await Promise.all([
      lecteur.heros(),
      lecteur.statsHeros({ rang }),
      lecteur.rangs(),
      c ? lecteur.mesStatsHeros(c.accountId).catch(() => null) : Promise.resolve(null),
    ]);
    return { tierListe: S.tierListe(stats, liste), mesHeros: mes ? S.mesStatsParHeros(mes, liste) : [], rangs, rang, periodeJours: JOURS_TIER_LISTE };
  }

  /** Liste des héros jouables pour le choix de l'onglet Build : [{ id, nom }] par ordre alphabétique. */
  async function listeHeros() {
    return [...(await lecteur.heros()).values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  }

  /** Build d'un héros : { heros, build, contres, periodeJours, rang }. */
  async function build(heroId) {
    const id = Number(heroId);
    const { rang } = reglagesPropres();
    const [liste, objets, items, herosStats, duels] = await Promise.all([
      lecteur.heros(),
      lecteur.objets(),
      lecteur.statsObjets(id, { rang }),
      lecteur.statsHerosBuild({ rang }),
      lecteur.duels({ rang }),
    ]);
    const fiche = liste.get(id) || { id, nom: `Héros n° ${id}` };
    const total = S.tierListe(herosStats, liste, { partiesMin: 1 }).find((h) => h.heroId === id);
    return {
      heros: fiche,
      build: S.buildDuHeros(items, objets, { partiesHeros: total ? total.parties : null }),
      contres: S.contresDuHeros(duels, id, liste),
      periodeJours: JOURS_BUILD,
      rang,
    };
  }

  /**
   * Gagnants et perdants de la dernière grosse mise à jour (31/10/2026, idée reprise de Statlocker) :
   * { date (ms) ou null, joursAvant, rang, heros: { montent, baissent }, objets: { montent, baissent } }.
   * Comparé : les 2 semaines avant la mise à jour et la période depuis, au niveau choisi dans l'onglet Héros.
   */
  async function patch() {
    const { rang } = reglagesPropres();
    const date = await lecteur.dernierGrosPatch();
    const vide = { montent: [], baissent: [] };
    if (date === null) return { date: null, joursAvant: JOURS_AVANT_PATCH, rang, heros: vide, objets: vide };
    const [liste, objets, stats] = await Promise.all([lecteur.heros(), lecteur.objets(), lecteur.statsAutourDuPatch(date, { rang })]);
    return {
      date,
      joursAvant: JOURS_AVANT_PATCH,
      rang,
      heros: S.evolution(stats.heros.avant, stats.heros.apres, "hero_id", liste, { partiesMin: S.PARTIES_MIN_EVOLUTION_HEROS }),
      objets: S.evolution(stats.objets.avant, stats.objets.apres, "item_id", objets, { partiesMin: S.PARTIES_MIN_EVOLUTION_OBJET }),
    };
  }

  /** Détail d'une de tes parties (detailPartie de deadlock-stats.js) : les 12 joueurs, ton équipe d'abord. */
  async function partie(matchId) {
    const [c, liste, objets, extrait] = await Promise.all([compteDuPc(), lecteur.nomsHeros(), lecteur.objets(), lecteur.partie(matchId)]);
    return S.detailPartie(extrait, liste, objets, c ? c.accountId : null);
  }

  /**
   * Cherche ta partie en cours (toutes les 30 s pendant que Deadlock tourne). La page est prévenue quand une partie est
   * trouvée, change ou se termine. Le site ne voit que les parties de l'onglet « Regarder » du jeu : ne rien trouver
   * est normal, la page propose alors de choisir les héros adverses.
   */
  function chercherPartie() {
    if (!rechercheEnCours) rechercheEnCours = rechercher().finally(() => (rechercheEnCours = null));
    return rechercheEnCours;
  }

  /**
   * Partie repérée sur l'écran (deadlock-ecran.js), si le site ne la voit pas. L'analyse coûte une dizaine de secondes de
   * calcul (découpé, l'appli reste fluide) : toutes les 30 s tant que l'équipe adverse n'est pas complète, puis toutes
   * les 3 min seulement (pour voir la partie suivante). Rien de trouvé (menu, tableau des scores ouvert...) : on garde
   * ce qu'on avait, jusqu'à la fermeture du jeu. Même partie (2 ennemis en commun au moins) : les héros trouvés
   * s'ajoutent d'une analyse à l'autre (un héros mort, en gris, n'est reconnu qu'à la capture suivante) ; sinon,
   * c'est une nouvelle partie et on repart de zéro.
   */
  async function partieSurEcran() {
    const precedente = partieDirect && partieDirect.source === "ecran" ? partieDirect : null;
    if (!ecran || !reglagesPropres().ecran || maintenant() < prochainEcran) return precedente;
    let vue = null;
    try {
      vue = await ecran.analyser();
    } catch (erreur) {
      journal("Deadlock : écran illisible", erreur.message);
    }
    if (!vue) {
      prochainEcran = 0;
      return precedente;
    }
    const memePartie = precedente && vue.ennemis.filter((id) => precedente.ennemis.includes(id)).length >= 2;
    const cumul = (avant, nouveaux) => [...avant, ...nouveaux.filter((id) => !avant.includes(id))].slice(0, 6);
    const ennemis = memePartie ? cumul(precedente.ennemis, vue.ennemis) : vue.ennemis;
    const allies = (memePartie ? cumul(precedente.allies, vue.allies) : vue.allies).filter((id) => !ennemis.includes(id));
    prochainEcran = ennemis.length >= 6 ? maintenant() + 3 * 60 * 1000 : 0;
    return { source: "ecran", matchId: null, debut: null, heroId: null, allies, ennemis };
  }

  async function rechercher() {
    const lance = suivi ? suivi.etat().lance : false;
    const c = lance ? await compteDuPc() : null;
    let trouvee = null;
    if (c) {
      try {
        trouvee = await lecteur.partieEnCours(c.accountId);
        if (trouvee) trouvee = { source: "site", ...trouvee };
        erreurDirectDite = false;
      } catch (erreur) {
        if (!erreurDirectDite) journal("Deadlock : partie en direct illisible", erreur.message);
        erreurDirectDite = true;
        trouvee = partieDirect && partieDirect.source === "site" ? partieDirect : null; // panne passagère : on garde ce qu'on savait
      }
    }
    if (lance && !trouvee) trouvee = await partieSurEcran();
    // Le jeu s'est fermé pendant la recherche (réponse du site, analyse de l'écran) : surFermeture a déjà tout remis
    // à zéro, ce résultat est périmé. Sans cette garde, une « partie en cours » resterait affichée jeu fermé.
    if (lance && !(suivi && suivi.etat().lance)) return partieDirect;
    const avant = partieDirect ? JSON.stringify(partieDirect) : null;
    partieDirect = trouvee;
    if ((trouvee ? JSON.stringify(trouvee) : null) !== avant) {
      if (trouvee) journal(`Deadlock : partie en direct trouvée (${trouvee.source === "ecran" ? "écran" : "site"})`, trouvee.matchId || trouvee.ennemis.join(","));
      await publier();
    }
    return partieDirect;
  }

  /**
   * Objets conseillés contre une équipe (onglet « En partie ») : { heros (ton héros), menaces, conseils, manque, rang }.
   * heroId : ton héros ; ennemis : numéros des héros adverses (détectés, ou choisis dans la page).
   */
  async function conseils(heroId, ennemis) {
    const { rang } = reglagesPropres();
    const [liste, objets, profils, familles, items, herosStats] = await Promise.all([
      lecteur.nomsHeros(),
      lecteur.objets(),
      lecteur.profils(),
      lecteur.familles(),
      lecteur.statsObjets(heroId, { rang }),
      lecteur.statsHerosBuild({ rang }),
    ]);
    const total = S.tierListe(herosStats, liste, { partiesMin: 1 }).find((h) => h.heroId === heroId);
    return {
      heros: liste.get(heroId) || { id: heroId, nom: `Héros n° ${heroId}` },
      rang,
      ...S.conseilsContreEquipe({ ennemis, profils, familles, objets, heros: liste, statsObjets: items, partiesHeros: total ? total.parties : null }),
    };
  }

  /**
   * Envoie à deadlock-api.com les parties du cache de Steam pas encore envoyées (d'office depuis le 27/10/2026 : au
   * lancement de l'appli et à chaque fermeture de Deadlock). Un seul envoi à la fois ; le résultat est gardé dans
   * dernierEnvoi et écrit dans le journal.
   */
  function envoyerNouvellesParties() {
    if (envoiEnCours) return envoiEnCours;
    envoiEnCours = (async () => {
      try {
        const trouvees = await jeu.partiesDuCache(jeu.dossierCacheSteam(await jeu.dossierSteam()));
        const deja = donnees.partiesEnvoyees();
        const nouvelles = trouvees.filter((c) => !deja.has(c.match_id));
        if (nouvelles.length > 0) {
          await lecteur.envoyerParties(nouvelles);
          donnees.noterEnvoyees(nouvelles.map((c) => c.match_id));
        }
        dernierEnvoi = { date: maintenant(), envoyees: nouvelles.length, erreur: null };
      } catch (erreur) {
        dernierEnvoi = { date: maintenant(), envoyees: 0, erreur: erreur.message };
      }
      journal("Deadlock : parties du cache de Steam", dernierEnvoi);
      return dernierEnvoi;
    })().finally(() => {
      envoiEnCours = null;
    });
    return envoiEnCours;
  }

  /** Enregistre les réglages (niveau des stats). */
  function enregistrer(brut) {
    const propres = normaliserReglagesDeadlock(brut);
    enregistrerReglages(propres);
    return propres;
  }

  /** Surveille le lancement et la fermeture du jeu (toutes les 5 s). */
  function demarrer() {
    if (suivi) return;
    suivi = J.creerSuiviDeadlock({
      estLance: () => jeu.deadlockLance(),
      intervalleMs,
      maintenant,
      surLancement: async () => {
        journal("Deadlock lancé");
        await compteDuPc({ relire: true }); // un autre compte Steam a pu se connecter
        await publier();
        await chercherPartie();
      },
      surFermeture: async (session) => {
        journal("Deadlock fermé", `${Math.round((session.fin - session.debut) / 60000)} min`);
        donnees.ajouterSession(session);
        partieDirect = null; // jeu fermé : plus de partie en cours
        prochainEcran = 0;
        await publier();
        if (await envoyerNouvellesParties()) await publier();
      },
      aErreur: (erreur) => journal("Deadlock : erreur de la surveillance", erreur.message),
    });
    suivi.demarrer();
    minuterieDirect = setInterval(() => chercherPartie().catch(() => {}), intervalleDirectMs);
    if (minuterieDirect.unref) minuterieDirect.unref(); // ne garde pas Node ouvert à elle seule (tests)
    // Parties déjà dans le cache de Steam (jouées avant l'ouverture de l'appli) : envoyées tout de suite.
    envoyerNouvellesParties()
      .then((envoi) => (envoi && envoi.envoyees > 0 ? publier() : null))
      .catch(() => {}); // y compris un échec de publier() : rien ne doit remonter en rejet non attrapé
  }

  function arreter() {
    if (suivi) suivi.arreter();
    suivi = null; // sinon demarrer() croyait le suivi encore en marche et ne relançait rien
    if (minuterieDirect) clearInterval(minuterieDirect);
    minuterieDirect = null;
  }

  /** Pour les tests : une vérification tout de suite (sinon toutes les intervalleMs). */
  const verifier = () => (suivi ? suivi.verifier() : Promise.resolve());

  return { demarrer, arreter, verifier, chercherPartie, etat, accueil, heros, listeHeros, build, patch, partie, conseils, enregistrer, envoyerNouvellesParties };
}

module.exports = { MESSAGE_AUCUNE_PARTIE, normaliserReglagesDeadlock, creerDeadlock };
