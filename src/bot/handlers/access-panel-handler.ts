import type { CallbackQuery, Message, User } from 'grammy/types';
import { accessLabel, accessProfile, type AccessUser } from '../../domain/user-access';
import {
  botLink,
  decideAccess,
  notifyAccess,
  type AccessDecision,
  type AccessDependencies,
} from '../access-decisions';
import {
  accessListView,
  accessPage,
  accessRevokeView,
  accessUserView,
  type AccessFilter,
  type AccessPage,
} from '../access-view';
import { isAdministratorMessage, isBotAdministrator } from '../admin-access';
import { acknowledgeCallback, rejectNonAdministrator } from '../callback-feedback';
import { boldHeadline, isMessageNotModified } from '../telegram-messages';

const CANCEL = 'Annulla';
const decisions: Record<string, AccessDecision> = {
  approve: 'approved',
  deny: 'denied',
  revoke: 'revoked',
};
const adminName = (user: User): string => (user.username ? `@${user.username}` : user.first_name);

/** Gli utenti importati dallo storico possono avere solo l'ID: Telegram conosce il resto. */
const withProfile = async (deps: AccessDependencies, user: AccessUser): Promise<AccessUser> => {
  if (user.name) {
    return user;
  }
  try {
    const chat = await deps.api.getChat(Number(user.id));
    return chat.type === 'private' ? { ...user, ...accessProfile(chat) } : user;
  } catch {
    // Chi non ha mai aperto la chat, o l'ha cancellata, resta visibile con il solo ID.
    return user;
  }
};

const listView = async (deps: AccessDependencies, position: AccessPage) => {
  const users = await deps.access.list();
  const { visible } = accessPage(users, position);
  const complete = await Promise.all(visible.map((user) => withProfile(deps, user)));
  return accessListView(users, position, complete);
};

type View = Awaited<ReturnType<typeof listView>>;
const viewOptions = (view: View) => ({
  entities: boldHeadline(view.text),
  reply_markup: { inline_keyboard: view.keyboard },
  link_preview_options: { is_disabled: true },
});

const editView = async (deps: AccessDependencies, message: Message, view: View): Promise<void> => {
  try {
    await deps.api.editMessageText(
      message.chat.id,
      message.message_id,
      view.text,
      viewOptions(view)
    );
  } catch (error) {
    if (!isMessageNotModified(error)) {
      throw error;
    }
  }
};

const askForPeople = (deps: AccessDependencies, chatId: number) =>
  deps.api.sendMessage(
    chatId,
    'Premi “Scegli persone” qui sotto e seleziona chi vuoi far entrare, anche più di una persona.',
    {
      reply_markup: {
        keyboard: [
          [
            {
              text: '👤 Scegli persone',
              request_users: {
                request_id: 1,
                user_is_bot: false,
                max_quantity: 10,
                request_name: true,
                request_username: true,
              },
            },
          ],
          [{ text: CANCEL }],
        ],
        resize_keyboard: true,
        one_time_keyboard: true,
      },
    }
  );

const addPeople = async (deps: AccessDependencies, message: Message): Promise<void> => {
  const by = adminName(message.from!);
  const lines: string[] = [];
  let unreachable = false;
  for (const shared of message.users_shared!.users) {
    const now = new Date().toISOString();
    const candidate = {
      id: String(shared.user_id),
      ...accessProfile(shared),
      status: 'approved' as const,
      requestedAt: now,
      decidedAt: now,
      decidedBy: by,
    };
    const known = await deps.access.get(candidate.id);
    if (known?.status === 'approved') {
      lines.push(`${accessLabel(known)} aveva già l’accesso.`);
      continue;
    }
    let notified: boolean;
    if (known) {
      notified = !!(await decideAccess(deps, known.id, { status: 'approved', by }))?.notified;
    } else {
      await deps.access.add(candidate);
      notified = await notifyAccess(deps, candidate.id, 'approved');
    }
    unreachable ||= !notified;
    lines.push(
      notified
        ? `✅ ${accessLabel(candidate)} può usare il bot, l’ho già avvisato.`
        : `✅ ${accessLabel(candidate)} può usare il bot, ma non riesco a scrivergli.`
    );
  }
  if (unreachable) {
    lines.push(
      '',
      `Un bot non può scrivere per primo a chi non l’ha mai avviato. Manda tu questo link; premendo Avvia entrerà subito.\n${await botLink(deps)}`
    );
  }
  await deps.api.sendMessage(message.chat.id, lines.join('\n'), {
    reply_markup: { remove_keyboard: true },
    link_preview_options: { is_disabled: true },
  });
};

/** `/utenti` e scelta delle persone da aggiungere. Per chi non è admin non esiste. */
export const handleAccessMessage = async (
  message: Message,
  deps: AccessDependencies
): Promise<boolean> => {
  const text = message.text ?? '';
  const open = /^\/(?:utenti(?:@\w+)?|start utenti)\s*$/i.test(text);
  const cancel = text === CANCEL && !message.reply_to_message;
  const isPrivate = message.chat.type === 'private';
  if (!open && !(isPrivate && (cancel || message.users_shared))) {
    return false;
  }
  if (!(await isAdministratorMessage(message, deps))) {
    return false;
  }
  const chatId = message.chat.id;
  if (message.users_shared) {
    await addPeople(deps, message);
  } else if (cancel) {
    await deps.api.sendMessage(chatId, 'Va bene, non ho aggiunto nessuno.', {
      reply_markup: { remove_keyboard: true },
    });
  } else if (isPrivate) {
    const view = await listView(deps, { filter: 'attivi', page: 0 });
    await deps.api.sendMessage(chatId, view.text, viewOptions(view));
  } else {
    // ID e username non vanno mostrati a tutti gli iscritti al canale.
    await deps.api.sendMessage(chatId, 'La gestione degli utenti si apre in privato.', {
      reply_markup: {
        inline_keyboard: [[{ text: '👥 Gestisci utenti', url: await botLink(deps, 'utenti') }]],
      },
    });
  }
  return true;
};

const showUser = async (
  deps: AccessDependencies,
  query: CallbackQuery,
  target: { id: string; verb: string; position: AccessPage }
): Promise<void> => {
  const { id, verb, position } = target;
  const saved = await deps.access.get(id);
  if (!saved) {
    await editView(deps, query.message as Message, await listView(deps, position));
    return;
  }
  const user = await withProfile(deps, saved);
  const view =
    verb === 'ask' && user.status === 'approved'
      ? accessRevokeView(user, position)
      : accessUserView(user, position, query.from.id);
  await editView(deps, query.message as Message, view);
};

const handlePanelAction = async (
  deps: AccessDependencies,
  query: CallbackQuery,
  target: { id: string; verb: string; position: AccessPage }
): Promise<void> => {
  const message = query.message!;
  const { id, verb, position } = target;
  const status = decisions[verb];
  if (verb === 'list') {
    await editView(deps, message as Message, await listView(deps, position));
  } else if (verb === 'add') {
    await askForPeople(deps, message.chat.id);
  } else if (verb === 'close') {
    await deps.api.deleteMessage(message.chat.id, message.message_id);
  } else {
    if (status && !(status === 'revoked' && id === String(query.from.id))) {
      await decideAccess(deps, id, { status, by: adminName(query.from) });
    }
    await showUser(deps, query, target);
  }
};

/** Pulsanti della scheda nel canale (`ac:`) e del pannello privato (`au:`). */
export const handleAccessCallback = async (
  query: CallbackQuery,
  deps: AccessDependencies
): Promise<boolean> => {
  const card = query.data?.match(/^ac:(approve|deny):(\d+)$/);
  const panel = query.data?.match(
    /^au:(list|show|ask|approve|deny|revoke|add|close):(\d+):(attivi|attesa|esclusi):(\d{1,4})$/
  );
  if ((!card && !panel) || !query.message) {
    return false;
  }
  if (!(await isBotAdministrator(query.from, deps))) {
    await rejectNonAdministrator(deps.api, query.id);
    return true;
  }
  if (card) {
    const result = await decideAccess(deps, card[2], {
      status: decisions[card[1]],
      by: adminName(query.from),
    });
    await deps.api.answerCallbackQuery(query.id, {
      text: result?.changed ? 'Fatto.' : 'Questa richiesta è già stata gestita. Usa /utenti.',
    });
    return true;
  }
  await acknowledgeCallback(deps.api, query.id);
  await handlePanelAction(deps, query, {
    verb: panel![1],
    id: panel![2],
    position: { filter: panel![3] as AccessFilter, page: Number(panel![4]) },
  });
  return true;
};
