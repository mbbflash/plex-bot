## ADDED Requirements

### Requirement: Avanzamento degli obiettivi episodici per richiedente

Una pratica stagionale v2 SHALL conservare obiettivi, richiedenti, episodi richiesti, soddisfatti e restanti. L'avanzamento SHALL distinguere registrato, parzialmente disponibile, soddisfatto, in pausa e rifiutato, separatamente dalla consegna log. Il completamento di un obiettivo SHALL notificare solo gli utenti pertinenti e SHALL NOT completare esigenze diverse. Il controllo automatico SHALL soddisfare solo requisiti verificabili; l'admin SHALL poter attestare episodi e requisiti specifici con riferimento all'istanza corrente. La pratica SHALL chiudersi come completata solo dopo soddisfazione di tutti gli obiettivi aperti; eventuali chiusure negative SHALL avere esito distinto. Il log SHALL mostrare obiettivi esatti e copertura osservata senza sostituire l'intenzione accettata.

#### Scenario: Utenti con obiettivi diversi

- **WHEN** A ha richiesto E07 e B E07–E08 ed è disponibile solo E07
- **THEN** A risulta soddisfatto, B parzialmente disponibile con E08 restante e la pratica rimane aperta

#### Scenario: Attestazione limitata

- **WHEN** l'admin attesta E07 con audio italiano ma E08 non è verificato
- **THEN** solo i requisiti di E07 sono soddisfatti senza notifica di completamento per E08

#### Scenario: Nuova richiesta dopo chiusura

- **WHEN** una pratica è chiusa e una nuova selezione confermata riguarda E09
- **THEN** viene creata un'istanza distinta e vecchi pulsanti admin non la modificano

### Requirement: Batch multistagione recuperabile su Sheets

Una conferma multistagione SHALL conservare un batch persistente con ID e progresso per stagione, usando mutazioni serializzate e idempotenti. Il sistema SHALL NOT promettere atomicità multi-riga Google Sheets. Un errore parziale SHALL riportare stagioni registrate e ancora pendenti, consentendo recupero dello stesso batch senza duplicare obiettivi o iscrizioni. Celle oltre il limite operativo SHALL essere rifiutate prima della mutazione senza troncamento. Righe storiche SHALL mantenere interpretazione originale e SHALL NOT acquisire obiettivi retroattivi inventati.

#### Scenario: Salvataggio parziale

- **WHEN** S01 viene registrata e il salvataggio di S02 fallisce
- **THEN** il batch conserva il progresso e il retry registra soltanto la parte pendente

#### Scenario: Cella troppo grande

- **WHEN** l'unione proposta supera il limite operativo della cella
- **THEN** nessuna esigenza viene troncata e il bot espone un esito recuperabile con segnalazione admin

## MODIFIED Requirements

### Requirement: Comunicazione dell'esito completato

Quando l'admin completa una richiesta dal canale di log, la notifica inviata agli utenti in attesa SHALL confermare il completamento e invitare a sostenere il servizio con `/dona`. La notifica SHALL NOT includere l'invito testuale a usare `/start` per una nuova richiesta e SHALL includere al suo posto la tastiera inline con il pulsante "🔎 Fai una nuova richiesta" (`callback_data` `start:new`). Le notifiche degli altri esiti amministrativi (richiesta in pausa, richiesta rifiutata) SHALL NOT includere tale pulsante.

Per pratiche v2, le notifiche SHALL essere limitate agli obiettivi verificati dei destinatari secondo Avanzamento degli obiettivi episodici per richiedente; la chiusura amministrativa SHALL NOT notificare soddisfazione di episodi o requisiti ancora non verificati.

#### Scenario: Notifica di completamento con pulsante di nuova richiesta

- **WHEN** l'admin completa una richiesta e gli utenti in attesa ricevono la notifica di completamento
- **THEN** il messaggio conferma il completamento, cita `/dona`, non contiene la riga "Usa il comando /start" e include il pulsante "🔎 Fai una nuova richiesta" con `callback_data` `start:new`

#### Scenario: Notifica di esito negativo senza pulsante

- **WHEN** l'admin mette in pausa o rifiuta una richiesta e gli utenti in attesa ricevono la relativa notifica
- **THEN** il messaggio non include il pulsante "🔎 Fai una nuova richiesta"

### Requirement: Formato unico del messaggio nel canale di log

Il sistema SHALL comporre il messaggio di una richiesta nel canale di log con un unico formato, sia alla creazione, sia quando un utente si aggiunge a una richiesta esistente, sia con `/resend`. Il messaggio SHALL contenere, in quest'ordine:

- `Creatore: @<username>`;
- `Richiede: <URL IMDb italiano>`;
- `Stagione: Sxx`, solo per le richieste stagionali;
- `Tipo: …` e `Copertura Plex: …`, solo quando il controllo Plex della richiesta li ha prodotti;
- `Utenti in attesa: <n>`;
- `Stato: <etichetta>`;
- `Riferimento: <request_id>`, per i messaggi nuovi.

Il pannello amministrativo SHALL usare il request_id della callback e verificare il riferimento del messaggio corrente. Il testo SHALL essere usato per IMDb e stagione soltanto nel percorso legacy, insieme al controllo univoco del riferimento persistito.

Per pratiche v2, dopo Tipo e prima della Copertura Plex, il log SHALL aggiungere Obiettivi con episodi richiesti, restanti e numero di richiedenti pertinenti. Il formato SHALL essere condiviso anche dalla riconciliazione schedulata; il pannello SHALL consentire attestazione selettiva degli obiettivi senza alterare la validazione del riferimento corrente.

#### Scenario: Reinvio di una richiesta stagionale

- **WHEN** un admin usa `/resend tt0903747 S03` per una richiesta aperta
- **THEN** il messaggio nel log contiene le righe `Creatore`, `Richiede`, `Stagione: S03`, `Utenti in attesa` e `Stato`, nello stesso ordine usato alla creazione

#### Scenario: Chiusura da un messaggio reinviato

- **WHEN** un admin preme un pulsante di stato sotto un messaggio prodotto da `/resend`
- **THEN** il sistema individua la stessa istanza aperta tramite il nuovo riferimento corrente; il messaggio originale sostituito non può più modificarla
