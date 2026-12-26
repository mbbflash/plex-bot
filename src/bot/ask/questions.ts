import type { ContentType } from '../../domain/content-type';
import {
  askButton,
  kindButtons,
  messageOf,
  showCard,
  type AskDependencies,
  type Asker,
} from './card';
import { mainKeyboard } from './help';
import * as text from './texts';

/** Per una scheda nuova che risponde ancora al titolo scritto, così i suoi pulsanti lo ritrovano. */
export const asReply = ({ user, chat, query, source }: Asker): Asker => ({
  user,
  chat,
  source: source ?? messageOf(query)?.reply_to_message?.message_id,
});

const other = { movie: 'series', series: 'movie' } as const;

/**
 * Fa una domanda a cui Telegram aggancia la risposta: da lì si sa se cercare un film o una serie.
 * Finché si risponde, certi telefoni nascondono i bottoni fissi e la domanda non può averne di suoi:
 * il messaggio appena sopra dà il modo di cambiare tipo o ricominciare.
 */
export const ask = async (
  deps: AskDependencies,
  asker: Asker,
  question: keyof typeof text.questions,
  type: ContentType
): Promise<void> => {
  await showCard(deps, asReply(asker), {
    body: text.situations[question][type],
    keyboard: [[askButton(text.OTHER_KIND[type], 'kind', undefined, `${other[type]}:new`)]],
  });
  await deps.api.sendMessage(asker.chat, text.questions[question][type], {
    reply_markup: { force_reply: true, input_field_placeholder: 'Scrivi il titolo' },
  });
};

/** Il titolo resta nel messaggio a cui si risponde: dopo la scelta non va riscritto. */
export const askKind = (deps: AskDependencies, asker: Asker): Promise<void> =>
  showCard(deps, asker, { body: text.which, keyboard: [kindButtons()], home: false });

/** Riparte dalla prima scelta senza toccare le richieste; il primo messaggio riporta i bottoni fissi. */
export const showHome = async (
  deps: AskDependencies,
  { user, chat }: Pick<Asker, 'user' | 'chat'>
): Promise<void> => {
  await deps.api.sendMessage(chat, text.restarted, mainKeyboard);
  await showCard(
    deps,
    { user, chat },
    { body: text.whatNow, keyboard: [kindButtons()], home: false }
  );
};
