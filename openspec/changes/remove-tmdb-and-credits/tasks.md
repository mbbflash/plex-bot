## 1. Contratto dominio e adapter IMDb

- [ ] 1.1 Spostare `ContentType` in un modulo dominio neutrale e aggiornare gli import di ricerca, disponibilità Plex, richieste, menu e handler senza dipendere dal contratto TMDB
- [ ] 1.2 Estendere l'adapter IMDb per restituire IMDb ID, titolo, anno e tipo normalizzati usando esplicitamente soltanto `providers: ['imdbFind']` sia per ricerca testuale sia per lookup diretto `tt...`
- [ ] 1.3 Validare IMDb ID, titolo, anno e compatibilità tra tipi IMDb e `movie | series`, applicando un timeout limitato e convertendo errori o risposte incomplete in un risultato non disponibile
- [ ] 1.4 Aggiungere una cache locale all'adapter indicizzata per IMDb ID che conservi i metadati normalizzati senza fare affidamento sulla cache interna incompleta di `name-to-imdb`
- [ ] 1.5 Aggiornare i test IMDb per coprire film, serie, titolo inglese da ricerca italiana, lookup diretto per ID, tipo incompatibile, timeout, errore e cache, verificando che Cinemeta non venga mai richiesto

## 2. Persistenza e ciclo di vita delle richieste

- [ ] 2.1 Estendere il record e l'adapter Google Sheets con il campo opzionale `metadata_source`, mantenendo leggibili le righe storiche e scrivendo `imdb` soltanto per metadati IMDb validi
- [ ] 2.2 Arricchire best-effort la nuova richiesta tramite lookup IMDb per ID durante la conferma, persistendo titolo, anno, tipo, fonte e timestamp quando disponibili senza bloccare la creazione in caso di errore
- [ ] 2.3 Preservare esattamente la conferma utente esistente con domanda, link `https://www.imdb.com/it/title/<id>/` e pulsanti, senza aggiungere titolo o anno al callback Telegram
- [ ] 2.4 Tentare lo stesso arricchimento sulla riga esistente quando un utente si accoda, senza cambiare IMDb ID, stagione, creatore, data o stato della richiesta
- [ ] 2.5 Verificare con test film, serie e stagione, nuova richiesta senza metadati, accodamento storico e persistenza della provenienza IMDb

## 3. Storico `/richieste`

- [ ] 3.1 Sostituire l'arricchimento TMDB dello storico con lookup IMDb diretto limitato ai cinque record della pagina visibile
- [ ] 3.2 Considerare completi soltanto i record con titolo, anno, tipo e `metadata_source = imdb`; tentare di sostituire progressivamente metadati mancanti o legacy e persistere i successi best-effort
- [ ] 3.3 Formattare ogni elemento con stato, `Titolo (anno)` quando disponibile, eventuale stagione `Sxx`, link IMDb italiano ed età relativa, mantenendo il solo link come fallback universale
- [ ] 3.4 Rimuovere la scadenza e il refresh periodico specifici di TMDB lasciando `metadata_updated_at` come sola informazione di acquisizione
- [ ] 3.5 Aggiornare i test di `/richieste` per titoli IMDb anche inglesi, record legacy, lookup fallito, stagione, provenienza, limite della pagina, filtri e paginazione invariati

## 4. Rimozione di TMDB e Cinemeta

- [ ] 4.1 Eliminare client, provider, errori, cache, TTL e test dedicati a TMDB dopo aver migrato tutti i consumer all'adapter IMDb
- [ ] 4.2 Rimuovere `TMDB_API_TOKEN` e `TMDB_DEV_API_TOKEN` da configurazione, `.env.example`, Serverless, GitHub Actions e test di bootstrap, verificando che produzione e sviluppo si avviino senza credenziali TMDB
- [ ] 4.3 Rimuovere il packaging dell'asset TMDB, la cartella `assets/tmdb` e la documentazione di attribuzione e conformità non più applicabile
- [ ] 4.4 Aggiornare README, documentazione CI/CD e guida alla migrazione del foglio per descrivere l'arricchimento IMDb, il fallback non bloccante e la nuova intestazione `metadata_source`
- [ ] 4.5 Eseguire una ricerca statica sul codice e sulla configurazione attivi per verificare che non rimangano chiamate TMDB, token, TTL o provider Cinemeta, escludendo soltanto lo storico OpenSpec archiviato

## 5. Rimozione di `/crediti`

- [ ] 5.1 Eliminare il modulo crediti TMDB e rimuovere le route `/crediti` e callback `credits` dagli handler dei messaggi e delle callback
- [ ] 5.2 Rimuovere `/crediti` dalla lista dei comandi Telegram mantenendo invariati `/start` e `/richieste`
- [ ] 5.3 Eliminare i test specifici dei crediti e aggiornare i test di comandi e routing per verificare che la superficie rimossa non venga più registrata
- [ ] 5.4 Eseguire una ricerca statica sul codice, sugli asset e sulla documentazione attivi per verificare che non rimangano riferimenti utente a `/crediti` o al callback `credits`

## 6. Validazione e preparazione del rilascio

- [ ] 6.1 Aggiungere e verificare l'intestazione additiva `metadata_source` nel foglio richieste dell'ambiente di destinazione senza modificare o cancellare righe storiche
- [ ] 6.2 Eseguire `npm run check` e correggere ogni errore di formattazione, type-check o test introdotto dalla change
- [ ] 6.3 Verificare manualmente in sviluppo ricerca e conferma di un film, ricerca e conferma di una serie/stagione, accodamento e `/richieste` con metadati IMDb disponibili e non disponibili
- [ ] 6.4 Integrare la feature tramite branch `agent/...` e pull request verso `develop`, quindi rilasciare soltanto tramite pull request `develop` verso `main` dopo il superamento di `Quality checks` e `Release policy`
- [ ] 6.5 Dopo il deploy verificare inizializzazione Lambda senza token TMDB, endpoint API Gateway, webhook Telegram, sincronizzazione del menu senza `/crediti`, richieste film/serie e rendering di `/richieste`
