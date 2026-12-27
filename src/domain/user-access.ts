import { singleLine } from './user-text';

export type AccessStatus = 'pending' | 'approved' | 'denied' | 'revoked';

/** Persona che ha chiesto o ricevuto l'accesso. L'identità è l'ID Telegram; lo username cambia. */
export interface AccessUser {
  id: string;
  username?: string;
  name?: string;
  status: AccessStatus;
  requestedAt: string;
  decidedAt?: string;
  decidedBy?: string;
  /** Scheda con Approva e Rifiuta pubblicata nel canale admin. */
  cardMessageId?: number;
}

export type AccessUserChanges = Partial<Omit<AccessUser, 'id' | 'requestedAt'>>;

/** Unico contratto verso l'archivio: per cambiare database basta un'altra implementazione. */
export interface UserAccessStore {
  list(): Promise<AccessUser[]>;
  get(id: string): Promise<AccessUser | undefined>;
  /** Non sovrascrive mai una persona già presente: restituisce quella salvata. */
  add(user: AccessUser): Promise<AccessUser>;
  update(id: string, changes: AccessUserChanges): Promise<AccessUser>;
}

export interface TelegramProfile {
  username?: string;
  first_name?: string;
  last_name?: string;
}

const statuses: AccessStatus[] = ['pending', 'approved', 'denied', 'revoked'];

/** Uno stato illeggibile, per esempio dopo un'importazione, non deve mai aprire l'accesso. */
export const accessStatus = (value: unknown): AccessStatus =>
  statuses.find((status) => status === value) ?? 'denied';

export const isTelegramUserId = (value: string): boolean => /^[1-9]\d{0,15}$/.test(value);

/** Il nome è scelto dall'utente: niente a capo o caratteri invisibili nelle schede admin. */
export const cleanName = (value: string): string => singleLine(value, 64);

export const accessProfile = (profile: TelegramProfile): Pick<AccessUser, 'name' | 'username'> => ({
  name: cleanName([profile.first_name, profile.last_name].filter(Boolean).join(' ')) || undefined,
  username: profile.username,
});

export const accessLabel = (user: Pick<AccessUser, 'id' | 'name' | 'username'>): string =>
  user.name ?? (user.username ? `@${user.username}` : `ID ${user.id}`);
