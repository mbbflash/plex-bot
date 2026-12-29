# plex-server-status Specification

## Purpose

Definire il comando Telegram e il probe sicuro usati per comunicare la raggiungibilità corrente del server Plex configurato.

## Requirements

### Requirement: Comando Telegram Plex Status

Il sistema SHALL riconoscere `/matflixstatus`, il suffisso opzionale `@nome_bot` e le varianti di maiuscole. Il comando SHALL essere disponibile a tutti gli utenti abilitati e SHALL NOT comparire nel menu, dove lo stato di Plex si raggiunge dall'aiuto.

#### Scenario: Comando scritto

- **WHEN** un utente invia `/matflixstatus`
- **THEN** il bot avvia un controllo dello stato del server Plex configurato

#### Scenario: Comando con suffisso bot

- **WHEN** un utente invia `/matflixstatus@nome_bot` in una chat di gruppo
- **THEN** il bot tratta il messaggio come lo stesso comando di stato

#### Scenario: Casing digitato manualmente

- **WHEN** un utente invia manualmente `/MatflixStatus`
- **THEN** il bot riconosce lo stesso comando

### Requirement: Probe fresco e autorevole

Ogni controllo completato SHALL eseguire una nuova richiesta di rete alla radice del server Plex selezionato e SHALL verificare che il `machineIdentifier` restituito coincida con quello configurato. Il sistema MAY riusare un endpoint risolto ancora valido e condividere un probe fra richieste contemporanee, ma SHALL NOT riusare come esito fresco una verifica server completata in precedenza. Il probe SHALL NOT leggere sezioni, librerie, inventario, contenuti o episodi.

#### Scenario: Endpoint già verificato da una ricerca precedente

- **WHEN** il client aveva verificato lo stesso endpoint durante un precedente controllo di disponibilità
- **THEN** `/matflixstatus` effettua comunque una nuova richiesta alla radice e verifica nuovamente il machine identifier

#### Scenario: Richieste status successive

- **WHEN** un controllo status termina e successivamente arriva un nuovo `/matflixstatus`
- **THEN** il nuovo comando avvia un nuovo probe anziché restituire il risultato precedente

#### Scenario: Probe senza scansione librerie

- **WHEN** il sistema controlla lo stato Plex
- **THEN** interroga soltanto quanto necessario a risolvere e verificare il server senza richiedere endpoint di librerie o metadati

### Requirement: Classificazione tri-state

Il sistema SHALL restituire `up` soltanto quando il server è raggiungibile e presenta il machine identifier configurato. Il sistema SHALL restituire `unreachable` quando DNS, TLS, rete, timeout o HTTP 5xx dell'endpoint impediscono il probe anche dopo l'eventuale recupero consentito. Il sistema SHALL restituire `unknown` quando non può formulare una conclusione affidabile a causa di discovery, autenticazione, configurazione, risposta non valida, identità inattesa o integrazione Plex disabilitata.

#### Scenario: Server verificato

- **WHEN** il probe raggiunge il server e riceve il machine identifier configurato
- **THEN** lo stato è `up`

#### Scenario: Endpoint non raggiungibile dopo il recupero

- **WHEN** il probe fallisce per DNS, TLS, rete, timeout o HTTP 5xx e l'eventuale rediscovery non produce un tentativo riuscito
- **THEN** lo stato è `unreachable`

#### Scenario: Machine identifier inatteso

- **WHEN** il server raggiunto restituisce un machine identifier diverso da quello configurato
- **THEN** lo stato è `unknown` e il sistema non dichiara né online né offline il server Plex atteso

#### Scenario: Plex non configurato

- **WHEN** il comando è disponibile in un runtime senza integrazione Plex configurata
- **THEN** lo stato è `unknown` senza tentare connessioni esterne

### Requirement: Budget e recupero endpoint

Discovery, probe, invalidazione e un eventuale singolo retry SHALL condividere un budget complessivo massimo di otto secondi. Ogni discovery SHALL avere una scadenza massima di due secondi, il primo probe SHALL avere una scadenza massima di 2,5 secondi e il secondo probe SHALL avere una scadenza massima di tre secondi; ogni fase SHALL inoltre rispettare il tempo complessivo residuo. Un errore endpoint qualificante SHALL invalidare immediatamente l'endpoint usato, anche quando il tentativo ha raggiunto la propria scadenza, e SHALL attivare al massimo una rediscovery e un secondo probe quando resta tempo nel budget complessivo. Una discovery scaduta o interrotta dalla rete SHALL NOT bastare a dichiarare il server non raggiungibile quando si conosce il suo ultimo indirizzo.

#### Scenario: Endpoint cacheato obsoleto

- **WHEN** il primo probe verso un endpoint cacheato raggiunge la propria scadenza o fallisce per un altro errore qualificante
- **THEN** il sistema invalida l'endpoint prima di decidere se eseguire il retry
- **AND** se resta tempo nel budget complessivo esegue una nuova discovery e al massimo un secondo probe

#### Scenario: Plex.tv non risponde

- **WHEN** la discovery non riesce e l'ultimo indirizzo conosciuto del server risponde
- **THEN** lo stato è `up`

#### Scenario: Non risponde nemmeno l'ultimo indirizzo

- **WHEN** la discovery non riesce e il probe dell'ultimo indirizzo conosciuto fallisce
- **THEN** il sistema ripete una sola volta discovery e probe
- **AND** se falliscono ancora lo stato è `unreachable`

#### Scenario: Endpoint funzionante sul percorso rapido

- **WHEN** discovery e primo probe verificano Plex entro le rispettive scadenze
- **THEN** il sistema restituisce `up` senza invalidare l'endpoint o avviare un secondo tentativo

#### Scenario: Budget complessivo esaurito

- **WHEN** discovery e probe raggiungono la scadenza complessiva di otto secondi
- **THEN** il sistema interrompe ogni tentativo residuo e restituisce `unreachable` o `unknown` secondo l'origine del fallimento

#### Scenario: Errore non qualificante

- **WHEN** il probe fallisce per autenticazione, configurazione, risposta non valida o machine identifier inatteso
- **THEN** il sistema non invalida l'endpoint e non avvia un retry aggiuntivo rispetto alla politica prevista per quell'errore

### Requirement: Messaggio utente sintetico e sicuro

Il bot SHALL adattare il feedback alla durata del controllo. Se il controllo termina entro 1,5 secondi, SHALL inviare direttamente un solo messaggio finale. Se il controllo è ancora in corso dopo 1,5 secondi, SHALL inviare `⏳ Sto verificando la connessione a Plex…` e SHALL sostituire il testo dello stesso messaggio con il risultato finale al completamento. Per `up` il testo finale SHALL essere `🟢 Plex è online e raggiungibile.`; per `unreachable` SHALL essere `🔴 Plex non è raggiungibile in questo momento.`; per `unknown` SHALL essere `🟠 Non riesco a verificare lo stato di Plex in questo momento.`. I messaggi SHALL NOT includere cause tecniche, token, URL, hostname, indirizzi IP, porte, machine identifier, tipo di connessione o tempi di risposta. Al posto di `Plex` i messaggi SHALL riportare il nome del server, quando è configurato.

#### Scenario: Risposta completata sul percorso rapido

- **WHEN** il controllo termina prima della soglia di 1,5 secondi
- **THEN** il bot annulla il feedback temporaneo e invia soltanto il messaggio finale corrispondente al risultato

#### Scenario: Controllo ancora in corso oltre la soglia

- **WHEN** il controllo non è terminato dopo 1,5 secondi
- **THEN** il bot invia un messaggio temporaneo che comunica la verifica in corso senza mostrare dettagli tecnici
- **AND** al completamento modifica quel messaggio con il testo finale corrispondente al risultato

#### Scenario: Risposta online dopo recupero

- **WHEN** il secondo tentativo verifica il server dopo che il messaggio temporaneo è stato inviato
- **THEN** il bot modifica lo stesso messaggio in `🟢 Plex è online e raggiungibile.`

#### Scenario: Risposta non raggiungibile dopo recupero

- **WHEN** il controllo lento termina con `unreachable`
- **THEN** il bot modifica lo stesso messaggio in `🔴 Plex non è raggiungibile in questo momento.`

#### Scenario: Risposta non verificabile dopo recupero

- **WHEN** il controllo lento termina con `unknown`
- **THEN** il bot modifica lo stesso messaggio in `🟠 Non riesco a verificare lo stato di Plex in questo momento.`

#### Scenario: Risposta online

- **WHEN** il risultato del controllo è `up`
- **THEN** l'utente riceve soltanto il messaggio verde di server online

#### Scenario: Risposta non raggiungibile

- **WHEN** il risultato del controllo è `unreachable`
- **THEN** l'utente riceve soltanto il messaggio rosso di indisponibilità momentanea

#### Scenario: Risposta non verificabile

- **WHEN** il risultato del controllo è `unknown`
- **THEN** l'utente riceve soltanto il messaggio arancione che non attribuisce la causa al server

### Requirement: Diagnostica normalizzata

Il sistema SHALL registrare per ogni probe stato, durata e ragione normalizzata sufficienti alla diagnosi operativa, ma SHALL NOT registrare token, URL, hostname, indirizzi IP, porte, machine identifier, payload Resources o risposta server completa.

#### Scenario: Probe fallito

- **WHEN** un controllo termina con `unreachable` o `unknown`
- **THEN** i log permettono di distinguere stato e categoria di fallimento senza contenere credenziali o dettagli identificativi dell'infrastruttura
