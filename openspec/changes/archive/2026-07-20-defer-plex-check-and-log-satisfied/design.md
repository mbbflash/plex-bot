## Context

Il flusso attuale controlla Plex due volte: in `sendSearchResult` ([message-handler.ts:68-97](../../../src/bot/handlers/message-handler.ts)) prima di mostrare la scheda, e di nuovo in `submitRequest` ([callback-query-handler.ts:132-139](../../../src/bot/handlers/callback-query-handler.ts)) quando l'utente conferma. Nel ramo "presente" alla ricerca il bot annuncia subito la disponibilità e non mostra mai il pulsante "Richiedi" né il link IMDb confermabile, impedendo all'utente di verificare o correggere il match. Il ramo "presente" alla conferma già esiste e già blocca la creazione della riga, ma non lascia traccia del tentativo.

## Goals / Non-Goals

**Goals**

- Mostrare sempre la scheda di conferma (link IMDb + pulsanti) alla ricerca, senza controllare Plex.
- Eseguire il controllo Plex una sola volta, alla conferma.
- Registrare ogni tentativo di richiesta su contenuto già presente come riga `completata` sullo Sheet e come messaggio senza pulsanti nel canale di log.

**Non-Goals**

- Nessuna nuova via di stato: si riusa `completata`, nessun nuovo valore in `RequestStatus`.
- Le richieste di singola stagione restano escluse dal tracciamento.
- Nessuna aggregazione/deduplicazione dei tentativi già-soddisfatti (una riga per conferma).
- Nessuna modifica allo schema del Google Sheet.

## Decisions

**1. Rimozione del pre-controllo Plex in `sendSearchResult`.**
Si elimina la chiamata `plex.find` e il ramo `present`/`unknown` in `sendSearchResult`: dopo la risoluzione IMDb il bot invia sempre `confirmationOptions`. Il messaggio di avanzamento (`template.searchProgress`) va adeguato per non promettere più il controllo Plex.

- _Alternativa scartata_: scheda "presente" dedicata (Opzione B). Scartata su scelta dell'utente a favore della semplicità e del riuso del controllo già esistente alla conferma.

**2. Il controllo alla conferma resta l'unico punto di verità.**
`submitRequest` continua a chiamare `plex.find` e a gestire `present`/`unknown`. Non serve logica di riuso di un esito recente: la ricerca non produce più un esito da riutilizzare, quindi il controllo alla conferma è sempre fresco.

**3. Registrazione già-soddisfatta nel ramo `present` di `submitRequest`.**
Nel punto in cui oggi si fa `sendMessage(..., formatAvailability(availability)); return;` (solo `season === undefined`), si aggiunge, prima del return:

- costruzione di un `RequestRecord` (via `buildRequestRecord`) con `status: 'completata'`;
- `store.saveRequest(record)`;
- pubblicazione nel canale di log di un messaggio **senza** `template.keyboards.log`, con testo dedicato (es. `Stato: ✅ Già soddisfatta (era già su Plex)`), eventualmente aggiornando `chat_id`/`msg_id` con `store.updateRequest`.
  Tutto avvolto in `try/catch` che non blocca il messaggio di disponibilità all'utente (stesso pattern di `completeMissingMetadata`).

**4. Riuso di `completata`, nessun nuovo stato.**
La riga appare come "✅ Completata" in `/richieste` e nel canale, coerente con gli stati canonici esistenti. Il testo del messaggio di canale distingue il caso "già soddisfatta" solo a livello di copy, non di stato persistito.

**5. Ordine: il controllo `present` avviene prima di `store.getRow`.**
Poiché il ramo `present` ritorna prima della deduplicazione, ogni conferma su contenuto presente genera una nuova riga `completata` indipendente — esattamente il comportamento "un tentativo per conferma" richiesto. Le righe `completata` sono chiuse e ignorate da `findOpenRow`, quindi non interferiscono con le richieste normali future.

## Risks / Trade-offs

- **Il pulsante "Richiedi" appare anche per contenuti presenti** → l'utente preme e riceve "già disponibile" come secondo messaggio (click "a vuoto"). Accettato: è il costo dell'Opzione A, in cambio della verificabilità del match IMDb.
- **Possibile rumore nel canale di log** se lo stesso titolo presente viene richiesto molte volte → una riga/messaggio per tentativo. Accettato per volontà esplicita (segnale di domanda). Se in futuro diventasse eccessivo, si potrà aggregare.
- **Perdita dell'avviso `unknown` alla ricerca** → l'avviso compare solo alla conferma. Coerente con l'Opzione A; già coperto dai test della conferma.
- **Scrittura Sheet/canale fallita** → mitigata da `try/catch`: l'utente vede comunque la disponibilità.

## Migration Plan

Nessuna migrazione dati. Le nuove righe `completata` si accumulano naturalmente. Rollback = ripristino delle due funzioni modificate; le righe già create restano valide come storico.

## Open Questions

- Copy esatto del messaggio di canale per la richiesta già soddisfatta (da rifinire in `templates.ts`), incluso se includere `Libreria`/`Aggiunto il` dai dettagli di `availability`.
- Se il messaggio di canale debba o meno linkare i dettagli di libreria oltre allo stato.
