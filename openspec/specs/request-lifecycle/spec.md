# request-lifecycle Specification

## Purpose

Definire il ciclo di vita delle richieste sul Google Sheet: gli esiti finali vengono registrati con soft-delete invece di cancellare le righe, preservando lo storico senza bloccare nuove richieste.

## Requirements

### Requirement: Soft-delete delle richieste chiuse

Quando l'admin chiude una richiesta dal canale di log, il bot SHALL risolvere la singola istanza tramite `request_id` oppure il riferimento legacy univoco e SHALL verificare stato aperto e corrispondenza del messaggio corrente nel writer seriale prima di aggiornare esclusivamente quella riga sullo Sheet, impostando `status: 'completata'` (esito "success") o `status: 'declinata'` (esito "deny") invece di cancellarla. Per una richiesta dell'intero contenuto `season` SHALL essere vuota. Le notifiche agli utenti in attesa e l'aggiornamento del messaggio nel canale di log SHALL includere `Sxx` per una richiesta stagionale.

#### Scenario: Richiesta stagionale completata

- **WHEN** l'admin preme "success" sul messaggio corrente della richiesta `(id, season = 3)`
- **THEN** soltanto quella riga resta sullo Sheet con `status = 'completata'` e tutti i relativi utenti ricevono una notifica che identifica `S03`

#### Scenario: Richiesta dell'intero contenuto declinata

- **WHEN** l'admin preme "deny" sul messaggio corrente di una richiesta senza stagione
- **THEN** la riga aperta con lo stesso `id` e `season` vuota resta sullo Sheet con `status = 'declinata'` e tutti i relativi utenti ricevono la notifica di declino

#### Scenario: Due stagioni aperte dello stesso titolo

- **WHEN** esistono richieste aperte per `S03` e `S04` dello stesso `id` e l'admin completa `S04`
- **THEN** lo stato e il messaggio di `S03` restano invariati

### Requirement: Le richieste chiuse non bloccano nuove richieste

Una riga con `status` `completata` o `declinata` SHALL essere considerata chiusa. La deduplicazione e la selezione della richiesta per `/resend` o accodamento SHALL confrontare la coppia `(id, season)`, normalizzando una stagione assente o vuota come richiesta dell'intero contenuto, e SHALL considerare soltanto la riga aperta con la stessa coppia. Creazione, accodamento e chiusura SHALL essere elaborati dal writer seriale. Dopo la selezione, gli aggiornamenti SHALL indirizzare l'istanza esatta tramite identità stabile; la chiusura dal log SHALL inoltre verificare il messaggio amministrativo corrente. Un lookup per `request_id` SHALL poter individuare anche un'istanza storica chiusa, senza renderla modificabile tramite callback amministrativa. Durante una richiesta dell'intero contenuto, il bot SHALL controllare prima la disponibilità Plex e SHALL bloccare la creazione quando il contenuto è presente. Durante una richiesta stagionale, la presenza della serie o della stagione su Plex SHALL NOT bloccare la creazione di una nuova riga quando l'unica riga con la stessa coppia è chiusa.

#### Scenario: Accodamento alla stessa stagione

- **WHEN** esiste una richiesta aperta `(id, season = 3)` e un altro utente conferma lo stesso `id` e `S03`
- **THEN** il bot aggiunge l'utente a quella riga invece di crearne una nuova

#### Scenario: Stagioni diverse dello stesso titolo

- **WHEN** esiste una richiesta aperta `(id, season = 3)` e un utente conferma lo stesso `id` con `S04`
- **THEN** il bot crea o accoda esclusivamente la richiesta `(id, season = 4)` senza modificare `S03`

#### Scenario: Richiesta intera e richiesta stagionale

- **WHEN** esiste una richiesta aperta con `season` vuota e un utente conferma una stagione dello stesso `id`
- **THEN** la richiesta dell'intero contenuto non deduplica né assorbe automaticamente la richiesta stagionale

#### Scenario: Nuova richiesta per una stagione già completata

- **WHEN** l'unica riga `(id, season = 3)` ha `status = 'completata'` e l'utente conferma nuovamente `S03`
- **THEN** il bot crea una nuova riga aperta per `S03`, anche se Plex contiene già episodi di quella stagione

#### Scenario: Titolo storico completato ancora presente su Plex

- **WHEN** un utente richiede un titolo con una riga storica `completata` e il titolo risulta presente nelle librerie Plex autorizzate
- **THEN** il bot informa l'utente della disponibilità e non crea una nuova riga né lo accoda a una richiesta

#### Scenario: Titolo storico completato non più presente su Plex

- **WHEN** un utente richiede un titolo la cui unica riga sullo Sheet ha `status = 'completata'` ma il titolo non risulta presente nelle librerie Plex autorizzate
- **THEN** il bot crea una nuova riga con stato nuova invece di accodare l'utente alla riga chiusa

#### Scenario: Chiusura con riga storica presente

- **WHEN** esistono per la stessa coppia `(id, season)` una riga chiusa e una aperta e l'admin chiude la richiesta dal log
- **THEN** viene aggiornata solo la riga aperta; la riga storica resta invariata

### Requirement: Feedback durante la verifica

Quando l'utente invia il titolo di un film o di una serie, il bot SHALL inviare immediatamente un messaggio che comunica la ricerca del titolo. Quel messaggio SHALL restare visibile nello storico. Al termine della sola risoluzione IMDb il bot SHALL inviare un nuovo messaggio di conferma. In questa fase il bot SHALL NOT verificare la disponibilità su Plex e SHALL NOT mostrare dettagli di disponibilità né avvisi di verifica non riuscita.

#### Scenario: Ricerca senza verifica Plex

- **WHEN** la ricerca IMDb risolve un risultato
- **THEN** l'utente vede prima il messaggio di avanzamento e poi la scheda di conferma come nuovo messaggio, senza alcun controllo Plex in questa fase, conservando entrambi nello storico

#### Scenario: Conferma della richiesta

- **WHEN** l'utente preme il pulsante “Richiedi” sul messaggio di conferma
- **THEN** il bot conserva il testo della conferma, ne disattiva la tastiera inline e invia come nuovi messaggi lo stato di inoltro e il risultato finale

### Requirement: Comunicazione esplicita dell'esito sconosciuto

Quando Plex restituisce `unknown`, il bot SHALL informare l'utente in linguaggio non tecnico che la disponibilità non è stata verificata e che la richiesta può comunque proseguire. Poiché il controllo avviene soltanto alla conferma, l'avviso SHALL comparire insieme al risultato dell'inoltro e SHALL NOT essere anticipato alla ricerca. Il messaggio SHALL NOT esporre la ragione tecnica, credenziali, URL o configurazione; la creazione e la deduplicazione sullo Sheet SHALL restare fail-open.

#### Scenario: Richiesta creata senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e non esiste una richiesta aperta
- **THEN** il bot registra la richiesta, ricorda che la disponibilità Plex non è stata verificata e conferma l'inoltro solo dopo consegna amministrativa verificata; altrimenti indica che l'inoltro è ancora pendente

#### Scenario: Accodamento senza verifica Plex

- **WHEN** l'utente conferma, il controllo Plex alla conferma restituisce `unknown` e viene aggiunto a una richiesta aperta
- **THEN** il bot conferma l'accodamento, ricorda che la disponibilità Plex non è stata verificata e segnala anche l'inoltro pendente se il log non è ancora consegnato

### Requirement: Controllo Plex alla conferma

Il bot SHALL NOT controllare la disponibilità Plex alla ricerca. Per un film il controllo SHALL avvenire quando l'utente preme "✅ Richiedi". Per una serie il controllo SHALL avvenire quando l'utente preme "👍 Sì, è questa", per comporre la scheda Plex della serie, e di nuovo quando conferma una richiesta. Ogni controllo SHALL avvenire una sola volta per pressione, entro il budget complessivo.

Se alla conferma di una richiesta dell'intero contenuto (`season` vuota) il controllo restituisce `present`, il bot SHALL NOT creare né modificare una richiesta aperta sul Google Sheet:

- per un film SHALL mostrare i dettagli di disponibilità;
- per una serie SHALL inviare la scheda Plex della serie. Può succedere con un pulsante legacy o se la serie è stata aggiunta nel frattempo.

Se il controllo restituisce `unknown`, il bot SHALL informare l'utente e proseguire fail-open.

#### Scenario: Presente alla conferma

- **WHEN** l'utente preme "✅ Richiedi" per un film e il controllo Plex restituisce `present`
- **THEN** il bot mostra i dettagli di disponibilità e non crea né accoda una richiesta aperta

#### Scenario: Assente alla conferma

- **WHEN** l'utente preme "✅ Richiedi tutta la serie" e il controllo Plex restituisce `absent`
- **THEN** il bot procede con deduplicazione e creazione o accodamento della richiesta dell'intera serie

#### Scenario: Serie aggiunta nel frattempo

- **WHEN** l'utente preme "✅ Richiedi tutta la serie" o un pulsante legacy `series:tt1234567` e il controllo restituisce `present`
- **THEN** il bot non crea né accoda una richiesta, non scrive un log "già soddisfatta" e invia la scheda Plex della serie

#### Scenario: Nessun controllo alla ricerca

- **WHEN** la ricerca IMDb risolve un contenuto già presente su Plex
- **THEN** il bot mostra comunque la scheda di conferma con i pulsanti, senza verificare Plex

### Requirement: Registrazione delle richieste già soddisfatte

Alla conferma della richiesta di un film, se il controllo Plex restituisce `present`, il bot SHALL eseguire queste azioni:

- informare l'utente della disponibilità;
- pubblicare nel canale di log un messaggio SENZA tastiera inline, che identifica il richiedente e il contenuto come già soddisfatto;
- registrare sul Google Sheet una nuova riga con `status = 'completata'`. Se la pubblicazione nel canale è riuscita, la riga SHALL contenere `chat_id` e `msg_id` di quel messaggio.

Il bot SHALL registrare un tentativo per ogni conferma, senza aggregare conferme di utenti diversi. Le serie, sia intere sia stagionali, SHALL NOT essere registrate da questo meccanismo. Un errore di scrittura sullo Sheet o di pubblicazione nel canale SHALL NOT impedire l'invio del messaggio di disponibilità all'utente.

#### Scenario: Contenuto presente registrato

- **WHEN** un utente conferma un film già presente su Plex
- **THEN** l'utente riceve un messaggio che indica che la richiesta non è stata inoltrata perché il contenuto è già disponibile su Plex, il canale di log riceve un messaggio senza pulsanti che segnala la richiesta come già soddisfatta, e sullo Sheet viene aggiunta una nuova riga con `status = 'completata'` e il riferimento a quel messaggio

#### Scenario: Due utenti sullo stesso titolo presente

- **WHEN** due utenti diversi confermano lo stesso film già presente su Plex
- **THEN** vengono registrate due righe `completata` distinte e pubblicati due messaggi nel canale di log, senza aggregazione

#### Scenario: Singola stagione esclusa

- **WHEN** un utente conferma la richiesta di una singola stagione già presente su Plex
- **THEN** il meccanismo di registrazione già-soddisfatta non scatta: non viene aggiunta alcuna riga `completata` né pubblicato un messaggio di richiesta soddisfatta

#### Scenario: Serie presente esclusa

- **WHEN** un utente apre la scheda Plex di una serie presente
- **THEN** non viene aggiunta alcuna riga `completata` né pubblicato un messaggio di richiesta soddisfatta

#### Scenario: Fallimento del logging non blocca l'utente

- **WHEN** la scrittura sullo Sheet o la pubblicazione nel canale di log fallisce durante la registrazione di una richiesta già soddisfatta
- **THEN** l'utente riceve comunque il messaggio di disponibilità

### Requirement: Stati canonici delle richieste

Il sistema SHALL riconoscere quattro stati: vuoto (nuova), `attesa`, `completata`, `declinata`, con mappatura unica stato → etichetta (📨 nuova, ⏸ in attesa, ✅ completata, ❌ declinata) usata in tutti i messaggi.

#### Scenario: Etichetta coerente tra log e /richieste

- **WHEN** una richiesta è in stato `attesa`
- **THEN** sia il messaggio nel canale di log sia la riga in `/richieste` la mostrano come "⏸ In attesa"

### Requirement: Username obbligatorio per i richiedenti

Il sistema SHALL richiedere uno username Telegram soltanto quando un utente conferma la creazione di una richiesta o l'accodamento a una richiesta aperta. Ricerca, annullamento, nuova ricerca, consultazione di `/richieste` e azioni amministrative nel canale di log SHALL NOT essere bloccate dall'assenza dello username.

#### Scenario: Creazione senza username

- **WHEN** un utente senza username preme `Richiedi` per un contenuto senza richiesta aperta
- **THEN** il bot non crea la richiesta e spiega come configurare lo username

#### Scenario: Accodamento senza username

- **WHEN** un utente senza username preme `Richiedi` per un contenuto con una richiesta aperta
- **THEN** il bot non aggiunge l'utente e spiega come configurare lo username

#### Scenario: Nuova ricerca senza username

- **WHEN** un utente senza username rifiuta il risultato e sceglie di cercare nuovamente
- **THEN** il bot permette la nuova ricerca senza mostrare l'avviso sullo username

#### Scenario: Azione amministrativa senza username

- **WHEN** un amministratore autorizzato senza username cambia lo stato di una richiesta nel canale di log
- **THEN** il bot elabora l'azione senza applicare il requisito destinato ai richiedenti

### Requirement: Conferma mediante anteprima IMDb italiana

Dopo la risoluzione del singolo risultato, il bot SHALL mostrare la domanda di conferma e il solo link IMDb italiano assoluto, mantenendo abilitata l'anteprima Telegram del link. La scheda SHALL essere mostrata indipendentemente dalla disponibilità Plex, che in questa fase non viene verificata. Il testo SHALL NOT duplicare titolo, anno, genere o copertina già presentati dall'anteprima.

Per un film la domanda SHALL essere "Vuoi richiedere questo film?" con i pulsanti "✅ Richiedi" e "❌ Non cerco questo".

Per una serie la scheda SHALL servire soltanto a identificare il titolo: la domanda SHALL essere "È questa la serie?" con i pulsanti "👍 Sì, è questa" e "❌ No, cerca ancora". La scelta tra serie intera, stagione o episodi SHALL avvenire soltanto nella scheda Plex della serie definita dalla capability `season-requests`.

#### Scenario: Risultato confermabile

- **WHEN** la ricerca di un film risolve l'IMDb ID `tt33764258`
- **THEN** il bot mostra la domanda di conferma, `https://www.imdb.com/it/title/tt33764258/`, l'anteprima Telegram e i pulsanti per richiedere o cercare di nuovo, senza controllare Plex

#### Scenario: Scheda di una serie

- **WHEN** la ricerca di una serie risolve un IMDb ID
- **THEN** la scheda mostra "È questa la serie?", il link IMDb italiano, "👍 Sì, è questa" e "❌ No, cerca ancora", senza controllare Plex

#### Scenario: Serie non corretta

- **WHEN** l'utente preme "❌ No, cerca ancora" sulla scheda di una serie
- **THEN** il bot rimuove la tastiera e chiede di correggere il nome della serie, come per "❌ Non cerco questo"

#### Scenario: Scheda di un film

- **WHEN** la ricerca di un film risolve un IMDb ID
- **THEN** la scheda mostra "✅ Richiedi" e "❌ Non cerco questo"

#### Scenario: Anteprima non disponibile

- **WHEN** Telegram non riesce a generare l'anteprima del link
- **THEN** il link italiano resta visibile e utilizzabile senza richiedere al bot di duplicarne i metadati

### Requirement: Persistenza retrocompatibile dei metadati

Quando crea una nuova richiesta, il sistema SHALL cercare tramite `imdbFind` l'IMDb ID confermato e SHALL salvare titolo, anno, tipo e timestamp di acquisizione quando disponibili. Quando un utente si accoda a una richiesta aperta priva di metadati completi, il sistema SHALL tentare di aggiornarla senza cambiare identità, stagione, creatore, timestamp o stato. I campi SHALL restare opzionali per consentire la lettura delle righe storiche e il fallimento del lookup SHALL NOT bloccare la richiesta.

#### Scenario: Nuova richiesta arricchita

- **WHEN** l'utente conferma una richiesta e `imdbFind` restituisce metadati validi per l'IMDb ID
- **THEN** la nuova riga conserva titolo, anno, tipo e timestamp di acquisizione insieme ai dati esistenti

#### Scenario: Nuova richiesta senza metadati

- **WHEN** l'utente conferma una richiesta e `imdbFind` non è disponibile
- **THEN** la nuova riga viene comunque creata con IMDb ID e tipo noti e senza valori inventati nei campi opzionali

#### Scenario: Conferma visivamente invariata

- **WHEN** la ricerca risolve un IMDb ID e dispone anche di titolo e anno
- **THEN** il messaggio di conferma continua a mostrare soltanto la domanda, il link IMDb italiano e i pulsanti esistenti

#### Scenario: Accodamento a richiesta storica

- **WHEN** l'utente si accoda a una richiesta aperta priva di metadati IMDb completi e l'arricchimento per ID ha successo
- **THEN** il sistema aggiunge l'utente e completa i campi mancanti sulla stessa riga

#### Scenario: Richiesta stagionale arricchita

- **WHEN** l'utente conferma una stagione specifica e `imdbFind` restituisce i metadati della serie
- **THEN** il sistema salva titolo, anno e tipo della serie mantenendo la stagione come parte separata della chiave richiesta

### Requirement: Pulsante di nuova richiesta sugli esiti terminali

Ogni messaggio che rappresenta un esito terminale del flusso di conferma SHALL includere nella tastiera inline il pulsante "🔎 Fai una nuova richiesta", con `callback_data` `start:new`. Gli esiti terminali sono:

- film già disponibile su Plex (richiesta non inoltrata);
- richiesta dell'intero contenuto inoltrata;
- richiesta di stagione inoltrata;
- accodamento a una richiesta aperta come nuovo utente;
- utente già presente nella lista di attesa.

In tutti gli esiti terminali il pulsante SHALL essere l'unico della tastiera. La scheda Plex di una serie presente, che non è un esito terminale, SHALL includere il pulsante come ultima riga, dopo i pulsanti definiti dalla capability `season-requests`.

Quando l'utente preme il pulsante, il bot SHALL riprodurre il comportamento del comando `/start`, inviando il messaggio iniziale e il menù di scelta del tipo di contenuto. Il bot SHALL NOT introdurre alcun comando `/richiesta`. Il bot SHALL NOT rimuovere né disattivare il pulsante dopo la pressione, così che resti utilizzabile anche sui messaggi storici.

#### Scenario: Pulsante su richiesta inoltrata

- **WHEN** l'utente conferma una richiesta dell'intero contenuto assente su Plex e la richiesta viene inoltrata
- **THEN** il messaggio di conferma dell'inoltro include il pulsante "🔎 Fai una nuova richiesta" con `callback_data` `start:new`

#### Scenario: Pulsante su richiesta di stagione inoltrata

- **WHEN** l'utente conferma una richiesta di stagione e la richiesta viene inoltrata
- **THEN** il messaggio di conferma dell'inoltro include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante su contenuto già disponibile

- **WHEN** l'utente conferma un film già presente su Plex e la richiesta non viene inoltrata
- **THEN** il messaggio che comunica la disponibilità include soltanto il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante sulla scheda di una serie presente

- **WHEN** il bot mostra la scheda Plex di una serie presente
- **THEN** l'ultima riga della tastiera è "🔎 Fai una nuova richiesta"

#### Scenario: Pulsante su accodamento a richiesta esistente

- **WHEN** l'utente si accoda come nuovo utente a una richiesta aperta, oppure è già presente nella lista di attesa
- **THEN** il messaggio di esito include il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Pressione del pulsante

- **WHEN** l'utente preme "🔎 Fai una nuova richiesta"
- **THEN** il bot invia il messaggio iniziale con il menù di scelta del tipo di contenuto, identico all'esito del comando `/start`, senza introdurre alcun comando `/richiesta`

### Requirement: Comunicazione dell'esito completato

Quando l'admin completa una richiesta dal canale di log, la notifica inviata agli utenti in attesa SHALL confermare il completamento e, solo se `DONATION_URL` è configurata, invitare a sostenere il servizio con `/dona`. La notifica SHALL NOT includere l'invito testuale a usare `/start` per una nuova richiesta e SHALL includere al suo posto la tastiera inline con il pulsante "🔎 Fai una nuova richiesta" (`callback_data` `start:new`). Le notifiche degli altri esiti amministrativi (richiesta in pausa, richiesta rifiutata) SHALL NOT includere tale pulsante.

#### Scenario: Notifica di completamento con pulsante di nuova richiesta

- **WHEN** l'admin completa una richiesta e gli utenti in attesa ricevono la notifica di completamento
- **THEN** il messaggio conferma il completamento, cita `/dona` solo se le donazioni sono configurate, non contiene la riga "Usa il comando /start" e include il pulsante "🔎 Fai una nuova richiesta" con `callback_data` `start:new`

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

#### Scenario: Reinvio di una richiesta stagionale

- **WHEN** un admin usa `/resend tt0903747 S03` per una richiesta aperta
- **THEN** il messaggio nel log contiene le righe `Creatore`, `Richiede`, `Stagione: S03`, `Utenti in attesa` e `Stato`, nello stesso ordine usato alla creazione

#### Scenario: Chiusura da un messaggio reinviato

- **WHEN** un admin preme un pulsante di stato sotto un messaggio prodotto da `/resend`
- **THEN** il sistema individua la stessa istanza aperta tramite il nuovo riferimento corrente; il messaggio originale sostituito non può più modificarla

### Requirement: Instradamento delle callback

Il sistema SHALL rispondere a ogni callback Telegram prima di elaborarla. Poi SHALL instradarla con questa precedenza:

1. una callback proveniente dal canale di log è solo un'azione amministrativa sullo stato della richiesta;
2. le azioni della cronologia (`requests:*`);
3. l'apertura del menu di una nuova richiesta;
4. la scelta del tipo di contenuto;
5. la richiesta di cercare di nuovo il titolo;
6. la navigazione tra le schede della serie;
7. l'invio della richiesta.

Una callback non riconosciuta da nessuno di questi flussi SHALL essere ignorata.

#### Scenario: Callback utente premuta nel canale di log

- **WHEN** nel canale di log arriva una callback che non corrisponde a un cambio di stato
- **THEN** il sistema non avvia né la navigazione né l'invio di una richiesta

#### Scenario: Callback sconosciuta in chat privata

- **WHEN** un utente invia una callback che nessun flusso riconosce
- **THEN** il sistema risponde alla callback e non invia altri messaggi

### Requirement: Identità immutabile della richiesta

Ogni nuova istanza SHALL avere un `request_id` immutabile e univoco, distinto dalla chiave funzionale `(IMDb ID, season)`. Una richiesta riaperta SHALL ricevere un nuovo ID. Gli aggiornamenti di stato, metadati e riferimento amministrativo SHALL indirizzare l'istanza esatta. Per le righe legacy prive di `request_id`, un aggiornamento SHALL usare un riferimento chat/messaggio univoco oppure la combinazione univoca di IMDb ID, stagione e timestamp dell'istanza, senza scegliere arbitrariamente tra righe ambigue. Lo storico e i tentativi di film già soddisfatti SHALL conservare identità distinte.

#### Scenario: Riapertura dello stesso contenuto

- **WHEN** una richiesta viene chiusa e successivamente viene creata una richiesta per la stessa chiave
- **THEN** le due istanze hanno ID diversi e un'azione riferita alla prima non modifica la seconda

#### Scenario: Due stagioni e serie intera

- **WHEN** esistono richieste per una serie intera, S01 e S02 dello stesso IMDb ID
- **THEN** ogni istanza ha un ID distinto e un aggiornamento per ID non altera le altre

### Requirement: Validazione del messaggio amministrativo corrente

Prima di applicare una transizione il bot SHALL verificare che chi ha premuto il pulsante amministri la chat e che l'istanza sia aperta e che chat e messaggio della callback coincidano con il riferimento amministrativo corrente. Un mismatch SHALL NOT modificare richieste o notificare richiedenti. `/resend` SHALL sostituire il riferimento della stessa istanza; dopo la sostituzione i pulsanti precedenti SHALL essere innocui anche se ancora visibili. Una callback su uno stato già applicato SHALL NOT ripetere la transizione.

#### Scenario: Messaggio sostituito da resend

- **WHEN** il riferimento corrente è il messaggio 200 e l'admin preme un pulsante del messaggio 100
- **THEN** il bot segnala che il pulsante non è più valido senza aggiornare stato o inviare notifiche ai richiedenti

#### Scenario: Vecchio log dopo una riapertura

- **WHEN** una nuova istanza della stessa chiave è aperta e arriva una callback dell'istanza precedente
- **THEN** nessuna istanza viene modificata

#### Scenario: Fallimento del salvataggio durante resend

- **WHEN** il nuovo messaggio viene pubblicato ma il nuovo riferimento non viene persistito
- **THEN** il precedente rimane canonico e il nuovo messaggio non può modificare la richiesta

### Requirement: Compatibilità sicura dei pulsanti amministrativi legacy

Una callback legacy senza `request_id` SHALL essere accettata soltanto se chat e messaggio identificano univocamente una riga aperta persistita e la chiave nel testo coincide. In assenza di riferimento o in caso di ambiguità il bot SHALL richiedere rigenerazione del log senza scegliere la prima riga aperta del titolo. Le nuove callback SHALL includere l'identità dell'istanza e SHALL restare entro 64 byte.

#### Scenario: Legacy con riferimento corretto

- **WHEN** un vecchio pulsante success appartiene al messaggio persistito di una sola richiesta aperta
- **THEN** il bot può completare soltanto quella istanza, preservando la compatibilità

#### Scenario: Legacy senza riferimento affidabile

- **WHEN** il testo contiene IMDb e stagione ma nessuna riga aperta ha quel riferimento amministrativo univoco
- **THEN** il bot non chiude alcuna richiesta e indica di rigenerare il messaggio

### Requirement: Durable admin delivery state

The Sheets row SHALL retain delivery_status pending/sending/delivered/failed, attempts, next retry and log context separately from functional status. Creation SHALL save pending with the request. Forwarding success SHALL require persisted reference, activated keyboard and saved delivered state; otherwise feedback SHALL say registered but forwarding incomplete. Closed/satisfied history SHALL NOT be recovered as open requests.

#### Scenario: Send failure

- **WHEN** the request is saved but log delivery fails
- **THEN** the same row remains recoverable and feedback says forwarding pending

#### Scenario: Activation failure

- **WHEN** reference is saved but activation fails
- **THEN** recovery repairs the known reference without another send

### Requirement: Canonical delivery protocol

Create, join, recovery and resend SHALL share one renderer/service inside the single writer. New text SHALL be sent without buttons; buttons SHALL activate only after exact-instance association. Known references SHALL be repaired without resending. Explicit resend SHALL preserve old reference until replacement association. Unknown Telegram sends MAY leave inert copies but SHALL NOT create multiple valid admin panels.

#### Scenario: Unknown send outcome

- **WHEN** Telegram accepts a send but no reference reaches the bot
- **THEN** a retry may send a copy and the unknown copy has no admin buttons

#### Scenario: Failed replacement association

- **WHEN** resend cannot persist its newly sent reference
- **THEN** the old reference remains canonical and the new message has no buttons

### Requirement: Persisted bounded recovery

An EventBridge schedule running every 30 minutes SHALL invoke the same bot function through serialization, processing at most one due row in normal mode. Authorized fast mode SHALL use the same serialized writer for approximately thirty-second recovery opportunities and SHALL suppress duplicate normal scheduled processing. Bookkeeping SHALL be saved before API calls, with 1/2/4/8-minute minimum retry waits and five attempts per automatic cycle. Scheduled recovery SHALL execute eligible work on a subsequent scheduled tick. Cold starts SHALL resume pending/interrupted work after its due time. Failed work SHALL be retained and emit sanitized CloudWatch metrics feeding an alarm independent of Telegram. Explicit confirmation/join/resend SHALL permit a fresh limited cycle; duplicate redelivery SHALL NOT reset exhaustion automatically.

#### Scenario: Interrupted attempt

- **WHEN** sending is interrupted and next retry time has passed
- **THEN** recovery rereads the same instance and repairs outstanding delivery

#### Scenario: Exhaustion

- **WHEN** five attempts fail
- **THEN** state stays failed, automatic retries stop and a failure metric feeds the alarm

#### Scenario: Duplicate callback

- **WHEN** an already persisted callback is redelivered for an open pending request
- **THEN** delivery may be repaired without another instance or membership mutation

#### Scenario: Thirty-minute recovery cadence

- **WHEN** background recovery is in normal mode
- **THEN** the rule invokes the serialized bot every 30 minutes and processes at most one eligible row per execution

#### Scenario: Fast recovery cadence

- **WHEN** an authorized administrator enables fast recovery
- **THEN** the same writer accepts each numbered thirty-second recovery window at most once and processes at most one due row per accepted tick

### Requirement: Reproducible context and visible delivery

The row SHALL preserve initial log kind, coverage and observation timestamp. Retry/join/resend SHALL render saved context and current users/status without inferring intent from fresh Plex data. Legacy missing context SHALL be labeled legacy/unavailable. History SHALL show forwarding pending/failed separately. Satisfied-movie logging SHALL remain independent and best-effort.

#### Scenario: Seasonal recovery

- **WHEN** a seasonal row is recovered after restart
- **THEN** its saved kind/coverage/observation time are retained with current user count

#### Scenario: Legacy context

- **WHEN** a legacy seasonal row has no context
- **THEN** its log labels legacy intent and unavailable coverage without inventing episodes

#### Scenario: Pending history

- **WHEN** history contains incomplete forwarding
- **THEN** it shows functional status and pending forwarding explicitly
