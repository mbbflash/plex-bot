## Why

Con la change `defer-plex-check-and-log-satisfied` (commit `a48cb2d`) il messaggio "già disponibile su Plex" è stato spostato dalla ricerca alla conferma. Il pulsante "📺 Richiedi una stagione", che la spec `season-requests` prevede sull'esito di una serie già presente, non è stato spostato con lui. Chi vede che una serie è su Plex ma che manca un episodio recente (es. `S01E06`) arriva così a un vicolo cieco: l'unico pulsante disponibile è "🔎 Fai una nuova richiesta" e un testo libero come "Manca Ep 6" non viene riconosciuto. Inoltre, quel tentativo viene registrato nel canale di log come "già soddisfatto", anche se l'utente stava segnalando qualcosa che mancava.

## What Changes

- Sull'esito "già disponibile" di una **serie**, la tastiera diventa:
  - `🔄 Nuovi episodi Sxx`, dove `Sxx` è l'ultima stagione regolare presente su Plex (massimo tra tutte le librerie). Porta direttamente alla conferma stagionale esistente (copertura corrente + "✅ Richiedi/aggiorna Sxx"), senza dover digitare la stagione. Non compare se su Plex ci sono soltanto speciali.
  - `📺 Altra stagione`: apre il prompt stagionale esistente.
  - `🔎 Fai una nuova richiesta`: invariato.
- L'esito "già disponibile" dei **film** resta invariato: c'è solo il pulsante di nuova richiesta.
- **Ritiro del log "già soddisfatta"**: il log continua a essere scritto subito (riga `completata` sullo Sheet + messaggio senza pulsanti nel canale). Se l'utente conferma una richiesta stagionale nata da quell'esito (tramite `🔄 Nuovi episodi` o `📺 Altra stagione`, anche dopo "✏️ Cambia stagione"), il bot cancella il messaggio nel canale e la relativa riga dallo Sheet. Il ritiro avviene alla conferma, non alla pressione del pulsante: se l'utente abbandona il flusso, il log resta.
- Il riferimento al messaggio di log viaggia nei `callback_data` e nel testo del prompt stagionale. Pulsanti e prompt legacy privi di riferimento continuano a funzionare senza ritiro.
- La riga ritirata viene cancellata solo se corrisponde al messaggio di log, all'IMDb ID, al richiedente e ha `status = 'completata'`. Un riferimento manipolato non può quindi cancellare altre righe.
- Si aggiungono i test mancanti sulla tastiera dell'esito "già disponibile" (serie e film) che avrebbero intercettato la regressione.

## Capabilities

### New Capabilities

<!-- Nessuna. -->

### Modified Capabilities

- `season-requests`: la selezione della stagione su una serie già presente avviene dall'esito della conferma, con scorciatoia sull'ultima stagione regolare e opzione per un'altra stagione. La conferma stagionale originata da quell'esito ritira il log "già soddisfatta".
- `request-lifecycle`: il log delle richieste già soddisfatte memorizza il riferimento al messaggio di log e diventa ritirabile. L'esito "già disponibile" di una serie non ha più un unico pulsante.

## Impact

- `src/bot/handlers/callback-query-handler.ts`:
  - ramo `present` di `submitRequest`: ordine log→messaggio utente e nuova tastiera per le serie;
  - `logSatisfiedRequest`: memorizzazione di `chat_id`/`msg_id` sulla riga;
  - nuove callback `season:update:*`;
  - `season:start` e `series-season` con riferimento opzionale;
  - ritiro best-effort dopo creazione o accodamento stagionale.
- `src/bot/handlers/message-handler.ts`: `seasonImdbIdFromReply`/`sendSeasonConfirmation` propagano il riferimento dal prompt alla conferma e a "✏️ Cambia stagione".
- `src/bot/templates.ts`: `seasonPrompt` con riferimento opzionale; testi dei nuovi pulsanti.
- `src/domain/plex-format.ts` (o `plex-availability.ts`): funzione pura che calcola l'ultima stagione regolare presente.
- `src/infrastructure/sheet-request-store.ts`: nuovo metodo `RequestStore` per cancellare una riga "già soddisfatta" identificata dal messaggio di log.
- Telegram: il bot usa `deleteMessage` nel canale di log, con fallback su `editMessageText` se la cancellazione non riesce.
- Test: `tests/callback-query-handler.test.ts`, `tests/message-handler.test.ts`, test dello store e del dominio Plex.
