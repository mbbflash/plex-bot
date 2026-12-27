# Proposal

## Why

Oggi i due bot si pubblicano solo da un computer acceso, con le chiavi in un file locale. Chi mantiene il progetto vuole che il bot di prova segua `main` da solo e che la produzione si possa pubblicare anche dal telefono, con un ok esplicito ogni volta.

## What Changes

- Ogni modifica unita in `main` pubblica quel commit sul bot di prova, dopo i controlli.
- La produzione si pubblica da GitHub solo con un avvio manuale che nomina il commit; vale soltanto la punta di `main`, già pubblicata con successo sul bot di prova.
- Le chiavi dei due bot stanno in due ambienti GitHub separati, usabili solo da `main`. Il lavoro non parte finché la repository è privata, perché lì il piano gratuito non offre quella protezione.
- I log, che sono pubblici, non mostrano valori, indirizzi, nome del bot né nome dell'account.
- I loghi di `/credits` arrivano da un segreto e restano fuori dalla repository.
- La pubblicazione dal computer continua a funzionare come prima.

## Capabilities

### New Capabilities

- `github-publishing`: quando e a quali condizioni GitHub pubblica i due bot, chi può avviarla e che cosa può comparire nei log.

### Modified Capabilities

- `production-readiness`: la verifica dell'account Cloudflare vale per l'accesso interattivo; con un token di pubblicazione conta il suo ambito limitato a un solo Worker.

## Impact

Nuovo workflow `publish.yml` e un controllo prima della pubblicazione; lettura dei valori e chiamate a Cloudflare nei comandi esistenti; guide e regole in `AGENTS.md`. Il codice dei bot non cambia, quindi versione e changelog restano invariati. Nessuna nuova dipendenza e nessun costo con la repository pubblica.
