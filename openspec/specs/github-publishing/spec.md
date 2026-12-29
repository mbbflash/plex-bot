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

GitHub SHALL pubblicare la produzione solo con un avvio manuale di uno degli account autorizzati per nome, che indica il commit completo. Lo stesso SHALL valere per chi rilancia un avvio. Il commit SHALL essere la punta di `main`, essere già sul bot di prova e averne superato la prova automatica. Una modifica unita SHALL NOT pubblicare la produzione.

#### Scenario: Commit provato

- **WHEN** un account autorizzato avvia la pubblicazione con la punta di `main`, che ha superato la prova automatica
- **THEN** la produzione viene pubblicata da quel commit

#### Scenario: Commit non provato

- **WHEN** il commit indicato non è sul bot di prova o la sua prova è fallita o ancora in corso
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

### Requirement: Prova automatica del bot di prova

Dopo ogni pubblicazione riuscita sul bot di prova GitHub SHALL usarlo come una persona, senza pubblicarlo di nuovo, e SHALL annullare le richieste create. Le richieste SHALL nascere davvero, qualunque titolo ci sia su Plex. L'esecuzione SHALL riuscire solo se tutte le operazioni riescono e se i log di Cloudflare, letti per intero, non contengono errori. Un'altra pubblicazione sul bot di prova SHALL NOT iniziare durante la prova.

#### Scenario: Prova riuscita

- **WHEN** tutte le operazioni riescono e nei log non ci sono errori
- **THEN** l'esecuzione è verde e quel commit può andare in produzione

#### Scenario: Errore del bot

- **WHEN** un'operazione fallisce o il bot scrive un errore nei log
- **THEN** l'esecuzione è rossa e quel commit non può andare in produzione

#### Scenario: Richiesta non creata

- **WHEN** il bot risponde ma una richiesta non arriva nel canale
- **THEN** la prova non è riuscita

#### Scenario: Log non leggibili

- **WHEN** i log di Cloudflare sono vuoti o si interrompono
- **THEN** la prova non è riuscita e il riepilogo chiede di ripeterla

### Requirement: Plex spento durante la prova

La prova SHALL distinguere Plex che non risponde da un errore del bot e SHALL dirlo nel riepilogo. Plex spento SHALL NOT bastare da solo a far fallire la prova, e SHALL NOT giustificare un errore del bot.

#### Scenario: Bot a posto e Plex spento

- **WHEN** tutte le operazioni riescono mentre Plex non risponde
- **THEN** la prova è riuscita e il riepilogo avverte che le risposte di Plex non sono state provate

#### Scenario: Errore con Plex spento

- **WHEN** un'operazione fallisce mentre Plex non risponde
- **THEN** la prova non è riuscita e il riepilogo dice che anche Plex non rispondeva

### Requirement: Release dopo la produzione

Dopo una pubblicazione riuscita in produzione GitHub SHALL creare il tag `vX.Y.Z` su quel commit e la release con le note del changelog di tutte le versioni uscite dopo l'ultima release e l'elenco dei componenti. Solo quel lavoro SHALL poter scrivere nella repository, e SHALL NOT ricevere le chiavi dei bot.

#### Scenario: Versione nuova

- **WHEN** la produzione viene pubblicata con una versione senza release
- **THEN** compaiono il tag e la release con l'elenco dei componenti

#### Scenario: Più versioni insieme

- **WHEN** dall'ultima release sono uscite più versioni
- **THEN** le note le riportano tutte, dalla più recente

#### Scenario: Stessa versione ripubblicata

- **WHEN** la release di quella versione esiste già
- **THEN** tag e release restano come sono

### Requirement: Controllo del bot vero

Dopo una pubblicazione in produzione GitHub SHALL controllare il bot per almeno un giro dei lavori periodici, solo leggendo; errori nei log di Cloudflare, collegamento con Telegram e messaggi non consegnati. Il controllo SHALL NOT scrivere a nessuno né annullare la pubblicazione.

#### Scenario: Bot vero con errori

- **WHEN** nei log compare un errore o Telegram non riesce a consegnare un messaggio
- **THEN** il controllo è rosso e il riepilogo dice quale verifica non è riuscita

### Requirement: Riepiloghi senza dati

La prova e il controllo SHALL lasciare un riepilogo breve nella pagina dell'esecuzione, con soli esiti, nomi generici delle operazioni e numeri. Dei log di Cloudflare SHALL comparire solo il conteggio.

#### Scenario: Lettura dal telefono

- **WHEN** si apre un'esecuzione conclusa
- **THEN** il riepilogo dice l'esito senza ID, titoli, indirizzi, nomi di persone o di bot
