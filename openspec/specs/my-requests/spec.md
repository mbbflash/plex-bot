# my-requests Specification

## Purpose

Permettere a ogni utente di consultare lo stato delle proprie richieste Plex tramite il comando Telegram `/richieste`.

## Requirements

### Requirement: Elenco delle proprie richieste con /richieste

Il bot SHALL rispondere al comando `/richieste` con l'elenco delle richieste in cui l'id Telegram del mittente compare nella colonna `users`, mostrando per ciascuna lo stato (📨 nuova, ⏸ in attesa, ✅ completata, ❌ declinata), il link IMDb, l'eventuale stagione formattata come `Sxx` e l'età relativa della richiesta. Le richieste aperte SHALL comparire prima di quelle chiuse; il messaggio SHALL essere inviato senza anteprima dei link. Una cella `season` vuota SHALL mantenere il formato precedente senza etichetta di stagione.

#### Scenario: Utente con richieste aperte e chiuse

- **WHEN** un utente con una richiesta `S03` in attesa e una richiesta dell'intero contenuto completata invia `/richieste`
- **THEN** il bot elenca prima la richiesta ⏸ in attesa mostrando `S03` e poi quella ✅ completata senza stagione, entrambe con link IMDb ed età relativa

#### Scenario: Utente con due stagioni dello stesso titolo

- **WHEN** l'utente partecipa a richieste per `S03` e `S04` dello stesso link IMDb
- **THEN** `/richieste` mostra due righe distinguibili con i rispettivi codici stagione

#### Scenario: Utente aggiunto a una richiesta altrui

- **WHEN** un utente che si è accodato a una richiesta stagionale creata da un altro invia `/richieste`
- **THEN** la richiesta e la relativa stagione compaiono nel suo elenco perché il filtro usa la colonna `users`

#### Scenario: Utente senza richieste

- **WHEN** un utente il cui id non compare in nessuna riga invia `/richieste`
- **THEN** il bot risponde con un messaggio dedicato che indica che non ci sono richieste e rimanda a `/start`

### Requirement: Registrazione del comando

Il comando `/richieste` SHALL essere registrato tramite `setMyCommands` accanto a `/start`, con descrizione in italiano.

#### Scenario: Lista comandi del bot

- **WHEN** il bot viene avviato in modalità polling
- **THEN** `setMyCommands` include sia `start` sia `richieste`
