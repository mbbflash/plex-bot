## Why

Chi segnala un problema di un titolo riceve un avviso quando lo stato cambia, ma non può controllare a che punto è. "Le mie richieste" mostra film, serie e serie seguite, non le segnalazioni.

## What Changes

- "Le mie richieste" mostra anche le segnalazioni della persona, con lo stato di ciascuna.
- L'elenco ha due parti, "Ancora in corso" e "Finite", con lo stato scritto accanto a ogni titolo. Le serie seguite restano a parte.
- Un elenco troppo lungo per un messaggio di Telegram viene accorciato e dice quante voci restano.
- Non cambia: come si segnala, chi riceve gli avvisi e quali dati si salvano. Una segnalazione non si può annullare da qui.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `my-requests`: l'elenco comprende le segnalazioni e distingue ciò che è in corso da ciò che è finito.

## Impact

- `src/bot/ask/my-requests.ts` e i suoi test. Nessuna tabella nuova e nessuna chiamata esterna in più.
- La nota di una segnalazione può contenere le parole di più persone, quindi l'elenco non la mostra.
