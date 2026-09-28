## 1. Estrazione dei flussi

- [x] 1.1 Spostare il pannello admin in `src/bot/handlers/log-channel-handler.ts`
- [x] 1.2 Spostare l'invio della richiesta e `parseRequestData` in `src/bot/handlers/request-submission.ts`
- [x] 1.3 Spostare la navigazione della serie in `src/bot/handlers/series-navigation.ts`

## 2. Router

- [x] 2.1 Ridurre `callback-query-handler.ts` a router nell'ordine documentato, senza classe e senza deroga a `max-lines`

## 3. Verifica

- [x] 3.1 Test sull'instradamento: callback non di stato nel canale di log e callback sconosciuta
- [x] 3.2 `npm run check` verde senza modificare le aspettative dei test esistenti
