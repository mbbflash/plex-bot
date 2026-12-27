## MODIFIED Requirements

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

## ADDED Requirements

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
