# build-versioning Specification

## Purpose

Definire la fonte unica dei metadati di versione, la loro iniezione nel bundle e le regole di aggiornamento verificate dalla CI.

## Requirements

### Requirement: Fonte unica dei metadati di versione

Il progetto SHALL esporre i metadati di versione da un modulo unico (`src/domain/app-version.ts`) che fornisce: la versione semver come `major.minor`, il build number e la data di rilascio in formato ISO (`aaaa-mm-gg`).

Ogni valore SHALL avere un fallback definito nel codice, usato in sviluppo/locale quando non viene iniettato al build. La versione iniziale di fallback SHALL essere `2.1` e la data iniziale `2026-10-04`.

I consumatori (comando `/about`, eventuali log) SHALL leggere questi valori solo da questo modulo e non da `.git` o `package.json` a runtime, perché nessuno dei due è presente nel bundle Lambda deployato.

#### Scenario: Valori di fallback in locale

- **WHEN** il codice gira in sviluppo senza valori iniettati al build
- **THEN** `app-version` espone la versione di fallback (`2.1`), un build number di fallback e la data di fallback (`2026-10-04`)

### Requirement: Iniezione dei metadati al build

I metadati di versione (versione, build number, data di rilascio) SHALL essere sovrascrivibili al momento del build tramite un modulo generato prima del packaging, così che il bundle deployato riporti i valori reali.

Il **build number** SHALL essere derivato da `git rev-list --count HEAD` al momento del build/deploy.

La **data di rilascio in produzione** SHALL essere la data del deploy, iniettata al build sui deploy da `main`. L'iniezione SHALL avvenire riscrivendo solamente il modulo di build nel checkout temporaneo, senza commit-back, così da non innescare loop nella CI.

#### Scenario: Build number derivato da git

- **WHEN** il build/deploy viene eseguito con la cronologia git disponibile
- **THEN** il build number iniettato è pari al numero di commit restituito da `git rev-list --count HEAD`

#### Scenario: Data di rilascio in produzione

- **WHEN** avviene un deploy su `main`
- **THEN** la data di rilascio iniettata nel bundle è la data del deploy, e solo il modulo di build nel checkout temporaneo viene aggiornato e nessun commit viene creato

### Requirement: Regola di bump della versione

Il versionamento SHALL seguire una regola esplicita, documentata sia in questa spec sia in `AGENTS.md`, così che ogni agente che modifica il codice la applichi:

- Un cambiamento di tipo feature (commit `feat:`) su `develop` SHALL incrementare la minor in `src/domain/app-version.ts` e aggiornare la data di fallback alla data corrente.
- Un cambiamento di tipo fix (commit `fix:`) SHALL NOT incrementare la minor; la sua granularità è coperta dal build number.
- Cambiamenti di tipo `chore:` o `test:` SHALL NOT incrementare la versione.

#### Scenario: Feature incrementa la minor

- **WHEN** un agente implementa una feature con un commit `feat:` partendo dalla versione `2.1`
- **THEN** aggiorna `src/domain/app-version.ts` alla versione `2.2` e imposta la data di rilascio alla data corrente

#### Scenario: Fix non incrementa la minor

- **WHEN** un agente corregge un bug con un commit `fix:` sulla versione `2.2`
- **THEN** la versione in `src/domain/app-version.ts` resta `2.2` e non viene modificata la minor

#### Scenario: Chore/test non bumpano

- **WHEN** un agente effettua solo commit `chore:` o `test:`
- **THEN** `src/domain/app-version.ts` non viene modificato

### Requirement: Guardrail CI sul bump di versione

La CI SHALL includere un job sui pull request che fallisce quando il diff del PR contiene almeno un commit `feat:` ma non incrementa realmente la versione in `src/domain/app-version.ts`.

Il controllo SHALL considerare anche il titolo del PR e le forme `feat(scope):` e `feat!:`. SHALL confrontare numericamente le versioni base/head e validare la data ISO di fallback, che non deve precedere quella della base. Il primo inserimento dei metadati SHALL consentire la versione iniziale 2.1. Un aggiornamento del titolo SHALL rieseguire il controllo.

#### Scenario: PR con feature senza bump

- **WHEN** un pull request contiene un commit `feat:` e il suo diff non incrementa la versione in `src/domain/app-version.ts`
- **THEN** il job guardrail fallisce e blocca il merge

#### Scenario: PR con feature e bump

- **WHEN** un pull request contiene un commit `feat:` e il suo diff incrementa la versione in `src/domain/app-version.ts`
- **THEN** il job guardrail passa

#### Scenario: PR senza feature

- **WHEN** un pull request non contiene commit `feat:` (solo `fix:`, `chore:`, `test:`)
- **THEN** il job guardrail passa indipendentemente dalla modifica di `src/domain/app-version.ts`
