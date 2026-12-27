# releases-and-trends Specification

## Purpose

Informare chi gestisce il bot delle serie in uscita e dei titoli di successo che mancano su Plex.

## Requirements

### Requirement: Solo informazioni per gli amministratori

Con Plex e TMDB disponibili il bot SHALL scrivere le uscite e le tendenze soltanto nel canale amministrativo, da solo o con `/uscite` e `/tendenze`. SHALL NOT creare richieste né scaricare contenuti. Con TMDB spento SHALL dirlo una volta e fermarsi finché non torna attivo.

#### Scenario: TMDB spento

- **WHEN** arriva il momento del messaggio e TMDB è spento
- **THEN** il canale riceve una sola spiegazione, senza ripetizioni nei giri successivi

### Requirement: Uscite della settimana

La domenica dalle 19 ora italiana il bot SHALL elencare le serie in uscita nei sette giorni successivi, prima quelle già su Plex o chieste da qualcuno, poi le novità e i ritorni più seguiti. Un messaggio perso SHALL essere recuperato entro due giorni. Le serie chieste SHALL comparire senza il nome di chi le ha chieste.

#### Scenario: Serie già su Plex

- **WHEN** una serie presente su Plex ha un episodio in settimana
- **THEN** compare nel primo gruppo

#### Scenario: Richiesta manuale

- **WHEN** un amministratore usa `/uscite` durante la settimana
- **THEN** riceve subito l'elenco e quello della domenica arriva comunque

### Requirement: Tendenze del mese

Il 15 del mese dalle 19 ora italiana il bot SHALL elencare al massimo cinque serie e cinque film già disponibili in digitale, seguiti, con voto almeno 7 e assenti da Plex. Fino a due film ancora solo al cinema SHALL stare a parte. Un messaggio perso SHALL essere recuperato entro sette giorni.

#### Scenario: Titolo già presente

- **WHEN** un titolo di successo è già su Plex
- **THEN** non compare tra le tendenze

#### Scenario: Film solo al cinema

- **WHEN** un film non è ancora disponibile in digitale
- **THEN** compare in un gruppo separato

### Requirement: Titoli nascosti

Un amministratore SHALL poter nascondere un titolo delle tendenze e ripensarci. I pulsanti di un elenco superato SHALL NOT nascondere titoli.

#### Scenario: Non mi interessa

- **WHEN** nasconde un titolo
- **THEN** quel titolo non torna nei messaggi successivi finché non lo mostra di nuovo

### Requirement: Preparazione a tappe

La preparazione SHALL proseguire dall'ultima tappa riuscita dopo un errore e SHALL restare sotto 50 chiamate esterne per esecuzione. Dopo troppi errori SHALL avvisare e smettere, prima se qualcuno sta aspettando.

#### Scenario: Errore temporaneo

- **WHEN** una tappa fallisce una volta
- **THEN** la successiva esecuzione riprende da lì senza ricominciare
