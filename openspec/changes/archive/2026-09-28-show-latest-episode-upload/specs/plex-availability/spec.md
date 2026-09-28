## ADDED Requirements

### Requirement: Formato della data e dell'età di caricamento

Il sistema SHALL descrivere il momento in cui un contenuto è stato caricato su Plex con una data assoluta e un'età relativa, nella forma `il <data>[ alle HH:MM] (<età>)`. La data SHALL essere in italiano nel fuso `Europe/Rome` (`il 12 settembre 2026`). Se sono passati meno di 7 giorni, SHALL includere l'orario (`il 28 settembre 2026 alle 21:40`).

L'età SHALL usare al massimo due unità, troncate per difetto e scritte per intero, al singolare quando il valore è 1:

- meno di 1 minuto, oppure una data nel futuro: `pochi istanti fa`;
- meno di 60 minuti: `N minuti fa`;
- meno di 24 ore: `N ore fa`;
- meno di 7 giorni: `N giorni e M ore fa`, oppure `N giorni fa` se `M` è 0;
- meno di 60 giorni: `N giorni fa`;
- meno di 12 mesi, con mesi = giorni / 30,44 troncato: `N mesi fa`;
- altrimenti: `N anni fa`, con anni = mesi / 12 troncato.

#### Scenario: Caricamento di pochi minuti fa

- **WHEN** il contenuto è stato caricato 25 minuti e 40 secondi fa
- **THEN** l'età è `25 minuti fa` e la data include l'orario

#### Scenario: Singolare

- **WHEN** il contenuto è stato caricato 1 ora e 10 minuti fa
- **THEN** l'età è `1 ora fa`

#### Scenario: Giorni e ore nella prima settimana

- **WHEN** il contenuto è stato caricato 1 giorno, 6 ore e 30 minuti fa
- **THEN** l'età è `1 giorno e 6 ore fa` e la data include `alle HH:MM`

#### Scenario: Giorni esatti nella prima settimana

- **WHEN** il contenuto è stato caricato 3 giorni e 20 minuti fa
- **THEN** l'età è `3 giorni fa`

#### Scenario: Oltre la prima settimana

- **WHEN** il contenuto è stato caricato 17 giorni e 5 ore fa
- **THEN** l'età è `17 giorni fa` e la data non include l'orario

#### Scenario: Mesi

- **WHEN** il contenuto è stato caricato 150 giorni fa
- **THEN** l'età è `4 mesi fa`

#### Scenario: Anni arrotondati per difetto

- **WHEN** il contenuto è stato caricato 104 mesi fa
- **THEN** l'età è `8 anni fa`

#### Scenario: Data nel futuro

- **WHEN** `addedAt` è di qualche secondo nel futuro rispetto all'orologio del bot
- **THEN** l'età è `pochi istanti fa`

## MODIFIED Requirements

### Requirement: Informazioni per un film presente

Quando un film risulta presente, il sistema SHALL restituire per ogni copia autorizzata il nome della libreria e la data di aggiunta ricavata da `addedAt`, nel formato `Aggiunto il <data>[ alle HH:MM] (<età>)` definito da "Formato della data e dell'età di caricamento". Il sistema SHALL distinguere `addedAt` dalla data di uscita `originallyAvailableAt`.

#### Scenario: Film presente con data di aggiunta

- **WHEN** un film richiesto è presente nella libreria `Film e Animazione` con un valore `addedAt` valido
- **THEN** il messaggio indica che è già disponibile, mostra `Film e Animazione` e una data nel formato “Aggiunto il 21 dicembre 2024 (… fa)”

#### Scenario: Film aggiunto da molti anni

- **WHEN** il film è stato aggiunto il 16 gennaio 2018 e sono passati 104 mesi
- **THEN** il messaggio mostra “Aggiunto il 16 gennaio 2018 (8 anni fa)”

#### Scenario: Film aggiunto di recente

- **WHEN** il film è stato aggiunto 2 ore fa
- **THEN** la data include l'orario e l'età è `2 ore fa`

#### Scenario: Data di aggiunta assente

- **WHEN** Plex restituisce il film ma non un valore `addedAt` valido
- **THEN** il messaggio dichiara il film presente senza inventare una data
