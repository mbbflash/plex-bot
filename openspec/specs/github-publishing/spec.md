# github-publishing Specification

## Purpose

Definire quando e a quali condizioni GitHub pubblica i due bot, come li prova e li controlla, e che cosa può comparire nei log pubblici.

## Requirements

### Requirement: Il bot di prova segue main

Ogni commit che arriva in `main` SHALL essere pubblicato sul bot di prova dopo il superamento dei controlli di qualità, senza altre azioni. Un commit superato da uno più recente SHALL NOT sostituirlo.

#### Scenario: Modifica unita

- **WHEN** una pull request viene unita in `main` e i controlli passano
- **THEN** il bot di prova viene pubblicato da quel commit

#### Scenario: Controlli falliti

- **WHEN** i controlli non passano
- **THEN** il bot di prova resta alla versione precedente

#### Scenario: Ripetizione di un avvio vecchio

- **WHEN** si ripete la pubblicazione di un commit che non è più la punta di `main`
- **THEN** la pubblicazione si ferma senza cambiare il bot

### Requirement: Produzione solo con avvio esplicito

GitHub SHALL pubblicare la produzione solo con un avvio manuale di uno degli account autorizzati per nome, che indica il commit completo. Lo stesso SHALL valere per chi rilancia un avvio. Il commit SHALL essere la punta di `main` ed essere già stato pubblicato con successo sul bot di prova. Una modifica unita SHALL NOT pubblicare la produzione.

#### Scenario: Commit provato

- **WHEN** un account autorizzato avvia la pubblicazione con la punta di `main`, già sul bot di prova
- **THEN** la produzione viene pubblicata da quel commit

#### Scenario: Commit non provato

- **WHEN** il commit indicato non risulta pubblicato con successo sul bot di prova
- **THEN** l'avvio si ferma prima di usare le chiavi di produzione

#### Scenario: Main è avanzato

- **WHEN** dopo l'ok arriva in `main` un altro commit
- **THEN** l'avvio si ferma e serve un nuovo ok

#### Scenario: Avvio di un altro collaboratore

- **WHEN** un account non autorizzato, anche con accesso in scrittura, avvia o rilancia la pubblicazione
- **THEN** la produzione non cambia

### Requirement: Chiavi separate e protette

Le chiavi di prova e di produzione SHALL stare in ambienti separati, disponibili solo a `main`. Pull request, fork e altri branch SHALL NOT riceverle. Finché la repository è privata la pubblicazione da GitHub SHALL NOT partire.

#### Scenario: Pull request da un fork

- **WHEN** arriva una pull request, anche da un fork
- **THEN** nessun lavoro con accesso alle chiavi viene avviato

#### Scenario: Repository privata

- **WHEN** arriva un commit in `main` mentre la repository è privata
- **THEN** la pubblicazione viene saltata e non vale come prova

### Requirement: Log pubblici senza dati

I log di GitHub SHALL NOT mostrare chiavi, identificativi, indirizzi dei bot, nomi dei bot o nome dell'account. Un fallimento SHALL riportare un messaggio che indica come procedere.

#### Scenario: Pubblicazione rifiutata da Cloudflare

- **WHEN** Cloudflare rifiuta la pubblicazione
- **THEN** il log dice che è stata rifiutata e come leggere il motivo dal computer, senza riportarlo
