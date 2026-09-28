## Context

`summarizeEpisodes` produce già, per ogni libreria:

- `latestEpisode { season, episode, addedAt }`: l'episodio regolare numericamente più avanzato;
- `seasonProgress[].latestEpisode { episode, addedAt }`: l'ultimo episodio numerato di ogni stagione.

La scheda della serie (`series-card-view.ts`) e le funzioni di `series-overview.ts` usano solo i numeri degli episodi. `formatAddedAt` in `plex-format.ts` produce `Aggiunto il <data> (<relativo>)` con `Intl.RelativeTimeFormat` in giorni (sotto i 60) o in mesi. Lo usano il messaggio dei film presenti, il vecchio riepilogo testuale delle serie (`formatAvailability`) e il log delle richieste già soddisfatte.

Le schede vengono ridisegnate a ogni callback, quindi l'età relativa si calcola sempre al momento del rendering.

## Goals / Non-Goals

**Goals:**

- Mostrare quando è arrivato l'ultimo episodio, nella scheda della serie, nella scheda della stagione e nel messaggio all'admin.
- Un unico formatter dell'età, più preciso nel breve periodo e più leggibile nel lungo, condiviso con i film.
- Nessuna chiamata Plex aggiuntiva.

**Non-Goals:**

- Stimare se è uscito davvero un nuovo episodio (non c'è una fonte del calendario di uscita).
- Mostrare la data di ogni stagione nella scheda della serie.
- Cambiare l'età relativa di `/richieste`, che ha un suo formato e un suo requisito.
- Mostrare la data dell'ultima modifica in libreria (un episodio vecchio recuperato di recente).

## Decisions

### 1. "Ultimo episodio" è la frontiera numerica, non l'aggiunta più recente

L'episodio mostrato è quello con `(stagione, episodio)` più alto, come nel requisito esistente "Avanzamento di una serie presente". Serve a rispondere a "serve chiedere nuovi episodi?". Scartata l'alternativa, cioè il `max(addedAt)`: se oggi si recupera `S01E03` di una serie ferma da mesi, direbbe "oggi" e farebbe credere che la serie sia aggiornata.

### 2. Unione delle librerie

- **Scheda della serie:** frontiera = massimo `(season, episode)` tra i `latestEpisode` di tutte le voci serie.
- **Scheda della stagione e admin:** l'episodio è `state.latest`, già calcolato unendo le librerie da `seasonState`.

In entrambi i casi, se lo stesso episodio è in più librerie, la data è il **minimo** `addedAt` valido tra quelle voci: indica quando l'episodio è diventato disponibile per la prima volta. Se nessuna voce ha un `addedAt` valido per quell'episodio, niente data. Il calcolo sta in `series-overview.ts`, in due funzioni pure:

- `latestUpload(result)` restituisce `{ season, episode, addedAt } | undefined`;
- `seasonLatestUpload(result, season)` restituisce `{ episode, addedAt } | undefined`.

### 3. Formato dell'età: al massimo due unità, per difetto

Sia `elapsed = now − date`:

| Condizione                                              | Testo                                                                    |
| ------------------------------------------------------- | ------------------------------------------------------------------------ |
| `elapsed < 1 min` (anche negativo, per orologi sfasati) | `pochi istanti fa`                                                       |
| `< 60 min`                                              | `N minuto/minuti fa`                                                     |
| `< 24 h`                                                | `N ora/ore fa`                                                           |
| `< 7 giorni`                                            | `N giorno/giorni fa`, oppure `N giorno/giorni e M ora/ore fa` se `M > 0` |
| `< 60 giorni`                                           | `N giorni fa`                                                            |
| mesi `= floor(giorni / 30.44) < 12`                     | `N mese/mesi fa`                                                         |
| altrimenti                                              | `N anno/anni fa`, con `N = floor(mesi / 12)`                             |

Tutte le unità sono troncate. Le parole sono scritte per intero e al singolare quando il numero è 1. Si abbandona `Intl.RelativeTimeFormat`, che non compone due unità e con `numeric: 'always'` produce "tra 0 giorni" o "0 giorni fa".

**Data assoluta:** `il 12 settembre 2026` nel fuso `Europe/Rome`. Se `elapsed < 7 giorni` si aggiunge ` alle HH:MM`, così la data resta coerente con un'età espressa in ore.

**API:**

- `formatElapsed(date, now)` restituisce l'età (`… fa`);
- `formatUploadDate(date, now)` restituisce `il <data>[ alle HH:MM] (<età>)`;
- `formatAddedAt` diventa `Aggiunto ${formatUploadDate(...)}` e mantiene la firma e il comportamento con `undefined`.

`now` è iniettabile per i test.

### 4. Testi

- **Scheda serie**, dopo le righe delle stagioni e l'eventuale `…e altre N stagioni`, separata da una riga vuota:
  `🕒 Ultimo episodio caricato: S02E07, il 12 settembre 2026 (17 giorni fa)`
- **Scheda stagione**, stato `present`: dopo la riga di copertura, prima della domanda "È uscito un nuovo episodio?":
  `E07 caricato il 12 settembre 2026 (17 giorni fa).`
- **Admin**: `Tipo: 🔄 nuovi episodi dopo E07 (caricato 1 giorno e 6 ore fa)`. Solo l'età: il messaggio ha già la data Telegram e deve restare compatto. Il tipo "⚠️ episodi mancanti" non cambia.

Se `addedAt` manca, ogni testo torna esattamente a quello di oggi.

## Risks / Trade-offs

- [L'età nel messaggio admin invecchia: letta giorni dopo, "1 giorno fa" è falsa] → vale al momento della richiesta, e il messaggio Telegram ha il suo timestamp. Viene ricalcolata quando un utente si accoda e il messaggio viene aggiornato.
- [Cambia il testo visibile dei film] → è un miglioramento voluto; i test dei film vanno aggiornati.
- [`addedAt` di Plex riflette l'importazione, non la messa in onda] → il testo dice "caricato", non "uscito".
- [Le schede sono in cache (`resultTtlMs`)] → l'età si calcola al rendering, quindi resta corretta anche con esiti in cache; solo la frontiera può essere vecchia di qualche minuto, come oggi.
- [30.44 giorni per mese è un'approssimazione] → sopra i 60 giorni lo scarto di un giorno non cambia la lettura.

## Migration Plan

Solo testo, nessun dato persistito né callback modificati. Rollback = revert della PR.
