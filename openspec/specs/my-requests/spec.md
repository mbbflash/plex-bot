# my-requests Specification

## Purpose

Permettere a ogni utente di consultare lo stato delle proprie richieste Plex tramite il comando Telegram `/richieste`.

## Requirements

### Requirement: Elenco delle proprie richieste con /richieste

Il bot SHALL rispondere al comando `/richieste` con l'elenco delle richieste in cui l'id Telegram del mittente compare nella colonna `users`, mostrando per ciascuna lo stato (📨 nuova, ⏸ in attesa, ✅ completata, ❌ declinata), il link imdb e l'età relativa della richiesta sempre localizzata in italiano. Le richieste aperte SHALL comparire prima di quelle chiuse; il messaggio SHALL essere inviato senza anteprima dei link.

#### Scenario: Utente con richieste aperte e chiuse

- **WHEN** un utente con una richiesta in attesa e una completata invia `/richieste`
- **THEN** il bot risponde con un unico messaggio che elenca prima la richiesta ⏸ in attesa e poi quella ✅ completata, ognuna con link imdb ed età relativa in italiano (es. "3 giorni fa")

#### Scenario: Utente aggiunto a una richiesta altrui

- **WHEN** un utente che si è accodato a una richiesta creata da un altro invia `/richieste`
- **THEN** la richiesta compare nel suo elenco (il filtro è sulla colonna `users`, non su `madeby`)

#### Scenario: Utente senza richieste

- **WHEN** un utente il cui id non compare in nessuna riga invia `/richieste`
- **THEN** il bot risponde con un messaggio dedicato che indica che non ci sono richieste e rimanda a `/start`

### Requirement: Registrazione del comando

Il comando `/richieste` SHALL essere registrato tramite `setMyCommands` accanto a `/start`, con descrizione in italiano.

#### Scenario: Lista comandi del bot

- **WHEN** il bot viene avviato in modalità polling
- **THEN** `setMyCommands` include sia `start` sia `richieste`
