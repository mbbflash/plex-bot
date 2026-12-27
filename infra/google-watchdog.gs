/**
 * Guardiano del bot, da incollare in un progetto di script.google.com; uno per ogni bot.
 * Conserva i backup cifrati su Google Drive e scrive una email se il bot smette di farsi vivo.
 * La guida è in docs/cloudflare-staging.md. Non serve altro codice né alcun costo.
 */
// `npm run backup:setup` prepara una copia locale con il segreto già inserito.
const SECRET = 'INCOLLA_QUI_IL_SEGRETO';

const FOLDER_NAME = 'Plex bot backup';
const HOUR = 60 * 60 * 1000;
const SILENCE = 2 * HOUR;
const BACKUP_AGE = 48 * HOUR;
const REMIND = 24 * HOUR;
const KEEP_DAYS = 30;
/** Se i backup si fermano, gli ultimi restano comunque. */
const KEEP_FILES = 3;
const MAX_LENGTH = 10 * 1000 * 1000;
const BACKUP_NAME = /^plex-bot-(\d{4}-\d{2}-\d{2})\.backup\.enc\.json$/;

/** Da avviare a mano una volta, prima di pubblicare lo script. Ripeterla non perde nulla. */
function setup() {
  if (!/^[a-f0-9]{64}$/.test(SECRET)) {
    throw new Error('Inserisci prima il segreto nella costante SECRET');
  }
  const state = PropertiesService.getScriptProperties();
  if (!state.getProperty('folder')) {
    state.setProperty('folder', DriveApp.createFolder(FOLDER_NAME).getId());
  }
  ScriptApp.getProjectTriggers().forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('check').timeBased().everyHours(1).create();
  email('Guardiano del bot attivo', 'Le email arrivano. Ora pubblica lo script come app web.');
}

/** Riceve i messaggi del bot. Senza il segreto giusto non fa e non rivela nulla. */
function doPost(event) {
  try {
    const message = JSON.parse(event.postData.contents);
    if (!sameSecret(message.secret)) {
      return answer(false);
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(20 * 1000);
    try {
      return answer(receive(message));
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    // Il messaggio non va nel registro: contiene il segreto.
    console.error(`Messaggio non elaborato: ${error.name}`);
    return answer(false);
  }
}

function receive(message) {
  const state = PropertiesService.getScriptProperties();
  if (message.kind === 'ping') {
    // Conferma che setup() è stata eseguita.
    return Boolean(state.getProperty('folder'));
  }
  if (message.kind === 'heartbeat') {
    const problems = Array.isArray(message.problems) ? message.problems : [];
    state.setProperties({
      beat: String(Date.now()),
      problems: JSON.stringify(problems.slice(0, 10).map((text) => String(text).slice(0, 300))),
    });
    return true;
  }
  if (message.kind === 'backup') {
    return saveBackup(message.content, state);
  }
  return false;
}

/** Un file al giorno, con la data di Google; un secondo backup sostituisce quello del giorno. */
function saveBackup(content, state) {
  if (typeof content !== 'string' || !content || content.length > MAX_LENGTH) {
    return false;
  }
  const folder = DriveApp.getFolderById(state.getProperty('folder'));
  const day = new Date().toISOString().slice(0, 10);
  const name = `plex-bot-${day}.backup.enc.json`;
  const saved = folder.getFilesByName(name);
  if (saved.hasNext()) {
    saved.next().setContent(content);
  } else {
    folder.createFile(name, content, 'application/json');
  }
  state.setProperty('backup', String(Date.now()));
  return true;
}

/** Ogni ora, da sola: funziona anche quando il bot o Cloudflare sono fermi. */
function check() {
  const state = PropertiesService.getScriptProperties();
  const beat = Number(state.getProperty('beat'));
  if (!beat) {
    // Il bot non si è ancora presentato.
    return;
  }
  const now = Date.now();
  const problems = [];
  if (now - beat > SILENCE) {
    problems.push('Il bot non si fa vivo da almeno due ore. Potrebbe essere fermo');
  } else {
    // Problemi che il bot non è riuscito a scrivere nel suo canale.
    problems.push(...JSON.parse(state.getProperty('problems') || '[]'));
  }
  const firstSeen = Number(state.getProperty('since')) || now;
  state.setProperty('since', String(firstSeen));
  if (now - Math.max(firstSeen, Number(state.getProperty('backup'))) > BACKUP_AGE) {
    problems.push('Non arriva un backup da almeno due giorni');
  }
  tell(problems, state, now);
  removeOld(state, now);
}

/** Una email all'inizio, una al giorno finché dura e una quando è tutto a posto. */
function tell(problems, state, now) {
  const told = Number(state.getProperty('told'));
  if (problems.length && now - told >= REMIND) {
    email('Il bot ha un problema', problems.map((text) => `- ${text}`).join('\n'));
    state.setProperty('told', String(now));
  } else if (!problems.length && told) {
    email('Il bot funziona di nuovo', 'I problemi segnalati sono risolti.');
    state.deleteProperty('told');
  }
}

/** Sposta nel cestino i backup vecchi; tocca solo i file con il nome che usa questo script. */
function removeOld(state, now) {
  const files = DriveApp.getFolderById(state.getProperty('folder')).getFiles();
  const backups = [];
  while (files.hasNext()) {
    const file = files.next();
    const match = BACKUP_NAME.exec(file.getName());
    if (match) {
      backups.push({ file, day: match[1] });
    }
  }
  const oldest = new Date(now - KEEP_DAYS * 24 * HOUR).toISOString().slice(0, 10);
  backups
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(KEEP_FILES)
    .filter(({ day }) => day < oldest)
    .forEach(({ file }) => file.setTrashed(true));
}

function email(subject, body) {
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), `[Plex bot] ${subject}`, body);
}

/** Il confronto delle impronte non rivela quanti caratteri sono giusti. */
function sameSecret(value) {
  const digest = (text) =>
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text).join(',');
  return (
    typeof value === 'string' && /^[a-f0-9]{64}$/.test(SECRET) && digest(value) === digest(SECRET)
  );
}

function answer(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok })).setMimeType(
    ContentService.MimeType.JSON
  );
}
