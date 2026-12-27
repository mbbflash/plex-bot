# admin-open-list Specification

## Purpose

Dare a chi gestisce il bot un elenco di ciò che aspetta una sua azione e sapere quando qualcuno cerca un titolo che su Plex c'è già.

## Requirements

### Requirement: Elenco di ciò che è aperto

`/aperte` nella chat amministrativa SHALL mostrare le richieste nuove, i problemi segnalati e ciò che è in attesa, con il conteggio di ogni gruppo e i più recenti per primi. Ogni titolo SHALL collegare alla propria scheda quando esiste in un canale. L'elenco SHALL essere diviso in pagine di 25 righe.

#### Scenario: Richieste e problemi

- **WHEN** un amministratore invia `/aperte`
- **THEN** vede in un messaggio i gruppi non vuoti e può aprire ogni scheda dal titolo

#### Scenario: Aggiornamento

- **WHEN** preme "Aggiorna" dopo aver chiuso una richiesta
- **THEN** lo stesso messaggio mostra l'elenco attuale

#### Scenario: Nulla da gestire

- **WHEN** non ci sono richieste né problemi aperti
- **THEN** il bot lo dice

### Requirement: Titolo cercato e già presente

Dopo aver risposto a chi cerca un film, una serie completa o una stagione uscita già su Plex, il bot SHALL avvisare senza suono il canale amministrativo indicando titolo e persona. SHALL farlo al massimo una volta ogni trenta giorni per la stessa persona e lo stesso titolo o stagione, e venti volte al giorno per persona. SHALL NOT farlo se la presenza non è verificata.

#### Scenario: Film già su Plex

- **WHEN** una persona conferma un film presente
- **THEN** riceve prima la risposta e poi il canale riceve l'avviso

#### Scenario: Stessa ricerca ripetuta

- **WHEN** la stessa persona cerca di nuovo lo stesso film dopo una settimana
- **THEN** il canale non riceve un secondo avviso

#### Scenario: Avviso non riuscito

- **WHEN** il canale non è raggiungibile
- **THEN** la persona non vede errori e la ricerca successiva può riprovare l'avviso
