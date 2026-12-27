/** Il messaggio è già scritto per chi usa il bot: non è un guasto e l'update non va ripetuto. */
export class UserLimitError extends Error {
  override name = 'UserLimitError';
}

// Molto sopra l'uso normale: servono solo a impedire che una persona riempia archivio e canale.
export const MAX_OPEN_REQUESTS = 40;
export const MAX_DAILY_REQUESTS = 40;
export const MAX_FOLLOWS = 60;
export const MAX_OPEN_ISSUES = 15;
