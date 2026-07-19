## Context

Il dominio possiede già `formatItalianImdbUrl`, che normalizza un valore contenente un IMDb ID nel formato di presentazione `https://www.imdb.com/it/title/<id>/`. Ricerca, conferma, cronologia, notifiche e canale amministrativo usano già questo helper. Il prompt per scegliere una stagione costruisce invece direttamente `imdb.com/title/<id>` e il message handler riconosce la risposta mediante una regex accoppiata a quel testo legacy.

La colonna `id` del Google Sheet conserva intenzionalmente `imdb.com/title/<id>` per retrocompatibilità. L'identità logica è comunque l'IMDb ID `tt...`, estratto prima dei confronti.

## Goals / Non-Goals

**Goals:**

- Usare l'URL italiano assoluto per ogni link IMDb di un titolo presentato a utenti o amministratori.
- Correggere il prompt stagionale iniziale e quello riproposto dopo un input invalido.
- Conservare il flusso stagionale stateless e compatibile con i prompt Telegram già inviati.
- Impedire che il formato persistito diventi accidentalmente il formato di presentazione.

**Non-Goals:**

- Migrare o riscrivere la colonna `id` del Google Sheet.
- Cambiare IMDb ID, callback data o chiave composta `(id, season)`.
- Localizzare il collegamento generale alla homepage IMDb nei crediti.
- Cambiare copy, anteprime Telegram o comportamento della richiesta stagionale oltre al link mostrato.

## Decisions

### 1. Un solo formatter per gli URL di titolo presentati

Il template del prompt stagionale userà `formatItalianImdbUrl` invece di interpolare un percorso IMDb. In questo modo il formato italiano rimane definito nel dominio e beneficia della stessa validazione già usata dagli altri output.

Alternativa scartata: aggiungere soltanto `/it/` alla stringa del template. Risolverebbe il caso corrente, ma manterrebbe una seconda implementazione del formato e permetterebbe future divergenze.

### 2. Estrazione semantica dell'ID dal prompt

Il riconoscimento della risposta stagionale verificherà che il messaggio citato sia il prompt atteso del bot e ricaverà l'ID tramite l'helper condiviso di estrazione, senza richiedere uno specifico percorso URL. Questo consente di leggere sia il nuovo URL italiano sia un prompt legacy già presente in chat al momento del rilascio.

Alternativa scartata: sostituire la regex legacy con una regex esclusiva per `/it/title/`. Le risposte a prompt inviati prima del deploy smetterebbero di funzionare e il parser resterebbe accoppiato alla presentazione.

### 3. Separazione tra presentazione e persistenza

`formatLegacyRequestId` continuerà a essere usato esclusivamente per creare o cercare chiavi dello Sheet. I messaggi useranno `formatItalianImdbUrl`. I test distingueranno esplicitamente i due contratti.

Alternativa scartata: salvare direttamente l'URL italiano. Richiederebbe una migrazione e potrebbe creare duplicati testuali per richieste storiche dello stesso contenuto.

## Risks / Trade-offs

- **Un parser troppo permissivo potrebbe interpretare altri messaggi del bot come prompt stagionali** → richiedere il prefisso testuale del prompt e un IMDb ID valido prima di procedere.
- **Prompt legacy ancora visibili al deploy** → mantenere compatibile l'estrazione dell'ID da entrambe le varianti URL.
- **Nuovi output potrebbero interpolare nuovamente l'ID persistito** → coprire il formatter e i percorsi stagionali con test che vietano link titolo non localizzati nei messaggi.

## Migration Plan

1. Aggiornare template, parser e test senza modificare dati persistiti.
2. Eseguire `npm run check` e verificare prompt iniziale, retry invalido e risposta a un prompt legacy.
3. Rilasciare tramite feature branch e pull request verso `develop`; la modifica non richiede migrazioni o configurazioni.

Rollback: ripristinare template e parser tramite il normale flusso di revert. Lo Sheet resta invariato.

## Open Questions

Nessuna decisione funzionale bloccante.
