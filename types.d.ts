// Types partagés pour la vérification de types (npm run typecheck, jsconfig.json). Aucun effet à l'exécution.

/** Fonction de rappel quelconque (journal, surEtat, agir...) : accepte n'importe quels arguments. */
type Rappel = (...args: any[]) => any;
