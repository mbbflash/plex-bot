# backup-and-alerts Specification

## Purpose

Conservare una copia cifrata dei dati e accorgersi in poco tempo quando il bot, Plex o un servizio collegato smette di funzionare.

## Requirements

### Requirement: Backup notturno cifrato

Con indirizzo, segreto e chiave pubblica configurati insieme, ogni notte dopo le 2 UTC il bot SHALL creare una copia coerente del database, cifrarla con la chiave pubblica e inviarla allo script esterno. Il bot SHALL NOT poter riaprire i backup. Un file alterato o una chiave sbagliata SHALL essere rifiutati all'apertura.

#### Scenario: Configurazione incompleta

- **WHEN** manca uno dei tre valori
- **THEN** la configurazione viene rifiutata invece di lasciare credere che il backup sia attivo

#### Scenario: Invio non riuscito

- **WHEN** lo script non accetta il file
- **THEN** il bot riprova e avvisa il canale se manca un backup recente da 47 ore

#### Scenario: Apertura del file

- **WHEN** chi possiede la chiave privata apre un backup sul proprio computer
- **THEN** ritrova gli stessi dati

### Requirement: Conservazione dei backup

Lo script esterno SHALL accettare solo chi conosce il segreto, SHALL tenere un file al giorno per trenta giorni e SHALL NOT scendere sotto tre file.

#### Scenario: Backup fermi da tempo

- **WHEN** gli unici tre file hanno più di trenta giorni
- **THEN** non vengono eliminati

### Requirement: Sorveglianza dall'esterno

Lo script SHALL scrivere una email se il bot tace da più di due ore, se manca un backup da 48 ore o se il bot segnala un problema che non riesce a scrivere nel canale. SHALL ripeterla al massimo una volta al giorno e SHALL dire quando è tutto risolto.

#### Scenario: Bot fermo

- **WHEN** il bot non si fa sentire da oltre due ore
- **THEN** chi lo gestisce riceve una email anche se Telegram o Cloudflare non funzionano

### Requirement: Avvisi nel canale amministrativo

Il bot SHALL segnalare schede non consegnate e problemi prolungati di Telegram, del report Google, del backup, dello script esterno e della lettura dei consumi. SHALL avvisare una volta all'inizio, una volta al giorno finché dura e una alla fine, anche dopo un riavvio. Una scheda non consegnata SHALL essere segnalata subito; per gli altri un problema breve SHALL NOT produrre avvisi.

#### Scenario: Problema che continua

- **WHEN** il report Google non si aggiorna da due ore e resta fermo per tre giorni
- **THEN** il canale riceve l'avviso iniziale, un promemoria al giorno e quello di fine

### Requirement: Plex offline e online

Il bot SHALL avvisare il canale quando Plex è irraggiungibile da almeno quattro minuti e quando torna, con la durata dell'interruzione, senza promemoria intermedi.

#### Scenario: Riavvio veloce

- **WHEN** Plex torna raggiungibile prima di quattro minuti
- **THEN** il canale non riceve avvisi
