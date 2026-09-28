# season-requests Specification

## Purpose

Consentire agli utenti di richiedere una stagione specifica di una serie mantenendo distinta l'identità IMDb dalla stagione e mostrando la copertura Plex disponibile.

## Requirements

### Requirement: Selezione di una stagione per una serie

Quando l'utente preme "👍 Sì, è questa" sulla scheda di conferma di una serie, il bot SHALL controllare Plex e SHALL mostrare la scheda Plex della serie come nuovo messaggio. La scheda contiene il link IMDb italiano assoluto del titolo. Il suo contenuto dipende dall'esito del controllo.

**Serie assente.** Il testo indica che la serie non è ancora su Plex. La tastiera contiene, in quest'ordine, "✅ Richiedi tutta la serie" e "📺 Solo una stagione".

**Esito sconosciuto.** Il testo indica in modo neutro che il bot non riesce a verificare Plex e che la richiesta può comunque proseguire. La tastiera è la stessa della serie assente.

**Serie presente.** Il testo indica che la serie è già su Plex e fin dove arriva l'ultima stagione regolare. La tastiera contiene, in quest'ordine:

- la scorciatoia sull'ultima stagione regolare, definita dal requisito "Scorciatoia sull'ultima stagione", quando Plex contiene almeno una stagione regolare;
- la griglia delle stagioni;
- "✏️ Altra stagione";
- "🔎 Fai una nuova richiesta".

La griglia di una serie presente SHALL contenere un pulsante per ogni stagione da `S01` a `S(L+1)`, dove `L` è la stagione regolare numericamente più alta presente in qualsiasi libreria. Ogni pulsante porta uno di questi stati:

- `Sxx · N ep` per una stagione presente senza episodi mancanti, dove `N` è il numero di episodi numerati distinti;
- `Sxx ⚠️` per una stagione presente con episodi mancanti;
- `Sxx · presente` per una stagione presente priva di numerazione degli episodi;
- `Sxx ❌` per una stagione intermedia assente;
- `S(L+1) 🆕` per la stagione successiva all'ultima presente.

Se Plex contiene soltanto speciali, la griglia contiene soltanto `S01 🆕`. Se la griglia supererebbe 12 pulsanti, il bot SHALL mostrare soltanto i 12 più recenti, fino a `S(L+1)`: le stagioni più vecchie restano raggiungibili con "✏️ Altra stagione". La griglia SHALL disporre al massimo 3 pulsanti per riga.

"📺 Solo una stagione" SHALL sostituire, nello stesso messaggio, la tastiera con una griglia neutra da `S01` a `S08`, seguita da "✏️ Altra stagione" e "⬅️ Indietro".

Il pulsante di una stagione della griglia SHALL aprire la scheda della stagione nello stesso messaggio, modificandolo. "⬅️ Indietro" SHALL riportare lo stesso messaggio alla scheda Plex della serie. Se Telegram non consente di modificare il messaggio, il bot SHALL inviare la scheda come nuovo messaggio.

"✏️ Altra stagione" SHALL rimuovere la tastiera dal messaggio e SHALL mostrare il prompt stagionale a testo libero. Il prompt, e ogni prompt riproposto dopo un input invalido, SHALL mostrare il link IMDb italiano assoluto del titolo. Il sistema SHALL accettare una stagione espressa come intero non negativo, inclusa `0` per gli speciali, e SHALL normalizzarla prima di mostrare la scheda della stagione. Il sistema SHALL ricavare l'IMDb ID dalla risposta al prompt senza dipendere dalla variante testuale dell'URL.

Ogni `callback_data` SHALL restare entro i 64 byte ammessi da Telegram. I pulsanti generati prima del rilascio (`season:start:`, `season:update:`, `series-season:`, con o senza riferimento al log) SHALL continuare a funzionare. Un eventuale riferimento al log SHALL essere ignorato.

#### Scenario: Lanterns con un nuovo episodio uscito

- **WHEN** l'utente cerca "lanterns", preme "👍 Sì, è questa" e Plex contiene la stagione 1 da `E01` a `E07` senza buchi
- **THEN** la scheda Plex della serie mostra, in quest'ordine, "🔄 È uscito un nuovo episodio di S01", la griglia con "S01 · 7 ep" e "S02 🆕", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta"

#### Scenario: Serie già presente

- **WHEN** l'utente preme "👍 Sì, è questa" e Plex trova la serie con stagioni regolari fino a `S01`
- **THEN** la scheda indica fin dove arriva Plex, non inoltra alcuna richiesta e include la scorciatoia su `S01`, la griglia fino a "S02 🆕", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta"

#### Scenario: Serie completamente assente

- **WHEN** l'utente preme "👍 Sì, è questa" e Plex non trova la serie
- **THEN** la scheda indica che la serie non è ancora su Plex e consente di scegliere tra "✅ Richiedi tutta la serie" e "📺 Solo una stagione", senza creare alcuna richiesta

#### Scenario: Plex non verificabile

- **WHEN** l'utente preme "👍 Sì, è questa" e il controllo Plex restituisce `unknown`
- **THEN** la scheda informa in modo neutro che la disponibilità non è verificabile e mostra "✅ Richiedi tutta la serie" e "📺 Solo una stagione"

#### Scenario: Stati nella griglia

- **WHEN** Plex contiene `S01` da `E01` a `E10`, nessun episodio di `S02` e `S03` con `E01`–`E03` ed `E05`–`E09`
- **THEN** la griglia mostra "S01 · 10 ep", "S02 ❌", "S03 ⚠️" e "S04 🆕"

#### Scenario: Stagioni su più librerie

- **WHEN** una libreria contiene `S03E01`–`S03E05` e un'altra `S03E06`–`S03E08`
- **THEN** la griglia mostra "S03 · 8 ep", perché gli episodi delle librerie vengono uniti

#### Scenario: Ultima stagione su più librerie

- **WHEN** la serie è presente in una libreria fino a `S02` e in un'altra fino a `S03`
- **THEN** la scorciatoia riguarda `S03` e la griglia arriva fino a "S04 🆕"

#### Scenario: Serie presente con soli speciali

- **WHEN** Plex contiene soltanto episodi con `parentIndex = 0`
- **THEN** la scheda non mostra scorciatoie e la griglia contiene soltanto "S01 🆕", seguita da "✏️ Altra stagione" e "🔎 Fai una nuova richiesta"

#### Scenario: Scorciatoia sull'ultima stagione

- **WHEN** l'utente preme "🔄 È uscito un nuovo episodio di S01" e Plex contiene la stagione 1 fino a `S01E05`
- **THEN** il bot inoltra direttamente la richiesta per `S01`, senza mostrare la scheda della stagione e senza chiedere il numero di stagione

#### Scenario: Scorciatoia sulla nuova stagione

- **WHEN** l'utente tocca "S02 🆕" e Plex non contiene episodi della stagione 2
- **THEN** il bot mostra nello stesso messaggio la scheda della stagione che indica che `S02` non è ancora su Plex, con "✅ Richiedi S02"

#### Scenario: Stagione o episodi mancanti dalla scheda

- **WHEN** l'utente tocca "S03 ⚠️" nella griglia
- **THEN** il bot mostra nello stesso messaggio la scheda della stagione con l'elenco degli episodi mancanti

#### Scenario: Film già presente

- **WHEN** l'utente conferma un film già presente su Plex
- **THEN** l'esito include soltanto il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Serie con molte stagioni

- **WHEN** l'ultima stagione regolare presente è `S35`
- **THEN** la griglia mostra i pulsanti da `S25` a `S36 🆕` e le stagioni precedenti restano raggiungibili con "✏️ Altra stagione"

#### Scenario: Solo una stagione su serie assente

- **WHEN** l'utente preme "📺 Solo una stagione"
- **THEN** il bot modifica lo stesso messaggio mostrando i pulsanti da `S01` a `S08`, "✏️ Altra stagione" e "⬅️ Indietro"

#### Scenario: Navigazione nello stesso messaggio

- **WHEN** l'utente tocca "S03 ⚠️" e poi "⬅️ Indietro"
- **THEN** il bot modifica due volte lo stesso messaggio, mostrando prima la scheda della stagione e poi di nuovo la scheda Plex della serie, senza inviare nuovi messaggi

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
- **THEN** il bot inoltra la richiesta per `S03` ignorando il riferimento `4321` e non modifica alcun messaggio del canale di log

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

Quando l'utente conferma una richiesta stagionale, il bot SHALL ripetere il controllo Plex ignorando gli esiti recenti in cache, così da rileggere gli episodi della serie. La conferma può arrivare dalla scheda della stagione, dalla scorciatoia o da un pulsante legacy. Il controllo SHALL NOT richiedere il ricaricamento completo dell'inventario delle librerie. Il bot SHALL consentire la creazione o l'accodamento indipendentemente dal fatto che la stagione sia assente o già presente.

Il messaggio amministrativo SHALL riportare la copertura rilevata dal controllo finale, quando disponibile, e una riga `Tipo:` calcolata dallo stesso controllo, non dal pulsante premuto:

- `Tipo: 🆕 stagione non presente` quando Plex non contiene episodi della stagione;
- `Tipo: ⚠️ episodi mancanti: E04, E06` quando la stagione ha episodi mancanti;
- `Tipo: 🔄 nuovi episodi dopo E07` quando la stagione non ha episodi mancanti;
- `Tipo: ❔ copertura non verificabile` quando il controllo restituisce `unknown` o la numerazione non è disponibile.

Quando un utente si accoda, il bot SHALL aggiornare il messaggio amministrativo con copertura e tipo del controllo finale.

#### Scenario: Stagione ancora assente alla conferma

- **WHEN** il controllo finale non trova episodi della stagione selezionata
- **THEN** il bot crea o accoda la richiesta stagionale e il log contiene `Tipo: 🆕 stagione non presente`

#### Scenario: Stagione già presente alla conferma

- **WHEN** il controllo finale trova `S01E01`–`S01E07` senza buchi
- **THEN** il bot crea o accoda comunque la richiesta e il log contiene la copertura `S01E07` e `Tipo: 🔄 nuovi episodi dopo E07`

#### Scenario: Episodi mancanti alla conferma

- **WHEN** il controllo finale trova `S03` fino a `E09` senza `E04`
- **THEN** il log contiene `Tipo: ⚠️ episodi mancanti: E04`

#### Scenario: Nuovo episodio aggiunto tra selezione e conferma

- **WHEN** la scheda indicava `S03E08`, l'esito è ancora nella cache degli esiti recenti e nel frattempo Plex ha aggiunto `S03E09`
- **THEN** il controllo finale ignora l'esito in cache, la richiesta non viene bloccata e il messaggio amministrativo usa la copertura aggiornata `S03E09`

#### Scenario: Inventario non ricaricato

- **WHEN** l'utente conferma una richiesta stagionale e l'inventario delle librerie è ancora valido
- **THEN** il controllo finale usa l'inventario in cache e rilegge soltanto gli episodi della serie

### Requirement: Persistenza separata della stagione

Il sistema SHALL salvare la stagione normalizzata nella colonna nullable `season` del Google Sheet e SHALL lasciare invariato il link IMDb nella colonna `id`. Una cella `season` vuota SHALL continuare a rappresentare una richiesta dell'intero contenuto.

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

La pressione della scorciatoia SHALL inoltrare direttamente la richiesta per `Sxx`, con lo stesso percorso di conferma della scheda della stagione e senza passaggi intermedi. Il bot SHALL rimuovere la tastiera dalla scheda e SHALL inviare come nuovi messaggi lo stato di inoltro e l'esito.

#### Scenario: Richiesta dell'ultimo episodio di Lanterns

- **WHEN** Plex contiene `S01E01`–`S01E07` e l'utente preme "🔄 È uscito un nuovo episodio di S01"
- **THEN** il bot crea o accoda la richiesta `(id, season = 1)`, conferma all'utente l'inoltro per `S01` e il log contiene `Tipo: 🔄 nuovi episodi dopo E07`

#### Scenario: Buco nell'ultima stagione

- **WHEN** l'ultima stagione regolare è `S02` e Plex non contiene `S02E03` ma contiene `S02E04`
- **THEN** la scorciatoia è "⚠️ Mancano episodi di S02"

#### Scenario: Utente già in lista

- **WHEN** l'utente preme la scorciatoia due volte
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
