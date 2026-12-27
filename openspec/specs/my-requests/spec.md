# my-requests Specification

## Purpose

Mostrare a ogni persona che cosa ha chiesto, quali problemi ha segnalato e quali serie segue, e permettere di annullare una richiesta o togliere un avviso.

## Requirements

### Requirement: Elenco delle proprie richieste

`/richieste` e "Le mie richieste" SHALL mostrare in un solo messaggio le richieste della persona, dalla più recente, divise tra "Ancora in corso" e "Finite" e con lo stato accanto al titolo; a parte, le serie di cui riceve avvisi. Lo stato SHALL essere quello della sua esigenza e SHALL NOT riportare ciò che hanno chiesto gli altri. Quelle arrivate e quelle rifiutate SHALL essere al massimo cinque per tipo.

#### Scenario: Richieste in stati diversi

- **WHEN** la persona ha una richiesta aperta, una in pausa e una completata
- **THEN** le prime due compaiono tra quelle in corso e la terza tra le finite, con titolo, eventuale stagione e stato

#### Scenario: Riga condivisa

- **WHEN** gli episodi chiesti dalla persona sono arrivati ma altri aspettano ancora i loro
- **THEN** per lei la richiesta risulta arrivata

#### Scenario: Riga storica senza titolo

- **WHEN** una richiesta storica non ha un titolo salvato
- **THEN** l'elenco dice che il titolo non è disponibile e non lo inventa

#### Scenario: Elenco troppo lungo

- **WHEN** le voci in corso o le serie seguite non stanno nello spazio del messaggio
- **THEN** l'elenco mostra le prime e dice quante ne restano, senza nascondere le altre parti

#### Scenario: Nessuna richiesta

- **WHEN** la persona non ha richieste, segnalazioni né serie seguite
- **THEN** il bot dice che non ha ancora chiesto niente e non ha segnalato problemi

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

### Requirement: Segnalazioni nell'elenco

L'elenco SHALL comprendere i problemi segnalati dalla persona, con il motivo scelto e l'esito; quelli chiusi SHALL essere al massimo cinque. SHALL NOT mostrare le segnalazioni a cui non ha partecipato né le note scritte in una segnalazione.

#### Scenario: Segnalazioni in stati diversi

- **WHEN** la persona ha segnalato un problema da sistemare, uno che richiede tempo, uno sistemato e uno che non si può sistemare
- **THEN** i primi due compaiono tra le voci in corso e gli altri tra le finite

#### Scenario: Segnalazione condivisa con una nota

- **WHEN** due persone hanno segnalato lo stesso problema e una ha scritto una nota
- **THEN** entrambe vedono la segnalazione e nessuna vede la nota

#### Scenario: Segnalazione di altri

- **WHEN** un problema è stato segnalato soltanto da un'altra persona
- **THEN** non compare nell'elenco

### Requirement: Solo l'ultimo esito

Se la persona ha chiesto più volte lo stesso titolo e la stessa stagione, l'elenco SHALL mostrare solo l'esito più recente. Le richieste ancora aperte SHALL comparire sempre; stagioni diverse e segnalazioni SHALL NOT essere unite.

#### Scenario: Titolo chiesto più volte

- **WHEN** un titolo rifiutato è stato chiesto di nuovo ed è arrivato
- **THEN** compare una volta sola, come arrivato
