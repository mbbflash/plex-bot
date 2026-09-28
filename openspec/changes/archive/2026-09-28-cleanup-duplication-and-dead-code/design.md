## Context

Il bot ha circa 3.000 righe in `src`, divise in domain, infrastructure e bot. I flussi sono cresciuti per change successive, e alcune logiche sono state copiate invece di essere condivise. Il comportamento è coperto da test di handler e di dominio. Il refactoring deve lasciarli verdi senza cambiarne le aspettative.

## Goals / Non-Goals

**Goals:**

- Una sola implementazione per ogni logica duplicata.
- Nessun export morto in `src`.
- Default delle dipendenze applicati in un solo punto.

**Non-Goals:**

- Split del callback handler (change successiva).
- Qualsiasi cambio di testo, callback o formato persistito.

## Decisions

- **Testo del log in `src/bot/log-message.ts`.** `formatLogMessage(request, { users, kind?, coverage? })` produce le righe `Creatore`, `Richiede`, `Stagione`, `Tipo`, `Copertura Plex`, `Utenti in attesa` e `Stato`, nello stesso ordine di oggi. Il messaggio "già soddisfatta" ha una struttura diversa (niente utenti, stato fisso, dettagli di disponibilità), quindi usa un secondo formatter nello stesso modulo. Anche `requestKeyFromLog` si sposta qui, così scrittura e rilettura del formato stanno nello stesso modulo.
- **Default risolti da `withDefaultDependencies` in `src/bot/dependencies.ts`.** Chiamarla due volte dà lo stesso risultato. La chiamano i punti d'ingresso degli handler: `createMessageHandler`, `createCallbackQueryHandler` e `handleRequestHistoryCallback`, che i test usano direttamente. Il tipo interno `ResolvedDependencies` ha `metadata`, `plex` e `plexStatus` obbligatori, quindi le funzioni interne non hanno più `??`.
  - Alternativa scartata: rendere obbligatori i campi di `HandlerDependencies`. Avrebbe costretto a toccare circa 50 costruzioni nei test, senza benefici a runtime.
  - Con questa scelta l'import di `infrastructure/imdb` dal livello bot resta in un solo file.
- **Codici stagione ed episodio in `src/domain/episode-code.ts`.** Contiene `formatSeason`, `formatEpisodeNumber` e `formatEpisodeCode`. Gli import puntano direttamente al nuovo modulo, senza re-export da `request.ts`.
- **Metadati condivisi in `src/bot/metadata-lookup.ts`.**
  - `findMetadata(provider, imdbId, types)` prova i tipi in ordine e trasforma eccezioni e risultati non disponibili in `metadataUnavailable()`.
  - `completeMissingMetadata(row, types, { store, metadata })` restituisce la riga arricchita e salva in modo best-effort.
  - L'enrichment della cronologia e il join di una richiesta esistente usano entrambi queste due funzioni.
- **Helper Telegram in `src/bot/telegram-messages.ts`.**
  - `isMessageNotModified(error)` legge `error.message`, o `String(error)` se l'errore non è un `Error`. Copre entrambe le varianti attuali.
  - `clearInlineKeyboard(api, chatId, messageId)` rimuove i pulsanti in modo best-effort e sostituisce le due copie identiche del callback handler.
- **Timeout Plex.** `isTimeoutError(error)` sta in `plex-client-error.ts`, usata dai tre moduli dell'infrastruttura.
- **Page size.** `REQUEST_HISTORY_PAGE_SIZE` è l'unica costante, usata anche dal formatter e dall'enrichment. L'enrichment mantiene il proprio limite, che è parte del suo contratto e ha un test dedicato.
- **Prompt "correggi il nome".** Un unico builder `retryPrompt(lead, subject?)` in `templates.ts`. I testi prodotti restano identici byte per byte.

## Risks / Trade-offs

- [Un testo cambia per errore durante l'estrazione] → i test degli handler controllano i testi esatti; in più, confronto manuale del diff sui template.
- [Il fallback metadati usato in cronologia (entrambi i tipi per le righe legacy) finisce anche nel join, che conosce il tipo] → il chiamante passa sempre l'elenco dei tipi in modo esplicito.
