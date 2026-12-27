// Come i contatti: un solo valore per tutto il processo, impostato all'avvio.
let name = 'Plex';

export const setServerName = (value = ''): void => {
  name = value.trim() || 'Plex';
};

/** Il nome del server per chi usa il bot; senza configurazione è "Plex". */
export const serverName = (): string => name;
