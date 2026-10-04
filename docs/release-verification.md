# Verifiche operative residue

**Stato aggiornato:** il nuovo tentativo del deploy 37221440515 ha completato
migrazione Sheets, distribuzione della release #73 e registrazione del menu
Telegram. Tutte le 74 righe hanno un ID; backup `1036259264`, intestazioni e
`season_contexts` sono presenti. La verifica finale 37224902104 si è fermata
durante i controlli delle risorse AWS, da diagnosticare prima della chiusura.
Vedere [production-release-blocker.md](production-release-blocker.md).

Riconciliazione del 4 ottobre 2026: le implementazioni elencate sono già in
`main`, incluse nella release #58 o in release precedenti. L'ultimo workflow
CI/CD di `main` (36498395100) ha completato Quality checks, Deploy production
e Register Telegram commands. Questo non sostituisce uno smoke test live.
Questa checklist conserva le verifiche non documentate nei vecchi change,
senza riaprire attività di sviluppo già concluse.

La release è stata autorizzata il 4 ottobre 2026. Eseguire questi controlli
dopo aver risolto il blocco dei permessi e completato il deploy attraverso CI.
Non segnare verifiche come riuscite senza evidenza.

- [ ] Verificare Lambda `plex-bot-prod` in `eu-central-1`, API Gateway e webhook
      Telegram, senza stampare credenziali.
- [ ] Verificare che il menu Telegram non contenga `/crediti`, e che ricerca,
      conferma film/serie, accodamento e `/richieste` funzionino con metadati IMDb
      disponibili e non disponibili.
- [ ] Verificare preview IMDb italiana, filtri, paginazione, aggiornamento dello
      stesso messaggio e nuova richiesta su Telegram.
- [x] Verificare le intestazioni Sheets `title`, `year`, `content_type` e
      `metadata_updated_at`, secondo `request-metadata-sheet-migration.md`.
- [ ] Verificare Plex per film e serie, paginazione, assenza e fallback `unknown`.
- [ ] Verificare una prima scheda serie a container freddo e gli eventi
      CloudWatch `Plex availability` e `Plex inventory refresh`.

Le vecchie attività di packaging Serverless locale sono superate dal workflow
di release: la validazione ordinaria usa `npm run check` senza autenticazione.
Le verifiche TMDB, il token TMDB e l'attribuzione/crediti sono superati dalla
change `remove-tmdb-and-credits` e non devono essere reintrodotti.

- Verify `/about` (also with the bot suffix) shows the released application version, the full-history Git commit count and the deployment date in Europe/Rome as plain text.
- Verify the Telegram command menu includes `/about` after the release workflow registers commands.

- Prepare the `action_ids` Sheet header and run the immutable-snapshot collision report described in `docs/sheets-writer.md`.
- Drain previous writers, ensure no production polling process/manual edit overlaps, and verify the released bot function has reserved concurrency 1.
- Verify concurrent confirmations/joins and terminal actions, historical callback redelivery and webhook retries under throttling with persisted user counts.

- Prepare the delivery/log snapshot headers and verify legacy repair, minute schedule, cold-start retries and pending feedback described in `docs/request-log-recovery.md`.
- Verify CloudWatch delivery metrics and failure/recovery alarms independently of Telegram, and check activation/association failure recovery using one canonical admin panel.

- Prepare `season_intents` and the `season_contexts` tab; verify unchanged choices, semantic changes, expiry/cold start, explicit widening and consumed tokens after closure as described in `docs/season-request-intent.md`.
- Verify `/resend` preserves every accepted need and its user count, and confirm admin completion applies to the whole instance.
