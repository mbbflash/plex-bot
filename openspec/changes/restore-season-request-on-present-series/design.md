## Context

La change `defer-plex-check-and-log-satisfied` ha spostato l'esito "già disponibile" da `sendSearchResult` a `submitRequest` ([callback-query-handler.ts](../../../src/bot/handlers/callback-query-handler.ts)). Il vecchio ramo `present` delle serie allegava la tastiera `season:start:<imdbId>`. Il nuovo ramo usa soltanto `template.newRequestKeyboard`. La spec `season-requests` ("Serie già presente") non è quindi più rispettata, e nessun test verifica la tastiera di quell'esito.

Nello stesso ramo, `logSatisfiedRequest` scrive una riga `completata` e pubblica un messaggio senza pulsanti nel canale, ma non salva sulla riga `chat_id`/`msg_id`. Inoltre `RequestStore` lavora solo su righe aperte (`findOpenRow`) e non ha un modo per trovare o cancellare una riga chiusa.

Il bot è una Lambda senza stato di conversazione. Tutto quello che deve passare da un passo al successivo viaggia nei `callback_data` (massimo 64 byte) o nel testo di un prompt `force_reply`, come già succede per l'IMDb ID in `seasonPrompt`.

## Goals / Non-Goals

**Goals:**

- Offrire dall'esito "già disponibile" di una serie una scorciatoia a un tocco per l'ultima stagione regolare e un accesso al prompt per un'altra stagione.
- Ritirare il log "già soddisfatta" (messaggio nel canale + riga Sheet) quando l'utente conferma una richiesta stagionale originata da quell'esito.
- Mantenere compatibili i pulsanti e i prompt già presenti nelle chat.
- Coprire con test la tastiera dell'esito `present`.

**Non-Goals:**

- Riconoscere testo libero ("Manca Ep 6") o richieste per singolo episodio.
- Determinare da fonti esterne se esistono davvero episodi nuovi.
- Aggregare o deduplicare i log "già soddisfatta".
- Modificare il flusso dei film o l'esito `unknown`/`absent`.
- Ritirare il log quando la richiesta stagionale parte da un flusso diverso, per esempio da una nuova ricerca.

## Decisions

### 1. Log prima, messaggio utente dopo

Il pulsante di ritiro deve contenere l'id del messaggio di log, quindi nel ramo `present` l'ordine diventa:

1. `logSatisfiedRequest` pubblica nel canale.
2. Salva la riga `completata` includendo `chat_id`/`msg_id` del messaggio appena pubblicato.
3. Restituisce `logMessageId | undefined`.
4. Il bot invia il messaggio "non inoltrata" all'utente con la tastiera, che contiene il riferimento se disponibile.

Si pubblica prima nel canale e poi si scrive la riga, perché `updateRequest` usa `findOpenRow` e non può aggiornare una riga già `completata`. Così la riga nasce già con il riferimento.

Tutto resta avvolto in `try/catch`. Se il canale fallisce, la riga viene salvata senza riferimento. Se lo Sheet fallisce, il messaggio nel canale resta. In entrambi i casi l'utente riceve l'esito. Se non c'è riferimento, i pulsanti vengono generati senza suffisso e il ritiro non è possibile.

- _Alternativa scartata_: inviare prima il messaggio utente e aggiungere i pulsanti dopo con `editMessageReplyMarkup`. Risponde più in fretta, ma i pulsanti comparirebbero in un secondo momento e servirebbe un'API call in più. Il ritardo aggiunto, una scrittura Sheet, è accettabile perché l'utente ha già visto `submitProgress`.

### 2. Formato dei riferimenti

Il riferimento è l'id numerico del messaggio nel canale di log (`logMsgId`). Il `chat_id` è sempre `logChannel` e non viaggia.

| Punto                            | Formato                                                         | Byte max stimati |
| -------------------------------- | --------------------------------------------------------------- | ---------------- |
| Scorciatoia                      | `season:update:tt<id>:<season>:<logMsgId>`                      | ~45              |
| Altra stagione / Cambia stagione | `season:start:tt<id>:<logMsgId>` (suffisso opzionale)           | ~36              |
| Conferma stagionale              | `series-season:tt<id>:<season>:<logMsgId>` (suffisso opzionale) | ~45              |
| Prompt `force_reply`             | riga finale `Rif. #<logMsgId>` nel testo di `seasonPrompt`      | n/a              |

Le regex esistenti (`^season:start:(tt\d+)$`, `^series-season:(tt\d+):(\d+)$`) accettano un gruppo opzionale `(?::(\d+))?`. Così i pulsanti legacy continuano a funzionare. `seasonImdbIdFromReply` restituisce `{ imdbId, logMsgId? }`: il riferimento si ricava da `Rif. #(\d+)` nel prompt, che deve provenire dal bot come oggi.

- _Alternativa scartata_: un link testuale invisibile o entità nascoste nel prompt. È fragile tra client diversi e, dato che il bot non ha stato, non è più sicuro di una riga visibile.
- _Alternativa scartata_: una tastiera di stagioni al posto del prompt libero. Non copre `S00` e le stagioni future in modo naturale, e cambierebbe un flusso esistente.

### 3. `season:update` riusa la conferma stagionale

La nuova callback `season:update:<imdbId>:<season>[:<logMsgId>]`:

1. rimuove i pulsanti del messaggio d'origine (`clearCallbackKeyboard`), come `season:start`;
2. esegue lo stesso lavoro di `sendSeasonConfirmation`: un nuovo `plex.find`, `formatSeasonCoverage`, "✅ Richiedi/aggiorna Sxx" e "✏️ Cambia stagione", propagando il riferimento.

Per condividere il codice, la costruzione del messaggio di conferma stagionale viene estratta in una funzione riusabile da `message-handler.ts` e `callback-query-handler.ts`, per esempio in un modulo `src/bot/season-confirmation.ts`. Gli handler non si importano a vicenda.

Rifare il controllo Plex costa una chiamata, ma mostra una copertura aggiornata e mantiene un unico percorso di conferma.

### 4. Ultima stagione regolare

Una funzione pura nel dominio Plex, `latestRegularSeason(result): number | undefined`, restituisce il massimo di `seasons` con valore > 0 tra tutte le entry di tipo show. Restituisce `undefined` se ci sono solo speciali o se non ci sono entry show. Se è `undefined`, la tastiera non ha la scorciatoia.

### 5. Il ritiro avviene dopo l'esito della richiesta stagionale

In `submitRequest`, quando `requestData.season !== undefined` e c'è un `logMsgId`, il bot chiama `retractSatisfiedLog` dopo aver mandato l'esito all'utente. Vale per tutti e tre gli esiti stagionali: creazione, accodamento come nuovo utente, utente già in lista. In tutti e tre i casi l'utente stava segnalando qualcosa che manca.

Il ritiro:

1. chiama `store.deleteSatisfiedRequest({ logMsgId, chatId: logChannel, imdbId, userId })`, che restituisce `true` se ha cancellato una riga;
2. solo se la riga è stata cancellata, esegue `api.deleteMessage(logChannel, logMsgId)`. Se la cancellazione non riesce (per esempio per il limite di 48 ore di Telegram), modifica il testo in `Stato: ↪️ Ritirata (convertita in richiesta Sxx)` con `editMessageText`;
3. è best-effort: gli errori vengono ignorati e non modificano l'esito già comunicato.

Il messaggio nel canale si tocca solo dopo aver validato la riga, così un riferimento manipolato non può cancellare messaggi arbitrari del canale.

### 6. `RequestStore.deleteSatisfiedRequest`

Il nuovo metodo cancella (`row.delete()`) al massimo una riga che soddisfa tutte queste condizioni:

- `msg_id === String(logMsgId)` e `chat_id === String(logChannel)`;
- `status === 'completata'` e `season` vuota;
- `matchesId(row, imdbId)`;
- `requesterIds(users)` contiene `userId`.

Restituisce `false` se nessuna riga corrisponde, e in quel caso non cancella nulla. Questa cancellazione fisica non contraddice il soft-delete delle richieste chiuse: quel requisito riguarda le chiusure fatte dall'admin, mentre qui si elimina una registrazione che si è rivelata sbagliata.

- _Alternativa scartata_: marcare la riga con uno stato come `ritirata`. Servirebbe un nuovo stato canonico (vedi `Stati canonici delle richieste`), che comparirebbe in `/richieste`. L'utente ha scelto la cancellazione.

## Risks / Trade-offs

- [Limite di 48 ore di Telegram su `deleteMessage`] → Fallback con `editMessageText` che marca il messaggio come ritirato. La riga Sheet viene comunque cancellata.
- [Il riferimento `Rif. #123` è visibile nel prompt] → Il testo è corto e discreto. Nessun rischio di sicurezza, perché la cancellazione è vincolata a utente, IMDb ID e stato.
- [Un utente conferma più stagioni dallo stesso esito] → Il primo ritiro cancella la riga. I successivi non trovano corrispondenze (`false`) e non toccano il canale.
- [Il ramo `present` risponde più lentamente per via del log sincrono] → Il messaggio di avanzamento è già visibile. Un errore di log non blocca l'esito.
- [Callback legacy `series:tt…` su serie presenti] → Passano dal nuovo ramo `present` e ricevono la nuova tastiera. Nessun problema di compatibilità.
- [`callback_data` oltre i 64 byte con IMDb ID lunghi] → Con 10 cifre di IMDb, 4 di stagione e 11 di messaggio si arriva a circa 48 byte. Un test verifica il caso peggiore.

## Migration Plan

Non serve migrare dati. Le righe `completata` già esistenti non hanno `msg_id` e non si possono ritirare, ma questo non ha effetti. Per il rollback basta un revert su `develop` e un rilascio secondo AGENTS.md. I prompt e i pulsanti con suffisso rimasti nelle chat vengono accettati ignorando il suffisso solo se il vecchio codice lo tollera: il vecchio `season:start` richiede `$`, quindi dopo un rollback quei pulsanti non risponderebbero. È un effetto accettabile e circoscritto.

## Open Questions

- Testo definitivo del riferimento nel prompt (`Rif. #123456`) e dello stato di fallback (`↪️ Ritirata…`).
