## Why

Chi gestisce il bot non ha modo di sapere quali serie presenti su Plex hanno episodi o stagioni più recenti. `/uscite` guarda solo i giorni successivi e le richieste coprono solo ciò che qualcuno ha chiesto.

## What Changes

- `/aperte` ha un pulsante "Cerca episodi nuovi". Un messaggio nel canale mostra l'avanzamento e poi il risultato.
- Il controllo riguarda tutte le serie su Plex ancora in corso, più quelle concluse o cancellate negli ultimi 12 mesi.
- Si segnala solo ciò che è uscito dopo l'ultimo episodio presente. Speciali ed episodi mancanti in mezzo restano fuori.
- Se la numerazione di Plex non corrisponde a quella di TMDB, la serie va in un gruppo a parte e non si dice che manca qualcosa.
- Non cambia: nessun comando nuovo, nessun controllo automatico, nessuna richiesta creata e nessun contenuto scaricato.

## Capabilities

### New Capabilities

- `new-episodes-check`: controllo a richiesta degli episodi usciti dopo l'ultimo presente su Plex.

### Modified Capabilities

Nessuna. Il pulsante si aggiunge all'elenco di `/aperte` senza cambiarne le regole.

## Impact

- Un lavoro in più nella sveglia condivisa e una tabella `bot_new_episodes`, fuori dal report e dal backup.
- Serve TMDB; i suggerimenti di IMDb non dicono quali episodi sono usciti. Una lettura per serie, a piccoli gruppi.
