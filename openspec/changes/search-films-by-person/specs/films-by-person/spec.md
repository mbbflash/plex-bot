## ADDED Requirements

### Requirement: Ricerca di un attore o di un regista

Con Plex configurato, `/cerca` seguito da un nome SHALL mostrare nel canale amministrativo i film di quella persona. SHALL rispondere solo a chi amministra il canale. SHALL NOT creare richieste.

#### Scenario: Una sola persona

- **WHEN** un amministratore scrive `/cerca` e un nome che appartiene a una sola persona
- **THEN** il messaggio mostra i suoi film

#### Scenario: Più persone

- **WHEN** il nome appartiene a più persone
- **THEN** il messaggio ne elenca al massimo cinque con mestiere e anno di nascita e un numero apre i film di una

#### Scenario: Nome assente o sconosciuto

- **WHEN** il nome manca o non si trova
- **THEN** il bot lo dice con un esempio

#### Scenario: Persona non autorizzata

- **WHEN** scrive il comando o preme un pulsante chi non amministra il canale
- **THEN** la ricerca non parte

### Requirement: Film su Plex e mancanti

Il risultato SHALL dividere i film fra quelli su Plex e quelli già usciti che mancano, dal più recente, con anno e collegamento a IMDb, e SHALL dire quanti sono. SHALL segnalare i film anche diretti da chi vi recita, dividersi in pagine e poter mostrare solo i mancanti. SHALL nominare la fonte e dire che qualche titolo può mancare.

#### Scenario: Film non ancora uscito

- **WHEN** un film non è su Plex e deve ancora uscire o non ha una data
- **THEN** non compare

### Requirement: Fonti che non rispondono

Dopo un errore di Wikidata il bot SHALL riprovare una volta e poi dirlo. Senza una lettura recente della libreria SHALL dire che Plex non risponde e SHALL NOT cercare.

#### Scenario: Errore durante il cambio di pagina

- **WHEN** Wikidata non risponde dopo la pressione di un pulsante
- **THEN** il messaggio resta com'è e un avviso lo dice
