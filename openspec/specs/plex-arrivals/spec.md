# plex-arrivals Specification

## Purpose

Segnalare a chi gestisce i film chiesti che sono comparsi su Plex, lasciando a lui la chiusura delle richieste.

## Requirements

### Requirement: Proposta dei film arrivati

Dopo la rilettura periodica della libreria il bot SHALL cercare su Plex i film con una richiesta aperta, anche in pausa, e SHALL proporre quelli trovati nel canale amministrativo, al massimo cinque per messaggio e una sola volta per richiesta. Le serie SHALL restarne escluse. Il bot SHALL NOT chiudere richieste da solo.

#### Scenario: Film comparso su Plex

- **WHEN** un film chiesto risulta presente dopo la rilettura
- **THEN** il canale riceve una proposta e la richiesta resta aperta

#### Scenario: Molti film insieme

- **WHEN** gli arrivi non ancora proposti sono più di cinque
- **THEN** i restanti vengono proposti nei giri successivi

### Requirement: Decisione dell'amministratore

Un amministratore SHALL poter chiudere tutti i film proposti, uno solo oppure nessuno. La chiusura SHALL avvisare chi aspetta come una normale aggiunta. Le posizioni nell'elenco SHALL restare fisse e una richiesta già gestita altrove SHALL NOT essere modificata.

#### Scenario: Chiusura di un solo film

- **WHEN** l'amministratore chiude il secondo film dell'elenco
- **THEN** soltanto quella richiesta si completa e gli altri conservano il loro numero

#### Scenario: Non ancora

- **WHEN** l'amministratore preme "Non ancora"
- **THEN** le richieste restano aperte e lo stesso arrivo non viene riproposto

#### Scenario: Richiesta rifiutata nel frattempo

- **WHEN** una richiesta dell'elenco è stata chiusa dalla sua scheda
- **THEN** la conferma non la riapre e non avvisa nessuno una seconda volta
