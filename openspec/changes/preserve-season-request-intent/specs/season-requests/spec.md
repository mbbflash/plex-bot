> **Vincolo attuale del progetto — 4 ottobre 2026:** Google Sheets resta l’archivio operativo; DynamoDB non è previsto per ora per scelta intenzionale. L’obiettivo di questa correzione resta valido, ma la variante descritta qui dipende da `serialize-request-mutations` e dalla sua ipotesi futura di DynamoDB. Prima di applicare le attività o sincronizzare i delta, rivedere persistenza e dipendenze per renderle compatibili con Sheets oppure rivalutare esplicitamente la scelta architetturale. La richiesta originaria di creare proposte non autorizza una migrazione.

## ADDED Requirements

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

La richiesta stagionale SHALL conservare le intenzioni accettate e i relativi richiedenti. Un join equivalente o già coperto SHALL aggiungere l'utente senza cambiare l'intenzione. Un'esigenza diversa SHALL richiedere consenso esplicito all'ampliamento prima di unire atomicamente esigenza e utente alla stessa istanza stagionale. Il log SHALL distinguere intenzioni accettate e copertura osservata. Un token già consumato SHALL NOT riaprire una richiesta chiusa.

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

## MODIFIED Requirements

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

### Requirement: Ripristino di un messaggio stagionale

Il log rigenerato SHALL conservare tutte le intenzioni accettate e SHALL distinguere la copertura osservata. Una richiesta legacy priva di intenzione SHALL essere indicata come generica senza dedurla dal controllo Plex attuale.

Il comando amministrativo `/resend` SHALL accettare una stagione insieme all'IMDb ID per selezionare una richiesta stagionale. Un comando privo di stagione SHALL selezionare esclusivamente una richiesta dell'intero contenuto e SHALL NOT scegliere arbitrariamente una riga stagionale.

#### Scenario: Resend di una stagione specifica

- **WHEN** l'admin invia `/resend tt1234567 S03` e la richiesta `(id, season = 3)` è aperta
- **THEN** il bot rigenera e collega il messaggio amministrativo per quella richiesta

#### Scenario: Resend legacy con sole richieste stagionali

- **WHEN** l'admin invia `/resend tt1234567` ma per quell'ID esistono soltanto richieste stagionali
- **THEN** il bot non seleziona né modifica alcuna richiesta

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
