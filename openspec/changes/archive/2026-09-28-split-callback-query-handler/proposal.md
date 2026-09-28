## Why

`src/bot/handlers/callback-query-handler.ts` è l'unico file del progetto che disattiva `max-lines`. Una sola classe contiene tre flussi indipendenti:

- il pannello amministrativo del canale di log;
- l'invio di una richiesta;
- la navigazione tra le schede della serie.

Chi modifica uno dei tre deve leggere anche gli altri due, e i test non possono coprirli separatamente. Dopo la pulizia di `cleanup-duplication-and-dead-code` i flussi usano già helper condivisi, quindi si possono separare spostando codice senza riscriverlo.

## What Changes

Refactoring senza cambi di comportamento.

- **Pannello admin** → `src/bot/handlers/log-channel-handler.ts`: cambio di stato, aggiornamento del messaggio, notifica ai richiedenti.
- **Invio della richiesta** → `src/bot/handlers/request-submission.ts`: lettura dei dati della callback, controllo Plex, creazione o join, contenuto già presente.
- **Navigazione della serie** → `src/bot/handlers/series-navigation.ts`: scheda della serie, griglia, scheda della stagione, pulsanti legacy, "Altra stagione".
- **`callback-query-handler.ts`** resta come router: risponde alla callback e passa l'azione al primo flusso che la riconosce, nello stesso ordine di oggi. La classe sparisce, così come la deroga a `max-lines`.

Non-goal:

- rimuovere callback o testi legacy;
- cambiare testi, formati o l'ordine di instradamento.

## Capabilities

### New Capabilities

<!-- Nessuna. -->

### Modified Capabilities

- `request-lifecycle`: rende esplicito come requisito l'ordine di instradamento già in uso. Le callback del canale di log sono solo azioni amministrative. Il comportamento non cambia.

## Impact

- `src/bot/handlers/callback-query-handler.ts` (ridotto a router) e tre nuovi moduli in `src/bot/handlers/`.
- Nessun test esistente cambia: tutti passano da `createCallbackQueryHandler`.
