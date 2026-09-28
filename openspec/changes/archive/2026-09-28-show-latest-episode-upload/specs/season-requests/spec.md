## ADDED Requirements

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

Quando il controllo finale di una richiesta stagionale produce `Tipo: 🔄 nuovi episodi dopo Eyy`, il sistema SHALL aggiungere ` (caricato <età>)`. L'età segue "Formato della data e dell'età di caricamento" ed è calcolata al momento del controllo sull'episodio `Eyy`; se è in più librerie vale il valore `addedAt` valido più vecchio. Se nessun `addedAt` valido è disponibile, la riga `Tipo:` SHALL restare invariata. Gli altri tipi SHALL restare invariati.

#### Scenario: Nuovi episodi con data

- **WHEN** il controllo finale trova `S01E01`–`S01E07` senza buchi e `S01E07` è stato caricato 1 giorno e 6 ore prima
- **THEN** il log contiene `Tipo: 🔄 nuovi episodi dopo E07 (caricato 1 giorno e 6 ore fa)`

#### Scenario: Nuovi episodi senza data

- **WHEN** il controllo finale trova `S01E01`–`S01E07` senza buchi ma senza `addedAt` valido per `S01E07`
- **THEN** il log contiene `Tipo: 🔄 nuovi episodi dopo E07`

#### Scenario: Episodi mancanti

- **WHEN** il controllo finale trova `S03` fino a `E09` senza `E04`
- **THEN** il log contiene `Tipo: ⚠️ episodi mancanti: E04` senza età
