## 1. Opzione A — controllo Plex solo alla conferma

- [x] 1.1 In `src/bot/handlers/message-handler.ts`, `sendSearchResult`: rimuovere la chiamata `plex.find` e i rami `present`/`unknown`; dopo la risoluzione IMDb inviare sempre la scheda di conferma con `confirmationOptions`.
- [x] 1.2 Adeguare `template.searchProgress` in `src/bot/templates.ts` così che non annunci più il controllo Plex alla ricerca (solo ricerca del titolo).
- [x] 1.3 Verificare che `submitRequest` in `src/bot/handlers/callback-query-handler.ts` resti l'unico punto che chiama `plex.find` e gestisca `present`/`unknown`.

## 2. Registrazione delle richieste già soddisfatte

- [x] 2.1 Aggiungere in `src/bot/templates.ts` il testo del messaggio di canale per una richiesta già soddisfatta (senza tastiera), es. `Stato: ✅ Già soddisfatta (era già su Plex)`.
- [x] 2.2 In `submitRequest`, nel ramo `season === undefined && availability.status === 'present'`, prima del `return`: costruire un `RequestRecord` con `status: 'completata'`, salvarlo con `store.saveRequest`, pubblicare nel canale di log un messaggio senza `template.keyboards.log` e (opzionale) aggiornare `chat_id`/`msg_id` con `store.updateRequest`.
- [x] 2.3 Avvolgere la registrazione in `try/catch` in modo che un errore su Sheet o canale non impedisca il messaggio "È già disponibile" all'utente.
- [x] 2.4 Confermare che le richieste di singola stagione non attraversano questo ramo e restano escluse.

## 3. Test

- [x] 3.1 `tests/message-handler.test.ts`: la scheda di conferma viene mostrata anche quando Plex conterrebbe il titolo; nessun controllo Plex alla ricerca.
- [x] 3.2 `tests/callback-query-handler.test.ts`: alla conferma con `present`, l'utente riceve la disponibilità, viene aggiunta una riga `completata` e pubblicato un messaggio di canale senza pulsanti.
- [x] 3.3 `tests/callback-query-handler.test.ts`: due conferme sullo stesso titolo presente generano due righe `completata` e due messaggi (nessuna aggregazione).
- [x] 3.4 `tests/callback-query-handler.test.ts`: un fallimento di `saveRequest`/pubblicazione non impedisce il messaggio di disponibilità.

## 4. Validazione

- [x] 4.1 Eseguire `openspec validate defer-plex-check-and-log-satisfied --strict` e correggere eventuali problemi.
- [x] 4.2 Eseguire lint, type-check e la suite di test.
