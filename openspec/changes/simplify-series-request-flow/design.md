## Context

Il flusso delle serie è cresciuto per strati: prima le richieste stagionali (`add-season-requests`), poi l'esito "già disponibile" con log e ritiro (`defer-plex-check-and-log-satisfied`, `restore-season-request-on-present-series`), infine le scorciatoie ("Nuovi episodi", "Nuova stagione") di `refine-series-request-flow`. Il risultato funziona, ma all'utente chiede di classificare la richiesta prima di mostrargli cosa c'è su Plex.

Vincoli che restano validi:

- **Bot senza stato.** Tutto ciò che serve per proseguire deve stare nel `callback_data` (massimo 64 byte) o nel testo del messaggio a cui l'utente risponde.
- **Nessuna fonte esterna sul numero di episodi o stagioni.** TMDB è stato rimosso, quindi il bot conosce solo ciò che è su Plex.
- **Controllo Plex dopo l'identificazione.** L'utente deve prima vedere il risultato IMDb e poterlo correggere: il controllo non può avvenire alla ricerca.
- **Chiave `(id, season)` sullo Sheet.** Le righe chiuse sono ignorate da `findOpenRow`.

## Goals / Non-Goals

**Goals:**

- L'utente non sceglie mai una categoria astratta: vede cosa c'è su Plex e tocca ciò che vuole.
- Il caso più frequente ("è uscito un nuovo episodio") richiede un solo tap dopo l'identificazione.
- Niente testo libero nei percorsi principali.
- L'admin riceve richieste precise: tipo di richiesta ed episodi mancanti calcolati.
- Meno meccanismi nel codice: niente log "già soddisfatta" per le serie, niente ritiro, niente `logMsgId`.

**Non-Goals:**

- Richieste per singolo episodio e nuove colonne sullo Sheet.
- Cambiamenti al flusso dei film.
- Stima della completezza di una stagione.

## Decisions

### D1. Identificazione separata dalla scelta

La scheda della serie chiede solo "È questa la serie?". La scelta avviene nella scheda Plex, dopo il controllo.

- _Alternativa scartata:_ controllare Plex già alla ricerca. Reintroduce il problema risolto da `defer-plex-check-and-log-satisfied`: l'utente non potrebbe verificare il match prima di vedere un esito.
- _Costo:_ un tap in più per chiedere una serie intera assente. È accettato in cambio dell'eliminazione dell'esito "non inoltrata".

### D2. Callback della nuova navigazione

Formati compatti, tutti sotto i 64 byte anche con IMDb ID di 10 cifre e stagioni di 4 cifre:

| Callback              | Azione                                                           |
| --------------------- | ---------------------------------------------------------------- |
| `sc:tt…`              | scheda Plex della serie come nuovo messaggio ("👍 Sì, è questa") |
| `sc:tt…:back`         | scheda Plex della serie nello stesso messaggio ("⬅️ Indietro")   |
| `sc:tt…:pick`         | griglia neutra S01–S08 per serie assente o non verificabile      |
| `ss:tt…:N`            | scheda della stagione N                                          |
| `series:tt…`          | richiesta dell'intera serie (esistente)                          |
| `series-season:tt…:N` | conferma stagionale e scorciatoia (esistente)                    |
| `season:start:tt…`    | prompt a testo libero ("✏️ Altra stagione", esistente)           |
| `retry series`        | nuova ricerca (esistente)                                        |

La scorciatoia e il pulsante di conferma della scheda della stagione usano lo stesso `series-season:`: c'è un solo percorso di submit. I formati legacy `season:update:tt…:N[:ref]` vengono instradati alla scheda della stagione. `season:start:…:ref` e `series-season:…:ref` accettano il riferimento e lo ignorano.

### D3. Navigazione modificando lo stesso messaggio

`sc:…:back`, `sc:…:pick` e `ss:` usano `editMessageText` sul messaggio della scheda. "Sì, è questa" invece invia la scheda come nuovo messaggio e rimuove la tastiera della scheda IMDb, che resta così nello storico. Se la modifica fallisce, per esempio su un messaggio troppo vecchio, il bot invia un nuovo messaggio.

Il submit segue il comportamento attuale: toglie la tastiera e invia come nuovi messaggi lo stato di inoltro e l'esito.

- _Alternativa scartata:_ un nuovo messaggio a ogni passo. Riempie la chat di schede ancora cliccabili e confonde su quale sia quella attuale.

### D4. Modello di dominio della stagione

Nuovo modulo puro (per esempio `src/domain/series-overview.ts`) che, da un `AvailabilityResult`, produce:

- `SeasonState`, una per stagione: `present` (con `episodes`, `missing`, `latest`), `unnumbered`, `absent` oppure `next`;
- la griglia, con l'eventuale limite di 12 pulsanti;
- la scorciatoia: stagione e variante `missing` oppure `new`;
- il `Tipo:` per il log.

Gli indici vengono uniti tra le librerie prima del calcolo, perché all'utente interessa sapere se un episodio c'è da qualche parte. Il blocco "Copertura Plex" del log resta invece per libreria, com'è oggi.

Il modulo è puro e testabile senza Telegram. I template si limitano a tradurre gli stati in testo.

### D5. Indici degli episodi in `PlexSeasonProgress`

`summarizeEpisodes` aggiunge `episodes: number[]` (indici ordinati e senza duplicati) a ogni `PlexSeasonProgress`. `episodeCount` resta, ma per gli episodi numerati coincide con `episodes.length`. È una lettura in più su dati già scaricati, senza nuove chiamate a Plex.

Attenzione alla cache degli esiti recenti: se memorizza oggetti già riassunti, il nuovo campo compare automaticamente dal primo esito calcolato dopo il deploy. La cache è per processo, quindi non c'è persistenza da migrare.

### D6. Tipo nel log calcolato dal controllo finale

La riga `Tipo:` nasce dal controllo con `skipRecent` fatto al submit, non dal pulsante premuto. In questo modo è corretta anche quando Plex cambia tra scheda e conferma, e anche per i pulsanti legacy.

### D7. Rimozione del log "già soddisfatta" per le serie

- `logSatisfiedRequest` resta, usata solo dal ramo film.
- `retractSatisfiedLog`, `deleteSatisfiedRequest` dello store, `retractedLogStatus`, il riferimento `Rif. #` in `seasonPrompt` e `presentSeriesKeyboard` vengono rimossi.
- Il parser del prompt continua a tollerare una riga `Rif. #…` nei prompt legacy, senza usarla.

- _Alternativa considerata:_ un log leggero "👀 consultata, già su Plex" all'apertura della scheda. Scartata per ora: genererebbe rumore a ogni consultazione. Se l'admin ne sente la mancanza si può aggiungere in una change separata.

### D8. Testi

Testi della scheda della serie:

- **presente:** "📺 Questa serie è già su Plex: arriva fino a S01E07.\n\n<link>\n\nCosa ti serve?" Il titolo non viene ripetuto: basta il link IMDb con l'anteprima.
- **assente:** "📭 Questa serie non è ancora su Plex.\n\n<link>"
- **sconosciuto:** "🟠 In questo momento non riesco a verificare cosa c'è su Plex, ma puoi comunque fare la richiesta.\n\n<link>"

Testi della scheda della stagione:

- **nuovi episodi:** "S01 su Plex: episodi da E01 a E07, nessuno mancante.\nÈ uscito un nuovo episodio?"
- **episodi mancanti:** "S03 su Plex arriva fino a E09, ma manca: E04." Con più episodi il testo diventa "mancano: E04, E06".
- **stagione assente:** "S04 non è ancora su Plex."

## Risks / Trade-offs

- **[Una stagione finisce con un episodio assente]** Non si distingue da "nuovo episodio uscito". → Per l'admin è la stessa azione. Il testo chiede "È uscito un nuovo episodio?" senza affermare che manchi.
- **[Numerazione Plex sbagliata]** Un episodio doppio, per esempio "E01-E02" in un solo file, può apparire come buco. → Il bot non blocca nulla: la segnalazione arriva all'admin, che valuta. Il testo dice "manca" senza drammatizzare.
- **[Tap in più sulla serie intera]** → Accettato (D1).
- **[Griglia lunga su serie molto lunghe]** → Limite di 12 pulsanti più "✏️ Altra stagione".
- **[Tap su schede vecchie]** Messaggi di giorni prima producono uno stato Plex diverso. → Ogni tap rilegge Plex, con la cache recente accettabile per la navigazione. Il submit ignora sempre la cache recente.
- **[Accodamenti misti]** Chi chiede "nuovi episodi" e chi chiede "episodi mancanti" della stessa stagione finiscono nella stessa riga `(id, season)`. → È il comportamento voluto: l'admin sistema la stagione e il `Tipo:` nel log si aggiorna all'ultimo controllo.

## Migration Plan

- Nessuna migrazione dello Sheet.
- Deploy tramite il normale rilascio da `develop` a `main`.
- Dopo il deploy, i messaggi già presenti nelle chat continuano a funzionare grazie ai parser legacy (D2).
- Rollback: revert su `develop` e nuovo rilascio. Le righe create restano valide, perché lo schema non cambia.

## Open Questions

- Serve un segnale all'admin quando qualcuno consulta una serie già presente senza chiedere nulla? Oggi decidiamo di no (D7).
- Per le serie assenti, la griglia neutra S01–S08 è il compromesso giusto, o è meglio chiedere subito il numero con il prompt?
