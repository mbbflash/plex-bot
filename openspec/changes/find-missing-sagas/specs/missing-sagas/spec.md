## ADDED Requirements

### Requirement: Controllo a richiesta delle saghe

Con Plex configurato, `/aperte` SHALL offrire "Seguiti e spin-off". Il controllo SHALL partire solo da un amministratore nel canale amministrativo e SHALL essercene uno solo alla volta. SHALL NOT creare richieste né scaricare contenuti.

#### Scenario: Avvio

- **WHEN** un amministratore preme "Seguiti e spin-off"
- **THEN** un messaggio nel canale dice che la ricerca è in corso e diventa il risultato

#### Scenario: Persona non autorizzata

- **WHEN** preme il pulsante chi non amministra il canale
- **THEN** il controllo non parte

### Requirement: Titoli collegati e mancanti

Il risultato SHALL elencare le saghe di cui su Plex c'è almeno un titolo e mancano film o serie già usciti, prima quelle con l'uscita più recente. SHALL NOT mostrare titoli futuri o senza data, corti, opere amatoriali ed elenchi che non sono saghe. SHALL nominare la fonte e dire che in italiano o in digitale un titolo può arrivare più tardi.

#### Scenario: Spin-off mancante

- **WHEN** su Plex c'è una serie e manca un suo spin-off già uscito
- **THEN** la sua saga compare con quel titolo

#### Scenario: Saga compresa in un'altra

- **WHEN** i titoli mancanti di una saga stanno tutti in un'altra
- **THEN** compare solo la più ampia

### Requirement: Una saga alla volta

Un pulsante numerato SHALL aprire una saga nello stesso messaggio, con film e serie divisi, l'anno e il collegamento a IMDb, quanti titoli ci sono su Plex e quanti mancano. Gli elenchi lunghi SHALL dividersi in pagine.

#### Scenario: Ritorno all'elenco

- **WHEN** si preme "Torna alle saghe"
- **THEN** il messaggio torna alla pagina in cui si trova quella saga

#### Scenario: Elenco superato

- **WHEN** si preme un pulsante di un risultato sostituito da uno più recente
- **THEN** il bot dice che è vecchio e non lo cambia

### Requirement: Titoli che non interessano

Un amministratore SHALL poter nascondere un titolo o una saga intera. La scelta SHALL valere anche per i controlli successivi e SHALL potersi annullare da "Saghe nascoste" o dalla saga.

#### Scenario: Saga nascosta

- **WHEN** un amministratore nasconde una saga e rifà il controllo
- **THEN** la saga non compare nell'elenco ma tra quelle nascoste

### Requirement: Errori

Il controllo SHALL restare sotto 50 chiamate esterne per esecuzione. Dopo un errore SHALL riprovare un minuto dopo e al terzo di fila SHALL dire che Wikidata non risponde e offrire "Riprova". Senza una lettura recente della libreria SHALL dire che Plex non risponde.

#### Scenario: Wikidata non risponde

- **WHEN** Wikidata rifiuta per tre tentativi
- **THEN** il messaggio lo dice e offre "Riprova"
