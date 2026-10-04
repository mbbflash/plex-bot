## 1. Routing

- [x] 1.1 Raccogliere il dispatch di tutti i comandi supportati prima dei flussi di risposta, preservando i singoli handler.
- [x] 1.2 Riconoscere i token iniziali di comando sconosciuti e instradarli al fallback senza passare a IMDb o al parser stagionale.
- [x] 1.3 Conservare suffissi, case-insensitivity, argomenti resend e comportamento dei testi legacy e dei normali titoli.

## 2. Verifica e integrazione

- [x] 2.1 Aggiungere la matrice comando × assenza di reply/prompt film/prompt serie/prompt stagione/prompt dopo errore; verificare effetti e assenza di ricerche incidentali.
- [x] 2.2 Coprire comandi sconosciuti, argomenti invalidi, suffissi, maiuscole, titoli con slash interno e input stagionali validi.
- [x] 2.3 Verificare che eventuali futuri comandi di `add-about-command` possano usare il dispatch iniziale senza implementare quella change.
- [x] 2.4 Eseguire `npm run check` senza autenticazione Serverless e validare OpenSpec.

Checkpoint di integrazione: questa change viene integrata dalla propria PR verso develop soltanto dopo Quality checks riusciti; nessuna release di produzione in questa attività.
