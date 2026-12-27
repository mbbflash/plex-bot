import type { AccessUser, UserAccessStore } from '../../src/domain/user-access';

export const accessUser = (id: string, changes: Partial<AccessUser> = {}): AccessUser => ({
  id,
  name: `Persona ${id}`,
  username: `utente_${id}`,
  status: 'approved',
  requestedAt: '2026-12-01T10:00:00.000Z',
  ...changes,
});

export const memoryUserAccess = (...initial: AccessUser[]) => {
  const users = new Map(initial.map((user) => [user.id, user]));
  const store: UserAccessStore = {
    list: async () => [...users.values()],
    get: async (id) => users.get(id),
    add: async (user) => {
      if (!users.has(user.id)) {
        users.set(user.id, user);
      }
      return users.get(user.id)!;
    },
    update: async (id, changes) => {
      const user = { ...users.get(id)!, ...changes };
      users.set(id, user);
      return user;
    },
  };
  return { store, users };
};
