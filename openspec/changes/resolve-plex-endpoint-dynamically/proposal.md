## Why

Il bot incorpora oggi un singolo URL remoto Plex nell'ambiente Lambda, quindi un cambio di IP pubblico interrompe i controlli di disponibilità finché il secret di produzione non viene aggiornato e il servizio ridistribuito. Plex pubblica già le connessioni correnti dei server associati a un account autenticato, permettendo al bot di recuperare automaticamente senza smettere di fidarsi esclusivamente dell'identità server configurata.

## What Changes

- Risolvere le connessioni Plex correnti tramite il servizio Resources di Plex invece di trattare un base URL distribuito come endpoint permanente.
- Selezionare candidati soltanto per il machine identifier configurato, preferire connessioni remote dirette e sicure e consentire opzionalmente un relay Plex sicuro quando la connessione diretta non è disponibile.
- Memorizzare temporaneamente la risoluzione riuscita e invalidarla dopo errori di connessione qualificanti, così un cambio di IP viene recuperato senza aggiornare secret o ridistribuire Lambda.
- Verificare nuovamente il machine identifier sull'endpoint selezionato prima di accedere a librerie o contenuti.
- Preservare il budget di cinque secondi, il degrado fail-open a `unknown`, la whitelist delle librerie, la gestione delle credenziali e la diagnostica sicura esistenti.
- Conservare un URL statico configurato soltanto come fallback esplicito di migrazione o indisponibilità di Plex Resources, non come fonte primaria permanente.

## Capabilities

### New Capabilities

- `plex-endpoint-resolution`: Scoperta, filtro, priorità, cache, invalidazione e fallback sicuro delle connessioni del server Plex configurato.

### Modified Capabilities

- `plex-availability`: Sostituire il vincolo a un solo URL remoto configurato con endpoint risolti dinamicamente, sempre legati all'identità server configurata e al budget esistente.

## Impact

- Configurazione e secret Plex: la discovery richiede un token autorizzato a leggere le risorse dell'account; il base URL esistente diventa un fallback di migrazione opzionale.
- Client infrastrutturale Plex: ogni operazione deve ottenere l'endpoint da un resolver e segnalare gli errori che rendono necessario invalidarne la cache.
- Orchestrazione della disponibilità: discovery e retry limitato condividono il budget totale e preservano il cooldown corrente.
- Test e documentazione: fixture delle risposte Resources, copertura di selezione e recupero, guida alla migrazione e diagnostica che non espone token, URL completi, hostname o indirizzi IP.
