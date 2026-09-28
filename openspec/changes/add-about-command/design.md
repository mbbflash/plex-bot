## Context

Il bot Telegram gira su AWS Lambda (nodejs24.x) ed è impacchettato con esbuild tramite Serverless Framework v4 (`serverless.yml`, `build.esbuild`). Il bundle deployato contiene **solo** il codice importato: a runtime **non** sono disponibili né la cartella `.git` né `package.json`. Qualsiasi metadato di versione, quindi, deve essere presente nel codice (costante) oppure iniettato nel bundle al momento del build.

Il modello di rilascio è già definito nella CI (`.github/workflows/ci-cd.yml`): si lavora su `develop`, si apre un PR verso `main` (con un job `release-policy` che impone `develop` come sorgente), e ogni push su `main` esegue `quality` → `deploy` (serverless) → registrazione dei comandi Telegram. Non esistono tag git nel repo.

L'app è sviluppata interamente da agenti AI ("vibecodata"): una regola di versionamento solo "consigliata" driftera, quindi va scritta esplicitamente e resa verificabile in CI.

I comandi del bot sono riconosciuti in `src/bot/handlers/message-handler.ts` tramite la helper `isCommand(text, name)` e il copy è centralizzato in `src/bot/templates.ts`. Il menu ufficiale è in `src/bot/commands.ts` (`telegramCommands`). `date-fns` è già una dipendenza.

## Goals / Non-Goals

**Goals:**

- Comando `/about` che mostra versione, build number e data di rilascio, in italiano, come testo semplice.
- Fonte unica dei metadati di versione, con fallback per dev/locale e override al build.
- Build number automatico (conteggio commit) e data di rilascio in produzione = data del deploy, senza commit-back.
- Regola di bump esplicita e un guardrail CI che la rende effettiva.

**Non-Goals:**

- Nessun versionamento automatico "semantico" derivato dai commit (l'automazione non distingue feature/fix): la scelta major/minor resta responsabilità dell'agente.
- Nessun tagging git né semver completo con patch nel messaggio utente (la patch è coperta dal build number).
- Nessuna lettura di git o `package.json` a runtime.
- Nessun commit-back sul repo da parte della CI.

## Decisions

### D1 — Fonte unica: `src/domain/app-version.ts` con override al build

Un modulo dominio espone `version` (`major.minor`), `buildNumber` e `releaseDate` (ISO). I valori derivano da costanti "define-abili" da esbuild, con fallback letterali nel codice.

Pattern: dichiarare identificatori globali (es. `__APP_VERSION__`, `__BUILD_NUMBER__`, `__RELEASE_DATE__`) sostituiti da esbuild `define`; se non definiti (dev/locale), il modulo usa i fallback. In TypeScript si dichiarano con `declare const`/`declare global` e si accede in modo difensivo (typeof-guard) così che `tsx`/jest non esplodano quando non sono iniettati.

- _Alternativa scartata — leggere `package.json` a runtime_: non è nel bundle Lambda; import statico funzionerebbe ma non porta build number né data di deploy, e mescola la versione "serverless" (2.0.0, residuo del template) con quella del bot.
- _Alternativa scartata — leggere git a runtime_: `.git` non esiste su Lambda.

### D2 — Build number = `git rev-list --count HEAD`, iniettato al build

Contatore monotòno già disponibile in git, nessun tag da mantenere. Calcolato nella pipeline (o in un piccolo script di build) e passato a esbuild `define`. Discreto nel messaggio (`build 47`), utile soprattutto come identificativo di debug quando un utente segnala un problema.

- _Alternativa scartata — build number in un file committato_: richiederebbe commit-back e manutenzione manuale.

### D3 — Data di rilascio a due livelli, senza commit-back

Due sorgenti coerenti col flusso develop→main:

- **Fallback in sorgente**: l'agente aggiorna `releaseDate` quando bumpa su `develop` (data indicativa).
- **Produzione**: al deploy su `main`, la data del deploy (`date +%Y-%m-%d`, TZ `Europe/Rome` come già impostato nel job quality) viene iniettata via `define`, così il Lambda mostra la **data reale di rilascio**.

Nessuna riscrittura di file, nessun commit-back → niente permessi `contents:write`, niente loop push→push.

- _Alternativa scartata — commit-back della data su main_: introduce loop CI (il push del commit-bot ri-triggera il workflow), richiede permessi extra e sporca la storia. L'iniezione al build ottiene lo stesso risultato osservabile.

### D4 — Configurazione esbuild in `serverless.yml`

Serverless v4 usa esbuild internamente (`build.esbuild`). Le opzioni `define` vanno fornite dove Serverless le accetta (config esbuild). Il build number e la data si passano da variabili d'ambiente calcolate nello step di deploy della CI e lette dalla config. Se la superficie di configurazione di Serverless v4 non espone `define` comodamente, il fallback progettuale è un piccolo entrypoint/script di build che invoca esbuild con i `define`, oppure la generazione del modulo `app-version` a partire dalle env prima del `deploy`. La scelta concreta va verificata in fase di implementazione (vedi Open Questions).

### D5 — Comando come gli altri, testo semplice

Nuovo ramo `isCommand(text, 'about')` in `message-handler.ts`, che invia un template da `templates.ts`. **Niente** `parse_mode` MarkdownV2: il messaggio contiene `.` e `/` (`ver 2.1`, `20/07/2026`) che altrimenti andrebbero escapati; il testo semplice è coerente con `matflixStatus`. Data formattata con `date-fns` (`format(new Date(iso), 'dd/MM/yyyy')`).

### D6 — Regola di bump in spec + `CLAUDE.md`, resa effettiva dal guardrail CI

La regola (`feat:` → minor + data; `fix:` → solo build number; `chore:`/`test:` → niente) vive nella spec `build-versioning` e in `CLAUDE.md` così ogni agente la legge. Il guardrail: un job PR che ispeziona i commit del PR e, se trova almeno un `feat:`, verifica che il diff tocchi `src/domain/app-version.ts`, altrimenti fallisce.

## Risks / Trade-offs

- **Superficie `define` di Serverless v4 non chiara** → In implementazione, verificare come Serverless v4 passa opzioni a esbuild; se scomodo, ripiegare su uno step che genera `app-version.ts` (o un file `.generated`) dalle env prima del `deploy`. In ogni caso il contratto del modulo dominio non cambia.
- **Rilevamento `feat:` nel guardrail** → dipende dalla disciplina dei conventional commit (già in uso). Il job deve considerare tutti i commit del PR (non solo l'ultimo) e gestire lo squash. Documentare che PR con feature devono includere il bump.
- **`git rev-list --count` richiede history completa** → `actions/checkout` di default fa shallow clone; il job/deploy che calcola il build number deve usare `fetch-depth: 0`.
- **Data develop ≠ data prod** → accettata by design: la data mostrata in produzione è quella del deploy (corretta per l'utente); il fallback in sorgente può essere leggermente in anticipo. Trade-off consapevole per evitare il commit-back.
- **Doppia responsabilità dell'agente (bump + data)** → mitigata dal guardrail per il bump; la data di fallback non è critica perché in prod viene sovrascritta.

## Migration Plan

1. Introdurre `src/domain/app-version.ts` con fallback `2.1` / `2026-07-20` e build number di fallback (es. `0` o `dev`).
2. Aggiungere copy `/about` in `templates.ts`, ramo in `message-handler.ts`, voce in `commands.ts`.
3. Configurare esbuild `define` (o step equivalente) in `serverless.yml`/CI per iniettare `version`, `buildNumber`, `releaseDate` al deploy; assicurare `fetch-depth: 0` dove si calcola il conteggio commit.
4. Aggiungere il job guardrail sui PR in `ci-cd.yml`.
5. Documentare la regola di bump in `CLAUDE.md`.
6. Deploy su `main`: la registrazione comandi (già in CI) espone `/about` nel menu.

Rollback: il comando `/about` è additivo e isolato; in caso di problemi si rimuove il ramo/handler e la voce di menu senza impatti sugli altri flussi. L'iniezione al build, se assente, degrada ai fallback in sorgente.

## Open Questions

- Serverless Framework v4 espone `define` esbuild direttamente in `build.esbuild`, o serve uno script di build custom? (Da verificare in implementazione; non blocca il design del modulo dominio.)
- Il guardrail deve gestire esplicitamente i merge/squash? Definire se ispeziona i messaggi dei commit del PR o il titolo/label del PR.
