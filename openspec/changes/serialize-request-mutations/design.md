> **Decisione attuale del progetto — 4 ottobre 2026:** mantenere Google Sheets come archivio operativo e non usare DynamoDB per ora è una scelta intenzionale. L’assenza di DynamoDB non costituisce di per sé un difetto. La soluzione transazionale descritta in questi artefatti resta una variante futura da valutare, non una migrazione approvata. Prima di applicare le attività o sincronizzare i delta, la proposta deve essere ripianificata per l’architettura Sheets attuale oppure deve esserci una nuova decisione esplicita di adottare DynamoDB.

## Context

Il percorso `getRow` → `saveRequest` e l'append testuale di `users` su Sheets non sono atomici. Più container Lambda possono operare sulla stessa chiave. Una chiusura può inoltre sovrapporsi a un join. La change dipende dagli ID introdotti da `bind-admin-actions-to-request-instance`.

## Goals / Non-Goals

**Goals:** una sola istanza aperta per chiave, nessuna iscrizione persa, transizioni condizionali e riconsegne idempotenti, storico leggibile anche quando Sheets non risponde.

**Non-Goals:** garantire atomicità con Telegram o Google Sheets; cambiare la chiave di deduplicazione; preservare lo Sheet come interfaccia di modifica diretta. La consegna admin recuperabile viene aggiunta da `recover-request-log-delivery`.

## Decisions

1. **DynamoDB come fonte autorevole.** Introdurre `RequestRepository` per tutte le operazioni applicative e ridurre `SheetRequestStore` ad adapter di importazione/proiezione. Un mutex locale non protegge altri container. Un lock DynamoDB con lease intorno a scritture Sheets non consente fencing sul foglio dopo scadenza. Limitare la concorrenza Lambda a uno riduce il throughput e non rende atomici fallimenti o retry: nessuna di queste alternative costituisce la garanzia richiesta.
2. **Record separati per chiave attiva e istanza.** Una tabella contiene puntatore `ACTIVE#<imdb>#<season-or-whole>`, istanza `REQUEST#<uuid>` con versione e utenti, registrazione `ACTION#<callback-query-id>` e operazioni outbox. Creazione: puntatore, istanza, esito azione e proiezione sono scritti insieme. Join: condizione sul puntatore e sulla versione, unione degli utenti, incremento versione, esito e proiezione insieme. Chiusura: condizione su versione, stato e messaggio corrente, aggiornamento istanza, rimozione del puntatore, esito e proiezione insieme. Una nuova istanza può nascere soltanto dopo la chiusura precedente.
3. **Retry dei conflitti con rilettura.** Dopo un conflitto rileggere lo stato autorevole e ricalcolare create/join/already-joined/closed senza riciclare uno snapshot. Limitare tentativi e durata entro il budget della funzione. Il repository restituisce l'istanza e il conteggio realmente persistiti, non `vecchiUtenti + 1`.
4. **Idempotenza durevole.** Propagare `callback_query.id` fino al repository e registrare l'esito nella stessa transazione. Mantenerlo senza TTL per non riaprire richieste tramite una vecchia riconsegna. Un nuovo clic ha un nuovo ID e può creare una nuova istanza se consentito. Usare il token transazionale anche per retry di rete immediati, ma non come unica deduplicazione: AWS ne documenta una finestra di dieci minuti. Fonte: [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis.html).
5. **Letture e limiti.** `/richieste`, arricchimento metadati, admin, `/resend` e logging dei film già presenti usano il repository. In prima versione, scansione paginata delle istanze per la cronologia, senza dipendere da indici eventualmente consistenti per mutazioni. Imporre una soglia di dimensione prima dei limiti del database: nessun troncamento silenzioso di utenti o intenzioni. Un superamento restituisce un errore recuperabile senza conferma di iscrizione.
6. **Sheet come proiezione recuperabile.** Una outbox per `request_id` registra la versione da proiettare. Un worker con un solo writer legge lo stato più recente e fa upsert per `request_id`; non appende alla cieca dopo timeout. Prima di ritentare un append ambiguo rilegge il foglio. Eventi vecchi non devono riportare lo stato indietro. Ritardo o duplicati fisici della proiezione non alterano il repository e vengono riconciliati per ID, senza promettere una transazione distribuita.
7. **Test senza credenziali.** Interfaccia di transazione iniettabile, fake condiviso tra due istanze di repository e test dell'adapter con risposte SDK simulate. Nessuna autenticazione Serverless in `npm run check`; verifica reale delle condizioni transazionali in ambiente di staging prima del passaggio operativo.

## Risks / Trade-offs

- [Migrazione e nuova dipendenza operativa] → Table on-demand con conservazione in caso di rimozione dello stack, backup e IAM minimo; importazione verificabile prima dello switch.
- [Sheet temporaneamente indietro] → Cronologia dal repository, metriche sulla coda e riconciliazione; documentare che le modifiche manuali al foglio non sono più operative.
- [Transazioni riuscite con risposta di rete persa] → Rileggere `ACTION` e restituire lo stesso esito; non creare una seconda istanza.
- [Stato committato ma invio Telegram fallito] → Non è risolto da una transazione sul database; dipendenza esplicita del lavoro successivo sull'outbox admin.

## Migration Plan

1. Distribuire il nuovo storage con lettura/scrittura applicativa ancora sul vecchio percorso e strumenti di importazione in dry-run.
2. Esportare e validare tutte le righe. Le collisioni aperte per chiave bloccano lo switch e producono un report: nessuna fusione automatica o perdita di storico.
3. Mettere le mutazioni del bot in manutenzione esplicita, drenare invocazioni precedenti e sospendere le modifiche manuali al foglio. Importare idempotentemente lo snapshot finale preservando ID, utenti, stati, timestamp e riferimenti.
4. Confrontare righe e conteggi per stato/utente, attivare il repository autorevole, avviare la proiezione e riaprire le mutazioni. Verificare due conferme concorrenti, join contro chiusura e cronologia.
5. Rollback: chiudere temporaneamente le mutazioni, riconciliare/esportare lo stato autorevole verso il foglio prima di ripristinare il vecchio writer. Non basta cambiare una variabile o distribuire un commit vecchio. Ogni release e rollback segue PR `develop` → `main`.

## Open Questions

Il dry-run deve misurare volume, dimensione massima delle righe e duplicati preesistenti. Questi sono checkpoint di migrazione, non motivi per rinviare la definizione del contratto atomico.
