## 1. Dominio e store

- [x] 1.1 Aggiungere nel dominio Plex la funzione pura `latestRegularSeason(result)`: restituisce la stagione regolare più alta (> 0) tra tutte le entry show, oppure `undefined` se la serie è assente o ci sono solo speciali; test per singola libreria, più librerie, soli speciali, film e risultato non `present`
- [x] 1.2 Aggiungere a `RequestStore` il metodo `deleteSatisfiedRequest({ logMsgId, chatId, imdbId, userId }): Promise<boolean>` e implementarlo in `SheetRequestStore`. Deve cancellare al massimo una riga con `status = 'completata'`, `season` vuota, `chat_id`/`msg_id` corrispondenti, stesso IMDb ID e utente tra i richiedenti
- [x] 1.3 Test dello store: cancellazione riuscita; nessuna cancellazione con `msg_id`, utente, IMDb ID, stato o stagione non corrispondenti; riga aperta ignorata

## 2. Registrazione del log già soddisfatto

- [x] 2.1 In `logSatisfiedRequest`, pubblicare prima il messaggio nel canale e poi salvare la riga `completata` con `chat_id`/`msg_id`; restituire `logMsgId | undefined` (best-effort, invariato in caso di errore)
- [x] 2.2 Nel ramo `present` di `submitRequest`, eseguire la registrazione prima di inviare l'esito all'utente e usare il riferimento ottenuto per costruire la tastiera
- [x] 2.3 Test: la riga salvata contiene il riferimento; con canale in errore la riga viene salvata senza riferimento e l'utente riceve l'esito; con Sheet in errore l'utente riceve l'esito

## 3. Tastiera dell'esito "già disponibile"

- [x] 3.1 Aggiungere in `templates.ts` un builder per la tastiera dell'esito "già disponibile" di una serie: "🔄 Nuovi episodi Sxx" (`season:update:<imdbId>:<season>[:<logMsgId>]`) solo se `latestRegularSeason` è definita, poi "📺 Altra stagione" (`season:start:<imdbId>[:<logMsgId>]`) e "🔎 Fai una nuova richiesta"
- [x] 3.2 Usare il builder per le serie in `submitRequest`, lasciando `newRequestKeyboard` per i film
- [x] 3.3 Test in `callback-query-handler.test.ts`: tastiera della serie presente (S01), ultima stagione su più librerie, soli speciali, film presente con il solo pulsante di nuova richiesta, riferimento assente quando il log fallisce
- [x] 3.4 Test sulla lunghezza massima dei `callback_data` (IMDb a 10 cifre, stagione a 4, messaggio a 11): tutti entro 64 byte

## 4. Flusso stagionale con riferimento

- [x] 4.1 Estrarre in un modulo condiviso (es. `src/bot/season-confirmation.ts`) la costruzione del messaggio di conferma stagionale: copertura, "✅ Richiedi/aggiorna Sxx", "✏️ Cambia stagione", con `logMsgId` opzionale propagato nei `callback_data`
- [x] 4.2 Aggiornare `template.seasonPrompt(imdbId, logMsgId?)` in modo che aggiunga la riga `Rif. #<logMsgId>` quando presente
- [x] 4.3 In `message-handler.ts`, far restituire a `seasonImdbIdFromReply` `{ imdbId, logMsgId? }` e propagare il riferimento alla conferma e al prompt riproposto dopo un input invalido
  - Correzione emersa dai test: la regex del prompt diventa multilinea (`/^Quale stagione…/im`). Il prompt riproposto dopo un input invalido comincia con l'avviso di errore, quindi prima la risposta a quel prompt non veniva riconosciuta (bug precedente a questa change)
- [x] 4.4 In `callback-query-handler.ts`:
  - estendere `season:start` con il suffisso opzionale e passarlo al prompt;
  - aggiungere la callback `season:update:<imdbId>:<season>[:<logMsgId>]`, che rimuove i pulsanti d'origine, controlla Plex e invia la conferma stagionale condivisa;
  - estendere `series-season` con il suffisso opzionale in `requestData`
- [x] 4.5 Test: scorciatoia che mostra la copertura `S01E05` senza chiedere la stagione; riferimento propagato attraverso Altra stagione → input invalido → Cambia stagione; callback e prompt legacy senza riferimento funzionanti

## 5. Ritiro del log

- [x] 5.1 Implementare `retractSatisfiedLog` in `callback-query-handler.ts`: chiama `deleteSatisfiedRequest`; solo se restituisce `true`, esegue `deleteMessage(logChannel, logMsgId)` e, se fallisce, usa `editMessageText` con uno stato "↪️ Ritirata (convertita in richiesta Sxx)" definito in `templates.ts`; tutto best-effort
- [x] 5.2 Invocare il ritiro in `submitRequest` dopo l'esito stagionale (creazione, accodamento, utente già in lista) quando la richiesta porta un `logMsgId`
- [x] 5.3 Test:
  - ritiro dopo la creazione, dopo l'accodamento e con utente già in lista;
  - nessun ritiro senza conferma o senza riferimento;
  - riferimento non corrispondente senza chiamate al canale;
  - seconda conferma senza effetti;
  - fallback con `editMessageText`;
  - errore dello store senza impatto sull'utente

## 6. Validazione

- [x] 6.1 Eseguire `npm run check` e correggere eventuali violazioni di lint (incluso `max-lines`) o di tipo
- [ ] 6.2 Verificare a mano in un ambiente di test lo scenario dello screenshot: serie presente fino a `S01E05` → "🔄 Nuovi episodi S01" → conferma → richiesta `S01` inoltrata e log "già soddisfatta" rimosso dal canale e dallo Sheet
