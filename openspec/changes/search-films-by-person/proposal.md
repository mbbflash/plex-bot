## Why

Chi gestisce il bot vuole sapere quali film di un attore o di un regista ci sono su Plex e quali mancano. Oggi deve confrontare a mano la filmografia con la libreria.

## What Changes

- Nel canale amministrativo `/cerca` seguito da un nome mostra i film di quella persona, divisi fra quelli su Plex e quelli che mancano. Se il nome è di più persone si sceglie con un numero.
- Gli elenchi lunghi hanno le pagine e un pulsante mostra solo i film che mancano. Ogni titolo apre la sua pagina di IMDb.
- Non cambia: chi usa il bot in privato non vede nulla di nuovo, nessuna richiesta creata, nessun contenuto scaricato, nessuna serie.

## Capabilities

### New Capabilities

- `films-by-person`: ricerca dei film di un attore o di un regista per chi gestisce il bot.

### Modified Capabilities

Nessuna.

## Impact

- Wikidata, già usata per seguiti e spin-off, riceve il nome cercato.
- Nessuna tabella e nessun lavoro nella sveglia.
