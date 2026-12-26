import type { BotFullInfo } from 'grammy/types';
import {
  cleanName,
  type AccessStatus,
  type AccessUser,
  type UserAccessStore,
} from '../domain/user-access';
import { accessCardKeyboard, accessCardText } from './access-view';
import { logCallbackFailure } from './callback-feedback';
import { startMenuOptions } from './start-menu';
import { say } from './ask/screen';
import { homeScreen } from './ask/screens';
import * as template from './templates';
import type { HandlerDependencies } from './types';

export type AccessDependencies = Pick<
  HandlerDependencies,
  'api' | 'logChannel' | 'simpleFlow' | 'openCards'
> & {
  access: UserAccessStore;
};
export type AccessDecision = Exclude<AccessStatus, 'pending'>;

const allowedFrom: Record<AccessDecision, AccessStatus[]> = {
  approved: ['pending', 'denied', 'revoked'],
  denied: ['pending'],
  revoked: ['approved'],
};

/** Pubblica la scheda per l'admin; se non riesce, il controllo periodico riprova. */
export const publishAccessCard = async (
  deps: AccessDependencies,
  user: AccessUser
): Promise<AccessUser> => {
  let messageId: number;
  try {
    const message = await deps.api.sendMessage(deps.logChannel, accessCardText(user), {
      reply_markup: { inline_keyboard: accessCardKeyboard(user) },
      link_preview_options: { is_disabled: true },
    });
    messageId = message.message_id;
  } catch (error) {
    logCallbackFailure('access-card', error);
    return user;
  }
  return deps.access.update(user.id, { cardMessageId: messageId });
};

export const recoverAccessCards = async (deps: AccessDependencies): Promise<void> => {
  try {
    const missing = (await deps.access.list()).filter(
      (user) => user.status === 'pending' && user.cardMessageId === undefined
    );
    for (const user of missing.slice(0, 5)) {
      await publishAccessCard(deps, user);
    }
  } catch (error) {
    logCallbackFailure('access-recovery', error);
  }
};

/** Aggiunge alla scheda in attesa come si presenta la persona; vale l'ultima risposta. */
export const introduceUser = async (
  deps: AccessDependencies,
  user: AccessUser,
  introduction: string
): Promise<void> => {
  if (user.cardMessageId === undefined) {
    return;
  }
  try {
    await deps.api.editMessageText(
      deps.logChannel,
      user.cardMessageId,
      `${accessCardText(user)}\nSi presenta come: ${cleanName(introduction)}`,
      {
        reply_markup: { inline_keyboard: accessCardKeyboard(user) },
        link_preview_options: { is_disabled: true },
      }
    );
  } catch (error) {
    logCallbackFailure('access-introduction', error);
  }
};

const refreshCard = async (deps: AccessDependencies, user: AccessUser): Promise<void> => {
  if (user.cardMessageId === undefined) {
    return;
  }
  try {
    await deps.api.editMessageText(deps.logChannel, user.cardMessageId, accessCardText(user), {
      reply_markup: { inline_keyboard: accessCardKeyboard(user) },
      link_preview_options: { is_disabled: true },
    });
  } catch {
    // La scheda può essere stata cancellata: la decisione è già salvata.
  }
};

/** Falso quando la persona non ha mai avviato il bot o lo ha bloccato. */
export const notifyAccess = async (
  deps: AccessDependencies,
  id: string,
  status: 'approved' | 'denied'
): Promise<boolean> => {
  try {
    if (status === 'approved' && deps.simpleFlow) {
      await say(deps, { chat: Number(id) }, homeScreen(template.accessApprovedSimple));
    } else if (status === 'approved') {
      await deps.api.sendMessage(Number(id), template.accessApproved, startMenuOptions());
    } else {
      await deps.api.sendMessage(Number(id), template.accessDenied());
    }
    return true;
  } catch {
    return false;
  }
};

/** Applica la decisione una sola volta: un doppio tocco non genera un secondo avviso. */
export const decideAccess = async (
  deps: AccessDependencies,
  id: string,
  decision: { status: AccessDecision; by: string }
): Promise<{ user: AccessUser; changed: boolean; notified: boolean } | undefined> => {
  const current = await deps.access.get(id);
  if (!current) {
    return undefined;
  }
  if (!allowedFrom[decision.status].includes(current.status)) {
    return { user: current, changed: false, notified: false };
  }
  const user = await deps.access.update(id, {
    status: decision.status,
    decidedAt: new Date().toISOString(),
    decidedBy: decision.by,
  });
  await refreshCard(deps, user);
  // L'esclusione resta silenziosa: la persona lo scopre solo se torna a usare il bot.
  const notified = decision.status !== 'revoked' && (await notifyAccess(deps, id, decision.status));
  return { user, changed: true, notified };
};

export const botLink = async (
  deps: Pick<AccessDependencies, 'api'>,
  start?: string
): Promise<string> => {
  const me: BotFullInfo = await deps.api.getMe();
  if (!me.username) {
    throw new Error('Telegram returned no username for this bot.');
  }
  return `https://t.me/${me.username}${start ? `?start=${start}` : ''}`;
};
