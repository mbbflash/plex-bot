# localized-content-metadata Specification

## Purpose

Definire come il bot trova titolo, anno, tipo e stagioni uscite, e come presenta i link IMDb italiani mantenendo un'identità canonica.

## Requirements

### Requirement: Link IMDb localizzati e identità canonica

Il sistema SHALL usare l'IMDb ID `tt...` come identità canonica e SHALL presentare ogni titolo con il link `https://www.imdb.com/it/title/<imdb-id>/`. La lingua del link SHALL NOT modificare la chiave usata per salvare o riconoscere le righe nuove e storiche.

#### Scenario: Link di un titolo

- **WHEN** un messaggio presenta il titolo `tt33764258`
- **THEN** il link è `https://www.imdb.com/it/title/tt33764258/`

#### Scenario: Riga storica

- **WHEN** una richiesta riguarda un ID già salvato come `imdb.com/title/<imdb-id>`
- **THEN** il sistema riconosce la stessa identità e non crea un duplicato

### Requirement: Ordine delle fonti

La ricerca SHALL passare prima da IMDb. TMDB SHALL essere interrogato soltanto se IMDb non trova nulla o non risponde, e per sapere quali stagioni di una serie sono uscite e se continua. Senza token, o con TMDB spento da un amministratore, il bot SHALL usare solo IMDb.

#### Scenario: Titolo trovato da IMDb

- **WHEN** IMDb trova il film cercato
- **THEN** TMDB non viene interrogato

#### Scenario: Titolo che IMDb non trova

- **WHEN** IMDb non dà risultati e TMDB è attivo
- **THEN** la ricerca prosegue su TMDB

#### Scenario: TMDB spento

- **WHEN** la persona conferma una serie con TMDB spento
- **THEN** il percorso continua senza conoscere le stagioni uscite

### Requirement: Ricerca tollerante

Il sistema SHALL mettere per primi i titoli identici a quello scritto, SHALL accettare un titolo in inglese per una ricerca in italiano e SHALL usare un anno scritto in fondo. Le parole di cortesia SHALL essere tolte solo se il testo intero non trova nulla.

#### Scenario: Frase intera

- **WHEN** la persona scrive "vorrei vedere Dune" e il testo intero non trova nulla
- **THEN** il sistema cerca "Dune"

#### Scenario: Numero che fa parte del titolo

- **WHEN** il titolo finisce con un numero simile a un anno e la ricerca intera lo trova
- **THEN** il numero non viene tolto

### Requirement: Fonti non disponibili

Il sistema SHALL distinguere una fonte che non risponde da un titolo che non esiste. Dati mancanti o non validi SHALL essere omessi e SHALL NOT impedire il controllo Plex o la richiesta. Un dettaglio con un IMDb ID diverso da quello chiesto SHALL essere scartato.

#### Scenario: Nessuna fonte risponde

- **WHEN** IMDb e TMDB non rispondono
- **THEN** il bot dice che la ricerca non funziona in quel momento e non che il titolo non esiste

#### Scenario: Titolo senza IMDb ID

- **WHEN** un risultato non ha un IMDb ID e i dettagli non lo forniscono
- **THEN** il bot non lo può chiedere e propone di passare a un altro titolo

#### Scenario: Anno non valido

- **WHEN** l'anno è assente o non valido
- **THEN** il titolo viene mostrato senza anno
