// Types de la page (npm run typecheck, src/jsconfig.json). Aucun effet à l'exécution.
//
// calculs.js est chargé comme un script (ses fonctions sont globales dans la page) mais se termine par un
// module.exports pour les tests : TypeScript le prend donc pour un module. On déclare ici ses noms comme globaux.

declare var tempsDeJeu: typeof import("./calculs.js").tempsDeJeu;
declare var partiesDeSession: typeof import("./calculs.js").partiesDeSession;
declare var xpDePartie: typeof import("./calculs.js").xpDePartie;
declare var bilanSession: typeof import("./calculs.js").bilanSession;
declare var texteDuree: typeof import("./calculs.js").texteDuree;
declare var genreDePartie: typeof import("./calculs.js").genreDePartie;
declare var resumeDernierePartie: typeof import("./calculs.js").resumeDernierePartie;
declare var phraseDernierePartie: typeof import("./calculs.js").phraseDernierePartie;
declare var MESURES_PARTIE: typeof import("./calculs.js").MESURES_PARTIE;
declare var estimerPartiesMaitrise: typeof import("./calculs.js").estimerPartiesMaitrise;
declare var texteNotesRequises: typeof import("./calculs.js").texteNotesRequises;
declare var trierMaitrises: typeof import("./calculs.js").trierMaitrises;
declare var filtrerMaitrises: typeof import("./calculs.js").filtrerMaitrises;
declare var simplifierNom: typeof import("./calculs.js").simplifierNom;
declare var trouverChampion: typeof import("./calculs.js").trouverChampion;
declare var plusProchesDuNiveau: typeof import("./calculs.js").plusProchesDuNiveau;
declare var resumeMaitrise: typeof import("./calculs.js").resumeMaitrise;
declare var calculer: typeof import("./calculs.js").calculer;
declare var calculerModes: typeof import("./calculs.js").calculerModes;
declare var modeLePlusRapide: typeof import("./calculs.js").modeLePlusRapide;
declare var resumeObjectif: typeof import("./calculs.js").resumeObjectif;
declare var joindreListe: typeof import("./calculs.js").joindreListe;
declare var de: typeof import("./calculs.js").de;
declare var NOMS_FILES: typeof import("./calculs.js").NOMS_FILES;
declare var nomFile: typeof import("./calculs.js").nomFile;
declare var kda: typeof import("./calculs.js").kda;
declare var statsParChampion: typeof import("./calculs.js").statsParChampion;
declare var statsParMode: typeof import("./calculs.js").statsParMode;
declare var meilleursChampions: typeof import("./calculs.js").meilleursChampions;
declare var trancheDe: typeof import("./calculs.js").trancheDe;
declare var statsParCreneau: typeof import("./calculs.js").statsParCreneau;
declare var serieEnCours: typeof import("./calculs.js").serieEnCours;
declare var resumeStats: typeof import("./calculs.js").resumeStats;
declare var filtrerParFile: typeof import("./calculs.js").filtrerParFile;
declare var filtrerParPeriode: typeof import("./calculs.js").filtrerParPeriode;
declare var trierChampions: typeof import("./calculs.js").trierChampions;
declare var geometrieBarres: typeof import("./calculs.js").geometrieBarres;
declare var MIN_PARTIES_CRENEAUX: typeof import("./calculs.js").MIN_PARTIES_CRENEAUX;
declare var texteDonneesDu: typeof import("./calculs.js").texteDonneesDu;
declare var texteHistorique: typeof import("./calculs.js").texteHistorique;
declare var xpDuCompte: typeof import("./calculs.js").xpDuCompte;
declare var niveauDepuisXp: typeof import("./calculs.js").niveauDepuisXp;
declare var rythmeRecent: typeof import("./calculs.js").rythmeRecent;
declare var dateEstimee: typeof import("./calculs.js").dateEstimee;
declare var texteRythme: typeof import("./calculs.js").texteRythme;
declare var projectionPrevue: typeof import("./calculs.js").projectionPrevue;
declare var geometrieGraphique: typeof import("./calculs.js").geometrieGraphique;
declare var MODES: typeof import("./calculs.js").MODES;
declare var niveauParDefaut: typeof import("./calculs.js").niveauParDefaut;
declare var parametresCalcul: typeof import("./calculs.js").parametresCalcul;
declare var verifier: typeof import("./calculs.js").verifier;
declare var xpGagnee: typeof import("./calculs.js").xpGagnee;
declare var ATTENTE_PAR_PARTIE_MIN: typeof import("./calculs.js").ATTENTE_PAR_PARTIE_MIN;
declare var xpMoyenneParPartie: typeof import("./calculs.js").xpMoyenneParPartie;
declare var xpPourNiveauSuivant: typeof import("./calculs.js").xpPourNiveauSuivant;
declare var xpTotaleAuNiveau: typeof import("./calculs.js").xpTotaleAuNiveau;
declare var multiplicateurBots: typeof import("./calculs.js").multiplicateurBots;

// Ponts exposés par preload.js (window.appli) et preload-overlay.js (window.overlay) : fonctions qui parlent à main.js.
interface Window {
  appli: Record<string, (...args: any[]) => any>;
  overlay: Record<string, (...args: any[]) => any>;
}

/** Fonction de rappel quelconque. */
type Rappel = (...args: any[]) => any;

// Défini dans calculs.js mais non exporté (utilisé par les onglets de la page seulement).
declare function formatJourMois(date: string | number | Date): string;

// Les sélecteurs de la page visent des éléments HTML (pas SVG) : on évite un cast à chaque querySelectorAll.
interface ParentNode {
  querySelectorAll(selectors: string): NodeListOf<HTMLElement>;
  querySelector(selectors: string): HTMLElement | null;
}

// Événement personnalisé « onglet » (onglets.js) : detail = nom de l'onglet ouvert.
interface DocumentEventMap {
  onglet: CustomEvent<string>;
}
