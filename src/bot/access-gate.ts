import type { CallbackQuery, Message, User } from 'grammy/types';
import { accessProfile, type AccessUser } from '../domain/user-access';
import { introduceUser, publishAccessCard, type AccessDependencies } from './access-decisions';
import { isAdminChatMessage, isBotAdministrator } from './admin-access';
import * as template from './templates';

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
      ? { status: 'approved', decidedAt: now, decidedBy: 'amministratore del canale' }
      : { status: 'pending' }),
  });
};

const requestAccess = async (
  deps: AccessDependencies,
  known: AccessUser | undefined,
  from: User
): Promise<AccessUser> => {
  const user = known ?? (await register(deps, from));
  return user.status === 'pending' && user.cardMessageId === undefined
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

/**
 * Unico varco verso i flussi del bot. Ogni messaggio e pulsante passa da qui, quindi una nuova
 * funzione è protetta senza dover ripetere il controllo. Un errore dell'archivio blocca l'update.
 */
export const createAccessGate = (deps: AccessDependencies) => {
  const lookup = async (from: User): Promise<AccessUser | undefined> => {
    const user = await deps.access.get(String(from.id));
    return user && refreshProfile(deps, user, from);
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
      if (chat.type !== 'private') {
        // Nei gruppi non si aprono richieste di accesso: l'esito arriva sempre in privato.
        if (message.text?.startsWith('/')) {
          await deps.api.sendMessage(chat.id, template.accessPrivateOnly);
        }
        return false;
      }
      const user = await requestAccess(deps, known, from);
      if (user.status === 'approved') {
        return true;
      }
      if (deps.simpleFlow && user.status === 'pending' && user.cardMessageId !== undefined) {
        const introduction = known && !message.text?.startsWith('/') ? message.text : undefined;
        if (introduction) {
          await introduceUser(deps, user, introduction);
        }
        await deps.api.sendMessage(
          chat.id,
          introduction
            ? template.accessIntroduced
            : known
              ? template.accessPending
              : template.accessAskName
        );
        return false;
      }
      await deps.api.sendMessage(chat.id, blockedText(user, !!known));
      return false;
    },

    async callback(query: CallbackQuery): Promise<boolean> {
      // I pulsanti del canale admin verificano da sé che chi preme sia amministratore.
      if (query.message && String(query.message.chat.id) === deps.logChannel) {
        return true;
      }
      const known = await lookup(query.from);
      const user =
        known?.status === 'approved' ? known : await requestAccess(deps, known, query.from);
      if (user.status === 'approved') {
        return true;
      }
      await deps.api.answerCallbackQuery(query.id, {
        text: blockedText(user, !!known),
        show_alert: true,
      });
      return false;
    },
  };
};
