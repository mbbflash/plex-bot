import type { PlexServerStatusResult } from '../../domain/plex-server-status';
import { contactButtons } from '../contact';
import { askButton, type AskDependencies, type Asker } from './card';
import { bold } from './rich';
import { change, homeRow } from './screen';
import { askTitle } from './screens';
import * as text from './texts';

const plexLines: Record<PlexServerStatusResult, string> = {
  up: 'Plex è acceso e risponde. Chiudi l’app e riaprila.\n\nSe non basta, scrivi a Matteo.',
  unreachable:
    'In questo momento Plex non risponde, non dipende da te. Riprova tra un po’.\n\nSe continua, scrivi a Matteo.',
  unknown: 'Ora non riesco a controllare Plex. Riprova tra un po’ o scrivi a Matteo.',
};

/** Tutto ciò che non è cercare un titolo sta qui, per chi lo cerca. */
export const showHelp = async (
  deps: AskDependencies,
  asker: Asker,
  topic?: string
): Promise<void> => {
  if (topic === 'title') {
    await askTitle(deps, asker, 'problem');
  } else if (topic === 'plex') {
    await change(deps, asker, {
      pieces: [plexLines[await deps.plexStatus.check()]],
      keyboard: [contactButtons(), homeRow()].filter((row) => row.length),
    });
  } else if (topic === 'broken') {
    await change(deps, asker, {
      pieces: [bold('Che cosa succede?')],
      keyboard: [
        [askButton('Plex non si apre', 'help', undefined, 'plex')],
        [askButton('Un titolo ha un problema', 'help', undefined, 'title')],
        homeRow(),
      ],
    });
  } else {
    await change(deps, asker, {
      pieces: [bold('Di che cosa hai bisogno?')],
      keyboard: [
        [askButton(text.MY_REQUESTS, 'requests')],
        [askButton('Qualcosa non funziona', 'help', undefined, 'broken')],
        homeRow(),
      ],
    });
  }
};
