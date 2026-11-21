/*
 * Onglet Coach (21/11/2026)
 * -------------------------
 * Ce que LoL Coach IA (programme à part, lancé sur ce PC avec « lolcoach-api ») dit de tes parties classées :
 *  - ton diagnostic : au plus 3 priorités, chacune avec ton chiffre, celui des joueurs comparables, un conseil et un
 *    exercice ;
 *  - le rapport d'une partie : les moments qui ont coûté le plus cher, minute par minute ;
 *  - tes objectifs : un chiffre à atteindre sur tes prochaines parties, et où tu en es.
 * La page ne parle jamais au coach elle-même : tout passe par main.js (coach.js), qui garde le jeton d'accès.
 * Rien n'est demandé tant que l'onglet n'est pas ouvert, et tes parties ne sont téléchargées que quand tu cliques
 * sur « Synchroniser mes parties ».
 */

const RELECTURE_COACH_MS = 60 * 1000; // en revenant sur l'onglet moins d'une minute après : pas de nouvelle demande
let coachLuLe = 0; // heure de la dernière lecture réussie (0 : à relire)
let coachCompteAffiche = null; // Riot ID du compte dont le bilan est affiché (ou en cours de lecture)
let coachIaDisponible = false;

/** Une priorité ou un point fort : titre, chiffres en pastilles, puis (priorités) le conseil et l'exercice. */
function carteConstatCoach(constat, rang = null) {
  const carte = element("section", "coach-constat");
  const titre = rang === null ? constat.nom : `${rang}. ${constat.theme} · ${constat.nom}`;
  carte.append(element("h3", null, titre));
  const puces = element("div", "puces");
  puces.append(puce(`toi : ${constat.valeur}`, rang === null ? "puce-bon" : "puce-alerte"), puce(`joueurs comparables : ${constat.repere}`));
  if (Number.isFinite(constat.rang)) puces.append(puce(`mieux que ${Math.round(constat.rang)} % d'entre eux`));
  carte.append(puces);
  if (rang !== null) {
    carte.append(element("p", "texte-phrase", `En partie : ${constat.conseil}`), element("p", "texte-phrase", `Pour t'entraîner : ${constat.exercice}`));
  }
  return carte;
}

/** Dessine le diagnostic (ou la raison pour laquelle il n'y en a pas encore). */
function dessinerDiagnosticCoach(bilan) {
  const conteneur = $("coachDiagnostic");
  if (!bilan.diagnostic) {
    conteneur.replaceChildren(element("p", "texte-vide", bilan.messageDiagnostic || "Pas encore de diagnostic."));
    return;
  }
  const d = bilan.diagnostic;
  const resume = element("p", "texte-phrase", d.texte.split("\n").slice(0, 2).join(" "));
  const blocs = [resume];
  if (d.priorites.length > 0) {
    blocs.push(element("h3", "coach-titre", d.priorites.length === 1 ? "Ta priorité" : `Tes ${d.priorites.length} priorités`));
    blocs.push(...d.priorites.map((constat, i) => carteConstatCoach(constat, i + 1)));
  } else {
    blocs.push(element("p", "texte-phrase", "Aucun point faible net : tu es au niveau des joueurs comparables."));
  }
  if (d.pointsForts.length > 0) {
    blocs.push(element("h3", "coach-titre", "Tes points forts"), ...d.pointsForts.map((constat) => carteConstatCoach(constat)));
  }
  conteneur.replaceChildren(...blocs);
}

/** Remplit la liste des parties (la plus récente d'abord, choisie d'office). */
function remplirPartiesCoach(parties) {
  const options = parties.map((p) => {
    const quand = Number.isFinite(p.date) ? formatDateHeure(p.date) : "";
    const option = element("option", null, `${quand} · ${p.champion} · ${p.victoire ? "Victoire" : "Défaite"} · ${p.kda}`);
    option.value = p.id;
    return option;
  });
  $("coachPartie").replaceChildren(...options);
  for (const champ of $("formCoachRapport").elements) champ.disabled = parties.length === 0;
  $("coachIa").disabled = parties.length === 0 || !coachIaDisponible;
  if (!coachIaDisponible) $("coachIa").checked = false;
}

/** Un bouton d'objectif (« Me fixer cet objectif », « Abandonner ») : il lance l'action, puis l'onglet se relit. */
function boutonObjectifCoach(texte, action) {
  const bouton = element("button", "bouton-secondaire", texte);
  bouton.type = "button";
  bouton.addEventListener("click", async () => {
    bouton.disabled = true;
    const r = await action();
    if (!r.ok) {
      afficherEtat("etatCoachObjectifs", r.erreur, "erreur");
      bouton.disabled = false;
      return;
    }
    afficherEtat("etatCoachObjectifs", "");
    chargerCoach({ forcer: true });
  });
  return bouton;
}

/** Texte d'avancement d'un objectif. */
function avancementObjectifCoach(o) {
  if (o.statut === "atteint") return puce(`atteint : ${o.actuel}`, "puce-bon");
  if (o.statut === "manque") return puce(`manqué : ${o.actuel}`, "puce-mauvais");
  if (!o.actuel) return puce("aucune partie jouée depuis");
  return puce(`après ${pluriel(o.jouees, "partie", "parties")} : ${o.actuel}`, o.tenu ? "puce-bon" : "puce-alerte");
}

/** Dessine les objectifs en cours et ceux que le coach propose. */
function dessinerObjectifsCoach(bilan) {
  const enCours = bilan.objectifs.map((o) => {
    const ligne = element("div", "coach-objectif");
    const description = element("div");
    description.append(element("strong", null, o.nom));
    const puces = element("div", "puces");
    puces.append(puce(`objectif : ${o.cible}`, "puce-or"), puce(`départ : ${o.depart}`), puce(`sur ${pluriel(o.surParties, "partie", "parties")}`), avancementObjectifCoach(o));
    description.append(puces);
    ligne.append(description);
    if (o.statut === "actif") ligne.append(boutonObjectifCoach("Abandonner", () => window.appli.abandonnerObjectifCoach({ compte: identite, id: o.id })));
    return ligne;
  });
  $("coachObjectifs").replaceChildren(...(enCours.length > 0 ? enCours : [element("p", "texte-vide", "Aucun objectif en cours.")]));

  const propositions = bilan.propositions.map((p) => {
    const ligne = element("div", "coach-objectif");
    ligne.append(
      element("span", null, `${p.nom} : passer de ${p.depart} à ${p.cible} sur ${pluriel(p.surParties, "partie", "parties")}.`),
      boutonObjectifCoach("Me fixer cet objectif", () => window.appli.creerObjectifCoach({ compte: identite, statistique: p.statistique })),
    );
    return ligne;
  });
  $("coachPropositions").replaceChildren(...(propositions.length > 0 ? [element("h3", "coach-titre", "Le coach te propose"), ...propositions] : []));
}

/** Vide les cartes (coach arrêté, compte pas encore synchronisé...). */
function viderCoach() {
  $("coachDiagnostic").replaceChildren();
  $("coachObjectifs").replaceChildren();
  $("coachPropositions").replaceChildren();
  $("coachRapport").textContent = "";
  remplirPartiesCoach([]);
}

/** Riot ID du compte affiché par l'appli ("Nom#TAG"), ou null tant qu'aucun compte n'est connu. */
const compteCoach = () => (identite ? `${identite.nom}#${identite.tag}` : null);

/**
 * Lit le bilan auprès du coach et redessine l'onglet. forcer : même si on vient de le lire.
 * Tout est lié au compte affiché : un autre compte efface l'onglet et relance la lecture, et une réponse arrivée
 * après un changement de compte est ignorée (jamais le diagnostic d'un compte sous le nom d'un autre).
 */
async function chargerCoach({ forcer = false } = {}) {
  const demande = compteCoach();
  if (!forcer && demande === coachCompteAffiche && Date.now() - coachLuLe < RELECTURE_COACH_MS) return;
  if (demande !== coachCompteAffiche) viderCoach();
  coachCompteAffiche = demande;
  if (!demande) {
    coachLuLe = 0;
    afficherEtat("etatCoach", "Ouvre le client League et connecte-toi : l'appli doit connaître ton compte.", "info");
    return;
  }
  coachLuLe = Date.now();
  afficherEtat("etatCoach", "Chargement…", "info");
  const r = await window.appli.lireBilanCoach(identite);
  if (demande !== compteCoach()) return; // un autre compte a été affiché entre-temps : sa propre lecture est en route
  if (!r.ok) {
    coachLuLe = 0;
    viderCoach();
    afficherEtat("etatCoach", r.erreur, "erreur");
    return;
  }
  coachIaDisponible = Boolean(r.etat.ia);
  $("coachSynchroniser").disabled = !r.etat.synchro;
  if (!r.synchronise) {
    viderCoach();
    const suite = r.etat.synchro ? "Clique sur « Synchroniser mes parties » pour que le coach les analyse." : "Le coach n'a pas de clé Riot : il ne peut pas télécharger tes parties.";
    afficherEtat("etatCoach", suite, "info");
    return;
  }
  afficherEtat("etatCoach", r.etat.modeles ? "" : "Le coach n'est pas encore entraîné : lance « lolcoach-entrainer ».", "info");
  dessinerDiagnosticCoach(r);
  dessinerObjectifsCoach(r);
  remplirPartiesCoach(r.parties);
}

/** Bouton « Synchroniser mes parties » : le coach télécharge tes dernières parties classées, puis l'onglet se relit. */
async function lancerSynchroCoach() {
  if (!identite) return;
  const bouton = $("coachSynchroniser");
  bouton.disabled = true;
  afficherEtat("etatCoach", "Le coach télécharge tes parties… (une à deux minutes la première fois)", "info");
  try {
    const r = await window.appli.synchroniserCoach(identite);
    if (!r.ok) {
      afficherEtat("etatCoach", r.erreur, "erreur");
      return;
    }
    await chargerCoach({ forcer: true });
    afficherEtat("etatCoach", `${pluriel(r.nouvelles, "nouvelle partie analysée", "nouvelles parties analysées")} ✓`, "ok");
  } finally {
    bouton.disabled = false;
  }
}

/** Formulaire « Voir le rapport » : le rapport de la partie choisie, tel que le coach l'a écrit. */
async function voirRapportCoach() {
  const partie = $("coachPartie").value;
  if (!partie || !identite) return;
  const demande = compteCoach();
  const bouton = $("formCoachRapport").querySelector("button");
  bouton.disabled = true;
  afficherEtat("etatCoachRapport", "Chargement…", "info");
  try {
    const r = await window.appli.lireRapportCoach({ compte: identite, partie, ia: $("coachIa").checked });
    if (demande !== compteCoach()) return; // rapport d'un compte qui n'est plus affiché
    if (!r.ok) {
      afficherEtat("etatCoachRapport", r.erreur, "erreur");
      return;
    }
    $("coachRapport").textContent = r.texte;
    afficherEtat("etatCoachRapport", r.note ? `Texte de base affiché : ${r.note}.` : "", "info");
  } finally {
    bouton.disabled = false;
  }
}

/** Montre les réglages de la liaison. Le jeton n'est jamais relu : seul « enregistré ou non » est connu de la page. */
function afficherReglagesCoach(reglages) {
  $("coachPort").value = reglages.port;
  $("coachJeton").value = "";
  $("coachJeton").placeholder = reglages.jetonEnregistre ? "Jeton enregistré (colle-en un autre pour le changer)" : "Jeton d'accès du coach";
}

async function enregistrerReglagesCoach() {
  const r = await window.appli.enregistrerCoach({ port: Number($("coachPort").value), jeton: $("coachJeton").value });
  if (!r.ok) {
    afficherEtat("etatCoachReglages", r.erreur, "erreur");
    return;
  }
  afficherReglagesCoach(r.reglages);
  const message = r.reglages.jetonProtege ? "Réglages enregistrés ✓" : "Port enregistré ✓ Ce système ne sait pas protéger le jeton : il est gardé jusqu'à la fermeture de l'appli.";
  afficherEtat("etatCoachReglages", message, "ok");
  chargerCoach({ forcer: true });
}

function brancherCoach() {
  document.addEventListener("onglet", (evenement) => {
    if (evenement.detail === "coach") chargerCoach();
  });
  // Compte lu après l'ouverture de l'onglet (Coach rouvert au lancement), ou autre compte connecté : l'onglet suit.
  surRendu(() => {
    if (compteCoach() !== coachCompteAffiche && !$("panneau-coach").hidden) chargerCoach();
  });
  window.appli.lireCoach().then(afficherReglagesCoach);
  $("coachSynchroniser").addEventListener("click", lancerSynchroCoach);
  $("formCoachRapport").addEventListener("submit", (evenement) => {
    evenement.preventDefault();
    voirRapportCoach();
  });
  $("formCoach").addEventListener("submit", (evenement) => {
    evenement.preventDefault();
    enregistrerReglagesCoach();
  });
}
