# season-requests Specification

## Purpose

Consentire agli utenti di richiedere una stagione specifica di una serie mantenendo distinta l'identità IMDb dalla stagione e mostrando la copertura Plex disponibile.

## Requirements

### Requirement: Selezione di una stagione per una serie

Dopo aver risolto una serie tramite IMDb, il bot SHALL offrire un'opzione per richiedere una stagione specifica, con l'etichetta "📺 Stagione o episodi mancanti" sulla scheda di conferma e "📺 Altra stagione o episodi" sull'esito "già disponibile". Le richieste restano per stagione: chi segnala episodi mancanti indica la stagione a cui appartengono. L'opzione SHALL essere disponibile in due punti:

- sulla scheda di conferma della serie;
- sull'esito "già disponibile", mostrato quando la conferma dell'intera serie trova la serie presente su Plex.

Sull'esito "già disponibile" il bot SHALL offrire, oltre a "🔎 Fai una nuova richiesta":

- il pulsante "📺 Altra stagione o episodi";
- quando Plex contiene almeno una stagione regolare, il pulsante "🔄 Nuovi episodi Sxx" e il pulsante "🆕 Nuova stagione Syy". `Sxx` è la stagione regolare numericamente più alta presente in qualsiasi libreria e `Syy` è la stagione immediatamente successiva.

"🔄 Nuovi episodi Sxx" e "🆕 Nuova stagione Syy" SHALL portare direttamente alla conferma stagionale per la rispettiva stagione, senza richiedere l'inserimento del numero.

Quando l'utente preme un pulsante stagionale su un messaggio che contiene "🔎 Fai una nuova richiesta", il bot SHALL sostituire la tastiera di quel messaggio con il solo pulsante "🔎 Fai una nuova richiesta". Sugli altri messaggi il bot SHALL rimuovere i pulsanti.

Il prompt iniziale e ogni prompt riproposto dopo un input invalido SHALL mostrare il link IMDb italiano assoluto del titolo e SHALL spiegare che, se mancano degli episodi, l'utente deve indicare la stagione a cui appartengono e che il bot segnalerà all'admin fin dove arriva Plex. Il sistema SHALL accettare una stagione espressa come intero non negativo, inclusa `0` per gli speciali, e SHALL normalizzarla prima della conferma. Il sistema SHALL ricavare l'IMDb ID dalla risposta al prompt senza dipendere dalla variante testuale dell'URL.

#### Scenario: Serie già presente

- **WHEN** l'utente conferma l'intera serie e Plex la trova con stagioni regolari fino a `S01`
- **THEN** il messaggio "già disponibile" include, in quest'ordine, i pulsanti "🔄 Nuovi episodi S01", "🆕 Nuova stagione S02", "📺 Altra stagione o episodi" e "🔎 Fai una nuova richiesta" e non inoltra una richiesta dell'intera serie

#### Scenario: Ultima stagione su più librerie

- **WHEN** la serie è presente in una libreria fino a `S02` e in un'altra fino a `S03`
- **THEN** le scorciatoie sono "🔄 Nuovi episodi S03" e "🆕 Nuova stagione S04"

#### Scenario: Serie presente con soli speciali

- **WHEN** la serie è presente su Plex ma contiene soltanto episodi con `parentIndex = 0`
- **THEN** l'esito non include né "🔄 Nuovi episodi" né "🆕 Nuova stagione" e include "📺 Altra stagione o episodi" e "🔎 Fai una nuova richiesta"

#### Scenario: Scorciatoia sull'ultima stagione

- **WHEN** l'utente preme "🔄 Nuovi episodi S01" e Plex contiene la stagione 1 fino a `S01E05`
- **THEN** il bot lascia sul messaggio d'origine il solo pulsante "🔎 Fai una nuova richiesta" e mostra la conferma stagionale con la copertura `S01E05`, "✅ Richiedi S01 / episodi mancanti" e "✏️ Cambia stagione", senza chiedere il numero di stagione

#### Scenario: Scorciatoia sulla nuova stagione

- **WHEN** l'utente preme "🆕 Nuova stagione S02" e Plex non contiene episodi della stagione 2
- **THEN** il bot mostra la conferma stagionale che indica che `S02` non è attualmente presente, con "✅ Richiedi S02 / episodi mancanti"

#### Scenario: Altra stagione

- **WHEN** l'utente preme "📺 Altra stagione o episodi" sull'esito "già disponibile"
- **THEN** il bot lascia sul messaggio il solo pulsante "🔎 Fai una nuova richiesta" e mostra il prompt stagionale con il link IMDb italiano del titolo

#### Scenario: Stagione o episodi mancanti dalla scheda

- **WHEN** l'utente preme "📺 Stagione o episodi mancanti" sulla scheda di conferma di una serie
- **THEN** il bot rimuove i pulsanti della scheda e mostra il prompt stagionale

#### Scenario: Film già presente

- **WHEN** l'utente conferma un film già presente su Plex
- **THEN** l'esito include soltanto il pulsante "🔎 Fai una nuova richiesta"

#### Scenario: Serie completamente assente

- **WHEN** Plex non trova la serie
- **THEN** il bot consente all'utente di scegliere tra la richiesta dell'intera serie e quella di una stagione specifica

#### Scenario: Prompt con indicazione per gli episodi mancanti

- **WHEN** il bot mostra il prompt stagionale
- **THEN** il prompt include "Se mancano degli episodi, indica la stagione a cui appartengono: segnalerò all'admin fin dove arriva Plex."

#### Scenario: Prompt di selezione localizzato

- **WHEN** l'utente avvia la selezione di una stagione per `tt1234567`
- **THEN** il prompt mostra `https://www.imdb.com/it/title/tt1234567/`

#### Scenario: Stagione speciale

- **WHEN** l'utente inserisce `0` o `S00` nel prompt della stagione
- **THEN** il bot normalizza il valore a `season = 0` e presenta la conferma per `S00`

#### Scenario: Numero di stagione non valido

- **WHEN** l'utente risponde con un valore negativo, decimale o che non identifica senza ambiguità una stagione
- **THEN** il bot non crea richieste e ripropone un prompt che mantiene il link IMDb italiano

#### Scenario: Risposta a un prompt precedente al rilascio

- **WHEN** l'utente risponde a un prompt stagionale legacy ancora presente nella chat e il prompt contiene un IMDb ID valido
- **THEN** il bot ricava lo stesso IMDb ID e continua il flusso senza richiedere una nuova ricerca

### Requirement: Copertura Plex della stagione selezionata

Prima della conferma il bot SHALL mostrare la copertura corrente della stagione selezionata quando può determinarla da Plex. Se esistono episodi numerati per quella stagione, il sistema SHALL indicare l'episodio con `index` numericamente più alto; la presenza di episodi SHALL NOT essere interpretata come prova che la stagione sia completa.

#### Scenario: Stagione presente con episodi

- **WHEN** Plex contiene episodi della stagione 3 fino all'indice 8
- **THEN** il bot informa l'utente che Plex arriva attualmente fino a `S03E08` e continua a mostrare il pulsante di conferma

#### Scenario: Serie presente ma stagione assente

- **WHEN** Plex contiene la serie ma nessun episodio con `parentIndex = 3`
- **THEN** il bot indica che `S03` non è attualmente presente e consente di confermare la richiesta

#### Scenario: Copertura non verificabile

- **WHEN** Plex restituisce disponibilità sconosciuta per timeout o errore
- **THEN** il bot non dichiara la stagione assente, informa in modo neutro che la copertura non è verificabile e consente di confermare

### Requirement: Conferma non bloccante di una richiesta stagionale

Quando l'utente conferma una richiesta stagionale, il bot SHALL ripetere il controllo Plex ignorando gli esiti recenti in cache, così da rileggere gli episodi della serie. Il controllo SHALL NOT richiedere il ricaricamento completo dell'inventario delle librerie. Il bot SHALL consentire la creazione o l'accodamento indipendentemente dal fatto che la stagione sia assente o già presente. Il riepilogo amministrativo SHALL riportare la copertura rilevata dal controllo finale quando disponibile.

#### Scenario: Stagione ancora assente alla conferma

- **WHEN** il controllo finale non trova episodi della stagione selezionata
- **THEN** il bot crea o accoda la richiesta stagionale e il log indica che la stagione non risulta presente

#### Scenario: Stagione già presente alla conferma

- **WHEN** il controllo finale trova la stagione selezionata fino a `S03E08`
- **THEN** il bot crea o accoda comunque la richiesta e il log indica la copertura corrente `S03E08`

#### Scenario: Nuovo episodio aggiunto tra selezione e conferma

- **WHEN** il controllo mostrato nella conferma indicava `S03E08`, l'esito è ancora nella cache degli esiti recenti e nel frattempo Plex ha aggiunto `S03E09`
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

### Requirement: Riferimento al log già soddisfatto nel flusso stagionale

Quando l'esito "già disponibile" di una serie è stato registrato nel canale di log, il bot SHALL associare l'id del messaggio di log ai pulsanti "🔄 Nuovi episodi", "🆕 Nuova stagione" e "📺 Altra stagione o episodi".

Il bot SHALL propagare quel riferimento lungo tutto il flusso stagionale:

- nel testo del prompt stagionale;
- nella conferma "✅ Richiedi Sxx / episodi mancanti";
- in "✏️ Cambia stagione";
- nel prompt riproposto dopo un input invalido.

Ogni `callback_data` SHALL restare entro i 64 byte ammessi da Telegram. Pulsanti e prompt privi di riferimento SHALL continuare a funzionare; in quel caso il bot non ritira alcun log.

#### Scenario: Riferimento propagato tramite Altra stagione

- **WHEN** l'utente preme "📺 Altra stagione o episodi" su un esito il cui log ha id `4321`, risponde `2` al prompt, poi preme "✏️ Cambia stagione" e risponde `3`
- **THEN** la conferma finale per `S03` porta ancora il riferimento `4321`

#### Scenario: Riferimento sulla nuova stagione

- **WHEN** l'esito il cui log ha id `4321` mostra "🆕 Nuova stagione S02"
- **THEN** il pulsante porta il riferimento `4321` e la conferma `S02` che ne deriva lo mantiene

#### Scenario: Log non registrato

- **WHEN** la pubblicazione nel canale di log dell'esito "già disponibile" fallisce
- **THEN** l'esito mostra comunque i pulsanti stagionali, privi di riferimento

#### Scenario: Pulsante legacy senza riferimento

- **WHEN** l'utente preme un pulsante `season:start:tt1234567` o `series-season:tt1234567:3` generato prima del rilascio
- **THEN** il flusso stagionale funziona come prima e nessun log viene ritirato

#### Scenario: Lunghezza massima dei callback

- **WHEN** l'IMDb ID ha 10 cifre, la stagione 4 cifre e l'id del messaggio di log 11 cifre
- **THEN** ogni `callback_data` generato resta entro 64 byte
