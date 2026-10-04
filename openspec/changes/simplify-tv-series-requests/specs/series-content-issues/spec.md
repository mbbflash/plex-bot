## ADDED Requirements

### Requirement: Segnalazione circoscritta su episodi presenti

Il bot SHALL offrire un percorso distinto per audio, sottotitoli, file non utilizzabile, qualità e altro. SHALL raccogliere serie, stagione, episodi, motivo e nota facoltativa limitata a 500 caratteri, mostrando una sola conferma. SHALL salvare la segnalazione e la consegna admin nel registro separato content_issues attraverso il writer seriale. Duplicati compatibili SHALL unire interessati dopo conferma; la mera presenza su Plex SHALL NOT risolvere la segnalazione. Solo l'admin SHALL attestare risoluzione, pausa o rifiuto e notificare gli interessati con esito coerente.

#### Scenario: File guasto

- **WHEN** E07 è presente su Plex e l'utente segnala un file non riproducibile
- **THEN** il bot registra una segnalazione E07 distinta da una richiesta di episodio mancante

#### Scenario: Stesso problema

- **WHEN** due utenti confermano lo stesso problema aperto di audio su E07
- **THEN** la pratica conserva entrambi senza duplicare il problema

#### Scenario: Presenza invariata

- **WHEN** un controllo trova ancora E07 su Plex dopo la segnalazione
- **THEN** la pratica rimane aperta finché l'admin non attesta un esito
