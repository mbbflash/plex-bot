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
