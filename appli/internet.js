/*
 * Règles communes des appels à Internet
 * -------------------------------------
 * Tourne dans le processus principal (Node). Utilisé par opgg.js, lolalytics.js, arammayhem.js et deadlock-api.js.
 *
 * Tous ces sites suivent les mêmes règles (docs/securite.md, exceptions décidées par le propriétaire) :
 *  - l'appli se présente honnêtement (User-Agent IDENTITE) ;
 *  - une même adresse est lue au plus une fois toutes les 3 heures (cache en mémoire ; 5 minutes pour l'historique
 *    d'un joueur Deadlock, qui change après chaque partie) ;
 *  - on n'attend jamais plus de 20 secondes ;
 *  - une réponse de plus de 16 Mo est refusée (lue morceau par morceau, coupée dès qu'elle dépasse) ;
 *  - site surchargé (429, 503) : message clair, pas de nouvelle tentative en boucle ;
 *  - certificats vérifiés normalement (fetch de Node, aucune option de sécurité désactivée).
 * Ces règles sont écrites UNE seule fois ici, pour qu'aucun site ne les oublie.
 */

const DELAI_MAX_MS = 20000;
const DUREE_CACHE_MS = 3 * 60 * 60 * 1000; // les stats changent peu en quelques heures
const IDENTITE = "LoLCompanion/1.0 (appli de bureau personnelle ; une page par champion toutes les 3 h)";
// Les plus grosses réponses attendues pèsent quelques Mo (détail d'une partie Deadlock : environ 1 Mo). Au-delà, un
// site en panne ou piégé remplirait la mémoire du processus principal.
const TAILLE_MAX_OCTETS = 16 * 1024 * 1024;

/**
 * Cache en mémoire : avecCache(cle, lire) renvoie le résultat de lire(), gardé DUREE_CACHE_MS.
 *  - si deux demandes de la même clé arrivent en même temps, une seule lecture est faite (la promesse est partagée) ;
 *  - un échec n'est pas gardé : la demande suivante réessaie ;
 *  - les entrées périmées sont supprimées, pour que la mémoire ne grossisse pas si l'appli tourne plusieurs jours.
 * maintenant est modifiable pour les tests.
 */
function creerCache({ dureeMs = DUREE_CACHE_MS, maintenant = Date.now } = {}) {
  const cache = new Map(); // cle -> { date, promesse }

  function avecCache(cle, lire) {
    for (const [c, garde] of cache) {
      if (maintenant() - garde.date >= dureeMs) cache.delete(c);
    }
    const garde = cache.get(cle);
    if (garde) return garde.promesse;
    const promesse = Promise.resolve().then(lire);
    cache.set(cle, { date: maintenant(), promesse });
    promesse.catch(() => {
      if (cache.get(cle) && cache.get(cle).promesse === promesse) cache.delete(cle);
    });
    return promesse;
  }

  return { avecCache, taille: () => cache.size };
}

/**
 * Télécharge une adresse et renvoie le texte de la réponse, avec des erreurs claires.
 *  appeler     : fetch (modifiable pour les tests)
 *  options     : options de fetch (method, body, headers...) ; User-Agent et délai sont ajoutés ici
 *  site        : nom affiché dans les messages ("OP.GG"...)
 *  Erreur      : classe d'erreur du site (ErreurOpgg...)
 *  introuvable : message si le site répond 404 (sinon : message « code 404 »)
 *  delaiMs     : délai maximal (20 s par défaut ; plus long pour les rares réponses lentes ou lourdes de deadlock-api.com)
 *  binaire     : true -> renvoie les octets (Buffer : images), sinon le texte
 *  tailleMax   : taille maximale de la réponse en octets (TAILLE_MAX_OCTETS par défaut)
 *
 * @param {{ appeler: Rappel, adresse: string, options?: RequestInit, site: string, Erreur: any, introuvable?: string | null, delaiMs?: number, binaire?: boolean, tailleMax?: number }} demande
 * @returns {Promise<any>} le texte, ou un Buffer si binaire
 */
async function telecharger({ appeler, adresse, options = {}, site, Erreur, introuvable = null, delaiMs = DELAI_MAX_MS, binaire = false, tailleMax = TAILLE_MAX_OCTETS }) {
  let reponse;
  try {
    reponse = await appeler(adresse, {
      ...options,
      headers: { "User-Agent": IDENTITE, ...options.headers },
      signal: AbortSignal.timeout(delaiMs),
    });
  } catch {
    throw new Erreur(`${site} ne répond pas (pas d'Internet ?).`);
  }
  if (reponse.status === 404 && introuvable) throw new Erreur(introuvable);
  // 429 (trop de demandes) et 503 (site surchargé ; deadlock-api.com le dit avec Retry-After) : pas une panne.
  if (reponse.status === 429 || reponse.status === 503) throw new Erreur(`${site} est surchargé pour le moment : réessaie dans quelques minutes.`);
  if (!reponse.ok) throw new Erreur(`${site} a répondu une erreur (code ${reponse.status}).`);
  const octets = await lireCorps(reponse, { site, Erreur, tailleMax });
  // TextDecoder retire la marque d'ordre des octets (BOM) comme reponse.text().
  return binaire ? octets : new TextDecoder().decode(octets);
}

/**
 * Corps de la réponse (Buffer), lu morceau par morceau : refusé dès qu'il dépasse tailleMax, sans attendre la fin.
 * Le délai maximal court aussi pendant cette lecture : un site qui s'arrête au milieu donne le même message clair.
 */
async function lireCorps(reponse, { site, Erreur, tailleMax }) {
  const tropLourde = () => new Erreur(`${site} a envoyé une réponse anormalement lourde : elle est ignorée.`);
  if (Number(reponse.headers.get("content-length")) > tailleMax) {
    if (reponse.body) await reponse.body.cancel().catch(() => {});
    throw tropLourde();
  }
  if (!reponse.body) return Buffer.alloc(0);
  const morceaux = [];
  let taille = 0;
  try {
    for await (const morceau of reponse.body) {
      taille += morceau.byteLength;
      if (taille > tailleMax) break; // quitter la boucle annule le flux : la suite n'est pas téléchargée
      morceaux.push(morceau);
    }
  } catch {
    throw new Erreur(`${site} ne répond pas (pas d'Internet ?).`);
  }
  if (taille > tailleMax) throw tropLourde();
  return Buffer.concat(morceaux);
}

module.exports = { DELAI_MAX_MS, DUREE_CACHE_MS, IDENTITE, TAILLE_MAX_OCTETS, creerCache, telecharger };
