## ADDED Requirements

### Requirement: Username obbligatorio per i richiedenti

Il sistema SHALL richiedere uno username Telegram soltanto quando un utente conferma la creazione di una richiesta o l'accodamento a una richiesta aperta. Ricerca, annullamento, nuova ricerca, consultazione di `/richieste` e azioni amministrative nel canale di log SHALL NOT essere bloccate dall'assenza dello username.

#### Scenario: Creazione senza username

- **WHEN** un utente senza username preme `Richiedi` per un contenuto senza richiesta aperta
- **THEN** il bot non crea la richiesta e spiega come configurare lo username

#### Scenario: Accodamento senza username

- **WHEN** un utente senza username preme `Richiedi` per un contenuto con una richiesta aperta
- **THEN** il bot non aggiunge l'utente e spiega come configurare lo username

#### Scenario: Nuova ricerca senza username

- **WHEN** un utente senza username rifiuta il risultato e sceglie di cercare nuovamente
- **THEN** il bot permette la nuova ricerca senza mostrare l'avviso sullo username

#### Scenario: Azione amministrativa senza username

- **WHEN** un amministratore autorizzato senza username cambia lo stato di una richiesta nel canale di log
- **THEN** il bot elabora l'azione senza applicare il requisito destinato ai richiedenti

### Requirement: Conferma mediante anteprima IMDb italiana

Dopo la risoluzione del singolo risultato, il bot SHALL mostrare la domanda di conferma e il solo link IMDb italiano assoluto, mantenendo abilitata l'anteprima Telegram del link. Il testo SHALL NOT duplicare titolo, anno, genere o copertina già presentati dall'anteprima.

#### Scenario: Risultato confermabile

- **WHEN** la ricerca risolve l'IMDb ID `tt33764258` e Plex non segnala il contenuto come presente
- **THEN** il bot mostra la domanda di conferma, `https://www.imdb.com/it/title/tt33764258/`, l'anteprima Telegram e i pulsanti per richiedere o cercare di nuovo

#### Scenario: Anteprima non disponibile

- **WHEN** Telegram non riesce a generare l'anteprima del link
- **THEN** il link italiano resta visibile e utilizzabile senza richiedere al bot di duplicarne i metadati

### Requirement: Persistenza retrocompatibile dei metadati

Quando crea una nuova richiesta, il sistema SHALL salvare titolo, anno e tipo se l'arricchimento TMDB è disponibile. Quando un utente si accoda a una richiesta aperta priva di tali campi, il sistema SHALL aggiornarla con i metadati disponibili senza cambiare identità, creatore, timestamp o stato. I campi SHALL restare opzionali per consentire la lettura delle righe storiche.

#### Scenario: Nuova richiesta arricchita

- **WHEN** l'utente conferma una richiesta e TMDB restituisce metadati validi
- **THEN** la nuova riga conserva titolo, anno e tipo insieme ai dati esistenti

#### Scenario: Nuova richiesta senza metadati

- **WHEN** l'utente conferma una richiesta e TMDB non è disponibile
- **THEN** la nuova riga viene comunque creata con i dati esistenti e senza valori inventati nei campi opzionali

#### Scenario: Accodamento a richiesta storica

- **WHEN** l'utente si accoda a una richiesta aperta priva di metadati e l'arricchimento ha successo
- **THEN** il sistema aggiunge l'utente e completa i campi mancanti sulla stessa riga
