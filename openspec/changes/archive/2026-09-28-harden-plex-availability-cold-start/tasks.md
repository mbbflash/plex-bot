## 1. Policy e diagnostica

- [x] 1.1 In `src/infrastructure/plex-availability.ts` estendere `PlexAvailabilityPolicy` con `refreshBudgetMs` e `timeoutCooldownMs`, e aggiornare `defaultPolicy` con `budgetMs: 8_000`, `refreshBudgetMs: 9_000` e `timeoutCooldownMs: 15_000`, mantenendo `cooldownMs: 60_000`
- [x] 1.2 Aggiungere `awaitedRefresh: boolean` a `PlexAvailabilityDiagnostic` e un logger iniettabile per l'evento `Plex inventory refresh` (`durationMs`, `status`, `reason`, numero di elementi per tipo), senza token né URL

## 2. Aggiornamento dell'inventario staccato

- [x] 2.1 Far partire `refresh()` con un proprio `AbortSignal.timeout(refreshBudgetMs)` invece del segnale del chiamante, mantenendo un solo `refreshPromise` per processo
- [x] 2.2 In `inventory()` far attendere al chiamante la corsa tra `refreshPromise` e l'abort del proprio segnale, e rigettare con un errore di timeout quando scade il budget del chiamante
- [x] 2.3 Collegare sempre a `refreshPromise` un gestore che registra l'evento di aggiornamento, salva la cache e azzera `unavailable` in caso di successo, e imposta il cooldown standard per i fallimenti non dovuti al timeout; nessun rigetto deve restare non gestito
- [x] 2.4 Test in `tests/plex-availability-cold-start.test.ts` (fake condivisi in `tests/support/plex-availability.ts`): un controllo scade durante l'aggiornamento, l'aggiornamento termina dopo e il controllo successivo usa la cache senza nuove chiamate a `sectionItems`
- [x] 2.5 Test: due controlli concorrenti condividono lo stesso aggiornamento
- [x] 2.6 Test: un aggiornamento fallito senza chiamanti in attesa non genera `unhandledRejection`

## 3. Cooldown per causa

- [x] 3.1 Nel `catch` di `find()` scegliere il cooldown in base alla causa:
  - nessuno per `timeout` con `refreshPromise` ancora in corso;
  - `timeoutCooldownMs` per `timeout` senza aggiornamento in corso;
  - `cooldownMs` per tutte le altre cause.
- [x] 3.2 Test degli scenari "Primo controllo in un container freddo", "Timeout senza aggiornamento in corso" e "Nuovo controllo durante il cooldown" della spec, usando `now` iniettato

## 4. Ricerca rapida

- [x] 4.1 In `fastMatches` trattare un errore di `searchSection` come "nessun match" per quella libreria, a meno che il segnale del controllo sia già scaduto; `verifyServer` e `validateSections` continuano a propagare l'errore
- [x] 4.2 Test: ricerca rapida che fallisce con `network` in una libreria e inventario che contiene l'ID → `present`
- [x] 4.3 Test: fallimento di `validateSections` nella ricerca rapida → `unknown`

## 5. Titolo IMDb dai chiamanti

- [x] 5.1 Aggiungere a `LocalizedMetadataProvider` (`src/domain/content-metadata.ts`) una lettura della sola cache, per esempio `cached(imdbId, type)`, e implementarla in `ImdbAdapter` leggendo `metadataCache` senza chiamate di rete; aggiornare eventuali fake nei test
- [x] 5.2 In `src/bot/series-card.ts` aggiungere `metadata` alle dipendenze della scheda e passare `{ title }` a `find()` quando il titolo è in cache, sia in `showSeriesCard` sia in `showSeasonCard`
- [x] 5.3 In `submitRequest` (`src/bot/handlers/callback-query-handler.ts`) passare il titolo in cache a `find()` per film, serie e stagioni, conservando `skipRecent` per le stagioni
- [x] 5.4 Verificare che le dipendenze di `message-handler.ts` passate a `showSeasonCard` includano `metadata`, e che `src/index.ts` non richieda altre modifiche
- [x] 5.5 Test in `tests/series-card-cached-title.test.ts` e `tests/callback-query-handler.test.ts`: con titolo in cache `find()` riceve `title`; senza titolo non viene fatta alcuna chiamata IMDb e `find()` è invocato senza `title`
- [x] 5.6 Test in `tests/imdb.test.ts`: `cached()` restituisce i metadati dopo `search()`, e `undefined` per un ID sconosciuto o di tipo diverso

## 6. Verifica

- [x] 6.1 Eseguire `npm run check` senza autenticazione Serverless
- [x] 6.2 Eseguire `openspec validate harden-plex-availability-cold-start --strict`
- [x] 6.3 Probe locale con le credenziali di sviluppo: primo controllo a freddo di `tt26545992` con e senza titolo, annotando `path`, `durationMs` e `awaitedRefresh`
- Attività originaria riconciliata: 6.4 Dopo il rilascio in produzione (a cura del workflow di release), primo "👍 Sì, è questa" a container freddo e verifica in CloudWatch degli eventi `Plex availability` e `Plex inventory refresh`

## Riconciliazione del 4 ottobre 2026

Il codice è integrato e rilasciato. Le verifiche live non documentate sono conservate in [release-verification](../../../../docs/release-verification.md); non sono dichiarate superate. Packaging locale, configurazione TMDB e crediti sono superati dalle decisioni e dalle implementazioni successive. Nessun nuovo deploy o controllo live viene attestato da questa riconciliazione.
