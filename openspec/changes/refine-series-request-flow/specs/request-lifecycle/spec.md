## MODIFIED Requirements

### Requirement: Conferma mediante anteprima IMDb italiana

Dopo la risoluzione del singolo risultato, il bot SHALL mostrare la domanda di conferma e il solo link IMDb italiano assoluto, mantenendo abilitata l'anteprima Telegram del link. La scheda SHALL essere mostrata indipendentemente dalla disponibilità Plex, che in questa fase non viene verificata. Il testo SHALL NOT duplicare titolo, anno, genere o copertina già presentati dall'anteprima.

Il pulsante di richiesta SHALL essere "✅ Richiedi" per un film e "✅ Richiedi la serie" per una serie, così da distinguere la richiesta dell'intera serie da "📺 Stagione o episodi mancanti".

#### Scenario: Risultato confermabile

- **WHEN** la ricerca risolve l'IMDb ID `tt33764258`
- **THEN** il bot mostra la domanda di conferma, `https://www.imdb.com/it/title/tt33764258/`, l'anteprima Telegram e i pulsanti per richiedere o cercare di nuovo, senza controllare Plex

#### Scenario: Scheda di una serie

- **WHEN** la ricerca di una serie risolve un IMDb ID
- **THEN** la scheda mostra "✅ Richiedi la serie", "📺 Stagione o episodi mancanti" e "❌ Non cerco questo"

#### Scenario: Scheda di un film

- **WHEN** la ricerca di un film risolve un IMDb ID
- **THEN** la scheda mostra "✅ Richiedi" e "❌ Non cerco questo"

#### Scenario: Anteprima non disponibile

- **WHEN** Telegram non riesce a generare l'anteprima del link
- **THEN** il link italiano resta visibile e utilizzabile senza richiedere al bot di duplicarne i metadati

### Requirement: Ritiro del log già soddisfatto

Quando l'utente conferma una richiesta stagionale che porta il riferimento a un log "già soddisfatta", il bot SHALL ritirare quel log. Il ritiro avviene dopo aver comunicato l'esito stagionale, qualunque esso sia: creazione, accodamento come nuovo utente o utente già in lista. Ritirare il log significa cancellare la riga corrispondente dal Google Sheet e il relativo messaggio dal canale di log.

Il bot SHALL cancellare la riga soltanto se soddisfa tutte queste condizioni:

- `status = 'completata'` e `season` vuota;
- `chat_id` uguale al canale di log e `msg_id` uguale al riferimento;
- stesso IMDb ID della richiesta stagionale;
- l'utente che conferma è tra i richiedenti.

Il bot SHALL agire sul messaggio del canale soltanto dopo aver cancellato una riga valida. Se Telegram non consente di cancellare il messaggio, il bot SHALL modificarlo mantenendo il creatore e il link IMDb e indicando che la richiesta è stata ritirata e convertita nella richiesta stagionale.

Il ritiro SHALL essere best-effort e SHALL NOT modificare l'esito già comunicato all'utente. La sola pressione di un pulsante stagionale, senza conferma, SHALL NOT ritirare il log.

#### Scenario: Episodio mancante segnalato

- **WHEN** l'utente riceve "già disponibile" per una serie fino a `S01E05`, preme "🔄 Nuovi episodi S01" e poi "✅ Richiedi S01 / episodi mancanti"
- **THEN** il bot crea o accoda la richiesta per `S01`, cancella la riga `completata` dallo Sheet e cancella il messaggio "già soddisfatta" dal canale di log

#### Scenario: Stagione scelta confermata

- **WHEN** l'utente preme "📺 Altra stagione o episodi" o "🆕 Nuova stagione S02" e conferma `S02`
- **THEN** il log "già soddisfatta" viene ritirato come per "🔄 Nuovi episodi"

#### Scenario: Flusso abbandonato

- **WHEN** l'utente preme "🔄 Nuovi episodi S01" ma non conferma la richiesta stagionale
- **THEN** la riga `completata` e il messaggio "già soddisfatta" restano invariati

#### Scenario: Riferimento non corrispondente

- **WHEN** una conferma stagionale porta un riferimento che non identifica una riga `completata` dello stesso utente e dello stesso IMDb ID
- **THEN** il bot non cancella alcuna riga e non modifica alcun messaggio del canale di log

#### Scenario: Seconda conferma dallo stesso esito

- **WHEN** l'utente conferma `S01` e poi `S02` partendo dallo stesso esito "già disponibile"
- **THEN** il primo ritiro cancella riga e messaggio; il secondo non trova corrispondenze e non produce effetti

#### Scenario: Messaggio non più cancellabile

- **WHEN** Telegram rifiuta la cancellazione del messaggio di log confermato da `@alice` per `S01`
- **THEN** il bot modifica il messaggio in `Creatore: @alice`, il link IMDb italiano e `Stato: ↪️ Ritirata (convertita in richiesta S01)`, e la riga resta cancellata dallo Sheet

#### Scenario: Errore durante il ritiro

- **WHEN** la cancellazione della riga sullo Sheet fallisce
- **THEN** l'utente ha già ricevuto l'esito della richiesta stagionale e il messaggio del canale resta invariato
