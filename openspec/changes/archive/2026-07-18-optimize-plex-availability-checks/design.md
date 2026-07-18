## Context

`add-plex-library-check` introduce un indice IMDb in memoria, costruito paginando tutte le librerie autorizzate, e un refresh completo forzato alla conferma. In un processo di polling la cache tende a sopravvivere, mentre su AWS Lambda ogni container possiede una cache indipendente e può essere eliminato in qualsiasi momento. Un cache miss o un refresh forzato può quindi produrre una pausa visibile senza alcun feedback Telegram.

Uno spike read-only del 18 luglio 2026 su Matflix Plex Server ha verificato che `/library/sections/{id}/all?guid=...` restituisce zero risultati per `tt0499549` in tutti i formati IMDb provati, nonostante Avatar sia presente. Lo stesso server, interrogato con `/library/sections/{id}/all?title=Avatar&includeGuids=1`, ha restituito due candidati nella libreria corretta, uno con IMDb ID esatto, in 5–163 ms per sezione. La ricerca testuale è quindi utile per restringere rapidamente i candidati ma non può dimostrare da sola l'assenza, soprattutto con titoli localizzati diversamente.

Questa change dipende dai contratti e dai vincoli di sicurezza di `add-plex-library-check` e non li sostituisce.

## Goals / Non-Goals

**Goals:**

- Dare all'utente feedback immediato durante lookup IMDb e controllo Plex.
- Rendere rapido il caso positivo comune senza sacrificare il match esatto per IMDb ID.
- Conservare un fallback autorevole per titoli localizzati o non trovati dalla ricerca rapida.
- Limitare a cinque secondi il tempo totale speso per una verifica Plex.
- Comunicare chiaramente `unknown` e mantenere la richiesta fail-open.
- Evitare timeout ripetuti nello stesso container dopo un guasto recente.
- Evitare il refresh completo obbligatorio quando esiste un esito recente.

**Non-Goals:**

- Dichiarare un contenuto presente usando soltanto titolo o anno.
- Usare la ricerca globale Plex o leggere librerie non autorizzate.
- Introdurre DynamoDB, S3, Redis o una cache condivisa tra container.
- Garantire che le cache in memoria sopravvivano ai cold start Lambda.
- Nascondere all'utente che la verifica Plex non è riuscita.
- Modificare contenuti o configurazione sul server Plex.

## Decisions

### 1. Fast path per titolo confinato alle section autorizzate

Il client espone una ricerca paginata per titolo sulla singola section tramite `/library/sections/{id}/all?title=<testo>&includeGuids=1`. Le section del tipo richiesto vengono interrogate con la stessa concorrenza massima 3 già usata dall'inventario.

Il testo inviato è il titolo originale dell'utente normalizzato solo quanto necessario per una query URL; non viene usato come identità. Ogni candidato viene verificato con la normalizzazione IMDb esistente. Appena tutte le section hanno risposto, i soli match esatti vengono convertiti negli stessi `InventoryItem` usati dal percorso completo, preservando copie multiple e dettagli serie.

Alternativa scartata: filtro `guid=`. Lo spike sul server reale ha restituito zero risultati per GUID moderno, legacy e ID nudo. Alternativa scartata: ricerca globale `/hubs/search`, perché leggerebbe anche librerie escluse dalla whitelist.

### 2. Il fast path prova la presenza, non l'assenza

Un match IMDb esatto trovato tra i candidati è definitivo. Zero match non è definitivo perché Plex può usare un titolo localizzato o differente. In quel caso l'adapter consulta l'inventario completo valido; se manca o è scaduto, tenta il refresh completo.

Questa struttura mantiene l'invariante “nessun falso positivo per titolo” e conserva la copertura dell'inventario per evitare falsi negativi. Nei casi positivi compatibili con la ricerca testuale evita di scaricare l'intero catalogo.

### 3. Un solo budget temporale di cinque secondi

`find` crea un segnale di cancellazione con scadenza a cinque secondi e lo propaga a fast path, fallback, paginazione e caricamento dei dettagli necessari. I timeout per singola richiesta non possono estendere il budget totale. Se il budget termina prima di un esito autorevole, `find` restituisce `unknown`.

Il client accetta un `AbortSignal` esterno e lo combina con eventuali timeout difensivi locali. Le richieste ancora in corso vengono cancellate: non basta risolvere anticipatamente una `Promise.race`, che lascerebbe traffico e lavoro in background dentro Lambda.

Alternativa scartata: mantenere soltanto cinque secondi per ogni pagina, perché il tempo totale crescerebbe con il numero di chiamate.

### 4. Cooldown degli errori locale al processo

Dopo `unknown`, l'adapter conserva `unavailableUntil = now + 60_000`. Durante il cooldown restituisce immediatamente `unknown` con una ragione diagnostica sicura senza contattare Plex. Un refresh riuscito cancella lo stato.

Il cooldown è volutamente in memoria: riduce il doppio timeout ricerca/conferma nello stesso container senza aggiungere infrastruttura. Container diversi possono comunque effettuare un tentativo ciascuno; questa è una limitazione accettata e coperta dal budget complessivo.

### 5. Cache di esiti recenti per IMDb ID

L'adapter conserva per due minuti l'ultimo `AvailabilityResult` per coppia `(type, imdbId)`. `present` e `absent` recenti possono essere riutilizzati alla conferma; `unknown` è governato anche dal cooldown. La cache è best-effort e non modifica il contratto: un nuovo container semplicemente esegue un nuovo controllo.

Il callback non usa più `forceRefresh: true` incondizionato. Richiede invece un controllo normale, che riusa l'esito recente o esegue nuovamente fast path e fallback se necessario. Si accetta una finestra massima di due minuti in cui un contenuto aggiunto dopo il primo controllo può non essere rilevato alla conferma.

Alternativa scartata: inventario completo forzato a ogni click, perché impone latenza e carico sproporzionati rispetto alla breve finestra tra ricerca e conferma.

### 6. Messaggi Telegram persistenti come storico del percorso

Prima di `findContent`, il message handler invia `🔎 Cerco il titolo e controllo se è già disponibile su Plex…`. Il messaggio non viene modificato né cancellato. Al termine, l'handler invia un nuovo messaggio con:

- `present`: dettagli Plex;
- `absent`: conferma e tastiera inline;
- `unknown`: avviso non tecnico, conferma e tastiera inline;
- titolo non risolto: prompt di correzione.

Questa sequenza lascia visibili ricerca, decisione e risultato come storico del percorso logico del bot.

Alla pressione di “Richiedi”, il callback viene risposto immediatamente, la tastiera inline del messaggio di conferma viene rimossa per impedirne il riuso e il testo originale resta visibile. Il bot invia quindi `⏳ Sto inoltrando la richiesta…` come nuovo messaggio e, al termine, un ulteriore messaggio che distingue creazione, accodamento e disponibilità sopraggiunta. Se il controllo usato è `unknown`, il testo finale ricorda che Plex non è stato verificato.

### 7. Messaggi generici all'utente, ragioni nei log

Il testo utente per il controllo iniziale è: `⚠️ In questo momento non riesco a verificare se il contenuto è già disponibile su Plex. Puoi comunque inoltrare la richiesta: non verrà bloccata.`

Timeout, rete, HTTP, risposta non valida, mismatch server e libreria non valida non vengono distinti nel testo Telegram. La diagnostica interna registra tipo di percorso (`fast`, `inventory`, `recent`, `cooldown`), durata, esito e `PlexFailureReason`, senza token, query completa, base URL, machine ID o section ID.

## Risks / Trade-offs

- **Titolo Plex diverso dal titolo utente** → il fast path può non trovare candidati, ma il fallback completo preserva la correttezza.
- **Titoli molto comuni producono molti candidati** → paginare i candidati e verificare sempre l'IMDb ID; il budget totale limita il costo.
- **Inventario grande non completato entro cinque secondi** → restituire `unknown`, informare l'utente e consentire comunque la richiesta.
- **Cache Lambda non condivisa** → trattare cache e cooldown come best-effort; ogni container mantiene comunque il proprio budget massimo.
- **Contenuto aggiunto nei due minuti tra ricerca e conferma** → accettare la breve staleness; l'amministratore può deduplicare e una futura query IMDb server-side affidabile potrebbe ripristinare un secondo controllo economico.
- **Rimozione della tastiera Telegram fallita** → mantenere comunque il messaggio nello storico e proseguire con avanzamento e risultato; la risposta al callback limita il feedback duplicato lato client.
- **Errore di configurazione ripetuto** → cooldown locale più log sicuro; il fail-open preserva la disponibilità del bot.

## Migration Plan

1. Completare e sincronizzare `add-plex-library-check`, che fornisce il contratto `PlexAvailability`, il client sicuro e il formatter.
2. Aggiungere test del client con fixture per ricerca per titolo, candidati omonimi, paginazione e whitelist.
3. Introdurre budget, cancellazione, cooldown ed esiti recenti con clock e fetcher iniettati nei test.
4. Integrare messaggi persistenti di avanzamento e testi `unknown` nei due handler, disattivando le tastiere inline già utilizzate senza cancellare il testo.
5. Eseguire `npm run check`; non eseguire comandi Serverless locali, che la policy corrente riserva al production release workflow autenticato.
6. Rilasciare feature branch → `develop`, verificare su staging con Plex sano e irraggiungibile, quindi usare il normale processo release `develop` → `main` soltanto dopo approvazione.

Rollback: ripristinare la versione precedente tramite revert su `develop` e normale release. Non esistono migrazioni dati né scritture Plex da annullare.

## Open Questions

- Validare con metriche di staging se cinque secondi di budget totale e due minuti di validità dell'esito recente offrono il compromesso desiderato; entrambi restano costanti applicative modificabili senza cambiare il contratto esterno.
