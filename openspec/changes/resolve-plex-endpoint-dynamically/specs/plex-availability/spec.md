## MODIFIED Requirements

### Requirement: Vincolo al server Matflix autorizzato

Il sistema SHALL risolvere le connessioni Plex esclusivamente dal dispositivo Resources il cui `clientIdentifier` coincide con quello configurato per `Matflix Plex Server`, oppure dall'URL statico esplicitamente configurato come fallback. Prima di leggere sezioni o contenuti, il sistema SHALL verificare che il `machineIdentifier` restituito dall'endpoint selezionato coincida con quello configurato. Il sistema SHALL NOT scoprire, selezionare o interrogare automaticamente altri server associati all'account Plex.

#### Scenario: Identità Matflix valida tramite endpoint dinamico

- **WHEN** Plex Resources pubblica una connessione autorizzata per il machine identifier configurato e il server raggiunto restituisce il medesimo `machineIdentifier`
- **THEN** il sistema può interrogare esclusivamente le librerie autorizzate di quel server

#### Scenario: Identità Matflix valida tramite fallback statico

- **WHEN** la discovery non produce una connessione utilizzabile, un fallback statico è configurato e il server raggiunto restituisce il `machineIdentifier` atteso
- **THEN** il sistema può interrogare esclusivamente le librerie autorizzate di quel server

#### Scenario: Identità server inattesa

- **WHEN** un endpoint dinamico o statico restituisce un `machineIdentifier` diverso da quello configurato
- **THEN** il sistema non legge alcuna libreria da quell'endpoint, registra un errore privo di credenziali o dettagli infrastrutturali e tratta il controllo disponibilità come non riuscito

#### Scenario: Solo un altro server è disponibile

- **WHEN** Plex Resources non contiene il server configurato ma contiene uno o più server differenti
- **THEN** il sistema non interroga tali server e tratta la discovery come non riuscita
