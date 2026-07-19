## MODIFIED Requirements

### Requirement: Persistenza retrocompatibile dei metadati

Quando crea una nuova richiesta, il sistema SHALL cercare tramite `imdbFind` l'IMDb ID confermato e SHALL salvare titolo, anno, tipo, provenienza IMDb e timestamp di acquisizione quando disponibili. Quando un utente si accoda a una richiesta aperta priva di metadati IMDb completi, il sistema SHALL tentare di aggiornarla senza cambiare identità, stagione, creatore, timestamp o stato. I campi SHALL restare opzionali per consentire la lettura delle righe storiche e il fallimento del lookup SHALL NOT bloccare la richiesta.

#### Scenario: Nuova richiesta arricchita

- **WHEN** l'utente conferma una richiesta e `imdbFind` restituisce metadati validi per l'IMDb ID
- **THEN** la nuova riga conserva titolo, anno, tipo, `metadata_source = imdb` e timestamp di acquisizione insieme ai dati esistenti

#### Scenario: Nuova richiesta senza metadati

- **WHEN** l'utente conferma una richiesta e `imdbFind` non è disponibile
- **THEN** la nuova riga viene comunque creata con IMDb ID e tipo noti e senza valori inventati nei campi opzionali

#### Scenario: Conferma visivamente invariata

- **WHEN** la ricerca risolve un IMDb ID e dispone anche di titolo e anno
- **THEN** il messaggio di conferma continua a mostrare soltanto la domanda, il link IMDb italiano e i pulsanti esistenti

#### Scenario: Accodamento a richiesta storica

- **WHEN** l'utente si accoda a una richiesta aperta priva di metadati IMDb completi e l'arricchimento per ID ha successo
- **THEN** il sistema aggiunge l'utente e completa i campi mancanti sulla stessa riga

#### Scenario: Richiesta stagionale arricchita

- **WHEN** l'utente conferma una stagione specifica e `imdbFind` restituisce i metadati della serie
- **THEN** il sistema salva titolo, anno e tipo della serie mantenendo la stagione come parte separata della chiave richiesta
