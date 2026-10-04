## MODIFIED Requirements

### Requirement: Persistenza separata della stagione

Il sistema SHALL salvare la stagione normalizzata nella colonna nullable `season` del Google Sheet operativo, usando il writer seriale, e SHALL lasciare invariato il link IMDb nella colonna `id`. Una cella `season` vuota SHALL continuare a rappresentare una richiesta dell'intero contenuto.

#### Scenario: Nuova richiesta per una stagione

- **WHEN** un utente conferma `S03` per `imdb.com/title/tt1234567`
- **THEN** la nuova riga contiene `id = 'imdb.com/title/tt1234567'` e `season = 3`

#### Scenario: Compatibilità di una riga storica

- **WHEN** il bot legge una riga esistente con la cella `season` vuota
- **THEN** la tratta come richiesta dell'intero contenuto e mantiene il comportamento precedente
