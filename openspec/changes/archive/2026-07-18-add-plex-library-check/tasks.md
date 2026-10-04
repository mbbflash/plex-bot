## 1. Contratti e configurazione

- [x] 1.1 Definire i tipi dominio `AvailabilityResult`, `PlexAvailabilityEntry`, dettagli film/serie e motivi sicuri per lo stato `unknown`, mantenendoli indipendenti dal formato HTTP Plex
- [x] 1.2 Estendere la configurazione con `PLEX_BASE_URL`, `PLEX_TOKEN`, `PLEX_SERVER_MACHINE_ID`, `PLEX_MOVIE_LIBRARY_IDS` e `PLEX_SHOW_LIBRARY_IDS` obbligatori in produzione, più equivalenti `PLEX_DEV_*` opzionali e atomici in sviluppo
- [x] 1.3 Validare URL, whitelist non vuote e liste di section ID; aggiungere test per valori mancanti, parziali o non validi senza includere token nei messaggi d'errore
- [x] 1.4 Aggiornare `.env.example`, README e `serverless.yml` documentando soltanto placeholder e modalità sicure di provisioning

## 2. Client Plex read-only e vincolo Matflix

- [x] 2.1 Implementare un client HTTP basato su `fetch` con `Accept: application/json`, `X-Plex-Token`, identificatori client, timeout e sanitizzazione degli errori
- [x] 2.2 Implementare `GET /` e bloccare ogni lettura successiva se il `machineIdentifier` non coincide con quello configurato
- [x] 2.3 Implementare la lettura di `/library/sections` e validare che ogni section ID autorizzata esista e abbia il tipo `movie` o `show` atteso
- [x] 2.4 Garantire tramite test che il client non chiami discovery plex.tv, non segua un server alternativo e non esponga il token in URL, log o errori

## 3. Inventario, paginazione e cache

- [x] 3.1 Implementare un helper di paginazione Plex riutilizzabile che continui oltre la prima pagina sulla base di offset, size e totalSize
- [x] 3.2 Caricare le sezioni autorizzate tramite `/library/sections/{id}/all?includeGuids=1` con concorrenza massima 3 e costruire l'indice IMDb per tipo e libreria
- [x] 3.3 Normalizzare `imdb://tt...`, GUID legacy e valori duplicati; ignorare in sicurezza record senza IMDb ID senza usare titolo o anno come match positivo
- [x] 3.4 Implementare cache in memoria con TTL di circa dieci minuti, refresh condiviso tra richieste concorrenti e opzione `forceRefresh`
- [x] 3.5 Convertire timeout, errori HTTP/JSON, autenticazione e mismatch server nel risultato tri-state corretto (`unknown`) e coprire il fail open con test

## 4. Dettagli film e serie

- [x] 4.1 Per i film, restituire un record separato per ogni libreria autorizzata con `addedAt` e nome della section
- [x] 4.2 Per una serie trovata, caricare e paginare `/library/metadata/{ratingKey}/grandchildren` senza precaricare gli episodi di tutte le serie
- [x] 4.3 Calcolare stagioni regolari, speciali e massimo numerico `(parentIndex, index)`; mantenere separate le copie presenti in librerie diverse
- [x] 4.4 Formattare date assolute in italiano con fuso `Europe/Rome`, età relativa e codici `SxxExx` senza confondere `addedAt` con `originallyAvailableAt`
- [x] 4.5 Gestire con test serie oltre venti episodi, sole speciali, numeri mancanti, episodio precedente aggiunto più recentemente, numerazioni oltre due cifre e `addedAt` assente

## 5. Integrazione nel flusso richieste

- [x] 5.1 Iniettare `PlexAvailability` nella composizione del bot e negli handler, usando un'implementazione disabilitata (`unknown`) quando lo sviluppo non configura Plex
- [x] 5.2 Dopo il lookup IMDb nel message handler, mostrare i dettagli e omettere il pulsante “Richiedi” quando Plex restituisce `present`; mantenere il flusso attuale per `absent` e `unknown`
- [x] 5.3 Nel callback utente, eseguire un controllo con `forceRefresh: true` prima di leggere o modificare lo Sheet; con `present` eliminare la conferma e non creare né accodare la richiesta
- [x] 5.4 Escludere dai controlli Plex callback amministrativi, retry e messaggi non legati alla creazione di una richiesta
- [x] 5.5 Aggiungere template Telegram per film, serie, copie multiple, speciali e date, rispettando limiti e escaping del formato messaggio

## 6. Verifica e rilascio

- [x] 6.1 Aggiungere test Jest unitari per client, parsing JSON, identità server, whitelist, GUID, cache, paginazione, formatter e riepilogo serie
- [x] 6.2 Aggiungere test degli handler per contenuto presente, assente, sconosciuto e aggiunto tra ricerca e callback; verificare in ogni caso le chiamate o non chiamate al RequestStore
- [x] 6.3 Eseguire `npm run check` e correggere tutte le regressioni mantenendo i limiti di dimensione e complessità del repository
- Attività originaria riconciliata: 6.4 Eseguire un package build Serverless non deployante per validare bundle e variabili d'ambiente
- [x] 6.5 Recuperare in modo sicuro `machineIdentifier` e section ID reali di Matflix; confermare whitelist iniziali e l'esclusione di `Playlist` e `Youtube`
- Attività originaria riconciliata: 6.6 Configurare i secret nel GitHub environment `production`, rilasciare tramite il flusso PR previsto e verificare film, serie, paginazione, assenza e fail open sulla Lambda in `eu-central-1`

## Riconciliazione del 4 ottobre 2026

Il codice è integrato e rilasciato. Le verifiche live non documentate sono conservate in [release-verification](../../../../docs/release-verification.md); non sono dichiarate superate. Packaging locale, configurazione TMDB e crediti sono superati dalle decisioni e dalle implementazioni successive. Nessun nuovo deploy o controllo live viene attestato da questa riconciliazione.
