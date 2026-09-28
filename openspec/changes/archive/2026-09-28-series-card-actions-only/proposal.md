## Why

Verificando il rilascio di `simplify-series-request-flow` su Lanterns (su Plex fino a `S01E07`), la scheda della serie mostra sia "🔄 È uscito un nuovo episodio di S01" sia il pulsante "S01 · 7 ep". Il secondo apre una scheda che offre la stessa richiesta della scorciatoia, con un tap in più.

Sulle serie più lunghe è peggio: le stagioni vecchie senza buchi portano alla domanda "È uscito un nuovo episodio?", che per loro non ha senso. Le stagioni a posto sono informazioni, ma oggi occupano pulsanti.

## What Changes

- **Nel testo cosa c'è, nei pulsanti solo cosa si può fare.** Il testo della scheda di una serie presente elenca una riga per stagione, per esempio `S01 · E01–E07`, `S02 · non presente`, `S03 · fino a E09, manca E04`.
- **La griglia di stagioni sparisce dalla scheda di una serie presente.** Restano solo pulsanti d'azione, uno per riga:
  - la scorciatoia sull'ultima stagione (invariata);
  - "⚠️ Mancano episodi di Sxx" per ogni altra stagione con buchi;
  - "📥 Richiedi la Sxx" per ogni stagione intermedia assente;
  - "🆕 Richiedi la Syy" per la stagione successiva all'ultima presente;
  - "✏️ Altra stagione" e "🔎 Fai una nuova richiesta".
- **Ogni pulsante d'azione inoltra direttamente la richiesta**, come la scorciatoia. Il testo ha già mostrato cosa manca, quindi la scheda della stagione non è più un passaggio intermedio.
- **Le stagioni senza buchi non hanno pulsanti.** Il caso raro dell'ultimo episodio mancante in una stagione vecchia resta coperto da "✏️ Altra stagione".
- **Serie lunghe:** il testo elenca le stagioni della stessa finestra di 12 usata oggi e riassume le più vecchie con "…e altre N stagioni".
- **Invariati:**
  - la scheda della serie assente o non verificabile, con la griglia neutra S01–S08 e la scheda della stagione;
  - il prompt "✏️ Altra stagione";
  - la riga `Tipo:` nel log;
  - i callback legacy, `ss:` compreso.

Non-goal:

- modifiche al controllo Plex (timeout e cooldown sono trattati in una change separata);
- modifiche ai film.

## Capabilities

### New Capabilities

<!-- Nessuna. -->

### Modified Capabilities

- `season-requests`: contenuto della scheda Plex di una serie presente. Stagioni descritte nel testo, pulsanti solo per le azioni, richieste con un tap.

## Impact

- `src/bot/series-card-view.ts`: testo per stagione e tastiera d'azione della serie presente; rimozione delle etichette della griglia.
- `src/domain/series-overview.ts`: eventuale helper per la riga di una stagione e per l'elenco delle azioni.
- Test: `tests/series-card-flow.test.ts`, `tests/series-overview.test.ts`.
