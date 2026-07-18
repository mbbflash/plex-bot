## Why

Il bot tratta oggi una serie presente su Plex come non richiedibile, anche quando mancano stagioni o sono usciti nuovi episodi di una stagione già presente. Gli utenti devono poter inoltrare una richiesta riferita a una stagione specifica, mantenendo distinto il titolo IMDb dalla stagione richiesta.

## What Changes

- Aggiungere al flusso delle serie l'opzione di richiedere una stagione specifica, sia quando la serie o la stagione sono assenti sia quando la stagione è già presente ma l'utente ritiene che esistano nuovi episodi.
- Mostrare, prima della conferma, la copertura Plex corrente della stagione selezionata e ricontrollarla al momento della conferma senza impedire la richiesta se la stagione risulta presente.
- Salvare la stagione come numero nella colonna nullable `season` già aggiunta al Google Sheet; lasciare invariato il link IMDb nella colonna `id` e interpretare `season` vuota come richiesta dell'intero contenuto.
- Deduplicare, accodare, aggiornare e chiudere le richieste usando la coppia `(id, season)`, così che stagioni diverse della stessa serie restino richieste indipendenti.
- Indicare la stagione nei messaggi del canale amministrativo, nelle notifiche e nell'elenco `/richieste`, formattandola come `Sxx`.
- Mantenere compatibili tutte le righe esistenti, che hanno `season` vuota.

## Capabilities

### New Capabilities

- `season-requests`: selezione, conferma e registrazione di richieste riferite a una stagione di una serie, inclusa la presentazione della copertura Plex corrente senza bloccare stagioni già presenti.

### Modified Capabilities

- `request-lifecycle`: l'identità operativa di una richiesta diventa la coppia `(id, season)` e tutte le transizioni devono selezionare la riga aperta con la stessa stagione nullable.
- `my-requests`: le richieste stagionali devono mostrare la stagione accanto al link IMDb nell'elenco dell'utente.

## Impact

- Handler Telegram dei messaggi e delle callback: nuovo passaggio per acquisire la stagione, conferma dedicata e callback stagionali.
- Dominio e formatter Plex: calcolo e presentazione dell'episodio numericamente più avanzato nella stagione selezionata.
- Modello `RequestRecord` e adapter Google Sheets: letture e scritture consapevoli della colonna nullable `season` e lookup composito.
- Canale di log, `/resend`, chiusura amministrativa, notifiche e `/richieste`: visualizzazione e propagazione della stagione.
- Test Jest per conversazione Telegram, disponibilità Plex, compatibilità delle righe storiche e isolamento tra richieste di stagioni diverse.
- Dipendenza funzionale dalla change `add-plex-library-check`, che introduce il controllo e il riepilogo della disponibilità Plex usati da questo flusso.
