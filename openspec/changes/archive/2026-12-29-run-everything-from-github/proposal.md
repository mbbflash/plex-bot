# Proposal

## Why

I bot si pubblicano già da GitHub, ma la prova del bot di prova, il controllo dei log, i tag, le release e l'elenco dei componenti si fanno ancora da un computer. Chi mantiene il progetto vuole gestire tutto dal telefono.

## What Changes

- Dopo ogni pubblicazione riuscita sul bot di prova la prova automatica parte da sola nella stessa esecuzione. Se fallisce, quel commit non può andare in produzione.
- La prova passa da circa 25 minuti a circa 6 e conta anche gli errori nei log di Cloudflare.
- La prova distingue Plex spento da un errore del bot.
- Dopo una produzione riuscita GitHub crea da solo tag e release con l'elenco dei componenti, e per mezz'ora controlla il bot vero in sola lettura.
- Ogni esecuzione ha un riepilogo breve, leggibile dal telefono e senza dati.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `github-publishing`: la prova diventa una condizione per la produzione; nuovi requisiti su prova, controllo del bot vero, release e riepiloghi.

## Impact

`publish.yml`, i comandi di pubblicazione e di prova, un comando nuovo `check:production`, guide e `AGENTS.md`. Il codice dei bot non cambia, quindi versione e changelog restano invariati. Nessuna dipendenza, nessun costo e nessun nuovo token.
