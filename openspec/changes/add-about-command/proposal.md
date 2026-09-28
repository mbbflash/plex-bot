## Why

Il bot non espone da nessuna parte quale versione sia in esecuzione né quando è stata rilasciata. Serve a chi lo usa (per capire cosa è cambiato) e soprattutto a chi lo manutiene: quando un utente segnala un problema, non c'è modo di sapere quale build è effettivamente live in produzione. Poiché l'app è sviluppata interamente da agenti AI, serve anche una regola di versionamento esplicita e verificabile automaticamente, altrimenti la versione non verrebbe mai aggiornata in modo coerente.

## What Changes

- Nuovo comando `/about` che risponde con versione, build number e data di rilascio, in formato leggibile:
  ```
  Matflix bot ver 2.1 build 47
  rilasciato il 20/07/2026
  ```
- Nuova voce `/about` nel menu ufficiale Telegram (`telegramCommands`).
- Nuova fonte unica per i metadati di versione (`src/domain/app-version.ts`): versione semver (major.minor, si parte da `2.1`) e data di rilascio ISO come fallback per dev/locale.
- I metadati di versione (versione, build number, data di rilascio) diventano sovrascrivibili al momento del build tramite esbuild `define`, così il bundle Lambda riporta i valori reali senza dipendere da `.git` o `package.json` a runtime (nessuno dei due è presente nel bundle deployato).
- Il **build number** è derivato automaticamente da `git rev-list --count HEAD` al momento del build/deploy.
- La **data di rilascio in produzione** è la data del deploy, iniettata al build su push a `main` (senza commit-back sul repo, quindi senza rischio di loop CI).
- Regola di bump della versione, documentata sia nella spec sia in `CLAUDE.md` così che ogni agente la rispetti: un commit `feat:` su `develop` incrementa la minor e aggiorna la data; `fix:` non tocca la minor (si riflette solo nel build number); `chore:`/`test:` non incrementano nulla.
- Nuovo guardrail CI: un job sui pull request che fallisce se il diff contiene un commit `feat:` ma non modifica `src/domain/app-version.ts`.

## Capabilities

### New Capabilities

- `about-command`: comando `/about` che mostra all'utente versione, build number e data di rilascio del bot in formato testuale leggibile in italiano.
- `build-versioning`: come vengono determinati, iniettati al build e mantenuti nel tempo i metadati di versione (versione semver, build number, data di rilascio), inclusa la regola di bump e il guardrail CI.

### Modified Capabilities

<!-- Nessuna capability esistente cambia i propri requisiti. -->

## Impact

- **Codice**: nuovo `src/domain/app-version.ts`; nuovo ramo `/about` in `src/bot/handlers/message-handler.ts`; nuovo copy in `src/bot/templates.ts`; nuova voce in `src/bot/commands.ts`.
- **Build/Deploy**: `serverless.yml` (esbuild `define` per iniettare versione/build/data); potenziale script/step per calcolare build number e data al deploy.
- **CI**: `.github/workflows/ci-cd.yml` (nuovo job guardrail sui PR).
- **Dipendenze**: nessuna nuova; la formattazione data usa `date-fns` (già presente).
- **Documentazione**: `CLAUDE.md` (regola di bump per gli agenti).
- **Menu Telegram**: registrazione comandi già eseguita dalla CI al deploy (`telegram:register-commands`).
