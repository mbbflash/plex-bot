## Why

Il 2026-09-29, subito dopo il rilascio in produzione di `simplify-series-request-flow`, l'utente ha cercato una serie (`tt26545992`) e ha premuto "👍 Sì, è questa". La scheda Plex ha risposto "🟠 In questo momento non riesco a verificare cosa c'è su Plex…" (esito `unknown`), anche se Plex era online. Pochi minuti dopo lo stesso bot in produzione "trovava tutto subito".

Il quadro fa pensare a un timeout a freddo, seguito dal cooldown:

- in un container Lambda appena creato non c'è ancora nessuna cache. `CachedPlexAvailability.find` viene chiamato senza titolo, quindi salta la ricerca rapida e deve caricare l'inventario completo di tutte le librerie: risoluzione dell'endpoint, verifica del server, validazione delle sezioni, `sectionItems` per ogni libreria, poi gli episodi della serie trovata;
- in locale, con le credenziali di sviluppo, lo stesso percorso `inventory` impiega circa 2,8–3,4 s, di cui circa 0,6 s di risoluzione dell'endpoint. Il budget unico di 5 s lascia poco margine a un container freddo in `eu-central-1`;
- quando il budget scade, l'aggiornamento dell'inventario viene abbandonato senza salvare nulla, e l'`unknown` attiva un cooldown di 60 s: per un minuto ogni controllo nello stesso container risponde subito `unknown`.

I log CloudWatch (`Plex availability`, con `path`, `status`, `durationMs`, `reason`) non sono stati consultati, perché l'AWS CLI non è disponibile in locale. L'ipotesi è quindi forte ma non ancora confermata. La modifica rende comunque il controllo più robusto proprio nel caso più visibile: il primo utilizzo dopo un deploy o dopo un periodo di inattività.

## What Changes

- **Ricerca rapida con il titolo IMDb già noto.** I controlli interattivi (scheda della serie, scheda della stagione, conferma della richiesta) passano a `find()` il titolo IMDb se è già in cache nel processo. Così si prova prima la ricerca per titolo nelle librerie autorizzate, e l'inventario completo resta il fallback autorevole. Il titolo non viene mai recuperato via rete sul percorso critico: se manca, il controllo procede come oggi.
- **Budget interattivo più ampio.** Il budget complessivo di un controllo passa da 5 a 8 secondi. Resta un margine sotto il timeout Lambda di 12 s per lo Sheet e le risposte Telegram.
- **Aggiornamento dell'inventario indipendente dal chiamante.** L'aggiornamento dell'inventario ha un budget proprio (9 s dall'avvio) e non si interrompe più quando scade il budget del singolo controllo. Se termina con successo mentre il processo è ancora attivo, popola comunque la cache. I controlli successivi si agganciano all'aggiornamento in corso invece di avviarne un altro.
- **Cooldown differenziato per causa.**
  - Un timeout mentre un aggiornamento dell'inventario è ancora in corso non attiva il cooldown.
  - Un timeout senza aggiornamento in corso attiva un cooldown breve (15 s).
  - Gli altri errori (rete, HTTP, autenticazione, identità del server, librerie non valide, risposta non valida) mantengono il cooldown di 60 s.
- **Errori della ricerca rapida non bloccanti.** Un errore della sola ricerca per titolo che non sia un timeout né un errore di configurazione o identità non fa più fallire il controllo: si passa al fallback sull'inventario, entro il budget.
- **Diagnostica più esplicita.** L'evento `Plex availability` indica se il controllo ha dovuto attendere un inventario freddo. Un nuovo evento registra durata ed esito di ogni aggiornamento dell'inventario, così il prossimo incidente si potrà confermare dai log.
- **Comportamento fail-open invariato.** Con `unknown` la richiesta resta sempre possibile e il testo mostrato all'utente non cambia.

Non-goal:

- warm-up proattivo (all'avvio del container o con un ping periodico): è valutato nel design e rinviato, finché i log non ne dimostrano la necessità;
- cache condivisa tra container (DynamoDB, S3, ElastiCache): la correttezza continua a non dipendere dalla cache;
- modifiche a testi, pulsanti o flusso delle richieste;
- modifiche a `/status` (`plex-server-status`), che ha un budget proprio.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `plex-availability`:
  - la ricerca rapida usa il titolo IMDb già noto invece del testo digitato dall'utente;
  - il budget complessivo passa da cinque a otto secondi;
  - l'aggiornamento dell'inventario ha un budget proprio e può completarsi dopo la scadenza di un singolo controllo;
  - il cooldown dopo `unknown` dipende dalla causa e non scatta mentre un aggiornamento dell'inventario è in corso;
  - un errore della sola ricerca rapida ripiega sull'inventario.

`request-lifecycle` e `season-requests` non cambiano nei requisiti: i controlli restano uno per pressione, entro il budget complessivo, e l'esito `unknown` resta fail-open con gli stessi messaggi.

## Impact

- `src/infrastructure/plex-availability.ts`: policy (`budgetMs`, nuovi `refreshBudgetMs` e `timeoutCooldownMs`), aggiornamento separato dal segnale del chiamante, cooldown per causa, ripiego della ricerca rapida, diagnostica. Per restare nel limite di 300 righe, policy e diagnostica passano in `plex-availability-policy.ts` e le funzioni pure sui metadati Plex in `plex-metadata.ts`.
- `src/domain/content-metadata.ts` e `src/infrastructure/imdb.ts`: lettura della sola cache dei metadati IMDb, senza rete.
- `src/bot/series-card.ts` e `src/bot/handlers/callback-query-handler.ts`: passaggio del titolo in cache a `find()`. Il messaggio stagionale in `message-handler.ts` riceve il titolo tramite `showSeasonCard`.
- `tests/plex-availability.test.ts`, i nuovi `tests/plex-availability-cold-start.test.ts`, `tests/plex-metadata.test.ts` e `tests/series-card-cached-title.test.ts`, e i test dei flussi della conferma.
- Nessuna nuova dipendenza e nessuna modifica a `serverless.yml`: il timeout Lambda resta 12 s.
- Deploy tramite il normale rilascio `develop` → `main`. Dopo il rilascio, verificare nei log CloudWatch gli eventi `Plex availability` del primo controllo a freddo.
