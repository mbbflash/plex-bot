import type { CallbackQuery } from 'grammy/types';
import { compareSeasonIntent, seasonAction, SeasonContext } from '../../domain/season-intent';
import { plexCheckOptions } from '../../domain/plex-availability';
import { isClosed, requesterIds } from '../../domain/request';
import { tryDeliverRequestLog } from '../request-log-delivery';
import { showSeasonCard } from '../series-card';
import { newRequestKeyboard } from '../templates';
import type { ResolvedDependencies } from '../types';
import { submitRequest } from './request-submission';

const closedConsent = async (
  context: SeasonContext,
  dependencies: ResolvedDependencies
): Promise<boolean> => {
  if (context.requestId) {
    const existing = await dependencies.store.getRow({ request_id: context.requestId });
    if (!existing || isClosed(existing)) {
      await dependencies.api.sendMessage(
        context.chatId,
        'La richiesta da ampliare è già chiusa. Riapri la scheda.',
        newRequestKeyboard
      );
      return true;
    }
  }
  return false;
};

const replaySeasonContext = async (
  query: CallbackQuery,
  context: SeasonContext,
  dependencies: ResolvedDependencies
): Promise<boolean> => {
  const consumed = await dependencies.store.getRow({ action_id: seasonAction(context.token) });
  if (consumed && isClosed(consumed)) {
    await dependencies.api.sendMessage(
      context.chatId,
      'Questa scelta riguarda una richiesta già chiusa. Riapri la scheda per una nuova richiesta.',
      newRequestKeyboard
    );
    return true;
  }
  if (consumed && requesterIds(consumed.users).includes(String(query.from.id))) {
    const delivered = await tryDeliverRequestLog(consumed, dependencies);
    await dependencies.api.sendMessage(
      context.chatId,
      delivered
        ? 'Questa scelta è già registrata. Fai già parte della lista; controlla /richieste.'
        : 'Questa scelta è registrata. L’inoltro è ancora in attesa; controlla /richieste.',
      newRequestKeyboard
    );
    return true;
  }
  return false;
};

export const handleSeasonIntent = async (
  query: CallbackQuery,
  dependencies: ResolvedDependencies
): Promise<boolean> => {
  if (!query.data?.startsWith('sr:')) {
    return false;
  }
  if (!query.message) {
    return true;
  }
  const chatId = query.message.chat.id;
  const token = query.data.slice(3);
  let context: SeasonContext | undefined;
  if (/^[\da-f-]{36}$/.test(token)) {
    context = await dependencies.store.getSeasonContext?.(token);
  }
  if (!context || context.chatId !== chatId || context.expiresAt <= Date.now()) {
    await dependencies.api.sendMessage(
      chatId,
      'Questa scelta è scaduta o non è valida in questa chat. Riapri la scheda per confermare la richiesta.',
      newRequestKeyboard
    );
    return true;
  }
  if (await replaySeasonContext(query, context, dependencies)) {
    return true;
  }
  if (await closedConsent(context, dependencies)) {
    return true;
  }
  const { imdbId, season } = context.intent;
  const availability = await dependencies.plex.find(
    imdbId,
    'series',
    plexCheckOptions(dependencies.metadata, imdbId, 'series', { skipRecent: true })
  );
  const comparison = compareSeasonIntent(context.intent, availability);
  if (comparison === 'satisfied') {
    await dependencies.api.sendMessage(
      chatId,
      'Gli episodi che avevi selezionato sono già su Plex. Non serve inoltrare questa richiesta.',
      newRequestKeyboard
    );
  } else if (comparison === 'changed') {
    await dependencies.api.sendMessage(
      chatId,
      'La disponibilità è cambiata. Conferma cosa ti serve dalla scheda aggiornata.'
    );
    await showSeasonCard(dependencies, {
      chatId,
      editMessageId: query.message.message_id,
      imdbId,
      season,
      availability,
    });
  } else {
    await submitRequest(
      query,
      { imdbId, type: 'series', season, context, availability },
      dependencies
    );
  }
  return true;
};
