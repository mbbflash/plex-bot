> **Decisione attuale del progetto — 4 ottobre 2026:** mantenere Google Sheets come archivio operativo e non usare DynamoDB per ora è una scelta intenzionale. L’assenza di DynamoDB non costituisce di per sé un difetto. La soluzione transazionale descritta in questi artefatti resta una variante futura da valutare, non una migrazione approvata. Prima di applicare le attività o sincronizzare i delta, la proposta deve essere ripianificata per l’architettura Sheets attuale oppure deve esserci una nuova decisione esplicita di adottare DynamoDB.

## MODIFIED Requirements

### Requirement: Persistenza separata della stagione

Il sistema SHALL salvare la stagione normalizzata nel campo opzionale `season` del repository autorevole e nella colonna nullable `season` della proiezione Google Sheet e SHALL lasciare invariato il link IMDb nella colonna `id`. Una cella `season` vuota SHALL continuare a rappresentare una richiesta dell'intero contenuto.

#### Scenario: Nuova richiesta per una stagione

- **WHEN** un utente conferma `S03` per `imdb.com/title/tt1234567`
- **THEN** la nuova riga contiene `id = 'imdb.com/title/tt1234567'` e `season = 3`

#### Scenario: Compatibilità di una riga storica

- **WHEN** il bot legge una riga esistente con la cella `season` vuota
- **THEN** la tratta come richiesta dell'intero contenuto e mantiene il comportamento precedente
