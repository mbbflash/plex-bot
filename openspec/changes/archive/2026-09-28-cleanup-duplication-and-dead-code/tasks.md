## 1. Codice morto e tipi

- [x] 1.1 Rimuovere `formatRequestList` e il suo test
- [x] 1.2 Rimuovere i template `searchFail` e `myRequests`
- [x] 1.3 Sostituire `PlexContentType` con `ContentType`
- [x] 1.4 Usare `metadataUnavailable()` al posto dei letterali `{ status: 'unavailable' }` in `src`

## 2. Helper condivisi

- [x] 2.1 Creare `src/domain/episode-code.ts` e usarlo per tutti i codici `Sxx`/`Exx`/`SxxEyy`
- [x] 2.2 Creare `src/bot/log-message.ts` e usarlo in creazione, join, `/resend` e satisfied-log
- [x] 2.3 Creare `isMessageNotModified` in `telegram-messages.ts` e usarlo in series-card e request-history-handler
- [x] 2.4 Creare `isTimeoutError` e usarlo nei tre moduli Plex
- [x] 2.5 Creare `src/bot/metadata-lookup.ts` e usarlo in callback handler ed enrichment
- [x] 2.6 Usare `REQUEST_HISTORY_PAGE_SIZE` ovunque, anche nel limite dell'enrichment
- [x] 2.7 Unire i prompt "correggi il nome" in un builder unico
- [x] 2.8 Unire `clearCallbackKeyboard` e `deleteCallbackMessage`

## 3. Dipendenze

- [x] 3.1 Creare `withDefaultDependencies` e applicarla ai punti d'ingresso degli handler
- [x] 3.2 Rimuovere i `??` sui default da handler, series-card e request-history
- [x] 3.3 Semplificare `src/index.ts`

## 4. Verifica

- [x] 4.1 Test del formato unico del log (scrittura e rilettura)
- [x] 4.2 `npm run check` verde senza modificare le aspettative dei test esistenti
