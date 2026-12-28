## MODIFIED Requirements

### Requirement: Solo le novità

Il risultato SHALL elencare gli episodi e le stagioni usciti dopo l'ultimo episodio regolare presente su Plex, con la data. SHALL comprendere le serie in corso e quelle concluse o cancellate il cui ultimo episodio è uscito negli ultimi 12 mesi. SHALL NOT segnalare speciali, episodi futuri o episodi mancanti prima dell'ultimo presente.

#### Scenario: Stagione nuova

- **WHEN** su Plex c'è fino alla stagione 4 e la 5 è uscita
- **THEN** la serie compare tra le stagioni nuove

#### Scenario: Buco in mezzo

- **WHEN** manca l'episodio 4 ma c'è l'ultimo uscito
- **THEN** la serie non compare

#### Scenario: Serie conclusa da anni

- **WHEN** la serie è finita da più di 12 mesi e su Plex mancano le ultime stagioni
- **THEN** non compare tra le novità

## ADDED Requirements

### Requirement: Serie finite in un elenco a parte

Quando ce ne sono, il risultato SHALL offrire "Serie finite incomplete" con il numero delle serie concluse o cancellate da più di 12 mesi a cui su Plex mancano stagioni o episodi usciti dopo l'ultimo presente. L'elenco SHALL aprirsi nello stesso messaggio, senza un altro controllo, e SHALL seguire le stesse regole su speciali, episodi mancanti in mezzo e numerazione diversa.

#### Scenario: Apertura dell'elenco

- **WHEN** un amministratore preme "Serie finite incomplete"
- **THEN** il messaggio mostra quelle serie, a pagine, e un pulsante per tornare alle novità

#### Scenario: Serie finita e completa

- **WHEN** su Plex ci sono tutti gli episodi, anche divisi in stagioni diverse
- **THEN** la serie non compare
