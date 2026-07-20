## Why

Oggi, quando la ricerca IMDb risolve un contenuto già presente su Plex, il bot annuncia subito "È già disponibile su Plex" senza mai mostrare all'utente quale risultato IMDb ha scelto. L'utente non può verificare il match né correggere una risoluzione sbagliata (es. l'Avatar sbagliato), perché il pulsante di conferma non viene mai presentato. Inoltre questi tentativi "a vuoto" non lasciano alcuna traccia: l'admin non sa che qualcuno stava cercando qualcosa che c'era già.

## What Changes

- **Opzione A — controllo Plex spostato alla conferma**: alla ricerca il bot mostra **sempre** la scheda di conferma con il link IMDb e i pulsanti "✅ Richiedi" / "❌ Non cerco questo", **senza** controllare Plex. Il controllo di disponibilità avviene solo quando l'utente preme "✅ Richiedi".
- **BREAKING (comportamento)**: alla ricerca non viene più mostrato immediatamente né l'esito "È già disponibile" né l'avviso "verifica non riuscita" (`unknown`). Entrambi si manifestano ora dopo la conferma. Il messaggio di avanzamento non menziona più il controllo Plex in corso alla ricerca.
- **Log delle richieste già soddisfatte**: quando alla conferma il contenuto risulta `present` (richiesta dell'intero contenuto, `season` vuota), oltre a informare l'utente il bot registra una riga sullo Sheet con `status = 'completata'` e pubblica nel canale di log un messaggio **senza pulsanti** che indica che la richiesta era già soddisfatta. Viene registrato **un tentativo per ogni conferma** (nessuna aggregazione tra utenti diversi).
- Le richieste di **singola stagione** restano fuori da questo tracciamento (scope invariato).

## Capabilities

### New Capabilities

<!-- Nessuna nuova capability: il comportamento resta dentro request-lifecycle. -->

### Modified Capabilities

- `request-lifecycle`: il controllo Plex non avviene più alla ricerca ma solo alla conferma; la scheda di conferma viene mostrata sempre; una richiesta dell'intero contenuto risultata `present` alla conferma viene registrata sullo Sheet come `completata` e notificata nel canale di log senza pulsanti.

## Impact

- `src/bot/handlers/message-handler.ts` — `sendSearchResult`: rimozione del pre-controllo Plex; la scheda di conferma viene sempre inviata.
- `src/bot/handlers/callback-query-handler.ts` — `submitRequest`: nel ramo `present` (con `season` vuota) aggiunta della scrittura riga `completata` e della pubblicazione nel canale di log senza tastiera.
- `src/bot/templates.ts` — eventuale nuova variante di testo per il messaggio di log "già soddisfatta" e adeguamento del messaggio di avanzamento.
- Google Sheet: nuove righe storiche con `status = 'completata'` generate automaticamente (nessuna migrazione di schema).
- Test: `tests/message-handler.test.ts`, `tests/callback-query-handler.test.ts`.
