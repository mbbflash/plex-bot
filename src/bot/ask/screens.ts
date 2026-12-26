import type { InlineKeyboardButton } from 'grammy/types';
import { formatItalianImdbUrl } from '../../domain/imdb-identity';
import { contactButtons } from '../contact';
import {
  askButton,
  kindButtons,
  kindLine,
  type AskDependencies,
  type Asker,
  type KnownTitle,
} from './card';
import { bold, type Piece } from './rich';
import { homeRow, prompt, say, type Screen } from './screen';
import * as text from './texts';

export const homeScreen = (greeting?: string): Screen => ({
  pieces: [...(greeting ? [greeting, '\n\n'] : []), bold(text.whatNow)],
  keyboard: [kindButtons(), [askButton('Richieste e aiuto', 'help')]],
});

interface Ending {
  /** Titolo di cui ripetere in piccolo l'anteprima, che è in italiano anche quando il testo no. */
  imdb?: string;
  closing?: string;
  extra?: InlineKeyboardButton[][];
}

/** Ogni percorso finisce così: che cosa è successo, che non serve altro e un solo modo di uscire. */
export const ending = (
  headline: string,
  body: Piece[],
  { imdb, closing = text.FINISHED, extra = [] }: Ending = {}
): Screen => ({
  pieces: [bold(headline), '\n\n', ...body, `\n\n${closing}`],
  keyboard: [...extra, homeRow()],
  imdb,
  small: true,
});

/** Una sola domanda su un titolo. Le prime due righe restano titolo e tipo: i pulsanti li rileggono. */
export const titleQuestion = (
  known: KnownTitle,
  context: string,
  question: string,
  keyboard: InlineKeyboardButton[][]
): Screen => ({
  pieces: [
    bold(known.title),
    `\n${kindLine(known)}\n\n${context ? `${context}\n\n` : ''}`,
    bold(question),
  ],
  keyboard,
});

/** Un titolo alla volta: prima si riconosce, e solo dopo il sì il bot guarda se c'è. */
export const proposal = (known: KnownTitle, wanted: text.Wanted): Screen => {
  const { ref } = known;
  const film = ref.type === 'movie';
  const url = formatItalianImdbUrl(ref.imdb);
  const problem = wanted === 'problem';
  return {
    pieces: [
      { text: known.title, bold: true, url },
      `\n${kindLine(known)}\n`,
      { text: 'ℹ️ Leggi la trama su IMDb', url },
      '\n\n',
      bold(film ? 'È questo?' : 'È questa?'),
      ...(problem ? [] : [`\nSe su Plex non c’è, l${film ? 'o' : 'a'} chiedo io a Matteo.`]),
    ],
    keyboard: [
      [
        askButton(film ? 'Sì, è questo' : 'Sì, è questa', problem ? 'problem' : 'yes', ref),
        askButton(film ? 'No, un altro' : 'No, un’altra', 'other', ref, text.wantedCodes[wanted]),
      ],
    ],
    imdb: ref.imdb,
    rereads: true,
    yesNo: true,
  };
};

export const askTitle = (
  deps: AskDependencies,
  asker: Asker,
  wanted: text.Wanted,
  { question = 'title', before }: { question?: text.Question; before?: string } = {}
): Promise<void> =>
  prompt(
    deps,
    asker,
    `${before ? `${before}\n\n` : ''}${text.questions[question][wanted]}`,
    'Scrivi il titolo'
  );

export const showHome = (deps: AskDependencies, asker: Asker, greeting?: string): Promise<void> =>
  say(deps, asker, homeScreen(greeting));

/** Due tentativi a vuoto bastano: da qui aiuta una persona. */
export const stuck = (): Screen => ({
  pieces: ['Non trovo nemmeno questo.\n\n', bold('Scrivilo a Matteo, ci pensa lui.')],
  keyboard: [contactButtons(), homeRow()].filter((row) => row.length),
});
