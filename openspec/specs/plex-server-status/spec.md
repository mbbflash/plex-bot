# plex-server-status Specification

## Purpose

Definire il comando Telegram e il probe sicuro usati per comunicare la raggiungibilità corrente del server Matflix configurato.

## Requirements

### Requirement: Comando Telegram Matflix Status

Il sistema SHALL registrare `matflixstatus` nel menu ufficiale Telegram con una descrizione italiana dello stato Matflix e SHALL riconoscere `/matflixstatus`, il suffisso opzionale `@nome_bot` e le varianti di maiuscole digitate manualmente. Il sistema SHALL rendere il comando disponibile a tutti gli utenti del bot.

#### Scenario: Comando selezionato dal menu

- **WHEN** un utente seleziona `/matflixstatus` dal menu Telegram
- **THEN** il bot avvia un controllo dello stato del server Matflix configurato

#### Scenario: Comando con suffisso bot

- **WHEN** un utente invia `/matflixstatus@nome_bot` in una chat di gruppo
- **THEN** il bot tratta il messaggio come lo stesso comando di stato

#### Scenario: Casing digitato manualmente

- **WHEN** un utente invia manualmente `/MatflixStatus`
- **THEN** il bot riconosce il comando pur mantenendo `matflixstatus` minuscolo nel menu ufficiale

### Requirement: Probe fresco e autorevole

Ogni controllo completato SHALL eseguire una nuova richiesta di rete alla radice del server Plex selezionato e SHALL verificare che il `machineIdentifier` restituito coincida con quello configurato. Il sistema MAY riusare un endpoint risolto ancora valido e condividere un probe fra richieste contemporanee, ma SHALL NOT riusare come esito fresco una verifica server completata in precedenza. Il probe SHALL NOT leggere sezioni, librerie, inventario, contenuti o episodi.

#### Scenario: Endpoint già verificato da una ricerca precedente

- **WHEN** il client aveva verificato lo stesso endpoint durante un precedente controllo di disponibilità
- **THEN** `/matflixstatus` effettua comunque una nuova richiesta alla radice e verifica nuovamente il machine identifier

#### Scenario: Richieste status successive

- **WHEN** un controllo status termina e successivamente arriva un nuovo `/matflixstatus`
- **THEN** il nuovo comando avvia un nuovo probe anziché restituire il risultato precedente

#### Scenario: Probe senza scansione librerie

- **WHEN** il sistema controlla lo stato Matflix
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
- **THEN** lo stato è `unknown` e il sistema non dichiara né online né offline il server Matflix atteso

#### Scenario: Plex non configurato

- **WHEN** il comando è disponibile in un runtime senza integrazione Plex configurata
- **THEN** lo stato è `unknown` senza tentare connessioni esterne

### Requirement: Budget e recupero endpoint

Discovery, probe, invalidazione e un eventuale singolo retry SHALL condividere un unico budget massimo di cinque secondi. Un errore endpoint qualificante SHALL poter invalidare l'endpoint cacheato e attivare la rediscovery prevista, ma il sistema SHALL interrompere il controllo alla scadenza senza estendere o moltiplicare il budget.

#### Scenario: Endpoint cacheato obsoleto

- **WHEN** il probe verso l'endpoint cacheato fallisce per un errore qualificante e rimane tempo nel budget
- **THEN** il sistema invalida l'endpoint, esegue al massimo una rediscovery e ripete la verifica entro la stessa scadenza

#### Scenario: Budget esaurito

- **WHEN** discovery o probe raggiungono la scadenza complessiva di cinque secondi
- **THEN** il sistema interrompe ogni tentativo residuo e restituisce `unreachable` o `unknown` secondo l'origine del timeout

### Requirement: Messaggio utente sintetico e sicuro

Il bot SHALL inviare un solo messaggio finale per ogni comando completato. Per `up` SHALL inviare `🟢 Matflix è online e raggiungibile.`; per `unreachable` SHALL inviare `🔴 Matflix non è raggiungibile in questo momento.`; per `unknown` SHALL inviare `🟠 Non riesco a verificare lo stato di Matflix in questo momento.`. I messaggi SHALL NOT includere cause tecniche, token, URL, hostname, indirizzi IP, porte, machine identifier, tipo di connessione o tempi di risposta.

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
