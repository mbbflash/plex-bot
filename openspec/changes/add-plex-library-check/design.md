## Context

Il bot è una Lambda Node.js 24/TypeScript esposta come webhook Telegram. Il flusso corrente risolve il testo dell'utente in un ID IMDb, mostra un pulsante di conferma e, al callback, deduplica o salva la richiesta sul Google Sheet. Gli handler ricevono già adapter esterni tramite dependency injection, quindi Plex può essere aggiunto senza accoppiare il dominio a HTTP.

Il server Plex dell'utente è `Matflix Plex Server` ed è raggiungibile tramite Plex Remote Access. Sul server esistono più librerie; il catalogo valido per il bot deve essere una whitelist stabile e non “tutte le risorse visibili dal token”. In base alle decisioni esplorate, la configurazione iniziale prevista include:

- film: `Corti`, `Disney + Pixar`, `Film e Animazione`;
- serie: `Anime / Cartoni`, `One Pace Test`, `Serie Tv`;
- escluse: `Playlist`, `Youtube` e qualsiasi futura libreria non autorizzata esplicitamente.

I nomi servono per la verifica umana e per i messaggi, ma la configurazione usa le section ID Plex. Gli ID effettivi e il `machineIdentifier` saranno rilevati in modo read-only durante la configurazione dell'ambiente, senza salvarli nel repository se considerati sensibili.

## Goals / Non-Goals

**Goals:**

- Impedire richieste e accodamenti per film o serie già presenti nelle librerie autorizzate di Matflix.
- Usare una corrispondenza esatta tramite IMDb ID, inclusi i GUID legacy.
- Garantire che il client non legga accidentalmente un altro server Plex raggiungibile con lo stesso token.
- Mostrare per i film libreria e data di aggiunta; per le serie copertura per libreria, ultimo `SxxExx`, data di quell'episodio e speciali.
- Mantenere il bot utilizzabile quando Plex è lento o non raggiungibile.
- Limitare latenza e carico sul server tramite cache, paginazione e concorrenza controllata.

**Non-Goals:**

- Modificare, scansionare, aggiornare o riprodurre contenuti su Plex.
- Cercare automaticamente altri server tramite `plex.tv/api/resources`.
- Determinare se una serie è completa rispetto a un catalogo esterno o rilevare tutti i buchi interni tra episodi.
- Usare titolo o anno come fallback per dichiarare un match positivo.
- Esporre agli utenti link diretti Plex, stato di visione, qualità, percorso dei file o altre informazioni private.
- Sincronizzare l'intero inventario in DynamoDB nella prima versione.
- Garantire che `addedAt` cambi quando un file esistente viene sostituito o aggiornato di qualità.

## Decisions

### 1. URL diretto più verifica del `machineIdentifier`

La configurazione di produzione contiene `PLEX_BASE_URL`, `PLEX_TOKEN`, `PLEX_SERVER_MACHINE_ID`, `PLEX_MOVIE_LIBRARY_IDS` e `PLEX_SHOW_LIBRARY_IDS`. Prima di una lettura del catalogo il client esegue `GET /` e confronta il `machineIdentifier` con quello atteso. Non viene implementata discovery tramite plex.tv.

Il nome server non è usato come identità perché è modificabile e non necessariamente univoco. Un mismatch produce un errore di configurazione e un risultato disponibilità `unknown`; nessuna sezione del server inatteso viene letta.

Il token è inviato soltanto nell'header `X-Plex-Token`, insieme ad `Accept: application/json` e a identificatori client stabili. URL, errori e log vengono sanitizzati per non includere query string o header segreti.

### 2. Configurazione rigorosa in produzione, disabilitabile in sviluppo

La produzione richiede tutte le variabili Plex e fallisce all'avvio se la configurazione è incompleta o le whitelist non sono liste di ID valide. Lo sviluppo usa variabili `PLEX_DEV_*`; se sono tutte assenti, viene iniettato un checker disabilitato che restituisce `unknown`, permettendo test e sviluppo del bot senza riutilizzare credenziali di produzione. Una configurazione development parziale genera invece un errore esplicito.

Le section ID configurate vengono confrontate con `GET /library/sections`: devono esistere sul server verificato e avere rispettivamente tipo `movie` o `show`. Una libreria nuova non entra automaticamente nel perimetro.

### 3. Contratto tri-state dell'adapter

Gli handler dipendono da un'interfaccia orientata al caso d'uso, non dal client HTTP:

```ts
type AvailabilityResult =
  | { status: 'present'; entries: PlexAvailabilityEntry[] }
  | { status: 'absent' }
  | { status: 'unknown'; reason: PlexFailureReason };

interface PlexAvailability {
  find(
    imdbId: string,
    type: ContentType,
    options?: { forceRefresh?: boolean }
  ): Promise<AvailabilityResult>;
}
```

`unknown` evita di confondere un errore di rete con un contenuto assente. Il `reason` è diagnostico e non contiene il token; il testo Telegram non mostra errori infrastrutturali.

### 4. Inventario esatto per GUID e cache in memoria

Per ogni section autorizzata il client pagina `GET /library/sections/{id}/all?includeGuids=1`, legge i metadati top-level e costruisce un indice per tipo:

```text
imdbId -> [{ ratingKey, title, addedAt, sectionId, sectionTitle }]
```

La normalizzazione riconosce `Guid[].id = imdb://tt...` e i GUID legacy `com.plexapp.agents.imdb://tt...?`. I record senza un ID IMDb estraibile non producono un match positivo e vengono ignorati, con diagnostica aggregata anziché log per elemento.

L'indice vive nel container Lambda per circa dieci minuti. Richieste simultanee condividono la stessa promise di refresh per evitare download duplicati; le sezioni sono caricate con concorrenza massima 3. Ogni risposta viene paginata usando start/size finché sono stati letti `totalSize` o tutti gli elementi dichiarati.

### 5. Secondo controllo con refresh forzato

Il primo controllo, subito dopo IMDb, può usare la cache. Il controllo nel callback usa `forceRefresh: true`; riutilizzare la stessa cache renderebbe inefficace la protezione contro un contenuto aggiunto tra ricerca e conferma. Se il refresh forzato fallisce, il risultato è `unknown` e il flusso continua con la deduplicazione sullo Sheet.

Questo privilegia la correttezza sul carico: ogni conferma non già bloccata rilegge l'inventario autorizzato. Se le misure reali mostrassero latenza eccessiva, una futura change potrà sostituire il refresh completo con un indice persistente o un aggiornamento incrementale.

### 6. Dettaglio film

Un record film presente contiene già `addedAt` dall'inventario. Il formatter genera un blocco per section con nome libreria e, quando valido, data assoluta italiana nel fuso `Europe/Rome` più età relativa. La data assoluta usa `Intl.DateTimeFormat`; l'età relativa può riusare Moment già presente nel progetto.

`addedAt` rappresenta la data di inserimento del metadata item nel catalogo Plex, non `originallyAvailableAt` e non necessariamente la data di sostituzione del file.

### 7. Dettaglio serie caricato on demand

L'inventario conserva il `ratingKey` dello show. Soltanto dopo un match, il client pagina `GET /library/metadata/{ratingKey}/grandchildren` per ciascuna copia della serie. Gli episodi sono raggruppati per `parentIndex`:

- `parentIndex > 0`: stagione regolare;
- `parentIndex = 0`: speciale;
- valori mancanti o non numerici: ignorati dal calcolo, senza inventare numerazioni.

Le stagioni regolari sono un insieme ordinato. L'ultimo episodio è il massimo lessicografico della coppia numerica `(parentIndex, index)`, non l'elemento con `addedAt` più recente. Il messaggio mostra l'`addedAt` di quell'episodio. Il padding `SxxExx` ha minimo due cifre ma non tronca valori maggiori, utile per alcuni anime.

Copie in librerie diverse rimangono blocchi separati per non fondere coperture differenti. Se esistono soltanto speciali, il formatter lo dichiara senza produrre un falso episodio regolare.

### 8. Integrazione nel flusso Telegram

In `searchContent`, dopo `findContent`, il bot chiama Plex. Con `present` invia il messaggio di disponibilità e non mostra la tastiera di conferma; con `absent` o `unknown` mantiene il comportamento esistente.

Nel callback utente, dopo `answerCallbackQuery` e i guard esistenti ma prima di consultare o modificare lo Sheet, viene ripetuto il controllo forzato. Con `present` il messaggio di conferma viene eliminato e vengono mostrati i dettagli; con `absent` o `unknown` prosegue la logica attuale. Callback amministrativi del log e callback `retry` non interrogano Plex.

### 9. Timeout e fail open

Ogni chiamata HTTP usa `AbortSignal.timeout` con un timeout breve e configurato nel codice. Errori HTTP, JSON invalido, timeout, mismatch identità e autenticazione fallita sono convertiti in `unknown`. Gli handler non mostrano un falso “non presente” e non bloccano la richiesta.

## Risks / Trade-offs

- **Token Plex con privilegi ampi:** Plex non fornisce necessariamente un token strettamente read-only. Mitigazione: secret nell'ambiente protetto di produzione, solo richieste GET, header mai loggato e URL senza token.
- **Plex Remote Access indisponibile:** il controllo degrada a `unknown` e il bot continua a funzionare, al costo di possibili richieste duplicate.
- **Cold start o refresh lento:** più sezioni aumentano la latenza. Mitigazione: paginazione, concorrenza 3, cache e timeout; misurare con il catalogo reale prima del rilascio.
- **Refresh forzato al callback:** aumenta il carico ma rende reale il secondo controllo. Un indice persistente è una possibile evoluzione.
- **Metadata senza IMDb GUID:** non viene effettuato un match per titolo, quindi sono possibili falsi negativi ma non falsi positivi. Verificare che le librerie usino agenti Plex moderni o GUID compatibili.
- **Numerazione alternativa di anime e speciali:** il bot riporta la numerazione memorizzata da Plex; non prova a riconciliarla con ordini TVDB/TMDB differenti.
- **`addedAt` non equivale alla data del file:** migrazioni, ricreazione libreria o sostituzioni possono rendere il valore diverso dall'effettiva copia sul filesystem; il messaggio parla di aggiunta a Plex.
- **Molte copie dello stesso contenuto:** il messaggio può crescere. Nella prima versione si accettano blocchi distinti; si applicherà comunque il limite Telegram con un formatter difensivo.

## Migration Plan

1. Implementare e verificare l'adapter con fixture JSON e fake HTTP, senza credenziali reali.
2. Recuperare in modo read-only da Matflix il `machineIdentifier` e le section ID; confermare che le whitelist corrispondano ai nomi previsti e che `Youtube` resti esclusa.
3. Configurare credenziali di sviluppo dedicate, oppure lasciare il checker disabilitato in locale e svolgere un test d'integrazione controllato senza stampare segreti.
4. Aggiungere i valori di produzione al GitHub environment `production` e alla configurazione Serverless.
5. Eseguire `npm run check` e un package build Serverless non deployante.
6. Rilasciare esclusivamente tramite pull request feature → `develop`, quindi release `develop` → `main`, seguendo i controlli del repository.
7. Verificare in produzione identità server, match film, match serie paginata, contenuto assente e comportamento fail open.

Rollback: ripristinare la versione Lambda precedente tramite il normale processo di revert e release. Non esistono migrazioni dati né scritture su Plex da annullare; le nuove variabili d'ambiente possono restare inutilizzate o essere rimosse dopo il rollback.

## Open Questions

- Nessuna decisione funzionale bloccante. Gli ID numerici reali delle sei librerie autorizzate e il `machineIdentifier` devono essere raccolti durante la configurazione, senza inserirne valori segreti negli artefatti.
