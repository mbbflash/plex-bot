## MODIFIED Requirements

### Requirement: Budget e recupero endpoint

Discovery, probe, invalidazione e un eventuale singolo retry SHALL condividere un budget complessivo massimo di otto secondi. La discovery SHALL avere una scadenza massima di un secondo, il primo probe SHALL avere una scadenza massima di 2,5 secondi e il secondo probe SHALL avere una scadenza massima di tre secondi; ogni fase SHALL inoltre rispettare il tempo complessivo residuo. Un errore endpoint qualificante SHALL invalidare immediatamente l'endpoint usato, anche quando il tentativo ha raggiunto la propria scadenza, e SHALL attivare al massimo una rediscovery e un secondo probe quando resta tempo nel budget complessivo.

#### Scenario: Endpoint cacheato obsoleto

- **WHEN** il primo probe verso un endpoint cacheato raggiunge la propria scadenza o fallisce per un altro errore qualificante
- **THEN** il sistema invalida l'endpoint prima di decidere se eseguire il retry
- **AND** se resta tempo nel budget complessivo esegue una nuova discovery e al massimo un secondo probe

#### Scenario: Endpoint funzionante sul percorso rapido

- **WHEN** discovery e primo probe verificano Matflix entro le rispettive scadenze
- **THEN** il sistema restituisce `up` senza invalidare l'endpoint o avviare un secondo tentativo

#### Scenario: Budget complessivo esaurito

- **WHEN** discovery e probe raggiungono la scadenza complessiva di otto secondi
- **THEN** il sistema interrompe ogni tentativo residuo e restituisce `unreachable` o `unknown` secondo l'origine del fallimento

#### Scenario: Errore non qualificante

- **WHEN** il probe fallisce per autenticazione, configurazione, risposta non valida o machine identifier inatteso
- **THEN** il sistema non invalida l'endpoint e non avvia un retry aggiuntivo rispetto alla politica prevista per quell'errore

### Requirement: Messaggio utente sintetico e sicuro

Il bot SHALL adattare il feedback alla durata del controllo. Se il controllo termina entro 1,5 secondi, SHALL inviare direttamente un solo messaggio finale. Se il controllo è ancora in corso dopo 1,5 secondi, SHALL inviare `⏳ Sto verificando la connessione a Matflix…` e SHALL sostituire il testo dello stesso messaggio con il risultato finale al completamento. Per `up` il testo finale SHALL essere `🟢 Matflix è online e raggiungibile.`; per `unreachable` SHALL essere `🔴 Matflix non è raggiungibile in questo momento.`; per `unknown` SHALL essere `🟠 Non riesco a verificare lo stato di Matflix in questo momento.`. I messaggi SHALL NOT includere cause tecniche, token, URL, hostname, indirizzi IP, porte, machine identifier, tipo di connessione o tempi di risposta.

#### Scenario: Risposta completata sul percorso rapido

- **WHEN** il controllo termina prima della soglia di 1,5 secondi
- **THEN** il bot annulla il feedback temporaneo e invia soltanto il messaggio finale corrispondente al risultato

#### Scenario: Controllo ancora in corso oltre la soglia

- **WHEN** il controllo non è terminato dopo 1,5 secondi
- **THEN** il bot invia un messaggio temporaneo che comunica la verifica in corso senza mostrare dettagli tecnici
- **AND** al completamento modifica quel messaggio con il testo finale corrispondente al risultato

#### Scenario: Risposta online dopo recupero

- **WHEN** il secondo tentativo verifica il server dopo che il messaggio temporaneo è stato inviato
- **THEN** il bot modifica lo stesso messaggio in `🟢 Matflix è online e raggiungibile.`

#### Scenario: Risposta non raggiungibile dopo recupero

- **WHEN** il controllo lento termina con `unreachable`
- **THEN** il bot modifica lo stesso messaggio in `🔴 Matflix non è raggiungibile in questo momento.`

#### Scenario: Risposta non verificabile dopo recupero

- **WHEN** il controllo lento termina con `unknown`
- **THEN** il bot modifica lo stesso messaggio in `🟠 Non riesco a verificare lo stato di Matflix in questo momento.`
