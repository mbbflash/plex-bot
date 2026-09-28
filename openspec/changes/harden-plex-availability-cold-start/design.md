## Context

`CachedPlexAvailability` (`src/infrastructure/plex-availability.ts`) viene creato una volta per container Lambda (`src/index.ts`) e mantiene tre cache in memoria:

- l'inventario IMDb completo delle librerie autorizzate (TTL 10 minuti);
- gli esiti recenti dei controlli (`resultTtlMs`, 2 minuti);
- lo stato di fallimento (`unavailable`, `cooldownMs` 60 s).

Oggi `find()` crea un solo `AbortSignal.timeout(budgetMs = 5 000)` per l'intero controllo. Poiché nessun chiamante passa `title`, la ricerca rapida (`fastMatches`) non parte mai. Ogni controllo in un container freddo segue quindi questo percorso:

1. risoluzione dell'endpoint (circa 0,6 s a freddo);
2. `verifyServer`;
3. `validateSections`;
4. `sectionItems` paginato per ogni libreria film e serie, con concorrenza 3;
5. `episodes` della serie trovata.

La promessa di aggiornamento (`refreshPromise`) riceve il segnale del primo chiamante. Quando quel budget scade, l'aggiornamento viene interrotto e non salva nulla. Il `catch` di `find()` imposta poi `unavailable` per 60 s qualunque sia la causa, compreso il timeout.

Chiamanti di `find()`:

- `src/bot/series-card.ts` (`check`): scheda della serie ("👍 Sì, è questa", "⬅️ Indietro") e scheda della stagione (griglia, pulsanti legacy, risposta con il numero di stagione in `message-handler.ts`);
- `src/bot/handlers/callback-query-handler.ts` (`submitRequest`): conferma di film, serie e stagioni. Le stagioni usano `skipRecent` per rileggere gli episodi.

Vincoli:

- **Lambda** `nodejs24.x` in `eu-central-1` con timeout di 12 s (`serverless.yml`). Dopo il controllo la conferma deve ancora leggere e scrivere sullo Sheet e rispondere su Telegram. Il budget del controllo deve lasciare questo margine.
- **Congelamento del container.** Dopo il ritorno dell'handler il container viene congelato: il lavoro in background riprende solo alla successiva invocazione nello stesso container, e i timer scaduti nel frattempo scattano al risveglio.
- **Titolo IMDb.** `ImdbAdapter` (`src/infrastructure/imdb.ts`) memorizza in `metadataCache` titolo e anno IMDb/originali al momento della ricerca. Il titolo può non coincidere con il titolo localizzato su Plex, per questo l'inventario resta il riferimento autorevole.
- **Timeout per richiesta.** `PlexClient` ha già un timeout di 5 s per singola richiesta HTTP e un budget di 1 s per la discovery. Restano invariati.
- **Fail-open.** Con `unknown` la richiesta resta sempre possibile; i testi non cambiano.

Misura locale del 2026-09-29, con credenziali di sviluppo e istanze nuove (equivalenti a un container freddo), su `tt26545992`:

- senza titolo: percorso `inventory`, `present` in 4,75 s, di cui 4,57 s di aggiornamento dell'inventario (2.723 film, 204 serie) e circa 0,5 s di risoluzione dell'endpoint. È appena sotto il vecchio budget di 5 s;
- con il titolo IMDb ("Lanterns"): percorso `fast`, `present` in 0,5 s.

## Goals / Non-Goals

**Goals:**

- Il primo "👍 Sì, è questa" in un container freddo, con Plex online e sano, restituisce `present` o `absent` invece di `unknown`.
- Un timeout a freddo non condanna i controlli successivi nello stesso container a un minuto di `unknown`.
- Il lavoro già svolto per caricare l'inventario non va perso quando scade il budget di un singolo controllo.
- I log permettono di distinguere un timeout a freddo da un Plex davvero lento o irraggiungibile.

**Non-Goals:**

- Warm-up proattivo del container o dell'inventario (vedi D6).
- Cache condivisa tra container.
- Modifiche al timeout Lambda, ai testi o al flusso utente.
- Modifiche a `/status` e al suo budget di 5 s.

## Decisions

### D1. Titolo IMDb solo dalla cache, senza rete

Si aggiunge al provider dei metadati una lettura sincrona della sola cache, per esempio `LocalizedMetadataProvider.cached(imdbId, type): AvailableLocalizedContentMetadata | undefined`. `ImdbAdapter` la implementa leggendo `metadataCache`. `series-card.ts` e `submitRequest` passano `{ title }` a `find()` quando il titolo è presente.

- Il caso osservato è proprio quello favorevole: la ricerca della serie e il "Sì, è questa" avvengono di solito nello stesso container, a pochi secondi di distanza, e `search()` ha già messo in cache i metadati.
- _Alternativa scartata:_ chiamare `imdbMetadataProvider.find()` prima del controllo. Senza cache costa fino a 5 s di rete (`IMDB_TIMEOUT_MS`) sul percorso critico, cioè proprio il tempo che si vuole risparmiare.
- _Alternativa scartata:_ mettere il titolo nel `callback_data`. Il limite di 64 byte non lo consente in modo affidabile.
- La ricerca rapida trova il contenuto solo se Plex usa lo stesso titolo (spesso sì, per titoli originali). Negli altri casi si passa comunque all'inventario: il guadagno è opportunistico, la correttezza non cambia.

### D2. Budget del controllo a 8 s

`budgetMs` passa da 5 000 a 8 000 ms. Il budget vale sia per le schede sia per la conferma: un solo valore mantiene semplici la policy e la spec.

- Nel caso peggiore della conferma di un film a freddo servono 8 s di controllo più lo Sheet (`getRow`, poi `append` o `update`, di solito sotto 1,5 s) e due o tre chiamate Telegram. Il totale resta sotto i 12 s della Lambda.
- _Alternativa considerata:_ 9 s. Lascia circa 3 s per lo Sheet e Telegram, troppo pochi se lo Sheet è lento. Se servisse più margine è preferibile alzare il timeout Lambda (vedi Open Questions).
- _Alternativa considerata:_ budget diversi per scheda e conferma. Si rinuncia: dopo la scheda la conferma trova quasi sempre l'inventario caldo, quindi il budget conta davvero solo per il primo controllo.

### D3. Aggiornamento dell'inventario staccato dal chiamante

`inventory()` avvia `refresh()` con un segnale proprio, `AbortSignal.timeout(refreshBudgetMs = 9 000)`, e non con quello del chiamante. Il chiamante attende `Promise.race` tra l'aggiornamento condiviso e l'abort del proprio segnale:

```
caller A (budget 8 s) ──┐
                        ├─ race ─► refreshPromise (budget 9 s, unico per processo)
caller B (budget 8 s) ──┘                     │
                                              └─► success: this.cached = …, this.unavailable = undefined
                                                  failure: log; cooldown se non è un timeout
```

- `refreshPromise` resta unico per processo, come oggi: i chiamanti concorrenti si agganciano.
- A `refreshPromise` va sempre collegato un gestore (`.catch` che registra l'evento), così un fallimento senza chiamanti in attesa non produce un `unhandledRejection`, che in Lambda farebbe fallire l'invocazione.
- Un aggiornamento completato imposta la cache e azzera `unavailable`. Un aggiornamento fallito per una causa diversa dal timeout imposta il cooldown standard, perché è un'informazione affidabile su Plex.
- Il budget proprio di 9 s parte dall'avvio dell'aggiornamento. Se il controllo ha già speso circa 1 s nella ricerca rapida, l'aggiornamento dispone comunque del suo tempo pieno.
- _Limite noto:_ se l'handler termina prima dell'aggiornamento, il container viene congelato. Al risveglio il timer da 9 s è probabilmente già scaduto e l'aggiornamento fallisce per timeout, senza cooldown e senza danni. Il beneficio si ottiene quindi solo mentre l'invocazione è attiva: per esempio durante la conferma, dove dopo il controllo lo Sheet lavora ancora, o quando più controlli si sovrappongono.
- _Alternativa scartata:_ attendere l'aggiornamento pendente alla fine dell'handler Lambda (`src/index.ts`). Allunga l'invocazione anche quando l'utente ha già avuto la risposta, e lega l'handler HTTP a un dettaglio dell'infrastruttura Plex. Si potrà riconsiderare se i log mostreranno che D2 e D3 non bastano.

### D4. Cooldown per causa

Nel `catch` di `find()`:

| Causa                                                                                               | Cooldown                     |
| --------------------------------------------------------------------------------------------------- | ---------------------------- |
| `timeout` con `refreshPromise` ancora in corso                                                      | nessuno                      |
| `timeout` senza aggiornamento in corso                                                              | `timeoutCooldownMs` = 15 000 |
| `network`, `http`, `invalid-response`, `server-mismatch`, `invalid-library` (auth fallita = `http`) | `cooldownMs` = 60 000        |

- Senza cooldown, il controllo successivo durante un aggiornamento in corso attende lo stesso aggiornamento (D3), senza nuove richieste di inventario verso Plex. Il carico su Plex non aumenta.
- Il cooldown breve sui timeout "caldi" protegge l'utente da attese ripetute di 8 s quando Plex è davvero lento, senza bloccarlo per un minuto dopo un singolo rallentamento.
- Il cooldown di 60 s resta per gli errori immediati o strutturali, per i quali un nuovo tentativo a breve non cambierebbe l'esito.
- _Alternativa scartata:_ eliminare del tutto il cooldown sui timeout. Con Plex irraggiungibile ma senza errori di rete immediati (pacchetti scartati), ogni pressione costerebbe 8 s.

### D5. Errori della ricerca rapida non bloccanti

In `fastMatches`, `verifyServer` e `validateSections` continuano a far fallire il controllo: un errore lì farebbe fallire anche l'inventario, che usa gli stessi passaggi. Un errore di `searchSection` diverso dall'abort del budget viene invece trattato come "nessun match" per quella libreria, e il controllo prosegue verso l'inventario. Così un endpoint di ricerca capriccioso non degrada un controllo che l'inventario potrebbe risolvere.

### D6. Warm-up: valutato e rinviato

| Opzione                                                                         | Pro                                                 | Contro                                                                                                                                                           |
| ------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Avviare l'aggiornamento durante l'init del modulo                               | Parte prima possibile nel container nuovo           | Carico su Plex a ogni cold start, anche per `/start` o `/status`; l'init ha un proprio limite di 10 s ed è fatturato; errori all'init sono più delicati          |
| Ping periodico (EventBridge, per esempio ogni 5 minuti) che scalda l'inventario | Container quasi sempre caldo                        | Nuova infrastruttura e nuovo evento da distinguere dagli update Telegram; scalda un solo container, non quelli creati dalla concorrenza; carico costante su Plex |
| Pre-caricamento al messaggio di ricerca della serie                             | Mirato: il "Sì, è questa" arriva pochi secondi dopo | Senza attesa, il congelamento lo rende inefficace; con attesa, rallenta la scheda IMDb che oggi non tocca Plex                                                   |

Raccomandazione: nessun warm-up in questa change. Con la ricerca rapida (D1), il budget a 8 s (D2) e l'assenza di cooldown a freddo (D4), il caso osservato dovrebbe risolversi. La diagnostica (D7) dirà se serve altro.

### D7. Diagnostica

- `PlexAvailabilityDiagnostic` guadagna `awaitedRefresh: boolean`: indica se il controllo ha dovuto attendere un aggiornamento dell'inventario.
- Nuovo evento `Plex inventory refresh` con `durationMs`, `status` (`ok` | `failed`), `reason` in caso di errore e il numero di elementi per tipo. Non contiene token né URL.
- Con questi eventi, un timeout a freddo appare come `path: 'inventory'`, `reason: 'timeout'`, `awaitedRefresh: true`, seguito da un `Plex inventory refresh` completato poco dopo oppure fallito per timeout al risveglio del container.

## Risks / Trade-offs

- [La conferma di un film a freddo con Sheet lento supera i 12 s della Lambda] → 8 s lasciano circa 4 s. Dopo il rilascio si misurano le durate dai log; se necessario si alza il timeout Lambda in una change separata (vedi Open Questions).
- [Un aggiornamento staccato continua a interrogare Plex dopo che l'utente ha già ricevuto `unknown`] → È una sola richiesta di inventario per processo, già prevista oggi. Il budget proprio di 9 s la limita.
- [Rigetti non gestiti dal promise staccato] → Il gestore viene collegato sempre al momento della creazione, e un test lo verifica con un aggiornamento fallito senza chiamanti in attesa.
- [Il titolo IMDb in cache porta a candidati sbagliati] → Nessun rischio di falso positivo: la presenza richiede sempre l'IMDb ID esatto. Il costo di un titolo inutile è solo una ricerca in più per libreria.
- [Un timeout a freddo senza cooldown seguito da Plex davvero giù] → I controlli successivi si agganciano all'aggiornamento; quando fallisce per causa non-timeout scatta il cooldown di 60 s, quando fallisce per timeout il ciclo successivo applica il cooldown breve.
- [L'ipotesi del timeout a freddo non è confermata dai log] → Le modifiche sono utili anche in caso contrario, perché riducono il costo di ogni controllo a freddo. La diagnostica rende verificabile la prossima occorrenza.

## Migration Plan

1. Implementazione su un branch `agent/…` da `develop`, poi `npm run check` e PR verso `develop`.
2. Rilascio con la PR `develop` → `main` e il workflow `CI/CD` (`Deploy production`).
3. Verifica dopo il deploy:
   - subito dopo il rilascio, quindi con container freddi, cercare una serie presente e premere "👍 Sì, è questa": la scheda deve mostrare la copertura Plex;
   - in CloudWatch (`/aws/lambda/plex-bot-prod-…`, `eu-central-1`) controllare gli eventi `Plex availability` e `Plex inventory refresh` del primo controllo: `path`, `durationMs`, `awaitedRefresh`.
4. Rollback: revert su `develop` e nuova release. Non ci sono dati persistenti né formati di callback da migrare.

## Open Questions

- Il timeout Lambda va alzato (per esempio a 15 s) per dare più margine alla conferma a freddo? Telegram tollera webhook più lenti, e API Gateway REST arriva a 29 s. Si decide dopo aver letto le durate reali nei log.
- I log CloudWatch del 2026-09-29 confermano davvero `reason: 'timeout'` sul percorso `inventory`? Serve un accesso AWS (console o CLI) da parte dell'utente. La risposta non blocca questa change, ma potrebbe cambiare le priorità tra D2, D3 e D4.
