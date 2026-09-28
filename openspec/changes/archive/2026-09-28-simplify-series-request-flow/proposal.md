## Why

Oggi l'utente deve classificare la richiesta di una serie ("serie intera" oppure "stagione o episodi mancanti") prima di sapere cosa c'è su Plex.

- Chi sceglie la serie intera e la trova già presente riceve "La tua richiesta non è stata inoltrata", che suona come un rifiuto.
- Poi deve scegliere tra quattro pulsanti quasi sinonimi.
- Spesso deve scrivere a mano il numero della stagione.

I quattro casi reali sono serie, stagione, episodio mancante e nuovo episodio uscito. Il bot può distinguerli da solo leggendo gli episodi su Plex: l'utente deve solo dire cosa vuole.

## What Changes

- **Scheda di conferma della serie**: diventa una domanda di identificazione, con "👍 Sì, è questa" e "❌ No, cerca ancora". Scompaiono "✅ Richiedi la serie" e "📺 Stagione o episodi mancanti". I film non cambiano.
- **Scheda Plex della serie**: dopo "Sì, è questa" il bot controlla Plex e mostra una scheda che dipende dallo stato della serie.
  - **Serie assente o non verificabile**: "✅ Richiedi tutta la serie" e "📺 Solo una stagione", che apre una griglia di stagioni S01–S08 più "✏️ Altra stagione".
  - **Serie presente**:
    - una scorciatoia sull'ultima stagione regolare. Se la stagione ha buchi è "⚠️ Mancano episodi di Sxx", altrimenti "🔄 È uscito un nuovo episodio di Sxx". Un tap inoltra direttamente la richiesta;
    - una griglia di stagioni con lo stato di ciascuna: episodi presenti, buchi, stagione intermedia assente, stagione successiva;
    - "✏️ Altra stagione";
    - "🔎 Fai una nuova richiesta".
- **Scheda della stagione**: toccando una stagione della griglia, il bot spiega cosa c'è su Plex e offre un solo pulsante di conferma, con un testo adatto al caso: stagione assente, episodi mancanti o nuovi episodi. C'è anche "⬅️ Indietro".
- **Navigazione**: scheda della serie, griglia e scheda della stagione si aggiornano modificando lo stesso messaggio, invece di accumulare messaggi in chat.
- **Episodi mancanti calcolati dal bot**: il bot calcola i buchi dagli indici degli episodi presenti su Plex, unendo le librerie. L'utente non deve mai indicare un numero di episodio.
- **Log amministrativo più preciso**: il messaggio di log di una richiesta stagionale indica il tipo di richiesta.
  - 🆕 stagione non presente;
  - ⚠️ episodi mancanti, con l'elenco;
  - 🔄 nuovi episodi dopo l'ultimo presente.
- **BREAKING (comportamento)**: per le serie sparisce l'esito "già disponibile / non inoltrata". Una serie presente porta sempre alla scheda Plex.
- **BREAKING (comportamento)**: sparisce il log "già soddisfatta" per le serie, e con esso il ritiro del log e il riferimento `logMsgId` nei callback e nel prompt stagionale. Il log "già soddisfatta" resta per i film.
- I pulsanti legacy (`series:`, `season:start:`, `season:update:`, `series-season:` con o senza riferimento) continuano a funzionare. L'eventuale riferimento al log viene ignorato.

Non-goal:

- richieste per singolo episodio (colonna `episode` sullo Sheet): la stagione resta l'unità della richiesta;
- sapere quanti episodi o stagioni esistono davvero: senza TMDB il bot conosce solo ciò che c'è su Plex;
- modifiche al flusso dei film.

## Capabilities

### New Capabilities

<!-- Nessuna: il nuovo flusso resta dentro season-requests. -->

### Modified Capabilities

- `season-requests`:
  - nuova scheda Plex della serie con scorciatoia e griglia;
  - scheda della stagione con buchi calcolati e conferma unica;
  - tipo della richiesta nel log amministrativo;
  - rimozione del riferimento al log "già soddisfatta".
- `request-lifecycle`:
  - scheda di conferma della serie ridotta all'identificazione;
  - controllo Plex della serie spostato su "Sì, è questa";
  - log "già soddisfatta" limitato ai film;
  - rimozione del ritiro del log;
  - esiti terminali aggiornati.
- `plex-availability`: l'avanzamento di una serie presente espone, per ogni stagione, gli indici degli episodi numerati.

## Impact

- `src/bot/handlers/message-handler.ts`: nuova scheda di conferma della serie.
- `src/bot/handlers/callback-query-handler.ts`: nuove callback per scheda della serie, scheda della stagione e indietro; submit della serie intera senza esito "non inoltrata"; rimozione del ritiro del log.
- Nuovo modulo bot per comporre scheda della serie e scheda della stagione (per esempio `src/bot/series-card.ts`), che sostituisce `season-confirmation.ts`.
- `src/domain/plex-format.ts` o un nuovo modulo di dominio: calcolo di buchi, stato delle stagioni e scorciatoia.
- `src/domain/plex-availability.ts` e `src/infrastructure/plex-availability.ts`: indici degli episodi in `PlexSeasonProgress`.
- `src/bot/templates.ts`: testi e tastiere; rimozione di `presentSeriesKeyboard`, del riferimento `Rif. #` e di `retractedLogStatus`.
- `src/bot/satisfied-log.ts`: resta solo la registrazione per i film; rimozione di `retractSatisfiedLog` e di `deleteSatisfiedRequest` dallo store.
- Test: `present-series-season`, `satisfied-log-retraction`, `series-flow-refinements`, `message-handler`, `callback-query-handler`, `plex-availability`, `plex-format`, `templates`.
