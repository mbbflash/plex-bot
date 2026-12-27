# series-follows Specification

## Purpose

Avvisare chi segue una serie quando su Plex arrivano nuovi episodi, senza annunciare ciò che c'era già.

## Requirements

### Requirement: Stagioni seguite

Seguire una serie SHALL attivare gli avvisi per la stagione più recente su Plex e per quella successiva, oppure per la prima se la serie non ha stagioni su Plex. Il bot SHALL ricordare gli episodi già presenti in quel momento.

#### Scenario: Serie con tre stagioni

- **WHEN** la persona segue una serie che su Plex arriva alla stagione 3
- **THEN** riceve avvisi per i nuovi episodi delle stagioni 3 e 4

#### Scenario: Episodi già presenti

- **WHEN** inizia a seguire una stagione che ha già cinque episodi
- **THEN** quei cinque non generano avvisi

### Requirement: Stagioni successive

Quando su Plex c'è l'ultima stagione seguita da una persona o una più recente, il bot SHALL seguire anche quella dopo l'ultima presente, senza chiedere nulla. Le stagioni arrivate insieme a quella attesa SHALL generare avvisi; se la persona era rimasta indietro il bot SHALL ripartire dall'ultima presente senza annunciarne gli episodi. L'aggiunta SHALL NOT fermarsi al limite personale, che vale solo per le nuove serie da seguire, e SHALL NOT avvenire per chi ha tolto gli avvisi o perso l'accesso.

#### Scenario: Arriva la stagione attesa

- **WHEN** la persona segue le stagioni 3 e 4 e arriva il primo episodio della 4
- **THEN** riceve l'avviso e da quel momento segue anche la 5

#### Scenario: Due stagioni insieme

- **WHEN** le stagioni 4 e 5 arrivano tra un controllo e l'altro
- **THEN** la persona viene avvisata di entrambe

#### Scenario: Avvisi rimasti indietro

- **WHEN** una persona seguiva solo stagioni già superate da quelle su Plex
- **THEN** il bot riparte da ciò che è presente, senza annunciarlo, e avvisa per gli episodi successivi

### Requirement: Controllo e avviso

Il controllo SHALL avvenire a ogni giro di trenta minuti e SHALL raggruppare gli episodi nuovi di una stagione in un avviso per persona. Se all'inizio la copertura non era verificabile, la prima lettura riuscita SHALL diventare il punto di partenza senza avvisi. Un errore su una serie SHALL NOT fermare le altre.

#### Scenario: Due episodi nuovi

- **WHEN** due episodi compaiono tra un controllo e l'altro
- **THEN** la persona riceve un solo avviso che li indica entrambi

#### Scenario: Plex non disponibile all'inizio

- **WHEN** Plex era irraggiungibile quando la persona ha iniziato a seguire la serie
- **THEN** la prima lettura riuscita non annuncia gli episodi che trova

#### Scenario: Molte serie

- **WHEN** le serie da controllare non entrano in un'esecuzione
- **THEN** le successive proseguono da dove si era fermata, una volta per serie

### Requirement: Fine automatica

Gli avvisi SHALL spegnersi quando la persona blocca il bot o perde l'accesso.

#### Scenario: Accesso tolto

- **WHEN** una persona esclusa segue ancora una serie
- **THEN** il controllo spegne l'avviso senza scriverle
