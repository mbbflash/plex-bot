## 1. Identità e compatibilità

- [x] 1.1 Aggiungere `request_id` opzionale in lettura e obbligatorio per nuove istanze, inclusi i film già soddisfatti; testare riaperture con ID diversi.
- [x] 1.2 Estendere il contratto dello store con lookup e aggiornamento per istanza, eliminando il retargeting per titolo nelle scritture di stato, riferimenti e metadati.
- [x] 1.3 Preparare backfill idempotente con dry-run, report di collisioni e preservazione dei campi storici; documentare l'aggiunta della colonna.

## 2. Azioni amministrative

- [x] 2.1 Generare e parsare callback versionate con ID e azione, verificando il limite di 64 byte.
- [x] 2.2 Validare istanza aperta e riferimento chat/messaggio corrente prima delle transizioni; aggiungere feedback per pulsanti obsoleti senza notifiche ai richiedenti.
- [x] 2.3 Gestire le callback legacy tramite riferimento univoco persistito, rifiutando match assenti o ambigui.
- [x] 2.4 Aggiornare `/resend` e il formato del log per conservare l'ID, sostituire il riferimento e invalidare best-effort la tastiera precedente soltanto dopo persistenza riuscita.

## 3. Verifica e integrazione

- [x] 3.1 Riprodurre in test il messaggio 100 che tenta di chiudere l'istanza del messaggio 200, sia dopo resend sia dopo riapertura; coprire film, serie intere e stagioni.
- [x] 3.2 Verificare callback ripetute, richiesta già chiusa, riferimenti mancanti, metadati con timestamp uguale e fallimento del salvataggio del nuovo log.
- [x] 3.3 Eseguire `npm run check` senza autenticazione Serverless e validare la change OpenSpec.
      Checkpoint di integrazione: Integrare il branch dedicato tramite PR a `develop` dopo `Quality checks`; mantenere migrazione e release di produzione come checkpoint separati secondo AGENTS.md.
