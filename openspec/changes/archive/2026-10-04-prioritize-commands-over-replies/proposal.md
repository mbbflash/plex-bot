## Why

Quando `/richieste`, `/dona` o `/resend` rispondono a un prompt del bot, il router può interpretarli come un titolo o un numero di stagione. L'effetto del comando dipende così dal messaggio a cui l'utente sta rispondendo.

## What Changes

- Riconoscere e gestire tutti i comandi supportati prima dei flussi di risposta per film, serie e stagioni.
- Mantenere suffissi `@nome_bot`, argomenti e comportamento dei comandi esistenti.
- Separare i comandi sconosciuti dal testo da cercare: un token di comando iniziale non deve raggiungere IMDb o il parser delle stagioni.
- Conservare i normali titoli, i numeri delle stagioni e i pulsanti testuali legacy.

Non-goal: aggiungere `/about`, cambiare autorizzazioni di `/resend`, introdurre sessioni conversazionali o modificare le callback inline.

## Capabilities

### New Capabilities

- `message-routing`: precedenza dei comandi rispetto alle risposte ai prompt e fallback dei comandi sconosciuti.

### Modified Capabilities

Nessuna.

## Impact

`message-handler.ts`, eventuale helper puro per riconoscere i comandi e test del routing. Nessuna migrazione, infrastruttura o dipendenza runtime nuova. Implementabile indipendentemente dalle altre cinque proposte e dalla change esistente `add-about-command`.
