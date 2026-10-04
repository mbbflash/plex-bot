## 1. Contratti e policy temporali

- [x] 1.1 Estendere il caso d'uso Plex affinché riceva il titolo di ricerca e possa distinguere percorso rapido, inventario, esito recente e cooldown senza esporre dettagli HTTP agli handler
- [x] 1.2 Definire come costanti iniettabili il budget complessivo di 5 secondi, il cooldown errori di 60 secondi e la validità degli esiti recenti di 2 minuti
- [x] 1.3 Aggiungere fixture e helper di test per candidati omonimi, titoli localizzati diversamente, GUID IMDb moderni e legacy

## 2. Ricerca Plex mirata e fallback

- [x] 2.1 Implementare nel client la ricerca paginata per titolo su una singola section autorizzata con `includeGuids=1`, mantenendo token soltanto nell'header e verifica preventiva del server
- [x] 2.2 Interrogare in parallelo con concorrenza massima 3 le sole section del tipo richiesto e convertire in match esclusivamente i candidati con IMDb ID esatto
- [x] 2.3 Restituire subito i dettagli dei match esatti del fast path, incluse copie multiple e caricamento on-demand degli episodi per le serie
- [x] 2.4 Quando il fast path non trova un match esatto, consultare l'inventario valido o aggiornarlo senza dedurre l'assenza dal solo titolo
- [x] 2.5 Coprire con test fast path positivo, omonimo con ID diverso, titolo localizzato trovato dal fallback, contenuto realmente assente, paginazione e confinamento alla whitelist

## 3. Budget complessivo, cancellazione e resilienza

- [x] 3.1 Propagare un `AbortSignal` esterno attraverso fast path, inventario, paginazione e dettagli, combinandolo con i timeout HTTP difensivi senza lasciare fetch pendenti
- [x] 3.2 Applicare a ogni `find` un budget massimo complessivo di 5 secondi e convertire l'esaurimento in `unknown` entro il limite
- [x] 3.3 Memorizzare localmente al processo gli errori per 60 secondi, restituire `unknown` immediato durante il cooldown e azzerare lo stato dopo un controllo riuscito
- [x] 3.4 Memorizzare per 2 minuti gli esiti per `(type, imdbId)` e riusarli quando disponibili, mantenendo il comportamento corretto su un nuovo processo senza cache
- [x] 3.5 Aggiungere test con clock e fetcher controllati per deadline complessiva, cancellazione reale, cooldown, recupero dopo successo, cache recente e cold start simulato

## 4. Feedback Telegram nella ricerca

- [x] 4.1 Inviare il messaggio di avanzamento prima del lookup IMDb e conservarlo come elemento persistente dello storico
- [x] 4.2 Inviare come nuovo messaggio i dettagli `present`, la conferma `absent`, l'avviso più conferma `unknown` oppure il prompt di correzione quando IMDb non risolve il titolo
- [x] 4.3 Evitare cancellazione e sostituzione dei messaggi intermedi, mantenendo separati avanzamento e risultato senza ripetere lookup o controllo Plex
- [x] 4.4 Aggiungere test del message handler per ordine delle chiamate, tastiere, testi utente e persistenza dei messaggi di avanzamento

## 5. Conferma e fail-open esplicito

- [x] 5.1 Sostituire il refresh completo forzato del callback con il riuso dell'esito recente o un nuovo controllo normale quando la cache non è disponibile
- [x] 5.2 Rispondere subito al callback, disattivare la tastiera della conferma conservandone il testo e inviare un nuovo stato di avanzamento prima di controllo Plex e accesso allo Sheet
- [x] 5.3 Integrare nei messaggi finali di creazione e accodamento l'avviso non tecnico quando l'esito Plex è `unknown`
- [x] 5.4 Garantire che `present` continui a impedire ogni lettura o scrittura dello Sheet e che `unknown` continui fail-open senza un secondo timeout durante il cooldown
- [x] 5.5 Aggiungere test callback per esito recente, nuovo container simulato, cooldown, contenuto presente, creazione, accodamento e persistenza dei messaggi intermedi

## 6. Diagnostica, verifica e rilascio

- [x] 6.1 Registrare diagnostica sanitizzata con percorso, durata, esito e `PlexFailureReason`, verificando che token, base URL, machine ID, query completa e section ID non compaiano nei log
- [x] 6.2 Eseguire i quality check locali equivalenti a `npm run check` e correggere regressioni di tipi, lint, formato, dimensione file e copertura
- [x] 6.3 Confermare che lo sviluppo locale non esegua comandi Serverless autenticati, riservando package e deploy al production release workflow come richiesto dal repository
- [x] 6.4 Verificare in staging fast path Avatar, fallback per titolo differente, contenuto assente, Plex irraggiungibile, cooldown e testi Telegram senza stampare credenziali
- Attività originaria riconciliata: 6.5 Rilasciare esclusivamente tramite feature branch `agent/<descrizione>` verso `develop`, attendere `Quality checks` e usare il normale release PR `develop` verso `main` soltanto dopo approvazione esplicita

## Riconciliazione del 4 ottobre 2026

Il codice è integrato e rilasciato. Le verifiche live non documentate sono conservate in [release-verification](../../../../docs/release-verification.md); non sono dichiarate superate. Packaging locale, configurazione TMDB e crediti sono superati dalle decisioni e dalle implementazioni successive. Nessun nuovo deploy o controllo live viene attestato da questa riconciliazione.
