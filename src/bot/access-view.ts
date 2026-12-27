import { format, isValid, parseISO } from 'date-fns';
import type { InlineKeyboardButton } from 'grammy/types';
import { accessLabel, type AccessStatus, type AccessUser } from '../domain/user-access';

export type AccessFilter = 'attivi' | 'attesa' | 'esclusi';
export interface AccessPage {
  filter: AccessFilter;
  page: number;
}

const PAGE_SIZE = 8;
const filters: Record<AccessFilter, { label: string; statuses: AccessStatus[]; empty: string }> = {
  attivi: { label: '✅ Attivi', statuses: ['approved'], empty: 'Nessun utente attivo.' },
  attesa: { label: '⏳ In attesa', statuses: ['pending'], empty: 'Nessuno aspetta il tuo ok.' },
  esclusi: { label: '🚫 Esclusi', statuses: ['denied', 'revoked'], empty: 'Nessun escluso.' },
};
const statusLabels: Record<AccessStatus, string> = {
  approved: '✅ Attivo',
  pending: '⏳ In attesa del tuo ok',
  denied: '🚫 Rifiutato',
  revoked: '🚫 Accesso tolto',
};

const button = (text: string, callback_data: string): InlineKeyboardButton => ({
  text,
  callback_data,
});
const username = (user: AccessUser) => (user.username ? `@${user.username}` : 'nessuno username');

export const accessCardText = (user: AccessUser): string => {
  const details = `${user.name ?? 'Senza nome'}\nUsername: ${username(user)}\nID: ${user.id}`;
  return user.status === 'pending'
    ? `🔔 Nuova richiesta di accesso\n\n${details}`
    : `Richiesta di accesso\n\n${details}\n\n${statusLabels[user.status]}${user.decidedBy ? ` · deciso da ${user.decidedBy}` : ''}`;
};

export const accessCardKeyboard = (user: AccessUser): InlineKeyboardButton[][] =>
  user.status === 'pending'
    ? [[button('✅ Approva', `ac:approve:${user.id}`), button('❌ Rifiuta', `ac:deny:${user.id}`)]]
    : [];

/** Persone della pagina richiesta; la pagina viene ricondotta a una esistente. */
export const accessPage = (users: AccessUser[], { filter, page }: AccessPage) => {
  const matching = users
    .filter((user) => filters[filter].statuses.includes(user.status))
    .toSorted((a, b) => accessLabel(a).localeCompare(accessLabel(b), 'it'));
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  return {
    pages,
    page: current,
    visible: matching.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE),
  };
};

/** `visible` sono le persone di `accessPage`, con i nomi eventualmente completati da Telegram. */
export const accessListView = (
  users: AccessUser[],
  position: AccessPage,
  visible: AccessUser[]
) => {
  const { filter } = position;
  const { pages, page } = accessPage(users, position);
  const count = (key: AccessFilter) =>
    users.filter((user) => filters[key].statuses.includes(user.status)).length;
  const keys = Object.keys(filters) as AccessFilter[];
  const text = [
    '👥 Utenti del bot',
    '',
    `${filters[filter].label}${pages > 1 ? `, pagina ${page + 1} di ${pages}` : ''}`,
    ...(visible.length
      ? visible.map(
          (user) => `• ${user.name ?? 'Nome non ancora noto'} · ${username(user)} · ID ${user.id}`
        )
      : [filters[filter].empty]),
    ...(visible.length ? ['', 'Tocca un nome per gestirlo.'] : []),
  ].join('\n');
  const navigation = [
    ...(page > 0 ? [button('◀', `au:list:0:${filter}:${page - 1}`)] : []),
    ...(page + 1 < pages ? [button('▶', `au:list:0:${filter}:${page + 1}`)] : []),
  ];
  const keyboard = [
    ...visible.map((user) => [button(accessLabel(user), `au:show:${user.id}:${filter}:${page}`)]),
    ...(navigation.length ? [navigation] : []),
    keys.map((key) =>
      button(
        `${key === filter ? '• ' : ''}${filters[key].label} (${count(key)})`,
        `au:list:0:${key}:0`
      )
    ),
    [button('➕ Aggiungi persone', `au:add:0:${filter}:${page}`)],
    [button('Chiudi', `au:close:0:${filter}:${page}`)],
  ];
  return { text, keyboard };
};

const decisionDate = (user: AccessUser): string => {
  const date = parseISO(user.decidedAt ?? '');
  return isValid(date)
    ? `\nDeciso il ${format(date, 'dd/MM/yyyy')}${user.decidedBy ? ` da ${user.decidedBy}` : ''}`
    : '';
};

export const accessUserView = (user: AccessUser, position: AccessPage, adminId: number) => {
  const action = (text: string, verb: string) =>
    button(text, `au:${verb}:${user.id}:${position.filter}:${position.page}`);
  const actions: Record<AccessStatus, InlineKeyboardButton[]> = {
    approved: user.id === String(adminId) ? [] : [action('🚫 Togli accesso', 'ask')],
    pending: [action('✅ Approva', 'approve'), action('❌ Rifiuta', 'deny')],
    denied: [action('✅ Fai entrare', 'approve')],
    revoked: [action('✅ Riammetti', 'approve')],
  };
  return {
    text: `👤 ${user.name ?? 'Nome non ancora noto'}\nUsername: ${username(user)}\nID: ${user.id}\nStato: ${statusLabels[user.status]}${decisionDate(user)}`,
    keyboard: [actions[user.status], [action('◀ Torna alla lista', 'list')]].filter(
      (row) => row.length
    ),
  };
};

export const accessRevokeView = (user: AccessUser, { filter, page }: AccessPage) => ({
  text: `Vuoi togliere l’accesso a ${accessLabel(user)} (ID ${user.id})?\n\nNon potrà più usare il bot. Le richieste già inviate restano in coda e riceverà comunque l’esito.`,
  keyboard: [
    [button('🚫 Sì, togli accesso', `au:revoke:${user.id}:${filter}:${page}`)],
    [button('Annulla', `au:show:${user.id}:${filter}:${page}`)],
  ],
});
