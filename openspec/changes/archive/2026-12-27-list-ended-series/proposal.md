## Why

"Cerca episodi nuovi" lascia fuori le serie finite da più di un anno, anche quando su Plex mancano le ultime stagioni. Chi gestisce il bot vuole vedere anche quelle, senza mescolarle alle novità.

## What Changes

- Sotto il risultato c'è "Serie finite incomplete", con il loro numero. Apre nello stesso messaggio l'elenco delle serie concluse da più di 12 mesi, con le stesse regole; "Torna agli episodi nuovi" torna indietro.
- Un controllo solo prepara i due elenchi.
- Non cambia: il pulsante in `/aperte` e l'elenco delle novità.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `new-episodes-check`: un secondo elenco per le serie finite da più di 12 mesi.

## Impact

- Plex viene letto anche per le serie finite, una chiamata in più per copia; ogni passo resta sotto le 50 chiamate esterne.
- La tabella `bot_new_episodes` non cambia forma.
