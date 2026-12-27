# season-requests Specification

## Purpose

Definire come una persona chiede una serie intera, le stagioni o gli episodi che mancano, e come il bot conserva ciò che ognuno aspetta.

## Requirements

### Requirement: Esito del sì di una serie

Dopo la conferma del titolo il bot SHALL confrontare la copertura Plex con le stagioni uscite secondo il catalogo. Se la serie non è su Plex o Plex non è verificabile SHALL registrare la richiesta della serie intera. Se è presente SHALL chiedere soltanto di ciò che manca. Se la persona aspetta già quella serie SHALL dire a che punto è senza creare altre righe.

#### Scenario: Serie assente

- **WHEN** la persona conferma una serie che non è su Plex
- **THEN** il bot crea una sola riga senza stagione e una sola scheda amministrativa con il numero di stagioni uscite, se noto

#### Scenario: Plex non verificabile

- **WHEN** il controllo della serie restituisce `unknown`
- **THEN** la serie intera viene chiesta e la scheda amministrativa dice che Plex è da controllare

#### Scenario: Serie già completa

- **WHEN** su Plex ci sono tutte le stagioni e gli episodi usciti
- **THEN** il bot dice che c'è già e, solo se la serie continua e non è già seguita, offre gli avvisi sui nuovi episodi

### Requirement: Stagioni ed episodi mancanti noti

Quando le stagioni uscite sono note il bot SHALL proporre prima le stagioni intere assenti e, solo se non ce ne sono, gli episodi mancanti dell'ultima stagione con buchi. Stagioni ed episodi che la persona aspetta già SHALL NOT essere proposti. Più stagioni assenti chieste insieme SHALL occupare una sola riga e una sola scheda.

#### Scenario: Una stagione assente

- **WHEN** è uscita la stagione 4 e su Plex ci sono le prime tre
- **THEN** il bot chiede se domandare la stagione 4 e un sì crea la richiesta `(id, season = 4)`

#### Scenario: Più stagioni assenti

- **WHEN** mancano le stagioni 4 e 5 e la persona preme "Sì, chiedile"
- **THEN** viene creata una sola richiesta che riporta "Stagioni 4 e 5"

#### Scenario: Solo alcuni episodi

- **WHEN** nessuna stagione è assente e nella stagione 4 mancano gli episodi 9 e 10
- **THEN** il bot propone e registra soltanto quei due episodi

#### Scenario: Offerta rifiutata

- **WHEN** la persona preme "No, mi basta così"
- **THEN** il percorso finisce senza creare richieste

### Requirement: Stagioni uscite non note

Quando il catalogo non dice che cosa è uscito il bot SHALL mostrare le stagioni presenti, SHALL dire che non sa se è uscito altro e SHALL chiedere se bastano. Se manca qualcosa SHALL proporre al massimo due ipotesi e SHALL permettere di scegliere un'altra stagione. Gli speciali SHALL NOT essere proposti.

#### Scenario: Manca qualcosa

- **WHEN** la persona preme "No, manca qualcosa" e su Plex c'è fino alla stagione 3
- **THEN** il bot propone le ipotesi più probabili, partendo dai buchi visti su Plex, e poi le altre stagioni

#### Scenario: Nuovi episodi non precisati

- **WHEN** la persona sceglie una stagione già presente e il catalogo non la conosce
- **THEN** il bot dice fino a quale episodio arriva e può chiedere i nuovi episodi senza inventarne i numeri

#### Scenario: Molte stagioni

- **WHEN** la persona sceglie "Un'altra stagione" e il catalogo non risponde
- **THEN** l'elenco mostra le stagioni di Plex e le successive, e altre otto a ogni pressione di "Altre stagioni"

### Requirement: Episodi mancanti affidabili

Il bot SHALL calcolare gli episodi mancanti unendo tutte le copie della serie. Il numero di episodi del catalogo SHALL essere usato soltanto se non è inferiore all'ultimo episodio su Plex; altrimenti SHALL contare solo i buchi visti su Plex. Una numerazione per anno SHALL NOT produrre stagioni mancanti intermedie.

#### Scenario: Buco coperto da un'altra copia

- **WHEN** l'episodio che manca in una libreria è presente in un'altra
- **THEN** non viene proposto come mancante

#### Scenario: Numerazione diversa

- **WHEN** su Plex l'ultimo episodio è il 24 e il catalogo ne conta 12
- **THEN** il bot non dichiara mancanti episodi in base al catalogo

### Requirement: Richieste di stagione condivise

Una richiesta di stagione SHALL essere identificata da `(id, season)` e SHALL conservare per ogni persona gli episodi attesi, la lingua e lo stato. Chi si aggiunge a una riga aperta SHALL conservare la propria esigenza senza modificare quella degli altri. Lo stesso tocco ricevuto due volte SHALL NOT creare una seconda esigenza.

#### Scenario: Esigenze diverse sulla stessa stagione

- **WHEN** una persona aspetta l'episodio 7 e un'altra chiede gli episodi 7 e 8
- **THEN** resta una sola riga con due esigenze distinte

#### Scenario: Riga precedente senza esigenze

- **WHEN** qualcuno si aggiunge a una stagione chiesta prima che esistessero le esigenze personali
- **THEN** quella precedente resta da verificare a parte e non viene trasformata in episodi inventati

### Requirement: Richiesta intera ampliata

Se una persona si aggiunge a una richiesta di alcune stagioni e ne vuole altre, o tutta la serie, la riga SHALL descrivere l'insieme e il bot SHALL pubblicare una nuova scheda amministrativa al posto della precedente. Senza un'esigenza più ampia SHALL aggiornare quella esistente.

#### Scenario: Stagione in più

- **WHEN** la riga chiede le stagioni 2 e 3 e una persona chiede le stagioni 3 e 4
- **THEN** la riga riporta le stagioni 2, 3 e 4 e la scheda precedente non ha più pulsanti

### Requirement: Arrivo degli episodi

Per le richieste in qualsiasi lingua il bot SHALL riconoscere gli episodi presenti su Plex, avvisare e chiudere quando non manca nulla. Per le richieste in italiano SHALL attendere la conferma di chi gestisce, perché Plex non certifica l'audio.

#### Scenario: Episodi arrivati in parte

- **WHEN** arriva uno dei due episodi attesi in qualsiasi lingua
- **THEN** la persona riceve un avviso con ciò che manca e la richiesta resta aperta

#### Scenario: Episodi italiani presenti

- **WHEN** gli episodi chiesti in italiano compaiono su Plex
- **THEN** la richiesta resta aperta fino alla conferma nel canale amministrativo

### Requirement: Ripristino della scheda

`/resend <IMDb ID>` SHALL ripubblicare la richiesta aperta dell'intero contenuto e `/resend <IMDb ID> <stagione>` quella della sola stagione. In assenza di una corrispondenza o con una stagione non valida SHALL NOT pubblicare né modificare nulla.

#### Scenario: Stagione specifica

- **WHEN** un amministratore invia `/resend tt1234567 S03`
- **THEN** viene ripubblicata soltanto la richiesta aperta della stagione 3

#### Scenario: Solo richieste stagionali

- **WHEN** un amministratore omette la stagione ed esistono solo richieste di singole stagioni
- **THEN** il bot non ne sceglie una al suo posto
