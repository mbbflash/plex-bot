## ADDED Requirements

### Requirement: Formato unico del messaggio nel canale di log

Il sistema SHALL comporre il messaggio di una richiesta nel canale di log con un unico formato, sia alla creazione, sia quando un utente si aggiunge a una richiesta esistente, sia con `/resend`. Il messaggio SHALL contenere, in quest'ordine:

- `Creatore: @<username>`;
- `Richiede: <URL IMDb italiano>`;
- `Stagione: Sxx`, solo per le richieste stagionali;
- `Tipo: …` e `Copertura Plex: …`, solo quando il controllo Plex della richiesta li ha prodotti;
- `Utenti in attesa: <n>`;
- `Stato: <etichetta>`.

Il pannello amministrativo SHALL ricavare da questo testo l'ID IMDb e la stagione della richiesta da chiudere.

#### Scenario: Reinvio di una richiesta stagionale

- **WHEN** un admin usa `/resend tt0903747 S03` per una richiesta aperta
- **THEN** il messaggio nel log contiene le righe `Creatore`, `Richiede`, `Stagione: S03`, `Utenti in attesa` e `Stato`, nello stesso ordine usato alla creazione

#### Scenario: Chiusura da un messaggio reinviato

- **WHEN** un admin preme un pulsante di stato sotto un messaggio prodotto da `/resend`
- **THEN** il sistema individua la stessa richiesta aperta che individuerebbe dal messaggio originale
