# build-versioning Specification

## Purpose

Definire la fonte unica dei metadati di versione, la loro iniezione nel bundle e le regole di aggiornamento verificate dalla CI.

## Requirements

### Requirement: Fonte unica dei metadati di versione

Il progetto SHALL esporre i metadati di versione da un modulo unico (`src/domain/app-version.ts`) che fornisce: la versione semver come `major.minor.patch`, il build number e la data di rilascio in formato ISO (`aaaa-mm-gg`).

Ogni valore SHALL avere un fallback definito nel codice, usato in sviluppo/locale quando non viene iniettato al build.

I consumatori (comando `/about`, eventuali log) SHALL leggere questi valori solo da questo modulo e non da `.git` o `package.json` a runtime, perché nessuno dei due è presente nel bundle Lambda deployato.

#### Scenario: Valori di fallback in locale

- **WHEN** il codice gira in sviluppo senza valori iniettati al build
- **THEN** `app-version` espone la versione in preparazione, un build number di fallback e la data di fallback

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

### Requirement: Versioni a tre numeri e changelog

La prima sezione di `CHANGELOG.md` SHALL indicare la versione in preparazione, senza data, oppure l'ultima rilasciata, con la data. `src/domain/app-version.ts`, `package.json` e `package-lock.json` SHALL riportare lo stesso numero.

Rispetto all'ultima versione rilasciata:

- una modifica incompatibile o importante, indicata con `!`, SHALL incrementare la major;
- una modifica `feat:` SHALL incrementare almeno la minor;
- una modifica `fix:` SHALL incrementare almeno la patch;
- le modifiche `feat:`, `fix:` e incompatibili SHALL aggiungere una voce al changelog;
- le altre modifiche MAY lasciare invariati versione e changelog.

#### Scenario: Prima feature dopo un rilascio

- **WHEN** l'ultima versione rilasciata è `3.0.0` e arriva un commit `feat:`
- **THEN** il changelog apre la sezione `3.1.0` non rilasciata e i file di versione riportano `3.1.0`

#### Scenario: Altre modifiche nella stessa versione

- **WHEN** la versione `3.1.0` è in preparazione e arriva un commit `fix:` o `feat:`
- **THEN** il changelog riceve una nuova voce e la versione resta `3.1.0`

### Requirement: Controllo in CI

La CI SHALL controllare ogni pull request leggendo i commit e il titolo, comprese le forme con ambito e con `!`. SHALL fallire se la versione non corrisponde al changelog, se l'incremento è troppo piccolo o se manca una voce richiesta. Un aggiornamento del titolo SHALL rieseguire il controllo. Le versioni precedenti con due numeri SHALL valere come patch zero.

Un rilascio verso `main` SHALL avere una versione datata e più alta di quella già in `main`, con `fallbackReleaseDate` uguale alla data del changelog.

#### Scenario: Incremento insufficiente

- **WHEN** una pull request contiene un commit `feat:` e la versione passa da `3.0.0` a `3.0.1`
- **THEN** il controllo fallisce

#### Scenario: Rilascio senza data

- **WHEN** una pull request verso `main` contiene una versione ancora non rilasciata
- **THEN** il controllo fallisce
