# my-requests Specification

## Purpose

Mostrare a ogni persona che cosa ha chiesto e quali serie segue, e permettere di annullare una richiesta o togliere un avviso.

## Requirements

### Requirement: Elenco delle proprie richieste

`/richieste` e "Le mie richieste" SHALL mostrare in un solo messaggio le richieste della persona divise per stato, dalla più recente, e le serie di cui riceve avvisi. Lo stato SHALL essere quello della sua esigenza e SHALL NOT riportare ciò che hanno chiesto gli altri. Le richieste in arrivo e quelle in pausa SHALL essere al massimo venti per gruppo, quelle arrivate o rifiutate cinque.

#### Scenario: Richieste in stati diversi

- **WHEN** la persona ha una richiesta aperta, una in pausa e una completata
- **THEN** ciascuna compare nel proprio gruppo con titolo ed eventuale stagione

#### Scenario: Riga condivisa

- **WHEN** gli episodi chiesti dalla persona sono arrivati ma altri aspettano ancora i loro
- **THEN** per lei la richiesta risulta arrivata

#### Scenario: Riga storica senza titolo

- **WHEN** una richiesta storica non ha un titolo salvato
- **THEN** l'elenco dice che il titolo non è disponibile e non lo inventa

#### Scenario: Nessuna richiesta

- **WHEN** la persona non ha richieste né serie seguite
- **THEN** il bot dice che non ha ancora chiesto niente

### Requirement: Annullamento di una richiesta

Il bot SHALL offrire l'annullamento di tutte le richieste aperte ammesse dal limite personale, dalla più recente, e SHALL chiedere conferma. L'annullamento SHALL togliere soltanto quella persona e le sue esigenze. Se non resta nessuno la richiesta SHALL diventare `annullata` e la scheda amministrativa SHALL chiudersi.

#### Scenario: Molte richieste aperte

- **WHEN** una persona con 40 richieste aperte apre l'elenco per annullare
- **THEN** le trova tutte, compresa la più vecchia

#### Scenario: Unico richiedente

- **WHEN** l'unica persona in attesa conferma l'annullamento
- **THEN** la richiesta diventa `annullata` e la scheda amministrativa non ha più pulsanti

#### Scenario: Altri in attesa

- **WHEN** annulla una di due persone
- **THEN** la richiesta resta aperta per l'altra con le sue esigenze

#### Scenario: Ripensamento

- **WHEN** la persona risponde "No, tienila"
- **THEN** nulla cambia e torna l'elenco

### Requirement: Fine degli avvisi di una serie

"Non avvisarmi più" SHALL mostrare le serie seguite, una riga per titolo, e SHALL togliere gli avvisi di tutte le stagioni della serie scelta.

#### Scenario: Più stagioni seguite

- **WHEN** la persona toglie gli avvisi di una serie di cui segue due stagioni
- **THEN** non riceve più avvisi per nessuna delle due

### Requirement: Registrazione dei comandi

Il menu Telegram degli utenti SHALL contenere `start`, `richieste`, `aiuto` e `credits`, sincronizzati con una sola chiamata. Gli altri comandi SHALL restare utilizzabili senza comparire nel menu.

#### Scenario: Menu degli utenti

- **WHEN** i comandi vengono registrati
- **THEN** Telegram propone quei quattro comandi con una descrizione in italiano
