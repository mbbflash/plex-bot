## 1. Prerequisiti e contratti di dominio

- [x] 1.1 Confermare che `add-plex-library-check` sia integrata e riconciliare questa change con gli eventuali contratti Plex finali prima di modificare il codice
- [x] 1.2 Estendere `RequestRecord` e la chiave delle operazioni di richiesta con `season?: number`, normalizzando celle Google Sheets assenti o vuote come richiesta dell'intero contenuto
- [x] 1.3 Aggiungere helper condivisi per parsing degli input (`3`, `S03`, `stagione 3`) e formattazione canonica `Sxx`, inclusa `S00`, con test per valori invalidi
- [x] 1.4 Aggiornare `rowBuilder` e i formatter di richiesta affinché salvino la stagione separatamente da `id` e preservino il formato legacy quando la stagione è vuota

## 2. Persistenza e identità composta

- [x] 2.1 Cambiare il contratto `RequestStore` affinché `getRow`, `updateRequest` e `addUser` ricevano e confrontino la coppia `(id, season)`
- [x] 2.2 Implementare nel `SheetRequestStore` il confronto canonico della stagione per numeri, stringhe numeriche e celle vuote senza modificare le righe storiche
- [x] 2.3 Coprire con test due stagioni aperte dello stesso IMDb ID, una richiesta intera insieme a una stagionale, accodamento alla stessa stagione e riapertura dopo uno stato finale
- [x] 2.4 Verificare e documentare che l'header nullable `season` esista nella prima tab degli Sheet di sviluppo e produzione senza inserirne dati o credenziali nel repository

## 3. Copertura Plex per stagione

- [x] 3.1 Estendere il riepilogo episodi di una serie con il progresso indicizzato per stagione, incluso massimo `index`, conteggio degli episodi numerati e `S00`
- [x] 3.2 Aggiungere un formatter della copertura selezionata per serie assente, stagione assente, stagione presente fino a `SxxExx`, dati parziali e disponibilità sconosciuta
- [x] 3.3 Aggiungere test Plex per stagione presente, stagione assente in una serie presente, speciali, episodi senza indici validi, copie in più librerie e risultato `unknown`

## 4. Conversazione Telegram e creazione

- [x] 4.1 Aggiungere “Richiedi una stagione” al risultato delle serie presenti e aggiungere la scelta tra intera serie e stagione ai risultati assenti o sconosciuti
- [x] 4.2 Implementare il callback iniziale e il prompt `force_reply` stateless che conserva l'IMDb ID, valida la risposta e ripropone l'input quando la stagione non è valida
- [x] 4.3 Mostrare la copertura Plex della stagione selezionata e una conferma dedicata con callback contenente IMDb ID e stagione entro il limite Telegram
- [x] 4.4 Nel callback finale eseguire il refresh Plex forzato, ma creare o accodare la richiesta stagionale anche quando la stagione risulta presente
- [x] 4.5 Mantenere per le richieste dell'intera serie il blocco esistente quando Plex trova la serie e il fail open quando la disponibilità è sconosciuta
- [x] 4.6 Aggiungere test degli handler per serie assente, serie presente, stagione presente, nuovo episodio tra i due controlli, Plex sconosciuto, input invalido e utente senza username

## 5. Amministrazione, notifiche e storico utente

- [x] 5.1 Includere `Stagione: Sxx` e la copertura corrente nel messaggio amministrativo delle richieste stagionali, senza cambiare il formato delle richieste intere
- [x] 5.2 Estrarre `(id, season)` dal messaggio di log nelle transizioni `stall`, `success` e `deny` e verificare che venga aggiornata solo la stagione selezionata
- [x] 5.3 Aggiornare le notifiche di creazione, join, attesa, completamento e declino affinché identifichino la stagione quando presente
- [x] 5.4 Estendere `/resend` con la sintassi `/resend <imdb-id> <stagione>` e garantire che la sintassi legacy senza stagione selezioni soltanto righe con `season` vuota
- [x] 5.5 Aggiornare `/richieste` per mostrare `Sxx` sulle righe stagionali e mantenere ordinamento, stato, link ed età relativa esistenti
- [x] 5.6 Aggiungere test per chiusura e resend con stagioni concorrenti, notifiche a più utenti e lista mista di richieste intere e stagionali

## 6. Verifica e rilascio

- [x] 6.1 Aggiornare README o documentazione operativa con la colonna `season`, la semantica nullable e la sintassi amministrativa `/resend`
- [x] 6.2 Eseguire `npm run check` e correggere tutte le regressioni
- Attività originaria riconciliata: 6.3 Eseguire un package build Serverless non deployante e verificare che il bundle rispetti i limiti del progetto
- [x] 6.4 Eseguire un test controllato in sviluppo con `S00`, una stagione assente e una stagione già presente, verificando Sheet, log e notifiche senza modificare Plex
- Attività originaria riconciliata: 6.5 Rilasciare esclusivamente tramite feature branch → `develop` e successiva release `develop` → `main`, attendendo i check e verificando il comportamento della Lambda in produzione

## Riconciliazione del 4 ottobre 2026

Il codice è integrato e rilasciato. Le verifiche live non documentate sono conservate in [release-verification](../../../../docs/release-verification.md); non sono dichiarate superate. Packaging locale, configurazione TMDB e crediti sono superati dalle decisioni e dalle implementazioni successive. Nessun nuovo deploy o controllo live viene attestato da questa riconciliazione.
