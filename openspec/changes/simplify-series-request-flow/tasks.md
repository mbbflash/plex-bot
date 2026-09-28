## 1. Dati Plex

- [x] 1.1 Aggiungere `episodes: number[]` (indici numerati ordinati e senza duplicati) a `PlexSeasonProgress` in `src/domain/plex-availability.ts`
- [x] 1.2 Popolare `episodes` in `summarizeEpisodes` (`src/infrastructure/plex-availability.ts`)
- [x] 1.3 Test in `tests/plex-availability.test.ts`: indici con duplicati e fuori ordine, stagione senza numerazione

## 2. Modello di dominio della serie

- [x] 2.1 Creare `src/domain/series-overview.ts` con l'unione degli indici tra librerie e il calcolo di `SeasonState` (`present` con `missing`/`latest`, `unnumbered`, `absent`, `next`)
- [x] 2.2 Calcolare la griglia `S01…S(L+1)` con il limite dei 12 pulsanti più recenti e il caso "soli speciali" (solo `S01 🆕`)
- [x] 2.3 Calcolare la scorciatoia sull'ultima stagione regolare (variante `missing` oppure `new`)
- [x] 2.4 Calcolare la riga `Tipo:` del log (`🆕`, `⚠️` con elenco, `🔄 dopo Exx`, `❔`) e l'elenco degli episodi mancanti limitato a 10 con "e altri N"
- [x] 2.5 Test unitari del modulo per tutti gli scenari di "Rilevamento degli episodi mancanti", "Stati nella griglia", "Serie con molte stagioni" e "Stagioni su più librerie"

## 3. Testi e tastiere

- [x] 3.1 In `src/bot/series-card-view.ts` (viste pure, separate dai testi statici di `templates.ts`) aggiungere testi e tastiere della scheda della serie (presente, assente, sconosciuta) e della griglia neutra S01–S08
- [x] 3.2 Aggiungere testi e tastiera della scheda della stagione (nuovi episodi, episodi mancanti, stagione assente, senza numerazione, sconosciuta) con "⬅️ Indietro"
- [x] 3.3 Rimuovere `presentSeriesKeyboard`, `retractedLogStatus`, `withLogReference` (se non più usato) e la riga `Rif. #` da `seasonPrompt`, mantenendo il parser tollerante verso i prompt legacy
- [x] 3.4 Test in `tests/series-card-flow.test.ts`, incluso il limite di 64 byte per ogni `callback_data` generato

## 4. Scheda di conferma della serie

- [x] 4.1 In `src/bot/handlers/message-handler.ts` sostituire la scheda della serie con "È questa la serie?", "👍 Sì, è questa" (`sc:tt…`) e "❌ No, cerca ancora" (`retry series`); scheda del film invariata
- [x] 4.2 Aggiornare `tests/message-handler.test.ts`

## 5. Navigazione nel callback handler

- [x] 5.1 Creare `src/bot/series-card.ts` con l'invio o la modifica della scheda della serie e della scheda della stagione, con ripiego su nuovo messaggio se la modifica fallisce; rimuovere `src/bot/season-confirmation.ts`
- [x] 5.2 Instradare `sc:tt…` (nuovo messaggio, rimuovendo la tastiera della scheda IMDb), `sc:tt…:back`, `sc:tt…:pick` e `ss:tt…:N` in `callback-query-handler.ts`
- [x] 5.3 "✏️ Altra stagione" (`season:start:`): rimuovere la tastiera e mostrare il prompt; la risposta al prompt apre la scheda della stagione come nuovo messaggio
- [x] 5.4 Instradare il legacy `season:update:tt…:N[:ref]` alla scheda della stagione e accettare e ignorare il riferimento su `season:start:` e `series-season:`
- [x] 5.5 Rimuovere `releaseSeasonKeyboard` se non più necessario

## 6. Submit

- [x] 6.1 `series:tt…` con serie `present`: inviare la scheda della serie invece dell'esito "non inoltrata", senza log "già soddisfatta"
- [x] 6.2 Aggiungere la riga `Tipo:` al log di creazione e all'aggiornamento su accodamento, calcolata dal controllo finale con `skipRecent`
- [x] 6.3 Rimuovere la chiamata a `retractSatisfiedLog` e il campo `logMsgId` da `RequestData`
- [x] 6.4 Limitare `logSatisfiedRequest` al ramo film; rimuovere `retractSatisfiedLog` da `src/bot/satisfied-log.ts` e `deleteSatisfiedRequest` da `RequestStore` e `SheetRequestStore`

## 7. Test di flusso

- [x] 7.1 Sostituire `tests/present-series-season.test.ts` e `tests/series-flow-refinements.test.ts` con `tests/series-card-flow.test.ts`, incluso lo scenario Lanterns (S01E07 → "🔄 È uscito un nuovo episodio di S01" → richiesta S01 con `Tipo: 🔄 nuovi episodi dopo E07`)
- [x] 7.2 Rimuovere `tests/satisfied-log-retraction.test.ts` e i test di `deleteSatisfiedRequest` in `tests/sheet-request-store.test.ts`
- [x] 7.3 Test dei pulsanti legacy: `series:`, `season:start:…:ref`, `season:update:…`, `series-season:…:ref`
- [x] 7.4 Test di navigazione: modifica dello stesso messaggio, "⬅️ Indietro", ripiego su nuovo messaggio quando la modifica fallisce
- [x] 7.5 Verificare che i test dei film restino invariati e verdi

## 8. Verifica

- [x] 8.1 `npm run check` verde
- [x] 8.2 Aggiornare il README se descrive il flusso delle serie
- [x] 8.3 `openspec validate simplify-series-request-flow` senza errori
