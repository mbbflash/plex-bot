## 1. Contratti e configurazione

- [x] 1.1 Introdurre l'IMDb ID canonico e helper testati per estrarlo dalle chiavi legacy e formattare `https://www.imdb.com/it/title/<id>/` senza cambiare la deduplicazione esistente
- [x] 1.2 Definire il contratto dominio `LocalizedContentMetadata` con titolo, anno, tipo, timestamp di acquisizione e risultato non disponibile, indipendente dal JSON TMDB
- [x] 1.3 Estendere `RequestRecord` con `title`, `year`, `content_type` e `metadata_updated_at` opzionali e aggiornare fake, fixture e conversioni Sheet mantenendo leggibili le righe legacy
- [x] 1.4 Aggiungere `TMDB_API_TOKEN` obbligatorio in produzione e `TMDB_DEV_API_TOKEN` opzionale in sviluppo, aggiornando validazione, `.env.example`, Serverless, workflow di deploy e documentazione senza esporre segreti

## 2. Adapter TMDB localizzato

- [x] 2.1 Implementare il client read-only TMDB Find by external IMDb ID con `external_source=imdb_id`, `language=it-IT`, Bearer header, Accept JSON, timeout e redirect disabilitati
- [x] 2.2 Normalizzare separatamente `movie_results` e `tv_results`, preferire il titolo italiano poi l'originale, derivare soltanto anni validi e rifiutare risultati di tipo incompatibile
- [x] 2.3 Convertire timeout, errori HTTP, JSON invalido, risultati vuoti e campi incompleti nel fallback non bloccante senza includere token, URL sensibili o diagnostica tecnica nei messaggi utente
- [x] 2.4 Implementare l'adapter disabilitato per lo sviluppo senza token e una cache in memoria con freschezza entro il limite TMDB, condividendo lookup concorrenti dello stesso IMDb ID
- [x] 2.5 Aggiungere test del client e dell'adapter per film, serie, titolo originale, anno mancante, mismatch di tipo, timeout, autenticazione sicura, cache e scadenza

## 3. Persistenza e arricchimento progressivo

- [x] 3.1 Preparare e documentare l'aggiunta delle intestazioni `title`, `year`, `content_type`, `metadata_updated_at` al foglio Google di sviluppo e produzione prima del rilascio
- [x] 3.2 Arricchire best-effort le nuove richieste durante la conferma e salvare soltanto i campi TMDB validi, continuando la creazione quando il lookup fallisce
- [x] 3.3 Durante l'accodamento, completare i metadati mancanti della stessa riga aperta senza modificare identità, creatore, timestamp o stato
- [x] 3.4 Aggiungere al `RequestStore` l'aggiornamento mirato dei metadati e testare righe legacy, righe aperte con storia chiusa e aggiornamenti parziali
- [x] 3.5 Implementare l'arricchimento concorrente e limitato ai cinque record visibili di `/richieste`, persistere i successi e non mostrare dati TMDB oltre il periodo consentito se il refresh fallisce

## 4. Conferma utente e requisito username

- [x] 4.1 Sostituire ogni link di presentazione della richiesta con l'URL IMDb italiano assoluto mantenendo la chiave Sheet legacy e aggiornare template, notifiche e log admin tramite il formatter unico
- [x] 4.2 Lasciare abilitata la preview Telegram nel messaggio di conferma e mostrare soltanto domanda, link italiano e pulsanti `Richiedi`/`Non cerco questo`, senza testo duplicato per titolo, anno o copertina
- [x] 4.3 Riordinare le callback affinché il controllo username si applichi soltanto alla creazione o all'accodamento, non a retry, `/richieste` o azioni amministrative
- [x] 4.4 Aggiungere test handler per anteprima e link italiano, assenza preview, richiedente senza username, retry senza username e amministratore senza username

## 5. Filtri e paginazione di /richieste

- [x] 5.1 Implementare filtri dominio `active`, `completed` e `all`, ordinamento canonico, conteggi, pagine da cinque elementi e clamp dell'indice dopo variazioni dei dati
- [x] 5.2 Creare il formatter compatto che mostra stato, `Titolo (anno)` quando disponibile, URL IMDb italiano ed età relativa, con fallback pulito per titolo/anno mancanti e limite Telegram difensivo
- [x] 5.3 Implementare la tastiera inline con filtri e conteggi, frecce disponibili, indicatore pagina, `Aggiorna` e `Nuova richiesta`, mantenendo la callback sotto 64 byte
- [x] 5.4 Gestire le callback della cronologia modificando lo stesso messaggio, rileggendo lo store, disabilitando le link preview e richiamando il menu `/start` dall'azione nuova richiesta
- [x] 5.5 Aggiungere stati vuoti per nessuna richiesta e filtro senza risultati mantenendo navigazione e nuova richiesta disponibili
- [x] 5.6 Aggiungere test per ogni filtro, richieste accodate, ordinamento, conteggi, prima/ultima pagina, refresh con pagina rimossa, record legacy, titolo lungo e assenza di username

## 6. Crediti e conformità TMDB

- [x] 6.1 Reperire dagli asset ufficiali e integrare un logo TMDB approvato senza modificarne proporzioni o colori
- [x] 6.2 Aggiungere una sezione o comando crediti raggiungibile dall'aiuto con logo, link a TMDB e avviso di non endorsement/certificazione richiesto
- [x] 6.3 Documentare attribuzione, periodo di conservazione configurato e procedura per ricontrollare i termini TMDB prima di ogni rilascio rilevante
- [x] 6.4 Aggiungere test della registrazione/rotta crediti e dei contenuti obbligatori dell'attribuzione

## 7. Verifica e rilascio

- [x] 7.1 Eseguire `npm run check` e correggere ogni regressione mantenendo i limiti di dimensione, complessità e copertura del repository
- Attività originaria riconciliata: 7.2 Verificare manualmente su Telegram preview IMDb italiana, conferma, filtri, paginazione, aggiornamento dello stesso messaggio, nuova richiesta e crediti
- Attività originaria riconciliata: 7.3 Verificare in sviluppo lookup TMDB italiano, titolo originale di fallback, record legacy, TMDB non disponibile e metadati scaduti senza stampare il token
- Attività originaria riconciliata: 7.4 Configurare `TMDB_API_TOKEN` nel GitHub environment `production`, aggiungere e verificare le intestazioni Sheet e rilasciare esclusivamente tramite feature PR verso `develop` e release PR `develop` verso `main`
- Attività originaria riconciliata: 7.5 Monitorare `Quality checks` e `Deploy production`, quindi verificare Lambda in `eu-central-1`, webhook Telegram e comportamento utente interessato dalla change

## Riconciliazione del 4 ottobre 2026

Il codice è integrato e rilasciato. Le verifiche live non documentate sono conservate in [release-verification](../../../../docs/release-verification.md); non sono dichiarate superate. Packaging locale, configurazione TMDB e crediti sono superati dalle decisioni e dalle implementazioni successive. Nessun nuovo deploy o controllo live viene attestato da questa riconciliazione.
