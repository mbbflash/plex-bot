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

Le stagioni presenti senza episodi mancanti e quelle prive di numerazione, diverse dall'ultima, SHALL NOT avere un pulsante. Ogni pulsante d'azione SHALL inoltrare direttamente la richiesta per la propria stagione, con lo stesso percorso di conferma della scorciatoia e senza mostrare la scheda della stagione.

Se Plex contiene soltanto speciali, il testo indica che sono presenti soltanto speciali e la tastiera contiene "🆕 Richiedi la S01", "✏️ Altra stagione" e "🔎 Fai una nuova richiesta". Il bot SHALL considerare soltanto le 12 stagioni più recenti fino a `S(L+1)`, sia per le righe del testo sia per le azioni. Le stagioni più vecchie SHALL essere riassunte nel testo con "…e altre N stagioni" e restano raggiungibili con "✏️ Altra stagione".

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
- **THEN** il bot inoltra la richiesta per `S03` ignorando il riferimento `4321` e non modifica alcun messaggio del canale di log

#### Scenario: Pulsante della griglia precedente al rilascio

- **WHEN** l'utente preme un pulsante `ss:tt1234567:1` rimasto su una scheda generata prima del rilascio
- **THEN** il bot mostra nello stesso messaggio la scheda della stagione `S01`

#### Scenario: Lunghezza massima dei callback

- **WHEN** l'IMDb ID ha 10 cifre e la stagione 4 cifre
- **THEN** ogni `callback_data` generato resta entro 64 byte
