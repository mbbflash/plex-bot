## Context

Il flusso corrente identifica una richiesta esclusivamente tramite il link IMDb in `RequestRecord.id`. Dopo la change `add-plex-library-check`, una serie trovata su Plex produce un riepilogo delle stagioni e interrompe la creazione della richiesta. Questo è corretto per una richiesta dell'intera serie, ma non permette di segnalare una stagione assente o nuovi episodi di una stagione già presente.

Google Sheets rimane il database. L'utente ha già aggiunto alla prima tab una colonna nullable `season`; le righe storiche hanno la cella vuota. Il flusso Telegram non mantiene sessioni server-side e oggi ricostruisce il contesto tramite reply e `callback_data`, quindi anche il nuovo passaggio deve poter essere completato senza uno store conversazionale.

## Goals / Non-Goals

**Goals:**

- Consentire una richiesta per qualsiasi stagione, inclusa una stagione che Plex mostra già come presente.
- Conservare `id` come link IMDb canonico e usare separatamente la colonna nullable `season`.
- Rendere tutte le operazioni sullo Sheet consapevoli della coppia `(id, season)`.
- Mostrare all'utente e all'admin fino a quale episodio arriva attualmente la stagione selezionata, quando Plex può determinarlo.
- Preservare righe storiche, richieste dell'intero contenuto e comportamento fail open.

**Non-Goals:**

- Determinare da IMDb, TMDB o TVDB quanti episodi dovrebbero esistere o se una stagione è completa.
- Verificare che l'affermazione dell'utente sull'uscita di nuovi episodi sia corretta.
- Richiedere un intervallo di stagioni o singoli episodi.
- Salvare nello Sheet uno snapshot storico della copertura Plex; il riepilogo nel messaggio amministrativo è sufficiente per questa versione.
- Modificare Plex o avviare scansioni delle librerie.

## Decisions

### 1. Identità composta senza modificare la colonna IMDb

`RequestRecord` acquisisce `season?: number`. La chiave logica è `(id, normalizedSeason)`, dove una cella assente o vuota normalizza a `undefined` e rappresenta l'intero contenuto. Una stagione viene salvata come numero decimale senza padding; la presentazione usa `S${season.padStart(2, '0')}`.

`RequestStore.getRow`, `updateRequest` e `addUser` ricevono tutti la chiave composta. Questo evita che una chiusura o un accodamento per `S03` selezioni per errore la riga aperta di `S04`. Confrontare soltanto `id` o incorporare `S03` nel link IMDb sono alternative respinte perché la prima è ambigua e la seconda corrompe il dato canonico e i link esistenti.

La stagione `0` è valida e rappresenta gli speciali (`S00`). Sono accettati input equivalenti come `3`, `S03` e `stagione 3`, poi normalizzati a un intero non negativo. Valori negativi, decimali o testo ambiguo producono una nuova richiesta di input senza modificare dati.

### 2. Flusso Telegram senza stato server-side

Per una serie assente o con disponibilità sconosciuta, la conferma offre sia la richiesta dell'intera serie sia “Richiedi una stagione”. Per una serie presente, il riepilogo Plex continua a impedire la richiesta dell'intera serie ma include “Richiedi una stagione”.

Il callback iniziale contiene l'IMDb ID e genera un prompt `force_reply` che include lo stesso ID nel testo. Il message handler ricava l'ID dal messaggio a cui l'utente risponde, valida la stagione e mostra una conferma dedicata. Il callback finale codifica tipo, IMDb ID e stagione, per esempio `series-season:tt1234567:3`, restando sotto il limite Telegram di 64 byte e senza introdurre sessioni persistenti.

### 3. Presenza Plex informativa, non bloccante, per una stagione

La disponibilità di una stagione non determina se la richiesta può essere inviata. Dopo l'input, il bot mostra una delle seguenti condizioni: serie assente, stagione assente, ultimo episodio numerico della stagione, soli dati parziali oppure disponibilità non verificabile. Una stagione è considerata presente quando Plex contiene almeno un episodio con `parentIndex` uguale alla stagione selezionata; ciò non implica completezza.

Al callback finale il bot ripete `find(..., { forceRefresh: true })`. Per una richiesta stagionale il risultato aggiorna il riepilogo inviato all'admin ma non blocca la creazione o l'accodamento, anche se la stagione è presente. Per una richiesta dell'intera serie resta invece valido il blocco quando la serie è presente.

### 4. Progresso per stagione nel dominio Plex

Il riepilogo episodi viene esteso con dati indicizzati per stagione, contenenti almeno numero di stagione, conteggio degli episodi numerati e massimo `index` valido. Il riepilogo globale già usato da `formatAvailability` resta invariato. `S00` usa lo stesso calcolo per gli speciali, mentre episodi senza `parentIndex` o `index` valido non producono un falso episodio massimo.

Non viene aggiunto un catalogo esterno: “fino a E08” descrive soltanto Plex e non dichiara che `E09` esista. Quando Plex è `unknown`, il flusso continua e il log indica che la copertura non è stata verificata.

### 5. Messaggi amministrativi come fonte della chiave completa

I messaggi stagionali del log mantengono il link su una riga `Richiede:` e aggiungono `Stagione: S03`. La chiusura amministrativa estrae entrambi i valori e passa la chiave composta allo store. Le notifiche e `/richieste` presentano lo stesso `S03`; una richiesta con stagione vuota mantiene il formato attuale.

Per `/resend`, la sintassi stagionale è `/resend <imdb-id> <stagione>` (per esempio `/resend tt1234567 S03`). La sintassi legacy senza stagione seleziona soltanto una richiesta dell'intero contenuto, mai una stagione arbitraria. Il messaggio rigenerato può mostrare la copertura Plex corrente oppure ometterla se non verificabile, perché lo snapshot originale non viene memorizzato nello Sheet.

### 6. Ordine di integrazione con la change Plex

Questa change si basa sui contratti e sugli handler introdotti da `add-plex-library-check`. Quella change deve essere integrata e le sue delta spec sincronizzate prima di implementare o archiviare questa proposta; se i contratti finali differiscono, gli artefatti di questa change devono essere riconciliati prima dell'apply.

## Risks / Trade-offs

- **Una stagione presente può generare richieste senza nuovi episodi reali** → il testo chiarisce che l'utente sta segnalando possibili aggiornamenti; l'admin può declinare la richiesta.
- **La coppia composta non viene applicata in un percorso secondario** → testare esplicitamente creazione, join, update, close e `/resend` con due stagioni aperte dello stesso IMDb ID.
- **Valori Google Sheets arrivano come stringhe** → normalizzare al confine dello store e confrontare la forma canonica, includendo celle vuote e righe storiche nei test.
- **Callback o reply costruiti prima di un aggiornamento possono essere riprodotti** → validare sempre IMDb ID e stagione e ripetere il controllo Plex al callback finale.
- **Il messaggio di log conserva lo snapshot ma lo Sheet no** → accettare che `/resend` mostri lo stato corrente; aggiungere una colonna snapshot solo in una change futura se emerge un requisito di audit.
- **Conflitto con la change Plex ancora attiva** → integrare `add-plex-library-check` per prima e riesaminare le delta spec prima dell'implementazione.

## Migration Plan

1. Completare e integrare `add-plex-library-check` in `develop`.
2. Verificare che la prima tab del Google Sheet di sviluppo e produzione contenga l'header `season`; le celle storiche devono restare vuote.
3. Distribuire i cambiamenti di dominio e store insieme agli handler, così nessuna versione scrive stagioni che una versione precedente deve gestire durante lo stesso rilascio.
4. Verificare in sviluppo: serie assente, serie presente, stagione assente, stagione presente, `S00`, Plex non raggiungibile e due stagioni aperte dello stesso titolo.
5. Rilasciare tramite feature branch → `develop` e successiva release `develop` → `main` secondo le regole del repository.

Rollback: ripristinare il codice tramite il normale flusso di revert e release. La colonna `season` può restare nello Sheet; le righe stagionali create prima del rollback non saranno comprese correttamente dalla versione precedente, quindi durante un rollback operativo dovranno essere gestite manualmente fino al ripristino della funzionalità.

## Open Questions

- Nessuna decisione funzionale bloccante.
