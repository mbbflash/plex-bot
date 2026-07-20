## Why

Quando il flusso di conferma di una richiesta arriva a un esito terminale (contenuto già su Plex, richiesta inoltrata, accodamento a una richiesta esistente), l'utente resta in un vicolo cieco: per farne un'altra deve conoscere e digitare `/start`. Il caso peggiore è "contenuto già disponibile su Plex", dove non parte nulla e l'utente non ha alcuna via d'uscita immediata. Un pulsante di ripartenza riduce l'attrito e rende il flusso ripetibile con un tap.

## What Changes

- Aggiunta di un pulsante inline **"🔎 Fai una nuova richiesta"** (`callback_data: start:new`) su tutti gli esiti terminali del flusso di conferma:
  - contenuto già disponibile su Plex (richiesta non inoltrata);
  - richiesta dell'intero contenuto inoltrata (film/serie);
  - richiesta di stagione inoltrata;
  - accodamento a una richiesta esistente come nuovo utente;
  - utente già presente nella lista di attesa.
- Alla pressione, il pulsante SHALL riprodurre esattamente il comportamento di `/start`: apre il menù iniziale (`template.start` + `startMenuOptions`). Nessun nuovo comando `/richiesta` viene introdotto.
- Rimozione della riga testuale "Vuoi richiedere altri contenuti? Usa il comando /start" dal messaggio di richiesta _completata_, ora ridondante rispetto al pulsante.
- Il pulsante resta attivo sui messaggi storici (è una scorciatoia di navigazione idempotente, non un'azione da consumare).

## Capabilities

### New Capabilities

<!-- Nessuna nuova capability. -->

### Modified Capabilities

- `request-lifecycle`: aggiunta di un requisito che impone la presenza del pulsante di nuova richiesta su tutti gli esiti terminali del flusso di conferma e la rimozione dell'invito testuale duplicato nel messaggio di completamento.

## Impact

- `src/bot/templates.ts`: nuovo helper per la tastiera "nuova richiesta"; modifica del testo `success`.
- `src/bot/handlers/callback-query-handler.ts`: nuovo branch per il callback `start:new`; aggancio della tastiera ai messaggi di esito (`createRequest`, `joinExistingRequest`, caso "già su Plex").
- `src/bot/start-menu.ts`: eventuale riuso di `startMenuOptions`/`template.start` per il branch del callback.
- Test: `tests/callback-query-handler.test.ts` (nuovo callback e presenza tastiera sugli esiti).
- Nessun impatto su storage, comandi Telegram registrati o schema dello Sheet.
