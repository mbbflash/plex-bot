## Why

Il bot genera già URL IMDb italiani nella maggior parte dei messaggi, ma il prompt per scegliere una stagione espone ancora il formato legacy `imdb.com/title/<id>`. Questa eccezione rende l'esperienza incoerente e permette che nuovi percorsi di presentazione riutilizzino accidentalmente l'identificativo persistito invece dell'URL italiano.

## What Changes

- Mostrare l'URL IMDb italiano assoluto in ogni messaggio utente o amministrativo che presenta il link di un titolo.
- Localizzare anche il link contenuto nel prompt di selezione della stagione e nei successivi prompt di retry.
- Ricavare l'IMDb ID dal prompt stagionale senza dipendere dal percorso URL legacy, preservando il flusso stateless basato sulla risposta Telegram.
- Mantenere invariato `imdb.com/title/<id>` come formato interno retrocompatibile nella colonna `id` dello Sheet e continuare a deduplicare tramite IMDb ID canonico.
- Non modificare i collegamenti generali alla homepage IMDb nei crediti, perché non identificano un titolo.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `localized-content-metadata`: estendere il requisito di presentazione affinché tutti i link IMDb di titoli inviati a utenti o canale amministrativo usino l'URL italiano assoluto, mantenendo separata la persistenza legacy.
- `season-requests`: il prompt di selezione stagione e i retry devono mostrare il link IMDb italiano senza interrompere l'estrazione stateless dell'identificativo dalla risposta.

## Impact

- Formatter e template Telegram del flusso stagionale.
- Riconoscimento delle risposte al prompt di selezione stagione nel message handler.
- Test unitari e di handler relativi a link IMDb e selezione stagione.
- Specifiche OpenSpec `localized-content-metadata` e `season-requests`.
- Nessuna migrazione dello Sheet, nuova dipendenza o modifica delle callback Telegram.
