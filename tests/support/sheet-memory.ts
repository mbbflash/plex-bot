import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { userAccessHeaders } from '../../src/infrastructure/sheet-user-access';

export const sheetMemory = (requests: Record<string, unknown>[] = []) => {
  const faults = { save: false, append: false };
  const makeSheet = (data: Record<string, unknown>[], headerValues: string[]) => {
    const table = {
      data,
      headerValues,
      loadHeaderRow: jest.fn(async () => {}),
      getRows: jest.fn(async () =>
        data.map((persisted) => {
          const snapshot = { ...persisted };
          return {
            get: (key: string) => snapshot[key],
            toObject: () => ({ ...snapshot }),
            assign: (update: Record<string, unknown>) => Object.assign(snapshot, update),
            save: jest.fn(async () => {
              if (faults.save) {
                faults.save = false;
                throw new Error('save failed');
              }
              Object.assign(persisted, snapshot);
            }),
          };
        })
      ),
      addRows: jest.fn(async (items: Record<string, unknown>[]) => {
        data.push(...structuredClone(items));
        if (faults.append) {
          faults.append = false;
          throw new Error('response lost');
        }
        return [];
      }),
      addRow: jest.fn(async (item: Record<string, unknown>): Promise<void> => {
        await table.addRows([item]);
      }),
    };
    return table;
  };
  const requestSheet = makeSheet(requests, ['episode_events']);
  const archive = makeSheet([], ['id', 'owner', 'payload']);
  const follows = makeSheet([], ['id', 'payload']);
  const users = makeSheet([], userAccessHeaders);
  const raw = {
    loadInfo: jest.fn(async () => {}),
    sheetsById: { 0: requestSheet },
    sheetsByTitle: { notification_archive: archive, series_follows: follows, bot_users: users },
  };
  return {
    doc: raw as unknown as GoogleSpreadsheet,
    raw,
    requestSheet,
    archive,
    follows,
    users,
    faults,
  };
};
