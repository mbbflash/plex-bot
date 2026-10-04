# season-requests Specification

## Purpose

Consentire agli utenti di richiedere una stagione specifica di una serie mantenendo distinta l'identità IMDb dalla stagione e mostrando la copertura Plex disponibile.

## Requirements

### Requirement: Selezione di una stagione per una serie

Quando l'utente preme "👍 Sì, è questa" sulla scheda di conferma di una serie, il bot SHALL controllare Plex e SHALL mostrare la scheda Plex della serie come nuovo messaggio. La scheda contiene il link IMDb italiano assoluto del titolo. Il suo contenuto dipende dall'esito del controllo.

**Serie assente.** Il testo indica che la serie non è ancora su Plex. La tastiera contiene, in quest'ordine, "✅ Richiedi tutta la serie" e "📺 Solo una stagione".

**Esito sconosciuto.** Il testo indica in modo neutro che il bot non riesce a verificare Plex e che la richiesta può comunque proseguire. La tastiera è la stessa della serie assente.

**Serie presente.** Il testo SHALL indicare che la serie è già su Plex e SHALL elencare una riga per ogni stagione da `S01` a `L`, dove `L` è la stagione regolare numericamente più alta presente in qualsiasi libreria. Ogni riga descrive lo stato della stagione, calcolato unendo le librerie:

- `Sxx · E01–Eyy` per una stagione presente senza episodi mancanti;
- `Sxx · fino a Eyy, manca E04` (oppure `mancano E04, E06`) per una stagione con episodi mancanti, elencati come richiede "Rilevamento degli episodi mancanti";
- `Sxx · presente` per una stagione priva di numerazione degli episodi;
- `Sxx · non presente` per una stagione intermedia assente.

La tastiera di una serie presente SHALL contenere soltanto azioni, una per riga, in quest'ordine:

- la scorciatoia sull'ultima stagione regolare, definita dal requisito "Scorciatoia sull'ultima stagione";
- "⚠️ Mancano episodi di Sxx" per ogni altra stagione con episodi mancanti, in ordine crescente;
- "📥 Richiedi la Sxx" per ogni stagione intermedia assente, in ordine crescente;
- "🆕 Richiedi la S(L+1)" per la stagione successiva all'ultima presente;
- "✏️ Altra stagione";
- "🔎 Fai una nuova richiesta".

Le stagioni presenti senza episodi mancanti e quelle prive di numerazione, diverse dall'ultima, SHALL NOT avere un pulsante. Ogni pulsante d'azione SHALL inoltrare direttamente la richiesta per la propria stagione quando l’intenzione persistita è ancora valida, con lo stesso percorso della scorciatoia. Un cambiamento semantico SHALL invece mostrare la scheda aggiornata da riconfermare, secondo "Nessuna sostituzione implicita dell’intenzione".

Se Plex contiene soltanto speciali, il testo indica che sono presenti soltanto speciali e la tastiera contiene "🆕 Richiedi la S01", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta". L’inoltro diretto negli scenari seguenti SHALL essere subordinato a intenzione invariata, non scaduta e non già consumata. Il bot SHALL considerare soltanto le 12 stagioni più recenti fino a `S(L+1)`, sia per le righe del testo sia per le azioni. Le stagioni più vecchie SHALL essere riassunte nel testo con "…e altre N stagioni" e restano raggiungibili con "✏️ Altra stagione".

"📺 Solo una stagione" SHALL sostituire, nello stesso messaggio, la tastiera con una griglia neutra da `S01` a `S08`, seguita da "✏️ Altra stagione" e "⬅️ Indietro". La griglia neutra SHALL disporre al massimo 3 pulsanti per riga.

Il pulsante di una stagione della griglia neutra SHALL aprire la scheda della stagione nello stesso messaggio, modificandolo. "⬅️ Indietro" SHALL riportare lo stesso messaggio alla scheda Plex della serie. Se Telegram non consente di modificare il messaggio, il bot SHALL inviare la scheda come nuovo messaggio.

"✏️ Altra stagione" SHALL rimuovere la tastiera dal messaggio e SHALL mostrare il prompt stagionale a testo libero. Il prompt, e ogni prompt riproposto dopo un input invalido, SHALL mostrare il link IMDb italiano assoluto del titolo. Il sistema SHALL accettare una stagione espressa come intero non negativo, inclusa `0` per gli speciali, e SHALL normalizzarla prima di mostrare la scheda della stagione. Il sistema SHALL ricavare l'IMDb ID dalla risposta al prompt senza dipendere dalla variante testuale dell'URL.

Ogni `callback_data` SHALL restare entro i 64 byte ammessi da Telegram. I pulsanti generati prima del rilascio SHALL continuare a funzionare:

- `season:start:`, `season:update:` e `series-season:`, con o senza riferimento al log;
- `ss:`, cioè i pulsanti della griglia di una serie presente.

Un eventuale riferimento al log SHALL essere ignorato.

#### Scenario: Lanterns con un nuovo episodio uscito

- **WHEN** l'utente cerca "lanterns", preme "👍 Sì, è questa" e Plex contiene la stagione 1 da `E01` a `E07` senza buchi
- **THEN** il testo contiene la riga `S01 · E01–E07` e la tastiera contiene, in quest'ordine, "🔄 È uscito un nuovo episodio di S01", "🆕 Richiedi la S02", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta", senza alcun pulsante "S01"

#### Scenario: Serie già presente

- **WHEN** l'utente preme "👍 Sì, è questa" e Plex trova la serie con stagioni regolari fino a `S01`
- **THEN** la scheda descrive `S01` nel testo, non inoltra alcuna richiesta e include la scorciatoia su `S01`, "🆕 Richiedi la S02", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta"

#### Scenario: Serie completamente assente

- **WHEN** l'utente preme "👍 Sì, è questa" e Plex non trova la serie
- **THEN** la scheda indica che la serie non è ancora su Plex e consente di scegliere tra "✅ Richiedi tutta la serie" e "📺 Solo una stagione", senza creare alcuna richiesta

#### Scenario: Plex non verificabile

- **WHEN** l'utente preme "👍 Sì, è questa" e il controllo Plex restituisce `unknown`
- **THEN** la scheda informa in modo neutro che la disponibilità non è verificabile e mostra "✅ Richiedi tutta la serie" e "📺 Solo una stagione"

#### Scenario: Stati nella griglia

- **WHEN** Plex contiene `S01` da `E01` a `E10`, nessun episodio di `S02` e `S03` con `E01`–`E03` ed `E05`–`E09`
- **THEN** il testo contiene le righe `S01 · E01–E10`, `S02 · non presente` e `S03 · fino a E09, manca E04`, e la tastiera contiene "⚠️ Mancano episodi di S03", "📥 Richiedi la S02", "🆕 Richiedi la S04", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta"

#### Scenario: Buchi in una stagione precedente

- **WHEN** Plex contiene `S01` con `E01`–`E03` ed `E05`–`E08` e `S02` da `E01` a `E06` senza buchi
- **THEN** la tastiera contiene "🔄 È uscito un nuovo episodio di S02", "⚠️ Mancano episodi di S01", "🆕 Richiedi la S03", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta"

#### Scenario: Stagioni su più librerie

- **WHEN** una libreria contiene `S03E01`–`S03E05` e un'altra `S03E06`–`S03E08`
- **THEN** il testo contiene la riga `S03 · E01–E08`, perché gli episodi delle librerie vengono uniti

#### Scenario: Ultima stagione su più librerie

- **WHEN** la serie è presente in una libreria fino a `S02` e in un'altra fino a `S03`
- **THEN** la scorciatoia riguarda `S03` e la tastiera contiene "🆕 Richiedi la S04"

#### Scenario: Serie presente con soli speciali

- **WHEN** Plex contiene soltanto episodi con `parentIndex = 0`
- **THEN** la scheda non mostra scorciatoie e la tastiera contiene soltanto "🆕 Richiedi la S01", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta"

#### Scenario: Scorciatoia sull'ultima stagione

- **WHEN** l'utente preme "🔄 È uscito un nuovo episodio di S01" e Plex contiene la stagione 1 fino a `S01E05`
- **THEN** il bot inoltra direttamente la richiesta per `S01`, senza mostrare la scheda della stagione e senza chiedere il numero di stagione

#### Scenario: Scorciatoia sulla nuova stagione

- **WHEN** l'utente preme "🆕 Richiedi la S02" e Plex non contiene episodi della stagione 2
- **THEN** il bot inoltra direttamente la richiesta per `S02` e il log contiene `Tipo: 🆕 stagione non presente`

#### Scenario: Stagione o episodi mancanti dalla scheda

- **WHEN** l'utente preme "⚠️ Mancano episodi di S01" su una serie la cui ultima stagione è `S02`
- **THEN** il bot inoltra direttamente la richiesta per `S01` e il log elenca gli episodi mancanti di `S01`

#### Scenario: Film già presente

- **WHEN** l'utente conferma un film già presente su Plex
- **THEN** l'esito include soltanto il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Serie con molte stagioni

- **WHEN** l'ultima stagione regolare presente è `S35` e tutte le stagioni sono presenti senza buchi
- **THEN** il testo elenca le righe da `S25` a `S35` seguite da "…e altre 24 stagioni", la tastiera contiene la scorciatoia su `S35` e "🆕 Richiedi la S36", e le stagioni precedenti restano raggiungibili con "✏️ Altra stagione"

#### Scenario: Solo una stagione su serie assente

- **WHEN** l'utente preme "📺 Solo una stagione"
- **THEN** il bot modifica lo stesso messaggio mostrando i pulsanti da `S01` a `S08`, "✏️ Altra stagione" e "⬅️ Indietro"

#### Scenario: Navigazione nello stesso messaggio

- **WHEN** su una serie assente l'utente preme "📺 Solo una stagione", tocca "S03" e poi "⬅️ Indietro"
- **THEN** il bot modifica ogni volta lo stesso messaggio, mostrando la griglia neutra, la scheda della stagione e di nuovo la scheda Plex della serie, senza inviare nuovi messaggi

#### Scenario: Altra stagione

- **WHEN** l'utente preme "✏️ Altra stagione"
- **THEN** il bot rimuove la tastiera dal messaggio e mostra il prompt stagionale con il link IMDb italiano del titolo

#### Scenario: Prompt con indicazione per gli episodi mancanti

- **WHEN** il bot mostra il prompt stagionale
- **THEN** il prompt spiega i formati accettati, per esempio `3`, `S03` o `stagione 3`, e l'uso di `S00` per gli speciali; gli episodi mancanti vengono invece calcolati dal bot nella scheda della stagione

#### Scenario: Prompt di selezione localizzato

- **WHEN** l'utente avvia la selezione a testo libero di una stagione per `tt1234567`
- **THEN** il prompt mostra `https://www.imdb.com/it/title/tt1234567/`

#### Scenario: Stagione speciale

- **WHEN** l'utente inserisce `0` o `S00` nel prompt della stagione
- **THEN** il bot normalizza il valore a `season = 0` e mostra la scheda della stagione per `S00`

#### Scenario: Numero di stagione non valido

- **WHEN** l'utente risponde con un valore negativo, decimale o che non identifica senza ambiguità una stagione
- **THEN** il bot non crea richieste e ripropone un prompt che mantiene il link IMDb italiano

#### Scenario: Risposta a un prompt precedente al rilascio

- **WHEN** l'utente risponde a un prompt stagionale legacy ancora presente nella chat, contenente un IMDb ID valido ed eventualmente una riga `Rif. #…`
- **THEN** il bot ricava lo stesso IMDb ID, ignora il riferimento e mostra la scheda della stagione senza richiedere una nuova ricerca

#### Scenario: Pulsante legacy con riferimento al log

- **WHEN** l'utente preme un pulsante `series-season:tt1234567:3:4321` generato prima del rilascio
- **THEN** il bot ignora il riferimento `4321`, mostra una scheda aggiornata di `S03` con intenzione persistita da confermare e non modifica richieste o messaggi amministrativi durante il clic legacy

#### Scenario: Pulsante della griglia precedente al rilascio

- **WHEN** l'utente preme un pulsante `ss:tt1234567:1` rimasto su una scheda generata prima del rilascio
- **THEN** il bot mostra nello stesso messaggio la scheda della stagione `S01`

#### Scenario: Lunghezza massima dei callback

- **WHEN** l'IMDb ID ha 10 cifre e la stagione 4 cifre
- **THEN** ogni `callback_data` generato resta entro 64 byte

### Requirement: Copertura Plex della stagione selezionata

La scheda della stagione SHALL mostrare il link IMDb italiano assoluto, ciò che Plex contiene per quella stagione e un solo pulsante di conferma, seguito da "⬅️ Indietro". Testo e pulsante SHALL dipendere dallo stato della stagione:

- **Stagione assente o serie assente**: il testo indica che `Sxx` non è ancora su Plex e il pulsante è "✅ Richiedi Sxx".
- **Stagione con episodi mancanti**: il testo indica l'ultimo episodio presente ed elenca gli episodi mancanti; il pulsante è "✅ Richiedi gli episodi mancanti di Sxx".
- **Stagione senza episodi mancanti**: il testo indica gli episodi presenti, dichiara che non risultano episodi mancanti e chiede se è uscito un nuovo episodio; il pulsante è "✅ Sì, richiedi i nuovi episodi di Sxx".
- **Stagione presente senza numerazione**: il testo indica che la stagione è presente ma la numerazione non è leggibile; il pulsante è "✅ Richiedi Sxx".
- **Esito sconosciuto**: il testo indica in modo neutro che la copertura non è verificabile e non dichiara la stagione assente; il pulsante è "✅ Richiedi Sxx".

La presenza di episodi SHALL NOT essere interpretata come prova che la stagione sia completa: il bot SHALL NOT affermare che una stagione è completa.

#### Scenario: Stagione presente con episodi

- **WHEN** l'utente apre la scheda di `S01` e Plex contiene `S01E01`–`S01E07` senza buchi
- **THEN** il bot indica che Plex ha gli episodi da `E01` a `E07` senza episodi mancanti, chiede se è uscito un nuovo episodio e mostra "✅ Sì, richiedi i nuovi episodi di S01" e "⬅️ Indietro"

#### Scenario: Episodi mancanti

- **WHEN** l'utente apre la scheda di `S03` e Plex contiene `S03E01`–`S03E03` ed `S03E05`–`S03E09`
- **THEN** il bot indica che Plex arriva fino a `E09` e che manca `E04`, e mostra "✅ Richiedi gli episodi mancanti di S03"

#### Scenario: Serie presente ma stagione assente

- **WHEN** l'utente apre la scheda di `S04` e Plex non contiene episodi con `parentIndex = 4`
- **THEN** il bot indica che `S04` non è ancora su Plex e mostra "✅ Richiedi S04"

#### Scenario: Copertura non verificabile

- **WHEN** Plex restituisce disponibilità sconosciuta per timeout o errore
- **THEN** il bot non dichiara la stagione assente, informa in modo neutro che la copertura non è verificabile e mostra "✅ Richiedi Sxx"

### Requirement: Conferma non bloccante di una richiesta stagionale

Quando l’utente conferma una richiesta stagionale, il bot SHALL ripetere il controllo Plex ignorando gli esiti recenti, riusando l’inventario completo ancora valido e rileggendo gli episodi. La presenza della stagione SHALL NOT impedire una richiesta di episodi ulteriori, purché corrisponda all’intenzione persistita. I pulsanti legacy privi di contesto SHALL mostrare prima una nuova scheda da confermare.

Il log SHALL riportare separatamente intenzione accettata e copertura finale. La riga Tipo SHALL derivare dall’intenzione persistita: stagione assente, episodi mancanti specifici, nuovi episodi dopo la soglia accettata o richiesta generica non verificata. Il controllo finale SHALL NOT sostituire implicitamente tale intenzione. In presenza di esigenze ampliate con consenso esplicito, il log SHALL elencarle distintamente. Un join SHALL aggiornare utenti e copertura senza sovrascrivere le esigenze accettate.

#### Scenario: Stagione ancora assente alla conferma

- **WHEN** il pulsante rappresenta una stagione assente e il controllo finale non trova episodi della stagione selezionata
- **THEN** il bot crea o accoda la richiesta stagionale e il log contiene `Tipo: 🆕 stagione non presente`

#### Scenario: Stagione già presente alla conferma

- **WHEN** il pulsante rappresenta nuovi episodi dopo E07 e il controllo finale trova ancora `S01E01`–`S01E07` senza buchi
- **THEN** il bot crea o accoda comunque la richiesta e il log contiene la copertura `S01E07` e `Tipo: 🔄 nuovi episodi dopo E07`

#### Scenario: Episodi mancanti alla conferma

- **WHEN** il pulsante rappresenta E04 mancante e il controllo finale trova ancora `S03` fino a `E09` senza `E04`
- **THEN** il log contiene `Tipo: ⚠️ episodi mancanti: E04`

#### Scenario: Nuovo episodio aggiunto tra selezione e conferma

- **WHEN** la scheda indicava `S03E08`, l'esito è ancora nella cache degli esiti recenti e nel frattempo Plex ha aggiunto `S03E09`
- **THEN** il controllo finale ignora l'esito in cache e mostra `S03E09` in una nuova scheda da confermare, senza creare o accodare una richiesta oltre E09 durante questo clic

#### Scenario: Inventario non ricaricato

- **WHEN** l'utente conferma una richiesta stagionale e l'inventario delle librerie è ancora valido
- **THEN** il controllo finale usa l'inventario in cache e rilegge soltanto gli episodi della serie

### Requirement: Persistenza separata della stagione

Il sistema SHALL salvare la stagione normalizzata nella colonna nullable `season` del Google Sheet operativo, usando il writer seriale, e SHALL lasciare invariato il link IMDb nella colonna `id`. Una cella `season` vuota SHALL continuare a rappresentare una richiesta dell'intero contenuto.

#### Scenario: Nuova richiesta per una stagione

- **WHEN** un utente conferma `S03` per `imdb.com/title/tt1234567`
- **THEN** la nuova riga contiene `id = 'imdb.com/title/tt1234567'` e `season = 3`

#### Scenario: Compatibilità di una riga storica

- **WHEN** il bot legge una riga esistente con la cella `season` vuota
- **THEN** la tratta come richiesta dell'intero contenuto e mantiene il comportamento precedente

### Requirement: Presentazione coerente della stagione

Il sistema SHALL formattare una stagione salvata come numero usando il codice `Sxx` nei messaggi utente e amministrativi. Il messaggio del canale di log SHALL contenere il link IMDb italiano assoluto e una riga separata con la stagione, affinché la chiusura amministrativa possa ricostruire la chiave completa.

#### Scenario: Log di una richiesta stagionale

- **WHEN** viene creata una richiesta con IMDb ID `tt1234567` e `season = 3`
- **THEN** il log contiene `Richiede: https://www.imdb.com/it/title/tt1234567/` e `Stagione: S03` su righe distinte

#### Scenario: Notifica di completamento

- **WHEN** l'admin completa una richiesta per `season = 3`
- **THEN** ogni utente in attesa riceve una notifica che identifica `S03` e collega la richiesta all'URL IMDb italiano

### Requirement: Ripristino di un messaggio stagionale

Il log rigenerato SHALL conservare tutte le intenzioni accettate e SHALL distinguere la copertura osservata. Una richiesta legacy priva di intenzione SHALL essere indicata come generica senza dedurla dal controllo Plex attuale.

Il comando amministrativo `/resend` SHALL accettare una stagione insieme all'IMDb ID per selezionare una richiesta stagionale. Un comando privo di stagione SHALL selezionare esclusivamente una richiesta dell'intero contenuto e SHALL NOT scegliere arbitrariamente una riga stagionale.

#### Scenario: Resend di una stagione specifica

- **WHEN** l'admin invia `/resend tt1234567 S03` e la richiesta `(id, season = 3)` è aperta
- **THEN** il bot rigenera e collega il messaggio amministrativo per quella richiesta

#### Scenario: Resend legacy con sole richieste stagionali

- **WHEN** l'admin invia `/resend tt1234567` ma per quell'ID esistono soltanto richieste stagionali
- **THEN** il bot non seleziona né modifica alcuna richiesta

### Requirement: Scorciatoia sull'ultima stagione

Quando la scheda Plex di una serie presente contiene almeno una stagione regolare, il bot SHALL mostrare come prima riga un pulsante sull'ultima stagione regolare `Sxx`:

- "⚠️ Mancano episodi di Sxx" quando quella stagione ha episodi mancanti;
- "🔄 È uscito un nuovo episodio di Sxx" negli altri casi.

La pressione della scorciatoia SHALL inoltrare direttamente la richiesta per `Sxx`, con lo stesso percorso della scheda della stagione e senza passaggi intermedi quando l’intenzione è invariata. Se il fabbisogno cambia SHALL essere richiesta una nuova conferma prima di mutare richieste. Il bot SHALL rimuovere la tastiera dalla scheda e SHALL inviare come nuovi messaggi lo stato di inoltro e l'esito.

#### Scenario: Richiesta dell'ultimo episodio di Lanterns

- **WHEN** Plex contiene `S01E01`–`S01E07` e l'utente preme "🔄 È uscito un nuovo episodio di S01"
- **THEN** il bot crea o accoda la richiesta `(id, season = 1)`, conferma all'utente l'inoltro per `S01` e il log contiene `Tipo: 🔄 nuovi episodi dopo E07`

#### Scenario: Buco nell'ultima stagione

- **WHEN** l'ultima stagione regolare è `S02` e Plex non contiene `S02E03` ma contiene `S02E04`
- **THEN** la scorciatoia è "⚠️ Mancano episodi di S02"

#### Scenario: Utente già in lista

- **WHEN** l'utente preme la scorciatoia due volte mentre la stessa istanza è ancora aperta e l’intenzione è invariata
- **THEN** la seconda pressione non crea una nuova riga e comunica che l'utente è già nella lista di attesa

### Requirement: Rilevamento degli episodi mancanti

Il sistema SHALL calcolare gli episodi mancanti di una stagione regolare dall'unione degli indici degli episodi numerati presenti in tutte le librerie autorizzate. Un episodio è mancante quando il suo indice è compreso tra `1` e l'indice massimo presente e non compare in alcuna libreria. Il sistema SHALL NOT considerare mancanti episodi successivi all'indice massimo, perché non può sapere se esistono. Nei testi per l'utente e nel log il sistema SHALL elencare al massimo 10 episodi mancanti, seguiti da "e altri N" quando sono di più.

#### Scenario: Primo episodio mancante

- **WHEN** Plex contiene `S02E02`–`S02E06`
- **THEN** l'episodio mancante è `E01`

#### Scenario: Buco coperto da un'altra libreria

- **WHEN** una libreria contiene `S01E01`–`S01E03` ed `S01E05` e un'altra contiene `S01E04`
- **THEN** la stagione non ha episodi mancanti

#### Scenario: Molti episodi mancanti

- **WHEN** Plex contiene soltanto `S05E01` ed `S05E20`
- **THEN** il testo elenca da `E02` a `E11` seguiti da "e altri 8"

### Requirement: Ultimo episodio caricato sulla scheda della serie

La scheda Plex di una serie presente SHALL mostrare, dopo le righe delle stagioni e l'eventuale riepilogo `…e altre N stagioni`, separata da una riga vuota, la riga:

`🕒 Ultimo episodio caricato: SxxEyy, <data ed età>`

La data e l'età seguono "Formato della data e dell'età di caricamento". L'episodio SHALL essere quello regolare numericamente più avanzato per coppia `(stagione, episodio)`, tra tutte le librerie. Un episodio più vecchio aggiunto più di recente SHALL NOT sostituirlo. Se l'episodio è presente in più librerie, la data SHALL essere il valore `addedAt` valido più vecchio tra quelle librerie.

La riga SHALL essere omessa se la serie contiene soltanto speciali o se nessuna libreria ha un `addedAt` valido per quell'episodio. Il resto della scheda resta invariato.

#### Scenario: Serie con ultimo episodio datato

- **WHEN** Plex contiene `S01E01`–`S01E10` e `S02E01`–`S02E07`, e `S02E07` è stato aggiunto il 12 settembre 2026, 17 giorni fa
- **THEN** la scheda mostra `S01 · E01–E10`, `S02 · E01–E07` e poi `🕒 Ultimo episodio caricato: S02E07, il 12 settembre 2026 (17 giorni fa)`

#### Scenario: Episodio precedente aggiunto più di recente

- **WHEN** `S01E03` è stato aggiunto ieri e `S02E07` due mesi fa
- **THEN** la riga indica `S02E07` e la sua data

#### Scenario: Stessa serie in due librerie

- **WHEN** la libreria A arriva a `S02E07` (aggiunto il 10 settembre) e la libreria B arriva a `S02E07` (aggiunto il 12 settembre)
- **THEN** la riga indica `S02E07` con la data del 10 settembre

#### Scenario: Frontiera diversa tra librerie

- **WHEN** la libreria A arriva a `S02E05` e la libreria B arriva a `S02E07`
- **THEN** la riga indica `S02E07` con la data della libreria B

#### Scenario: Data assente

- **WHEN** l'episodio più avanzato non ha un `addedAt` valido in nessuna libreria
- **THEN** la scheda non contiene la riga `🕒`

#### Scenario: Soli speciali

- **WHEN** la serie presente contiene soltanto episodi con `parentIndex = 0`
- **THEN** la scheda mostra il messaggio sui soli speciali e non contiene la riga `🕒`

### Requirement: Data dell'ultimo episodio nella scheda della stagione

Quando la stagione selezionata è presente con episodi numerati, la scheda della stagione SHALL aggiungere, subito dopo la descrizione della copertura, la riga `Eyy caricato <data ed età>.`. `Eyy` è l'ultimo episodio presente della stagione, calcolato unendo le librerie. La data segue "Formato della data e dell'età di caricamento" e, se l'episodio è in più librerie, SHALL essere il valore `addedAt` valido più vecchio. Nel caso senza episodi mancanti, la riga SHALL precedere la domanda "È uscito un nuovo episodio?". Se nessun `addedAt` valido è disponibile, la riga SHALL essere omessa. Pulsanti e altri stati della scheda restano invariati.

#### Scenario: Stagione senza buchi

- **WHEN** l'utente apre la scheda di `S02`, Plex contiene `S02E01`–`S02E07` e `S02E07` è stato caricato 1 giorno e 6 ore fa
- **THEN** il testo indica gli episodi da `E01` a `E07`, poi `E07 caricato il <data> alle <HH:MM> (1 giorno e 6 ore fa).`, poi chiede se è uscito un nuovo episodio

#### Scenario: Stagione con episodi mancanti

- **WHEN** l'utente apre la scheda di `S03`, Plex contiene `S03E01`–`S03E03` ed `S03E05`–`S03E09` e `S03E09` ha un `addedAt` valido
- **THEN** il testo indica che manca `E04` e poi `E09 caricato il <data> (<età>).`

#### Scenario: Stagione assente o non verificabile

- **WHEN** la stagione non è su Plex, è priva di numerazione oppure l'esito è sconosciuto
- **THEN** la scheda non contiene alcuna riga `caricato`

### Requirement: Età dell'ultimo episodio nel messaggio amministrativo

Quando l’intenzione accettata di una richiesta stagionale produce `Tipo: 🔄 nuovi episodi dopo Eyy`, il sistema SHALL aggiungere ` (caricato <età>)`. L'età segue "Formato della data e dell'età di caricamento" ed è calcolata al momento dell’osservazione associata all’intenzione sull'episodio `Eyy`; se è in più librerie vale il valore `addedAt` valido più vecchio. Se nessun `addedAt` valido è disponibile, la riga `Tipo:` SHALL restare invariata. Gli altri tipi SHALL restare invariati.

#### Scenario: Nuovi episodi con data

- **WHEN** il controllo finale trova `S01E01`–`S01E07` senza buchi e `S01E07` è stato caricato 1 giorno e 6 ore prima
- **THEN** il log contiene `Tipo: 🔄 nuovi episodi dopo E07 (caricato 1 giorno e 6 ore fa)`

#### Scenario: Nuovi episodi senza data

- **WHEN** il controllo finale trova `S01E01`–`S01E07` senza buchi ma senza `addedAt` valido per `S01E07`
- **THEN** il log contiene `Tipo: 🔄 nuovi episodi dopo E07`

#### Scenario: Episodi mancanti

- **WHEN** il controllo finale trova `S03` fino a `E09` senza `E04`
- **THEN** il log contiene `Tipo: ⚠️ episodi mancanti: E04` senza età

### Requirement: Contesto persistente dell'intenzione stagionale

Ogni nuovo pulsante di inoltro stagionale SHALL riferirsi a un contesto persistito prima della pubblicazione, contenente IMDb ID, stagione, chat, intenzione, osservazione iniziale e scadenza. L'intenzione SHALL distinguere stagione assente, buchi specifici, nuovi episodi oltre una soglia e richiesta non verificata. Il contesto SHALL funzionare su processi diversi e dopo cold start. Callback e scadenza SHALL essere validate applicativamente; le callback SHALL restare entro 64 byte.

#### Scenario: Cold start tra scheda e clic

- **WHEN** il clic arriva in un processo diverso da quello che ha mostrato la scheda
- **THEN** il bot recupera la stessa intenzione dal contesto persistito

#### Scenario: Contesto scaduto o assente

- **WHEN** il token ha superato 24 ore o non è reperibile
- **THEN** il bot non muta richieste e propone una scheda aggiornata o di riavviare la selezione

#### Scenario: Contesto di un'altra chat

- **WHEN** il token non appartiene alla chat della callback
- **THEN** il bot non crea né accoda richieste tramite quel token

### Requirement: Nessuna sostituzione implicita dell'intenzione

Il controllo finale SHALL confrontare la copertura con l'intenzione persistita. Se il fabbisogno è invariato il bot SHALL inoltrare direttamente. Se è cambiato SHALL mostrare la situazione aggiornata e richiedere una nuova conferma, senza creare o accodare durante il primo clic. Se tutti i buchi scelti sono colmati SHALL comunicare disponibilità senza creare una riga completata. Un unknown SHALL mantenere l'intenzione originaria con avviso, senza inventare un nuovo tipo.

#### Scenario: Buco colmato

- **WHEN** il pulsante rappresenta E04 mancante e il controllo finale trova E04 presente
- **THEN** nessuna richiesta di nuovi episodi viene creata e l'utente riceve l'esito aggiornato

#### Scenario: Buchi parzialmente colmati

- **WHEN** il contesto rappresenta E04 ed E06 mancanti e rimane mancante soltanto E06
- **THEN** il bot mostra E06 e attende una nuova conferma prima dell'inoltro

#### Scenario: Nuova soglia dopo selezione

- **WHEN** il pulsante rappresenta nuovi episodi dopo E07 e Plex ora contiene E08
- **THEN** il bot mostra E08 e non crea una richiesta oltre E08 senza una nuova scelta

#### Scenario: Copertura finale unknown

- **WHEN** il pulsante rappresenta E04 mancante e il controllo finale non è verificabile
- **THEN** il bot può inoltrare l'intenzione E04 mancante con avviso di verifica non riuscita

#### Scenario: Richiesta generica divenuta verificabile

- **WHEN** il pulsante nasce da unknown e il controllo finale è verificabile
- **THEN** il bot presenta un'intenzione specifica da confermare prima di mutare richieste

### Requirement: Accodamento con conservazione delle esigenze

La richiesta stagionale SHALL conservare le intenzioni accettate e i relativi richiedenti. Un join equivalente o già coperto SHALL aggiungere l'utente senza cambiare l'intenzione. Un'esigenza diversa SHALL richiedere consenso esplicito all'ampliamento prima di persistere esigenza e utente insieme nella stessa scrittura di riga della stessa istanza stagionale attraverso il writer seriale, nei limiti operativi di Google Sheets. Il log SHALL distinguere intenzioni accettate e copertura osservata. Un token già consumato SHALL NOT riaprire una richiesta chiusa.

#### Scenario: Nuovo utente con stesso bisogno

- **WHEN** E04 manca ancora e un altro utente conferma la medesima esigenza di una richiesta aperta
- **THEN** il bot accoda l'utente e conserva il tipo originario della richiesta

#### Scenario: Esigenza differente

- **WHEN** la richiesta aperta riguarda E04 e un altro utente vuole nuovi episodi oltre E09
- **THEN** il bot chiede conferma dell'ampliamento e solo dopo la conferma conserva entrambe le esigenze sulla stessa istanza

#### Scenario: Riconsegna dopo chiusura

- **WHEN** viene ripresentato il token consumato che aveva creato una richiesta ora chiusa
- **THEN** il bot non crea una nuova istanza e invita a riaprire la scheda

#### Scenario: Richiesta legacy senza intenzione

- **WHEN** viene rigenerato il log di una richiesta storica priva di intenzione persistita
- **THEN** il bot la identifica come richiesta stagionale generica senza inventarne il motivo dal Plex attuale
