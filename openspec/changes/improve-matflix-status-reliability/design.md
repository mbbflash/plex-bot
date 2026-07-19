## Context

Il comando `/matflixstatus` usa un budget complessivo di cinque secondi propagato a discovery, probe e retry. `PlexClient.withServer()` invalida l'endpoint soltanto quando decide di riprovare; se un endpoint cacheato rimane bloccato fino alla scadenza del segnale complessivo, il segnale risulta già abortito, il retry viene escluso e l'endpoint non viene invalidato. Un endpoint remoto aggiornato può quindi essere disponibile mentre il comando continua temporaneamente a restituire `unreachable`.

I controlli normali osservati terminano in meno di un secondo, quindi mostrare sempre un messaggio di avanzamento aggiungerebbe rumore. Nei casi di recupero, invece, un budget più ampio senza feedback farebbe apparire il bot bloccato. L'API grammY già espone sia il messaggio restituito da `sendMessage` sia `editMessageText`, perciò il feedback adattivo non richiede nuove dipendenze.

La change modifica la capability `plex-server-status` introdotta da `add-matflix-status-command`. Quella delta spec deve essere sincronizzata nelle specifiche principali prima che questa change venga finalizzata.

## Goals / Non-Goals

**Goals:**

- Dare sempre al recupero di un endpoint obsoleto tempo riservato per invalidazione, rediscovery e un solo retry.
- Mantenere rapido e silenzioso il percorso normale.
- Mostrare un feedback temporaneo soltanto quando il controllo supera una soglia percepibile.
- Lasciare in chat un solo messaggio conclusivo quando le operazioni Telegram riescono.
- Conservare verifica dell'identità Matflix, classificazione tri-state e diagnostica sicura esistenti.
- Terminare il lavoro Plex entro un limite deterministico e lasciare margine alla Lambda per rispondere a Telegram.

**Non-Goals:**

- Monitorare Matflix periodicamente o memorizzare l'ultimo esito riuscito.
- Aggiungere un pulsante di retry, notifiche automatiche o stato storico.
- Dichiarare che il computer host è acceso o che lo streaming è disponibile.
- Aumentare il numero massimo di retry oltre uno o interrogare librerie e contenuti.
- Cambiare i tre risultati di dominio o i testi finali già esposti agli utenti.

## Decisions

### 1. Budget complessivo di otto secondi con scadenze per fase

Il lavoro Plex avrà una scadenza complessiva di otto secondi. La discovery continuerà ad avere un massimo di un secondo; il primo probe avrà un massimo di 2,5 secondi; dopo un errore qualificante, una nuova discovery avrà un massimo di un secondo e il secondo probe un massimo di tre secondi, sempre limitati dal tempo complessivo residuo.

Questo schema consente anche al caso peggiore con discovery iniziale di completare entro circa 7,5 secondi. Un singolo endpoint non può assorbire l'intero budget.

Alternativa scartata: aumentare soltanto il timeout globale a dieci secondi. Un primo tentativo bloccato potrebbe consumarlo interamente e riprodurre lo stesso falso negativo con maggiore latenza.

### 2. Invalidazione separata dalla decisione di retry

Dopo ogni errore endpoint qualificante, il resolver invaliderà immediatamente l'endpoint che ha fallito. Solo dopo l'invalidazione il client controllerà se il retry è ancora ammesso e se resta tempo nel budget. Di conseguenza, anche un tentativo terminato alla propria scadenza non lascerà in cache l'endpoint obsoleto.

Il retry continuerà a richiedere una nuova `resolve()` e a verificare il `machineIdentifier`. Errori di autenticazione, configurazione, risposta invalida o identità inattesa non invalideranno né attiveranno percorsi aggiuntivi rispetto alla politica esistente.

Alternativa scartata: svuotare tutta la cache a ogni `/matflixstatus`. Aumenterebbe le chiamate a Plex Resources anche quando l'endpoint funziona correttamente.

### 3. Feedback adattivo governato dal message handler

Il message handler avvierà contemporaneamente il controllo e un timer di 1,5 secondi:

- se il controllo termina prima, annullerà il timer e invierà direttamente il risultato finale;
- se il timer scade prima, invierà `⏳ Sto verificando la connessione a Matflix…`, conserverà il relativo `message_id` e, al termine, sostituirà il testo tramite `editMessageText`.

La soglia non interrompe né influenza il probe: decide soltanto la presentazione. In caso di richieste concorrenti, ogni chat gestirà il proprio timer e messaggio, mentre `LivePlexServerStatus` potrà continuare a condividere il probe in-flight.

Alternativa scartata: mostrare sempre il messaggio temporaneo. Nei casi normali, che terminano sotto il secondo, produrrebbe un aggiornamento quasi immediato e visivamente rumoroso.

Alternativa scartata: usare soltanto l'indicatore Telegram `typing`. È meno esplicito, può scomparire prima del risultato e non comunica chiaramente che è in corso una verifica esterna.

### 4. Un solo messaggio persistente e fallback Telegram prudente

Sul percorso lento il messaggio temporaneo verrà modificato, non seguito da un secondo messaggio. I testi non conterranno endpoint, causa tecnica o tempi. Gli errori delle operazioni Telegram continueranno a propagarsi secondo il comportamento generale del bot e saranno osservabili nei log della funzione; non verranno introdotti tentativi multipli non limitati.

### 5. Timeout Lambda superiore al budget applicativo

La funzione `bot` avrà un timeout esplicito di dodici secondi. Gli otto secondi restano riservati al controllo Plex; il margine copre cold-start residuo, invio o modifica del messaggio Telegram e chiusura dell'handler. Il timeout infrastrutturale non sostituirà le scadenze applicative.

## Risks / Trade-offs

- **Un server sano ma molto lento può non completare un singolo probe entro tre secondi** → il secondo tentativo e la nuova discovery riducono i falsi negativi senza rendere l'attesa eccessiva.
- **Il messaggio temporaneo può apparire subito prima del risultato** → la soglia di 1,5 secondi privilegia il percorso silenzioso; i test copriranno la gara fra timer e completamento.
- **L'editing Telegram può fallire dopo l'invio del messaggio temporaneo** → mantenere propagazione e logging standard, senza duplicare automaticamente messaggi o nascondere l'errore.
- **Più scadenze aumentano la complessità dei test temporali** → iniettare timer/scadenze o usare timer finti per test deterministici, evitando attese reali.
- **La capability di base non è ancora nelle specifiche principali** → sincronizzare e archiviare `add-matflix-status-command` prima di validare il ciclo completo di questa change.

## Migration Plan

1. Sincronizzare la delta spec `plex-server-status` della change `add-matflix-status-command` nelle specifiche principali e completarne l'archiviazione secondo il workflow OpenSpec.
2. Implementare e verificare prima l'invalidazione e i budget per fase, poi il feedback adattivo Telegram.
3. Impostare il timeout Lambda a dodici secondi e distribuire attraverso feature branch, pull request verso `develop` e quality checks.
4. Rilasciare esclusivamente tramite pull request `develop` verso `main`, quindi verificare `/matflixstatus` sia sul percorso rapido sia simulando un endpoint obsoleto.
5. In caso di regressione, effettuare un revert su `develop` e rilasciarlo con lo stesso processo; nessun rollback richiede migrazione dati.

## Open Questions

Nessuna. Le soglie iniziali saranno 1,5 secondi per il feedback, otto secondi per il lavoro Plex e dodici secondi per la Lambda; potranno essere riviste in una change successiva sulla base dei log normalizzati.
