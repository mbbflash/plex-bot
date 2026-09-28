## Why

Dopo il rilascio di `restore-season-request-on-present-series`, una verifica completa del flusso delle serie ha trovato alcune incoerenze.

- **Etichette**: la stessa azione si chiama "📺 Richiedi una stagione" sulla scheda e "📺 Altra stagione" sull'esito. Inoltre "✅ Richiedi" non dice che si sta chiedendo l'intera serie.
- **Pulsante perso**: premendo un pulsante stagionale sull'esito "già disponibile" sparisce anche "🔎 Fai una nuova richiesta".
- **Stagione successiva**: chi vuole la stagione successiva, non ancora su Plex, deve scriverne il numero a mano.
- **Controllo non aggiornato**: il controllo Plex alla conferma stagionale riusa quasi sempre l'esito in cache del controllo precedente. La spec chiede invece un controllo aggiornato, ma `forceRefresh` non è mai stato passato: è un bug che precede questa change.
- **Testo di ripiego**: il messaggio "↪️ Ritirata" perde la riga del creatore.

## What Changes

- Etichette coerenti:
  - Scheda di conferma di una serie: "✅ Richiedi la serie" e "📺 Stagione o episodi mancanti".
  - Esito "già disponibile": "📺 Altra stagione o episodi" al posto di "📺 Altra stagione".
  - Conferma stagionale: "✅ Richiedi Sxx / episodi mancanti" al posto di "✅ Richiedi/aggiorna Sxx".
  - Il prompt della stagione spiega che, per gli episodi mancanti, si indica la stagione a cui appartengono.
  - Il pulsante dei film resta "✅ Richiedi".
- Nuova scorciatoia "🆕 Nuova stagione Syy" sull'esito "già disponibile" di una serie, dove `Syy` è la stagione successiva all'ultima regolare presente. Porta alla conferma stagionale come "🔄 Nuovi episodi" e propaga il riferimento al log "già soddisfatta".
- Quando l'utente preme un pulsante stagionale sull'esito "già disponibile", la tastiera viene sostituita dal solo "🔎 Fai una nuova richiesta" invece di essere svuotata.
- Il controllo Plex eseguito alla conferma di una richiesta stagionale ignora la cache degli esiti recenti. L'inventario completo delle librerie non viene ricaricato: gli episodi vengono già riletti da Plex a ogni controllo non servito dalla cache.
- Il testo di ripiego del ritiro mantiene la riga `Creatore: @username`.

Non-goal: richieste per singolo episodio (per esempio una colonna `episode` sullo Sheet), da valutare in una change separata. Il log "già soddisfatta" continua a essere scritto subito e ritirato alla conferma stagionale, perché il bot non conserva stato tra un messaggio e l'altro. Le righe già soddisfatte restano visibili come "Completata" in `/richieste`.

## Capabilities

### New Capabilities

<!-- Nessuna. -->

### Modified Capabilities

- `season-requests`:
  - etichette dei pulsanti stagionali e della conferma, che nominano gli episodi mancanti;
  - indicazione per gli episodi mancanti nel prompt della stagione;
  - scorciatoia "Nuova stagione";
  - conservazione del pulsante di nuova richiesta;
  - riferimento propagato anche dalla nuova scorciatoia;
  - controllo finale che ignora la cache degli esiti recenti invece di un refresh forzato non implementato.
- `request-lifecycle`:
  - etichetta del pulsante di richiesta della serie intera sulla scheda di conferma;
  - testo di ripiego del ritiro con il creatore;
  - scenario del ritiro rinominato.

## Impact

- `src/bot/handlers/message-handler.ts`: etichette della scheda di conferma.
- `src/bot/templates.ts`: `presentSeriesKeyboard` con la nuova scorciatoia e l'etichetta aggiornata; `seasonPrompt` con l'indicazione per gli episodi mancanti.
- `src/bot/season-confirmation.ts`: etichetta del pulsante di conferma.
- `src/bot/handlers/callback-query-handler.ts`:
  - sostituzione della tastiera sull'esito "già disponibile";
  - opzione di bypass della cache nel controllo della conferma stagionale;
  - username passato al ritiro.
- `src/domain/plex-availability.ts` e `src/infrastructure/plex-availability.ts`: nuova opzione `skipRecent` di `find`.
- `src/bot/satisfied-log.ts`: testo di ripiego con il creatore.
- Test: `tests/present-series-season.test.ts`, `tests/satisfied-log-retraction.test.ts`, `tests/plex-availability.test.ts`, `tests/message-handler.test.ts`.
