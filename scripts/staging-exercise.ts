import { setTimeout as wait } from 'node:timers/promises';
import type { Bot } from 'grammy';
import type { Message, Update, User } from 'grammy/types';
import { webhookSecretHeader } from '../src/domain/webhook-secret';
import { assert } from './aws-cli';
import type { StagingConfig } from './staging-config';

const WARM_ROUNDS = 5;
const COLD_ROUNDS = 2;
/** Telegram accetta circa un messaggio al secondo per chat e venti al minuto nel canale. */
const PAUSE_MS = 3_000;
/** Dopo un paio di minuti senza richieste Cloudflare toglie il bot dalla memoria. */
const IDLE_MS = 180_000;

const film = 'm:tt1375666';
const series = 's:tt0903747';

/** Le stesse operazioni di una persona: ogni richiesta viene annullata subito dopo. */
export const steps = [
  { text: '/start' },
  { text: 'Inception' },
  { card: 'Inception\nFilm del 2010.', data: `a:q:${film}` },
  { card: 'Inception\nFilm del 2010.', data: `a:x:${film}` },
  { text: 'Breaking Bad' },
  { card: 'Breaking Bad\nSerie TV del 2008.', data: `a:s:${series}:1` },
  { card: 'Breaking Bad\nSerie TV del 2008.', data: `a:x:${series}:1` },
  { text: '/richieste' },
  { text: '/utenti' },
];
type Step = (typeof steps)[number];
const coldSteps = [steps[0], steps[1], steps[2]];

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
            message: { ...card, date, text: step.card },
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

/** Prova il bot pubblicato con richieste vere; la CPU la leggono i comandi `measure:`. */
export const exercise = async (
  bot: Bot,
  config: StagingConfig,
  url: string,
  unload = waitForUnload
): Promise<void> => {
  const owner = await ownerOf(bot, config.logChannel);
  const card = await bot.api.sendMessage(owner.id, 'Prova automatica dello staging in corso.');
  let id = 1_000_000_000;
  let failures = 0;
  const run = async (step: Step) => {
    const start = performance.now();
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [webhookSecretHeader]: config.webhookSecret },
      body: JSON.stringify(updateOf(step, owner, card, id++)),
      signal: AbortSignal.timeout(60_000),
    });
    // Il tempo visto da fuori è l'unico misurato allo stesso modo su AWS e su Cloudflare.
    const ms = Math.round(performance.now() - start);
    console.log(`${response.status} ${ms} ms ${step.data ?? step.text}`);
    failures += response.ok ? 0 : 1;
    // Se nessuna operazione riesce i tempi non dicono nulla: meglio fermarsi subito.
    assert(failures < 3, 'The bot is failing; read its logs before measuring');
    await wait(PAUSE_MS);
  };
  /* oxlint-disable no-await-in-loop -- le prove devono restare in sequenza */
  for (let round = 0; round < WARM_ROUNDS; round++) {
    for (const step of steps) {
      await run(step);
    }
  }
  for (let round = 0; round < COLD_ROUNDS; round++) {
    for (const step of coldSteps) {
      await unload();
      await run(step);
    }
    // Lascia il bot come lo ha trovato: nessuna richiesta di prova resta aperta.
    await run(steps[3]);
  }
  /* oxlint-enable no-await-in-loop */
  await bot.api.editMessageText(owner.id, card.message_id, 'Prova automatica conclusa.');
};
