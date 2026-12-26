import type { CallbackQuery, Message, User } from 'grammy/types';
import { accessProfile, type AccessUser } from '../domain/user-access';
import { introduceUser, publishAccessCard, type AccessDependencies } from './access-decisions';
import { isAdminChatMessage, isBotAdministrator, lostAdministratorRole } from './admin-access';
import { logCallbackFailure } from './callback-feedback';
import { RateLimit } from '../domain/rate-limit';
import * as template from './templates';

/** Chi non ha accesso riceve poche risposte: insistere non deve riempire il canale né le quote. */
const REPLIES = 6;
const REPLIES_WINDOW_MS = 10 * 60_000;
/** Schede nuove in un'ora, da chiunque: le altre arrivano poche alla volta con il controllo periodico. */
const CARDS = 20;
const CARDS_WINDOW_MS = 60 * 60_000;
/** Chi è entrato da solo perché amministra il canale; il ruolo si ricontrolla ogni ora. */
const CHANNEL_ADMINISTRATOR = 'amministratore del canale';
const ROLE_CHECK_MS = 60 * 60_000;

const refreshProfile = async (
  deps: AccessDependencies,
  user: AccessUser,
  from: User
): Promise<AccessUser> => {
  const profile = accessProfile(from);
  return profile.name === user.name && profile.username === user.username
    ? user
    : deps.access.update(user.id, profile);
};

/** Primo contatto: gli amministratori entrano subito, gli altri aspettano una decisione. */
const register = async (deps: AccessDependencies, from: User): Promise<AccessUser> => {
  const now = new Date().toISOString();
  const administrator = await isBotAdministrator(from, deps);
  return deps.access.add({
    id: String(from.id),
    ...accessProfile(from),
    requestedAt: now,
    ...(administrator
      ? { status: 'approved', decidedAt: now, decidedBy: CHANNEL_ADMINISTRATOR }
      : { status: 'pending' }),
  });
};

const requestAccess = async (
  deps: AccessDependencies,
  known: AccessUser | undefined,
  from: User,
  cards: RateLimit
): Promise<AccessUser> => {
  const user = known ?? (await register(deps, from));
  return user.status === 'pending' && user.cardMessageId === undefined && cards.allows('')
    ? publishAccessCard(deps, user)
    : user;
};

const blockedText = (user: AccessUser, known: boolean): string => {
  if (user.status === 'denied') {
    return template.accessDenied();
  }
  if (user.status === 'revoked') {
    return template.accessRevoked();
  }
  if (user.cardMessageId === undefined) {
    return template.accessRegistered;
  }
  return known ? template.accessPending : template.accessRequested;
};

/** Tolto il ruolo, l'accesso automatico finisce e la persona aspetta una decisione vera. */
const roleGuard = (deps: AccessDependencies) => {
  const checks = new RateLimit(1, ROLE_CHECK_MS);
  return async (user: AccessUser, from: User): Promise<AccessUser> =>
    user.status === 'approved' &&
    user.decidedBy === CHANNEL_ADMINISTRATOR &&
    checks.allows(user.id) &&
    (await lostAdministratorRole(from, deps))
      ? deps.access.update(user.id, {
          status: 'pending',
          decidedAt: undefined,
          decidedBy: undefined,
          cardMessageId: undefined,
        })
      : user;
};

/** La risposta è solo una cortesia: chi ha bloccato il bot non deve far fallire l'update. */
const reply = async (send: () => Promise<unknown>): Promise<void> => {
  try {
    await send();
  } catch (error) {
    logCallbackFailure('access-reply', error);
  }
};

/**
 * Unico varco verso i flussi del bot. Ogni messaggio e pulsante passa da qui, quindi una nuova
 * funzione è protetta senza dover ripetere il controllo. Un errore dell'archivio blocca l'update.
 */
export const createAccessGate = (deps: AccessDependencies) => {
  const strangers = new RateLimit(REPLIES, REPLIES_WINDOW_MS);
  const cards = new RateLimit(CARDS, CARDS_WINDOW_MS);
  const confirmRole = roleGuard(deps);
  const lookup = async (from: User): Promise<AccessUser | undefined> => {
    const user = await deps.access.get(String(from.id));
    return user && refreshProfile(deps, await confirmRole(user, from), from);
  };

  return {
    async message(message: Message): Promise<boolean> {
      const { from, chat } = message;
      if (await isAdminChatMessage(message, deps)) {
        return true;
      }
      if (!from || from.is_bot) {
        return false;
      }
      const known = await lookup(from);
      if (known?.status === 'approved') {
        return true;
      }
      if (!strangers.allows(String(from.id))) {
        return false;
      }
      if (chat.type !== 'private') {
        // Nei gruppi non si aprono richieste di accesso: l'esito arriva sempre in privato.
        if (message.text?.startsWith('/')) {
          await reply(() => deps.api.sendMessage(chat.id, template.accessPrivateOnly));
        }
        return false;
      }
      const user = await requestAccess(deps, known, from, cards);
      if (user.status === 'approved') {
        return true;
      }
      if (deps.simpleFlow && user.status === 'pending' && user.cardMessageId !== undefined) {
        const introduction = known && !message.text?.startsWith('/') ? message.text : undefined;
        if (introduction) {
          await introduceUser(deps, user, introduction);
        }
        const text = introduction
          ? template.accessIntroduced
          : known
            ? template.accessPending
            : template.accessAskName;
        await reply(() => deps.api.sendMessage(chat.id, text));
        return false;
      }
      await reply(() => deps.api.sendMessage(chat.id, blockedText(user, !!known)));
      return false;
    },

    async callback(query: CallbackQuery): Promise<boolean> {
      // I pulsanti del canale admin verificano da sé che chi preme sia amministratore.
      if (query.message && String(query.message.chat.id) === deps.logChannel) {
        return true;
      }
      const known = await lookup(query.from);
      if (known?.status === 'approved') {
        return true;
      }
      if (!strangers.allows(String(query.from.id))) {
        return false;
      }
      const user = await requestAccess(deps, known, query.from, cards);
      if (user.status === 'approved') {
        return true;
      }
      await reply(() =>
        deps.api.answerCallbackQuery(query.id, {
          text: blockedText(user, !!known),
          show_alert: true,
        })
      );
      return false;
    },
  };
};
