## 1. Contratti e fixture

- [ ] 1.1 Mappare fixture legacy, callback e schema Sheets attuale; definire schema v2 e vincoli di proprietario/chat senza conversioni retroattive.
- [ ] 1.2 Preparare fixture E01–E06 contro E01–E08, buchi più finali, date nulle/future/oggi, più librerie, soli speciali e numerazione incompatibile.
- [ ] 1.3 Verificare nella documentazione e in risposte campione TMDB il segnale di conclusione della singola stagione; se insufficiente mantenere soltanto aggiornata alle uscite.
- [ ] 1.4 Verificare i metadati audio/qualità Plex disponibili e definire quali requisiti richiedono attestazione amministrativa; documentare il fallback italiano non verificato.

## 2. Catalogo e confronto

- [ ] 2.1 Introdurre TvEpisodeCatalog e adapter TMDB con identità IMDb esatta, numerazione, date e provenienza.
- [ ] 2.2 Implementare timeout, cache breve, budget chiamate e fallback senza credenziale; includere attribution conforme in una sezione informativa.
- [ ] 2.3 Calcolare insieme di episodi usciti assenti, stati attendibili e incertezza; separare data originale da caricamento e italiano.
- [ ] 2.4 Verificare i contratti con fixture HTTP per mismatch, rate limit, errori, date e numerazioni divergenti, senza servizi reali nei check.

## 3. Persistenza e idempotenza

- [ ] 3.1 Aggiungere contesti v2 con insieme finito, proprietario, origine, timestamp, scadenza e parser compatibile v1.
- [ ] 3.2 Definire episode_goals nullable e mutazioni per obiettivo/richiedente nella stessa scrittura stagionale serializzata.
- [ ] 3.3 Definire series_request_batches con progresso persistente e ripresa multistagione senza falsa atomicità.
- [ ] 3.4 Verificare replay, cold start, token scaduto/di altri utenti, limite celle e errore parziale; preservare identità di istanze chiuse.

## 4. Flusso e conferma unica

- [ ] 4.1 Ridisegnare scheda compatta e Altre opzioni, limite L+1, riepilogo di anomalie precedenti e selezione paginata senza griglia arbitraria.
- [ ] 4.2 Disabilitare anteprime dopo identificazione e riusare lo stesso messaggio durante navigazione; preservare fallback Telegram.
- [ ] 4.3 Implementare scelta episodi/intervalli, limiti e tutta la serie come batch finito; dichiarare richieste generiche e future esplicite.
- [ ] 4.4 Comporre un riepilogo unico che autorizza l'unione eventuale, poi sostituire il consenso aggiuntivo con creazione/join serializzato.
- [ ] 4.5 Rileggere Plex una sola volta alla conferma: ridurre obiettivo senza riconferma, tutti soddisfatti senza nuova pratica, nessun ampliamento automatico.
- [ ] 4.6 Riutilizzare delivery service e messaggi registrata/inoltrata/in attesa; togliere il suggerimento di riconferma per recupero di una scelta già acquisita.
- [ ] 4.7 Instradare pulsanti/prompt legacy verso riepilogo aggiornato; verificare callback entro 64 byte e nessuna regressione film.

## 5. Avanzamento e amministrazione

- [ ] 5.1 Implementare avanzamento per obiettivo e stato parziale, soddisfazione personale e chiusura aggregata solo quando appropriata.
- [ ] 5.2 Aggiornare log canonico e pannello con verifica e attestazione selettiva, conservando guardie dell'istanza e del messaggio corrente.
- [ ] 5.3 Persistire eventi notificabili per destinatario con retry limitati, senza duplicare eventi logici dopo riavvio.
- [ ] 5.4 Estendere /richieste con episodi richiesti/restanti, filtri personali, stato aggregato e consegna separata, mantenendo paginazione e legacy.
- [ ] 5.5 Verificare A richiede E07 e B E07–E08, arrivo parziale, requisiti audio incerti, chiusura/rifiuto, riapertura e vecchie callback admin.

## 6. Seguito delle uscite

- [ ] 6.1 Aggiungere series_follows con baseline, eventi/progresso e vincoli per utente/serie/stagione; riepilogo di adesione separato dalla richiesta.
- [ ] 6.2 Aggiungere gestione e revoca da /richieste; revoca non altera richieste finite e adesione non si estende alle stagioni future.
- [ ] 6.3 Integrare riconciliazione finiti/follow nel tick seriale esistente con recupero log prioritario, massimo una serie dovuta e cursore round robin persistito.
- [ ] 6.4 Raggruppare disponibilità, mantenere silenzio sugli invariati e gestire chat bloccata, errori provider e limite di budget.
- [ ] 6.5 Verificare baseline senza raffica, ripartenza, evento pendente, esito Telegram ignoto, nuova stagione esclusa e backlog senza starvation.

## 7. Segnalazioni e preparazione operativa

- [ ] 7.1 Implementare content_issues con motivo, nota limitata, ambito episodico, unione compatibile e consegna persistente amministrativa.
- [ ] 7.2 Aggiungere risoluzione/pausa/rifiuto admin delle segnalazioni e notifiche distinte; presenza Plex non chiude problemi.
- [ ] 7.3 Preparare script idempotente per colonne/fogli, verifica schemi, backup e interruttore di sospensione v2; nessuna credenziale nei log.
- [ ] 7.4 Documentare rollback che preserva dati e guardie v2 senza consentire chiusure legacy di obiettivi aperti.

## 8. Validazione e integrazione della feature

- [ ] 8.1 Eseguire test di flusso con fixture su tutte le combinazioni delle spec, inclusi input invalido, catalogo/Plex offline e batch parziali; verificare testi e numero di conferme.
- [ ] 8.2 Aggiornare minor e fallbackReleaseDate soltanto nella feature implementata, secondo la versione corrente; non generare metadata di produzione nei check.
- [ ] 8.3 Eseguire npm run check senza autenticazione Serverless e validare OpenSpec; aprire feature PR verso develop e integrare dopo Quality checks.
- [ ] 8.4 Prima di una release autorizzata verificare schema Sheets, configurazione TMDB/attribuzione, tick e rollback; seguire develop → main e verifiche Lambda/API/webhook senza deploy locale.
