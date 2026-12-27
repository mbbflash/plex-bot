# content-problems Specification

## Purpose

Raccogliere i problemi dei titoli già su Plex, portarli a chi gestisce e avvisare chi li ha segnalati quando sono risolti.

## Requirements

### Requirement: Segnalazione guidata

Il bot SHALL far scegliere il problema da un elenco di motivi; per una serie SHALL offrire anche la mancanza di una stagione o di un episodio, che porta al percorso delle richieste. La segnalazione SHALL essere salvata prima di chiedere altri dettagli.

#### Scenario: Problema di un film

- **WHEN** la persona sceglie "Mancano i sottotitoli"
- **THEN** la segnalazione viene salvata e compare nel canale amministrativo

#### Scenario: Episodio da precisare

- **WHEN** la segnalazione riguarda una serie
- **THEN** il bot chiede quale episodio, ma la segnalazione è già salvata anche senza risposta

### Requirement: Segnalazioni unite

Segnalazioni aperte con stesso titolo, stagione e motivo SHALL essere unite in una scheda. Ogni persona SHALL poter aggiungere una nota fino a 400 caratteri, entro 2.000 caratteri per scheda. Le note SHALL essere trattate come testo, senza formattazione né comandi.

#### Scenario: Due persone, stesso problema

- **WHEN** due persone segnalano lo stesso problema dello stesso titolo
- **THEN** il canale mostra una scheda sola ed entrambe ricevono l'esito

### Requirement: Esito della segnalazione

Soltanto un amministratore SHALL poter segnare un problema come sistemato, da rivedere più avanti o non risolvibile, e l'ultimo caso SHALL chiedere conferma. Ogni esito SHALL avvisare chi ha segnalato.

#### Scenario: Problema sistemato

- **WHEN** un amministratore preme "Sistemato"
- **THEN** la scheda si chiude e chi ha segnalato riceve un avviso

#### Scenario: Scheda cambiata durante la conferma

- **WHEN** qualcun altro si aggiunge prima della conferma di "Non si può sistemare"
- **THEN** il problema resta aperto e la scheda viene aggiornata

### Requirement: Consegna al canale

Una scheda non consegnata SHALL essere ritentata fino a cinque volte senza creare schede attive doppie. I pulsanti SHALL comparire solo dopo che il riferimento al messaggio è salvato.

#### Scenario: Canale non raggiungibile

- **WHEN** l'invio della scheda fallisce
- **THEN** la segnalazione resta salvata e il giro successivo riprova
