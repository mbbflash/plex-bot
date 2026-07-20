## 1. Localizzazione del prompt stagionale

- [x] 1.1 Aggiornare il template di selezione stagione affinché usi il formatter condiviso e mostri `https://www.imdb.com/it/title/<id>/` sia nel prompt iniziale sia nei retry
- [x] 1.2 Disaccoppiare l'estrazione dell'IMDb ID dal percorso URL legacy, limitandola ai prompt stagionali attesi del bot e mantenendo compatibili i prompt già inviati

## 2. Copertura automatizzata

- [x] 2.1 Aggiornare i test del template e del message handler per verificare il link italiano nel prompt iniziale e dopo una stagione non valida
- [x] 2.2 Aggiungere test per la risposta al nuovo prompt italiano, la compatibilità con un prompt legacy e il rifiuto di messaggi bot non stagionali
- [x] 2.3 Verificare che i messaggi utente e amministrativi con link IMDb di titolo non reintroducano il formato legacy e che la persistenza continui a usare la chiave retrocompatibile

## 3. Validazione

- [x] 3.1 Eseguire i test mirati dei formatter, template e flussi stagionali
- [x] 3.2 Eseguire `npm run check` e correggere eventuali regressioni prima del commit
