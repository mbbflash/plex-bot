## Why

Quando una serie è già su Plex, la scheda mostra quali episodi ci sono (`S01 · E01–E07`) ma non **quando** è arrivato l'ultimo. Per i film l'informazione c'è già ("Aggiunto il … (… fa)"). Eppure per una serie è la più utile per decidere: se l'ultimo episodio è arrivato ieri, probabilmente non c'è ancora niente di nuovo da chiedere; se è fermo da mesi, la richiesta ha senso. Il dato `addedAt` degli episodi viene già letto da Plex, ma il flusso a schede non lo mostra.

Il formato relativo attuale, poi, è grossolano: conta solo giorni e mesi, per cui scrive "0 giorni fa" per un episodio di un'ora fa e "104 mesi fa" per un film di otto anni fa.

## What Changes

- La scheda Plex di una serie presente mostra, sotto le righe delle stagioni, `🕒 Ultimo episodio caricato: SxxEyy, il <data> (<età>)`. L'episodio è quello numericamente più avanzato tra tutte le librerie; se è presente in più librerie vale la data più vecchia.
- La scheda della stagione, quando la stagione ha episodi numerati, indica anche quando è stato caricato il suo ultimo episodio: `Eyy caricato il <data> (<età>).`
- Nel messaggio amministrativo, il tipo `🔄 nuovi episodi dopo Eyy` riporta anche l'età dell'ultimo episodio: `(caricato <età>)`.
- L'età relativa diventa più precisa, con al massimo due unità: minuti, ore, "giorni e ore" nella prima settimana, poi giorni, mesi e anni, sempre arrotondati per difetto e scritti per esteso ("pochi istanti fa", "1 giorno e 6 ore fa", "8 anni fa").
- Sotto i 7 giorni la data assoluta include l'orario (`il 28 settembre 2026 alle 21:40`).
- Il nuovo formato vale anche per i film già presenti (da "104 mesi fa" a "8 anni fa"). Il cambiamento è visibile all'utente ma non rompe nulla.
- Se `addedAt` manca, o la serie contiene soltanto speciali, non viene mostrata nessuna riga.

## Capabilities

### New Capabilities

_Nessuna._

### Modified Capabilities

- `plex-availability`: la data di aggiunta di un film usa il nuovo formato dell'età, con orario sotto i 7 giorni; viene introdotto il formato condiviso dell'età di caricamento.
- `season-requests`: la scheda della serie presente mostra l'ultimo episodio caricato, la scheda della stagione mostra quando è arrivato il suo ultimo episodio e il tipo `🔄 nuovi episodi` del messaggio amministrativo ne riporta l'età.

## Impact

- `src/domain/plex-format.ts`: nuovo formatter di data ed età, usato da `formatAddedAt`.
- `src/domain/series-overview.ts`: calcolo dell'ultimo episodio caricato (serie e stagione) unendo le librerie; suffisso in `seasonRequestKind`.
- `src/bot/series-card-view.ts`: riga `🕒` nella scheda serie e data nella scheda stagione.
- Test: `plex-format`, `series-overview`, `series-card-present` e i test del messaggio amministrativo.
- Nessuna chiamata Plex in più, nessuna modifica all'infrastruttura, al formato dei dati persistiti o alle callback.
