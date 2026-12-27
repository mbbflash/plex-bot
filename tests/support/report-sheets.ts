import type { GoogleSpreadsheet } from 'google-spreadsheet';
import { reportTabs, type ReportTab } from '../../src/bot/report';

const titles = Object.keys(reportTabs) as ReportTab[];

/** Documento Google con le schede del report; come quello vero restituisce solo testo. */
export const reportSheets = (initial: Partial<Record<ReportTab, string[][]>> = {}) => {
  const data = Object.fromEntries(titles.map((title) => [title, initial[title] ?? []])) as Record<
    ReportTab,
    string[][]
  >;
  const writes = jest.fn();
  const sheets = Object.fromEntries(
    titles.map((title) => {
      const headerValues = Object.keys(reportTabs[title]);
      return [
        title,
        {
          headerValues,
          getRows: async () =>
            data[title].map((row) => ({ get: (key: string) => row[headerValues.indexOf(key)] })),
          clearRows: async () => {
            writes('clear', title);
            data[title] = [];
          },
          addRows: async (rows: (string | number)[][], options?: unknown) => {
            writes('add', title, options);
            data[title].push(...rows.map((row) => row.map(String)));
          },
        },
      ];
    })
  );
  const loadInfo = jest.fn(async () => {});
  return {
    data,
    writes,
    loadInfo,
    google: { loadInfo, sheetsByTitle: sheets } as unknown as GoogleSpreadsheet,
  };
};
