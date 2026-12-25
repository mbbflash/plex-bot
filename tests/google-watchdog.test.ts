import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const HOUR = 3_600_000;
const secret = 'a'.repeat(64);

/** Lo script vero, con i servizi di Google sostituiti da copie in memoria. */
const google = (value = secret) => {
  let now = Date.UTC(2026, 0, 10, 12);
  const files = new Map<string, string>();
  const properties = new Map<string, string>();
  const mails: string[] = [];
  const asFile = (name: string) => ({
    getName: () => name,
    setContent: (content: string) => files.set(name, content),
    setTrashed: () => files.delete(name),
  });
  const iterator = (names: string[]) => ({
    hasNext: () => names.length > 0,
    next: () => asFile(names.shift()!),
  });
  const folder = {
    getId: () => 'folder',
    getFiles: () => iterator([...files.keys()]),
    getFilesByName: (name: string) => iterator(files.has(name) ? [name] : []),
    createFile: (name: string, content: string) => files.set(name, content),
  };
  const createFolder = jest.fn(() => folder);
  const context = {
    console: { error: jest.fn() },
    Date: class extends Date {
      constructor(at?: number) {
        super(at ?? now);
      }
      static now = () => now;
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (name: string) => properties.get(name) ?? null,
        setProperty: (name: string, text: string) => properties.set(name, text),
        setProperties: (all: Record<string, string>) =>
          Object.entries(all).forEach(([name, text]) => properties.set(name, text)),
        deleteProperty: (name: string) => properties.delete(name),
      }),
    },
    DriveApp: { createFolder, getFolderById: () => folder },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create: () => {} }) }) }),
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    MailApp: {
      sendEmail: (_to: string, subject: string, body: string) => mails.push(`${subject}\n${body}`),
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@example.test' }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_name: string, text: string) => [
        ...createHash('sha256').update(text).digest(),
      ],
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text: string) => ({ setMimeType: () => text }),
    },
  } as Record<string, unknown>;
  const code = readFileSync('infra/google-watchdog.gs', 'utf8');
  runInNewContext(code.replace('INCOLLA_QUI_IL_SEGRETO', value), context);
  const { setup, check, doPost } = context as Record<string, (event?: object) => string>;
  const raw = (contents: string) => JSON.parse(doPost({ postData: { contents } })).ok as boolean;
  return {
    files,
    mails,
    createFolder,
    setup,
    raw,
    post: (message: object) => raw(JSON.stringify({ secret, ...message })),
    beat: (problems: string[] = []) => raw(JSON.stringify({ secret, kind: 'heartbeat', problems })),
    checkAfter: (hours: number) => {
      now += hours * HOUR;
      check();
    },
  };
};
const ready = () => {
  const script = google();
  script.setup();
  script.mails.length = 0;
  return script;
};

it('must be prepared before it accepts anything', () => {
  const script = google();
  expect(script.post({ kind: 'ping' })).toBe(false);
  script.setup();
  script.setup();
  expect(script.createFolder).toHaveBeenCalledTimes(1);
  expect(script.mails[0]).toContain('Guardiano del bot attivo');
  expect(script.post({ kind: 'ping' })).toBe(true);
  expect(() => google('INCOLLA_QUI_IL_SEGRETO').setup()).toThrow('segreto');
});

it('ignores whoever does not know the secret', () => {
  const script = ready();
  const backup = { kind: 'backup', content: 'x' };
  for (const wrong of ['', 'b'.repeat(64), undefined, 1, ['a'.repeat(64)]]) {
    expect(script.post({ ...backup, secret: wrong })).toBe(false);
  }
  expect(script.raw('{')).toBe(false);
  expect(script.files.size).toBe(0);
  // Il testo di esempio, che è pubblico, non deve valere come segreto.
  const untouched = google('INCOLLA_QUI_IL_SEGRETO');
  expect(untouched.post({ kind: 'heartbeat', secret: 'INCOLLA_QUI_IL_SEGRETO' })).toBe(false);
});

it('keeps one file a day, for thirty days, and never fewer than three', () => {
  const script = ready();
  script.files.set('foto.jpg', '');
  script.files.set('plex-bot-2020-01-01.backup.enc.json', '');
  for (let day = 0; day < 40; day += 1) {
    script.beat();
    expect(script.post({ kind: 'backup', content: 'primo' })).toBe(true);
    script.post({ kind: 'backup', content: `giorno ${day}` });
    script.checkAfter(24);
  }
  expect(script.files.size).toBe(31);
  expect(script.files.has('foto.jpg')).toBe(true);
  expect(script.files.get('plex-bot-2026-02-18.backup.enc.json')).toBe('giorno 39');
  script.checkAfter(24 * 90);
  expect(script.files.size).toBe(4);
  expect(script.post({ kind: 'backup', content: 'x'.repeat(10_000_001) })).toBe(false);
  expect(script.post({ kind: 'backup' })).toBe(false);
});

it('writes when the bot goes silent, once a day, and when it is back', () => {
  const script = ready();
  script.checkAfter(100);
  expect(script.mails).toEqual([]);
  script.beat();
  script.post({ kind: 'backup', content: 'x' });
  script.checkAfter(1);
  expect(script.mails).toEqual([]);
  script.checkAfter(2);
  script.checkAfter(1);
  expect(script.mails).toEqual([expect.stringContaining('non si fa vivo')]);
  script.beat();
  script.checkAfter(0.5);
  script.checkAfter(0.5);
  expect(script.mails.slice(1)).toEqual([expect.stringContaining('funziona di nuovo')]);
});

it('reports missing backups and what the bot could not write in the channel', () => {
  const script = ready();
  script.beat();
  script.checkAfter(0);
  for (let hour = 0; hour < 49; hour += 1) {
    script.beat();
    script.checkAfter(1);
  }
  expect(script.mails).toEqual([expect.stringContaining('Non arriva un backup')]);
  script.post({ kind: 'backup', content: 'x' });
  script.beat(['Il canale non risponde']);
  script.checkAfter(24);
  expect(script.mails[1]).toMatch(/non si fa vivo/);
  script.beat(['Il canale non risponde']);
  script.checkAfter(24);
  script.beat(['Il canale non risponde']);
  script.checkAfter(1);
  expect(script.mails).toHaveLength(3);
});
