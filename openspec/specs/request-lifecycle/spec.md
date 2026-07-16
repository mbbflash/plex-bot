# request-lifecycle Specification

## Purpose

Definire il ciclo di vita delle richieste sul Google Sheet: gli esiti finali vengono registrati con soft-delete invece di cancellare le righe, preservando lo storico senza bloccare nuove richieste.

## Requirements

### Requirement: Soft-delete delle richieste chiuse

Quando l'admin chiude una richiesta dal canale di log, il bot SHALL aggiornare la riga sullo Sheet impostando `status: 'completata'` (esito "success") o `status: 'declinata'` (esito "deny") invece di cancellarla. Le notifiche agli utenti in attesa e l'aggiornamento del messaggio nel canale di log SHALL restare invariati.

#### Scenario: Richiesta completata

- **WHEN** l'admin preme "success" sul messaggio di log di una richiesta
- **THEN** la riga resta sullo Sheet con `status = 'completata'` e tutti gli utenti in `users` ricevono la notifica di completamento

#### Scenario: Richiesta declinata

- **WHEN** l'admin preme "deny" sul messaggio di log di una richiesta
- **THEN** la riga resta sullo Sheet con `status = 'declinata'` e tutti gli utenti in `users` ricevono la notifica di declino

### Requirement: Le richieste chiuse non bloccano nuove richieste

Una riga con `status` `completata` o `declinata` SHALL essere considerata chiusa: il lookup di richieste esistenti (deduplicazione in fase di creazione, `getRow`, `/resend`, chiusura dal log) SHALL considerare solo le righe aperte (`status` vuoto o `attesa`).

#### Scenario: Nuova richiesta per un titolo già completato

- **WHEN** un utente richiede un titolo la cui unica riga sullo Sheet ha `status = 'completata'`
- **THEN** il bot crea una nuova riga (nuova richiesta con stato nuova) invece di accodare l'utente alla riga chiusa

#### Scenario: Chiusura con riga storica presente

- **WHEN** esistono per lo stesso id una riga chiusa e una aperta e l'admin chiude la richiesta dal log
- **THEN** viene aggiornata solo la riga aperta; la riga storica resta invariata

### Requirement: Stati canonici delle richieste

Il sistema SHALL riconoscere quattro stati: vuoto (nuova), `attesa`, `completata`, `declinata`, con mappatura unica stato → etichetta (📨 nuova, ⏸ in attesa, ✅ completata, ❌ declinata) usata in tutti i messaggi.

#### Scenario: Etichetta coerente tra log e /richieste

- **WHEN** una richiesta è in stato `attesa`
- **THEN** sia il messaggio nel canale di log sia la riga in `/richieste` la mostrano come "⏸ In attesa"
