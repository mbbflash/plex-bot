## Why

"Cerca episodi nuovi" guarda solo le serie già su Plex. Un seguito o uno spin-off è un titolo a parte, quindi chi gestisce il bot non sa che manca.

## What Changes

- `/aperte` ha un pulsante "Seguiti e spin-off". Un messaggio nel canale mostra le saghe di cui su Plex c'è almeno un titolo e ne mancano altri già usciti, film e serie insieme.
- Una saga alla volta, con quanti titoli ci sono e quanti mancano. "Non mi interessa" nasconde un titolo o la saga intera, anche dai controlli successivi, e si può annullare.
- Non cambia: nessun comando nuovo, nessun controllo automatico, nessuna richiesta creata e nessun contenuto scaricato.

## Capabilities

### New Capabilities

- `missing-sagas`: controllo a richiesta dei titoli collegati a quelli su Plex e assenti.

### Modified Capabilities

Nessuna. Il pulsante si aggiunge all'elenco di `/aperte` senza cambiarne le regole.

## Impact

- Un servizio esterno in più, Wikidata, senza chiave; riceve i codici IMDb della libreria.
- Un lavoro in più nella sveglia condivisa e una tabella `bot_sagas`, fuori dal report e dal backup.
