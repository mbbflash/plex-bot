## 1. Templates

- [x] 1.1 Aggiungere in `src/bot/templates.ts` un export riutilizzabile `newRequestKeyboard` con una tastiera inline a un solo pulsante: testo "🔎 Fai una nuova richiesta", `callback_data` `start:new`
- [x] 1.2 Rimuovere dal template `success` la riga "Vuoi richiedere altri contenuti?\nUsa il comando /start\\!", mantenendo l'invito a `/dona` e "Buona Visione"

## 2. Callback handler

- [x] 2.1 In `src/bot/handlers/callback-query-handler.ts`, dentro `handle()` e prima del check `startSelection`, aggiungere un branch `if (action === 'start:new')` che invia `template.start` con `startMenuOptions()` e ritorna
- [x] 2.2 Nel ramo "già su Plex" di `submitRequest` (`availability.status === 'present'`), passare `newRequestKeyboard` come `reply_markup` al `sendMessage` dell'esito
- [x] 2.3 In `createRequest`, agganciare `newRequestKeyboard` al `sendMessage` dell'esito (richiesta inoltrata / stagione inoltrata), preservando `withPlexWarning` sul testo
- [x] 2.4 In `joinExistingRequest`, agganciare `newRequestKeyboard` a entrambi i `sendMessage` di esito (utente già in lista e nuovo utente accodato), preservando `withPlexWarning`
- [x] 2.5 In `notifyRequesters`, agganciare `newRequestKeyboard` come `reply_markup` SOLO al ramo di completamento (`success`), lasciando `stall` e `deny` senza pulsante; mantenere `parse_mode: 'MarkdownV2'`
- [x] 2.6 Verificare che `startMenuOptions` sia importato/disponibile nel callback handler (già usato `startSelection` da `../start-menu`)

## 3. Test

- [x] 3.1 In `tests/callback-query-handler.test.ts`, aggiungere un test: callback `start:new` invia `template.start` con il menù di scelta tipo contenuto
- [x] 3.2 Estendere i test degli esiti terminali (già su Plex, richiesta inoltrata, stagione inoltrata, accodamento nuovo utente, utente già in lista) verificando la presenza della tastiera con `callback_data` `start:new`
- [x] 3.3 Aggiornare/aggiungere l'asserzione sul template `success` che non contenga più il riferimento testuale a `/start`
- [x] 3.4 Aggiungere test su `notifyRequesters`: la notifica `success` include la tastiera `start:new`, mentre `stall` e `deny` non la includono

## 4. Verifica

- [x] 4.1 Eseguire `npm test` e correggere eventuali regressioni
- [x] 4.2 Eseguire lint/format sui file toccati
