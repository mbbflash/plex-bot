## 1. Plex: controllo senza cache degli esiti

- [x] 1.1 Aggiungere l'opzione `skipRecent?: boolean` a `PlexAvailability.find` (dominio e implementazione). Deve ignorare la cache degli esiti recenti senza ricaricare l'inventario valido, e aggiornare la cache con il nuovo esito
- [x] 1.2 Test in `tests/plex-availability.test.ts`:
  - con `skipRecent` gli episodi vengono riletti anche se l'esito è in cache;
  - l'inventario valido non viene ricaricato;
  - senza l'opzione la cache degli esiti viene usata come prima
- [x] 1.3 In `submitRequest`, passare `{ skipRecent: true }` quando la richiesta è stagionale; test che lo verifica e che la richiesta della serie intera resta invariata

## 2. Etichette e scorciatoie

- [x] 2.1 Scheda di conferma in `message-handler.ts`:
  - "✅ Richiedi la serie" per le serie;
  - "✅ Richiedi" invariato per i film;
  - "📺 Scegli una stagione" (etichetta poi sostituita dalla task 5.1)
- [x] 2.2 `presentSeriesKeyboard`: "📺 Scegli una stagione" al posto di "📺 Altra stagione", e "🆕 Nuova stagione S(xx+1)" dopo "🔄 Nuovi episodi Sxx", con la stessa callback `season:update` e il riferimento
- [x] 2.3 Aggiornare i test esistenti:
  - etichette della scheda (serie e film);
  - ordine e `callback_data` della tastiera "già disponibile" (S01 → S02, più librerie S03 → S04, soli speciali senza scorciatoie);
  - limite di 64 byte anche per la nuova scorciatoia
- [x] 2.4 Test: "🆕 Nuova stagione S02" mostra la conferma con `S02` non presente e porta il riferimento fino a `series-season:…:2:<id>`

## 3. Tastiera dell'esito dopo una scelta stagionale

- [x] 3.1 In `callback-query-handler.ts`, per `season:start` e `season:update`: se la tastiera del messaggio d'origine contiene `start:new`, sostituirla con `newRequestKeyboard`; altrimenti svuotarla come oggi
- [x] 3.2 Test:
  - sull'esito "già disponibile" resta solo "🔎 Fai una nuova richiesta" (per `season:update` e per `season:start`);
  - sulla scheda di conferma la tastiera viene svuotata;
  - senza `reply_markup` la tastiera viene svuotata

## 4. Testo di ripiego del ritiro

- [x] 4.1 Passare lo `username` a `retractSatisfiedLog` e includere `Creatore: @username` nel testo di ripiego
- [x] 4.2 Aggiornare il test del ripiego per verificare creatore, link IMDb e stato "↪️ Ritirata (convertita in richiesta S01)"

## 5. Testi per gli episodi mancanti

- [x] 5.1 Etichette: scheda "📺 Stagione o episodi mancanti", esito "📺 Altra stagione o episodi", conferma "✅ Richiedi Sxx / episodi mancanti" (callback invariati)
- [x] 5.2 `seasonPrompt`: aggiungere "Se mancano degli episodi, indica la stagione a cui appartengono: segnalerò all'admin fin dove arriva Plex." mantenendo "Quale stagione vuoi richiedere per" a inizio riga e la riga `Rif. #id` in fondo
- [x] 5.3 Aggiornare i test sulle etichette e aggiungere un test sul testo del prompt

## 6. Validazione

- [x] 6.1 Eseguire `npm run check`
- [x] 6.2 Verifica manuale sul bot:
  - la scheda di una serie mostra "✅ Richiedi la serie" / "📺 Stagione o episodi mancanti";
  - l'esito "già disponibile" mostra "🔄 Nuovi episodi", "🆕 Nuova stagione", "📺 Altra stagione o episodi" e "🔎";
  - il prompt spiega come segnalare gli episodi mancanti e la conferma mostra "✅ Richiedi Sxx / episodi mancanti";
  - dopo una scelta resta il solo "🔎 Fai una nuova richiesta";
  - la conferma di "🆕 Nuova stagione" ritira il log
