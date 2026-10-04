> **Decisione attuale del progetto — 4 ottobre 2026:** mantenere Google Sheets come archivio operativo e non usare DynamoDB per ora è una scelta intenzionale. L’assenza di DynamoDB non costituisce di per sé un difetto. La soluzione transazionale descritta in questi artefatti resta una variante futura da valutare, non una migrazione approvata. Prima di applicare le attività o sincronizzare i delta, la proposta deve essere ripianificata per l’architettura Sheets attuale oppure deve esserci una nuova decisione esplicita di adottare DynamoDB.

## Why

Due conferme contemporanee possono entrambe creare la stessa richiesta; due iscrizioni possono sovrascrivere la lista utenti. Google Sheets non fornisce la transazione necessaria tra lettura e scrittura, e un mutex nel processo non protegge container Lambda diversi.

## What Changes

- Rendere atomiche creazione o accodamento e transizioni di stato per la chiave `(IMDb ID, stagione o contenuto intero)`.
- Introdurre un repository DynamoDB autorevole con vincoli condizionali, versioni e identità stabile; Google Sheets resta una proiezione consultabile e lo storico viene importato.
- Registrare in modo durevole gli identificativi delle azioni Telegram per rendere innocue le riconsegne della stessa azione.
- Usare insiemi di utenti e risultati espliciti di mutazione per aggiornare messaggi e conteggi senza leggere snapshot obsoleti.
- Prevedere un'outbox persistente per la proiezione sul foglio; il recupero dei messaggi admin è definito dalla change dedicata.
- **BREAKING**: dopo il passaggio, modificare direttamente lo Sheet non modifica più lo stato operativo delle richieste.

Non-goal: cambiare le regole di deduplicazione tra serie intera e stagione, migrare ad altro provider cloud o implementare consegna Telegram exactly-once.

## Capabilities

### New Capabilities

- `request-consistency`: transazioni, idempotenza, proiezione dello storico e passaggio controllato al repository autorevole.

### Modified Capabilities

- `request-lifecycle`: operazioni sul repository autorevole e proiezione sullo Sheet, preservando l'identità e le regole funzionali.
- `season-requests`: stagione separata nel repository e nella proiezione retrocompatibile.
- `my-requests`: cronologia letta dallo stato autorevole, anche quando il foglio è in ritardo.

## Impact

Dipende da `bind-admin-actions-to-request-instance`. Nuovo adapter DynamoDB e SDK, IAM limitato alla tabella, configurazione Serverless, strumenti di importazione/riconciliazione, outbox per lo Sheet e adeguamento di tutti i lettori/scrittori di richieste. Migrazione e rilascio richiedono un checkpoint verificabile; nessun dato reale viene modificato dalla proposta. Il costo e l'ampiezza superano una patch locale, ma evitano garanzie false basate su lock non distribuiti.
