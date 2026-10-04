> **Decisione attuale del progetto — 4 ottobre 2026:** mantenere Google Sheets come archivio operativo e non usare DynamoDB per ora è una scelta intenzionale. L’assenza di DynamoDB non costituisce di per sé un difetto. La soluzione transazionale descritta in questi artefatti resta una variante futura da valutare, non una migrazione approvata. Prima di applicare le attività o sincronizzare i delta, la proposta deve essere ripianificata per l’architettura Sheets attuale oppure deve esserci una nuova decisione esplicita di adottare DynamoDB.

## 0. Vincolo architetturale attuale

- [ ] 0.1 Prima delle attività successive, ripianificare questa variante per mantenere Google Sheets come archivio operativo oppure recepire una nuova decisione esplicita di adottare DynamoDB; riallineare proposta, design, delta e dipendenze.

## 1. Prerequisiti e contratto

- [ ] 1.1 Verificare l'integrazione di `bind-admin-actions-to-request-instance` e riallineare i suoi delta prima di modificare gli stessi requisiti.
- [ ] 1.2 Definire `RequestRepository`, chiavi canoniche, versione, esiti di mutazione, registrazione azioni e outbox; mappare tutti i lettori e scrittori esistenti.
- [ ] 1.3 Definire limiti di dimensione e budget dei retry, con errori recuperabili senza conferme false.

## 2. Repository transazionale

- [ ] 2.1 Implementare adapter DynamoDB iniettabile, configurazione, SDK e schema di chiavi active/request/action/outbox.
- [ ] 2.2 Implementare creazione atomica e recupero dell'esito per azione già committata.
- [ ] 2.3 Implementare join con insieme utenti, versioni, retry su conflitto e conteggio restituito dal repository.
- [ ] 2.4 Implementare transizioni condizionali su istanza, stato e messaggio corrente, con rilascio atomico della chiave attiva.
- [ ] 2.5 Portare metadati, cronologia, resend e registrazione best-effort dei film presenti sul repository senza modificare la semantica funzionale.

## 3. Proiezione e infrastruttura

- [ ] 3.1 Implementare l'outbox per lo Sheet e un worker con un solo writer, upsert per request_id e riconciliazione dopo append ambiguo.
- [ ] 3.2 Aggiungere risorse Serverless per tabella, conservazione dati, backup, invocazione del worker e IAM minimo; mantenere i test di configurazione offline.
- [ ] 3.3 Aggiungere metriche su conflitti, errori e ritardo della proiezione senza loggare credenziali o payload personali completi.

## 4. Migrazione e rollback

- [ ] 4.1 Implementare export/import idempotente con dry-run e report di duplicati aperti, senza fusione automatica.
- [ ] 4.2 Documentare manutenzione, drenaggio del vecchio writer, snapshot finale, confronto di conteggi e switch; impedire doppia autorità Sheet/DynamoDB.
- [ ] 4.3 Preparare procedura di riconciliazione inversa per rollback e documentare che lo Sheet non è più modificabile come fonte operativa.
- [ ] 4.4 Confrontare i delta con `remove-tmdb-and-credits`: conservare i metadati IMDb già previsti e non reintrodurre requisiti TMDB durante la sincronizzazione.

## 5. Verifica e integrazione

- [ ] 5.1 Testare con due istanze di repository sullo stesso fake transazionale: doppia creazione, due join, join contro chiusura e due chiusure.
- [ ] 5.2 Testare commit con risposta persa, riconsegna dopo cold start/chiusura, versioni di proiezione fuori ordine e indisponibilità Sheets.
- [ ] 5.3 Testare import ripetuto, collisioni che bloccano lo switch, preservazione dello storico e lettura paginata della cronologia.
- [ ] 5.4 Eseguire `npm run check` senza autenticazione Serverless e validare OpenSpec; integrare via PR a `develop` con `Quality checks` riusciti.
- [ ] 5.5 Prima del passaggio operativo, verificare in staging le condizioni transazionali reali e provare il piano di migrazione; eseguire una release di produzione soltanto nel flusso autorizzato `develop` → `main`.
