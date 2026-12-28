import { setTimeout as wait } from 'node:timers/promises';
import type { Bot } from 'grammy';
import type { Message, Update, User } from 'grammy/types';
import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { assert } from './checks';
import type { DeployConfig } from './deploy-config';

const WARM_ROUNDS = 2;
/** Oltre questo numero di errori le altre operazioni non direbbero nulla di nuovo. */
const MAX_FAILURES = 3;
/** Telegram accetta circa un messaggio al secondo per chat e venti al minuto nel canale. */
const PAUSE_MS = 3_000;
/** Dopo un paio di minuti senza richieste Cloudflare toglie il bot dalla memoria. */
const IDLE_MS = 180_000;

// ID di nessun titolo vero: su Plex non possono esserci, quindi la richiesta nasce sempre.
const film = 'm:tt9999999901';
const series = 's:tt9999999902';
const filmCard = 'Film di prova\nFilm del 2010.';
const seriesCard = 'Serie di prova\nSerie TV del 2008.';

/** Le stesse operazioni di una persona: ogni richiesta viene annullata subito dopo. */
export const steps = [
  { name: 'apertura', text: '/start' },
  { name: 'ricerca di un film', text: 'Inception' },
  { name: 'richiesta di un film', card: filmCard, data: `a:y:${film}` },
  { name: 'annullo del film', card: filmCard, data: `a:x:${film}` },
  { name: 'ricerca di una serie', text: 'Breaking Bad' },
  {
    name: 'richiesta di una stagione',
    card: seriesCard,
    data: `a:s:${series}:1`,
  },
  {
    name: 'annullo della stagione',
    card: seriesCard,
    data: `a:x:${series}:1`,
  },
  { name: 'elenco delle richieste', text: '/richieste' },
  { name: 'elenco degli utenti', text: '/utenti' },
];
type Step = (typeof steps)[number];

export interface Timing {
  name: string;
  idle: boolean;
  ms: number;
  ok: boolean;
  /** Quando e come è andata male: il bot che rifiuta e la rete che si interrompe sono cose diverse. */
  problem?: string;
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;

/** Quanto aspetta chi usa il bot: dall'invio dell'update alla fine del lavoro, rete compresa. */
export const waitReport = (timings: Timing[]) => {
  const names = [...new Set(timings.map(({ name, idle }) => `${name}${idle ? ', a freddo' : ''}`))];
  return names.map((operazione) => {
    const times = timings
      .filter(({ name, idle }) => `${name}${idle ? ', a freddo' : ''}` === operazione)
      .map(({ ms }) => ms);
    return {
      operazione,
      volte: times.length,
      'mediana ms': median(times),
      'massimo ms': Math.max(...times),
    };
  });
};

const isUndo = ({ data }: Step) => Boolean(data?.startsWith('a:x:'));

/**
 * Prima si toglie ciò che una prova interrotta può aver lasciato aperto. Alla fine una ricerca a bot
 * scaricato, l'operazione che rilegge più dati salvati.
 */
export const plan = [
  ...steps.filter(isUndo).map((step) => ({ step, idle: false })),
  ...Array.from({ length: WARM_ROUNDS }, () => steps.map((step) => ({ step, idle: false }))).flat(),
  { step: steps[1], idle: true },
];

/**
 * Le richieste che devono arrivare nel canale: il bot risponde bene anche quando non ne crea. Quelle del
 * secondo giro nascono solo se le prime sono state annullate davvero.
 * shortcut: quattro al giorno per prova contro il limite di 40 a persona, un solo giro oltre dieci prove.
 */
export const expectedRequests = plan.filter(({ step }) => step.data && !isUndo(step)).length;

const cardButtons = (data: string) => ({
  inline_keyboard: [[{ text: 'Prova', callback_data: data }]],
});

/** Un update come lo invierebbe Telegram, a nome del proprietario del canale di staging. */
export const updateOf = (step: Step, from: User, card: Message, id: number): Update => {
  const chat = { id: from.id, type: 'private' as const, first_name: from.first_name };
  const date = Math.floor(Date.now() / 1000);
  return (
    step.data
      ? {
          update_id: id,
          callback_query: {
            id: String(id),
            from,
            chat_instance: '1',
            data: step.data,
            message: {
              ...card,
              date,
              text: step.card,
              // Come nella scheda vera: il bot si fida del titolo solo se il pulsante è lì.
              reply_markup: cardButtons(step.data),
            },
          },
        }
      : { update_id: id, message: { message_id: id, date, chat, from, text: step.text } }
  ) as Update;
};

const ownerOf = async (bot: Bot, channel: string): Promise<User> => {
  const administrators = await bot.api.getChatAdministrators(channel);
  const owner = administrators.find(({ status }) => status === 'creator')?.user;
  assert(owner, 'The staging channel has no visible owner');
  return owner;
};

const waitForUnload = async (): Promise<void> => {
  console.log('Waiting for Cloudflare to unload the bot');
  await wait(IDLE_MS);
};

/** Prova il bot pubblicato con richieste vere; la CPU la legge `measure:cloudflare`. */
export const exercise = async (
  bot: Bot,
  config: Pick<DeployConfig, 'logChannel' | 'webhookSecret'>,
  url: string,
  { unload = waitForUnload, pauseMs = PAUSE_MS } = {}
): Promise<Timing[]> => {
  const owner = await ownerOf(bot, config.logChannel);
  const card = await bot.api.sendMessage(owner.id, 'Prova automatica dello staging in corso.');
  // Il bot scarta i tocchi già registrati: ogni prova parte da ID mai usati prima.
  let id = Math.floor(Date.now() / 1000);
  const timings: Timing[] = [];
  const send = async (step: Step): Promise<string | undefined> => {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          [webhookSecretHeader]: config.webhookSecret,
        },
        body: JSON.stringify(updateOf(step, owner, card, id++)),
        signal: AbortSignal.timeout(60_000),
      });
      await response.text();
      return response.ok ? undefined : `risposta ${response.status}`;
    } catch (error) {
      // Il messaggio potrebbe contenere l'indirizzo del bot; il nome e il codice di rete no.
      const { name, cause } = error as Error & { cause?: { code?: string } };
      return `nessuna risposta, ${cause?.code ?? name}`;
    }
  };
  /* oxlint-disable no-await-in-loop -- le prove devono restare in sequenza */
  for (const { step, idle } of plan) {
    if (idle) {
      await unload();
    }
    if (step.data) {
      // Il bot ignora un pulsante già usato: ogni prova lo rimette nella scheda, come se fosse nuova.
      await bot.api.editMessageText(owner.id, card.message_id, step.card, {
        reply_markup: cardButtons(step.data),
      });
    }
    const at = new Date().toISOString().slice(11, 19);
    const start = performance.now();
    const problem = await send(step);
    // Il tempo visto da fuori comprende la rete, a differenza di quello misurato da Cloudflare.
    timings.push({
      name: step.name,
      idle,
      ok: !problem,
      ms: Math.round(performance.now() - start),
      ...(problem && { problem: `alle ${at} UTC; ${problem}` }),
    });
    if (timings.filter((timing) => !timing.ok).length >= MAX_FAILURES) {
      break;
    }
    await wait(pauseMs);
  }
  /* oxlint-enable no-await-in-loop */
  await bot.api.editMessageText(owner.id, card.message_id, 'Prova automatica conclusa.');
  return timings;
};
