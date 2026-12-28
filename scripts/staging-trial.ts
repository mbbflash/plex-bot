import type { Bot } from 'grammy';
import { PlexClient } from '../src/infrastructure/plex-client';
import { LivePlexServerStatus } from '../src/infrastructure/plex-server-status';
import { assert } from './checks';
import type { DeployConfig } from './deploy-config';
import { summarize } from './job-summary';
import { logLine, watchLogs, type LogCount } from './log-watch';
import { exercise, expectedRequests, plan, waitReport, type Timing } from './staging-exercise';
import { staging } from './target';

/** Chiesto da qui e non dal bot: dice se Plex era spento durante la prova. */
export const plexAnswers = async (config: DeployConfig): Promise<boolean | undefined> => {
  if (!config.plexToken) {
    return undefined;
  }
  const client = new PlexClient({
    baseUrl: config.plexBaseUrl || undefined,
    token: config.plexToken,
    discoveryToken: config.plexToken,
    allowRelay: false,
    machineId: config.plexMachineId,
    movieLibraryIds: [],
    showLibraryIds: [],
  });
  return (await new LivePlexServerStatus(client).check()) === 'up';
};

/**
 * Il bot deve funzionare anche con Plex spento, quindi quello da solo non ferma la produzione.
 * Il riepilogo lo dice, perché in quel caso le risposte di Plex non sono state provate.
 */
export const verdict = (timings: Timing[], logs: LogCount, plex: boolean | undefined) => {
  const done = timings.filter(({ ok }) => ok).length;
  const real = logs.delivered >= expectedRequests;
  const passed = done === plan.length && real && logs.complete && !logs.errors;
  const off = {
    title: passed ? ', con Plex spento' : '',
    line: passed
      ? '⚠️ Plex non rispondeva. Il bot funziona, ma le risposte di Plex non sono state provate; con il computer di Plex acceso rilancia la prova se la modifica riguarda Plex'
      : '⚠️ Anche Plex non rispondeva. Il bot deve reggere lo stesso, quindi è un errore da guardare; accendi il computer di Plex e rilancia per capire se dipende da quello',
  };
  return {
    passed,
    lines: [
      `## ${passed ? '✅ Prova superata' : '❌ Prova non superata'}${plex === false ? off.title : ''}`,
      '',
      `- ${done === plan.length ? '✅' : '❌'} Operazioni riuscite; ${done} su ${plan.length}`,
      ...timings
        .filter(({ ok }) => !ok)
        .map(({ name, ms, problem }) => `  - ${name} ${problem}, dopo ${ms} ms`),
      `- ${real ? '✅' : '❌'} Richieste create e arrivate nel canale; ${logs.delivered} su ${expectedRequests}`,
      `- ${logLine(logs)}`,
      ...(plex === undefined ? [] : [`- ${plex ? '✅ Plex rispondeva' : off.line}`]),
      '',
      '| Operazione | Volte | Mediana ms | Massimo ms |',
      '| --- | --- | --- | --- |',
      ...waitReport(timings).map((row) => `| ${Object.values(row).join(' | ')} |`),
    ],
  };
};

/** Usa il bot appena pubblicato come una persona e controlla che non scriva errori. */
export const tryStaging = async (bot: Bot, config: DeployConfig, url: string): Promise<void> => {
  const stop = await watchLogs(config.accountId, staging.worker);
  let timings: Timing[] = [];
  let logs: LogCount;
  try {
    timings = await exercise(bot, config, url);
  } finally {
    logs = await stop();
  }
  const { passed, lines } = verdict(timings, logs, await plexAnswers(config));
  summarize(lines);
  assert(passed, 'The staging bot did not pass its trial; the summary of this run says why');
};
