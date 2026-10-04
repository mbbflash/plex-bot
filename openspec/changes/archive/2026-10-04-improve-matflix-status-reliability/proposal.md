## Why

`/matflixstatus` può restituire un falso stato rosso quando un endpoint Plex cacheato diventa obsoleto: il primo probe può consumare l'intero budget di cinque secondi senza lasciare tempo per invalidazione, nuova discovery e retry. L'utente deve ricevere rapidamente il risultato nei casi normali, ma anche un feedback visibile e una seconda verifica effettiva quando il collegamento richiede recupero.

## What Changes

- Sostituire il budget indiviso di cinque secondi con un controllo adattivo e limitato, dotato di scadenze distinte per primo probe, rediscovery e secondo probe.
- Invalidare sempre un endpoint cacheato dopo un errore qualificante, anche quando il tentativo ha esaurito la propria scadenza.
- Conservare il percorso rapido: se il controllo termina entro una breve soglia, inviare direttamente il solo risultato finale.
- Quando il controllo supera la soglia, inviare un messaggio temporaneo di verifica e modificarlo con il risultato conclusivo, lasciando un solo messaggio permanente in chat.
- Mantenere la verifica obbligatoria del `machineIdentifier`, un solo retry e diagnostica priva di dettagli sensibili.
- Adeguare il timeout della funzione al nuovo budget complessivo, lasciando margine per completare l'aggiornamento Telegram.

## Capabilities

### New Capabilities

Nessuna nuova capability.

### Modified Capabilities

- `plex-server-status`: modifica il budget e il recupero degli endpoint obsoleti e introduce feedback Telegram adattivo per i controlli lenti.

## Impact

- Adapter `LivePlexServerStatus`, `PlexClient` e resolver degli endpoint Plex.
- Message handler, porta/API Telegram e template del comando `/matflixstatus`.
- Test di budget, invalidazione, retry, fast path, messaggio temporaneo ed editing del risultato.
- Configurazione Serverless/Lambda per garantire un timeout superiore al budget applicativo.
- Nessuna nuova credenziale, dipendenza, persistenza, scansione di librerie o modifica delle autorizzazioni del comando.
- La capability `plex-server-status`, introdotta dalla change `add-matflix-status-command` e già implementata, deve essere sincronizzata nelle specifiche principali prima di finalizzare questa change.
