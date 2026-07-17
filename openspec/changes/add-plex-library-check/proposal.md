## Why

Il bot oggi deduplica soltanto le richieste già aperte sul Google Sheet. Non consulta il catalogo reale di Plex, quindi un utente può richiedere un film o una serie già disponibili su Matflix e generare lavoro amministrativo inutile. Inoltre, quando una serie è già presente, l'utente non riceve informazioni sulle stagioni e sugli episodi effettivamente caricati.

## What Changes

- Integrare il bot con l'API HTTP del solo server `Matflix Plex Server`, raggiunto tramite accesso remoto diretto e verificato con il suo `machineIdentifier` prima di interrogare qualsiasi libreria.
- Limitare la ricerca a whitelist esplicite di librerie Plex per film e serie, identificate tramite section ID stabile; non cercare server o librerie diversi da quelli configurati.
- Dopo la risoluzione IMDb e prima di proporre la conferma, controllare l'ID IMDb nelle librerie Plex autorizzate. Ripetere il controllo quando l'utente preme “Richiedi” per coprire contenuti aggiunti nel frattempo.
- Se un film è già presente, non creare la richiesta e mostrare libreria, data assoluta di aggiunta a Plex ed età relativa.
- Se una serie è già presente, non creare la richiesta e mostrare, per ogni libreria in cui compare, stagioni disponibili, episodio numericamente più avanzato (`SxxExx`), data di aggiunta di quell'episodio ed eventuale conteggio degli speciali (`S00`).
- Caricare e paginare l'inventario degli ID esterni delle librerie con una cache in memoria a scadenza; caricare gli episodi di una serie solo quando la serie richiesta risulta presente.
- In caso di timeout o indisponibilità di Plex, mantenere disponibile il flusso richieste esistente (fail open) senza dichiarare erroneamente che il contenuto è assente.

## Capabilities

### New Capabilities

- `plex-availability`: verifica read-only del catalogo autorizzato di Matflix tramite ID IMDb e presentazione dei dettagli di disponibilità per film e serie.

### Modified Capabilities

- `request-lifecycle`: la creazione o l'accodamento di una richiesta avviene solo quando il contenuto non risulta già presente su Plex; le richieste chiuse continuano a non bloccare nuove richieste soltanto se il contenuto non è presente su Plex.

## Impact

- Nuovo adapter infrastrutturale Plex e relativi tipi per identità server, sezioni, metadati, GUID ed episodi.
- `message-handler`: controllo disponibilità dopo il lookup IMDb e risposta immediata per contenuti presenti.
- `callback-query-handler`: secondo controllo prima della deduplicazione sullo Sheet e della creazione della richiesta.
- Composizione del bot e dipendenze degli handler: iniezione del servizio di disponibilità Plex.
- Configurazione locale, Serverless e ambiente di produzione: URL remoto, token, `machineIdentifier`, whitelist film e whitelist serie.
- Template Telegram: nuovi messaggi in italiano per disponibilità, libreria, stagioni, episodio più avanzato, speciali e date.
- Test Jest per client Plex, cache, formattazione dei dettagli e integrazione con entrambi gli handler.
- Nessuna modifica al catalogo Plex: tutte le chiamate sono read-only.
