# viewing-statistics Specification

## Purpose

Mostrare a chi gestisce il server quanto viene usato e quali titoli occupano spazio senza essere guardati.

## Requirements

### Requirement: Statistiche riservate

`/statistiche` SHALL rispondere soltanto agli amministratori nella loro chat. I dati sulle persone SHALL NOT comparire nel report Google né in altri messaggi.

#### Scenario: Richiesta fuori dal canale

- **WHEN** qualcuno usa il comando in un'altra chat
- **THEN** non riceve alcuna statistica

### Requirement: Riepilogo dalla cronologia di Plex

Il bot SHALL leggere la cronologia di Plex una volta a notte e alla prima richiesta, in più esecuzioni se è lunga, e SHALL conservare solo riepiloghi. SHALL mostrare ore, titoli, persone e abitudini per 7 giorni, 30 giorni e 12 mesi. Le ore SHALL essere presentate come stime, perché Plex registra solo le visioni concluse.

#### Scenario: Prima richiesta

- **WHEN** non esiste ancora un riepilogo
- **THEN** il bot dice che lo sta preparando e lo manda quando è pronto

#### Scenario: Pochi dati

- **WHEN** nel periodo ci sono meno di dieci visioni
- **THEN** giorni e orari di punta non vengono mostrati

#### Scenario: Plex non letto a lungo

- **WHEN** Plex non si lascia leggere da più di trenta giorni
- **THEN** il vecchio riepilogo non viene più mostrato

### Requirement: Titoli da sistemare

Il bot SHALL elencare i titoli mai visti dopo 180 giorni con lo spazio che occupano, quelli chiesti e non guardati dopo 30 giorni e le serie ferme da 60 giorni, anche in un file di testo senza nomi di persone. SHALL NOT cancellare nulla.

#### Scenario: Elenco completo

- **WHEN** un amministratore chiede l'elenco
- **THEN** riceve un file con i titoli e lo spazio, senza chi li ha chiesti

### Requirement: Visioni contemporanee

Il bot SHALL contare ogni cinque minuti quante persone guardano insieme e quante conversioni sono in corso, a partire da quando inizia a controllare e senza stimare il passato.

#### Scenario: Prima del primo controllo

- **WHEN** non ci sono ancora misure
- **THEN** il messaggio non riporta un massimo inventato
