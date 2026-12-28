# new-episodes-check Specification

## Purpose

Dire a chi gestisce il bot quali serie presenti su Plex hanno episodi o stagioni usciti dopo l'ultimo caricato.

## Requirements

### Requirement: Controllo a richiesta

Con Plex e TMDB configurati, `/aperte` SHALL offrire "Cerca episodi nuovi". Il controllo SHALL riguardare tutte le serie delle librerie configurate, chieste o no, e SHALL partire solo da un amministratore nel canale amministrativo. SHALL esserci un solo controllo alla volta. SHALL NOT creare richieste né scaricare contenuti.

#### Scenario: Avvio

- **WHEN** un amministratore preme "Cerca episodi nuovi"
- **THEN** un messaggio nel canale mostra l'avanzamento e diventa il risultato

#### Scenario: Controllo già in corso

- **WHEN** preme di nuovo mentre il primo non è finito
- **THEN** il bot lo dice e non ne avvia un altro

#### Scenario: Persona non autorizzata

- **WHEN** preme il pulsante chi non amministra il canale
- **THEN** il controllo non parte

### Requirement: Solo le novità

Il risultato SHALL elencare gli episodi e le stagioni usciti dopo l'ultimo episodio regolare presente su Plex, con la data. SHALL comprendere le serie in corso e quelle concluse o cancellate il cui ultimo episodio è uscito negli ultimi 12 mesi. SHALL NOT segnalare speciali, episodi futuri o episodi mancanti prima dell'ultimo presente.

#### Scenario: Stagione nuova

- **WHEN** su Plex c'è fino alla stagione 4 e la 5 è uscita
- **THEN** la serie compare tra le stagioni nuove

#### Scenario: Buco in mezzo

- **WHEN** manca l'episodio 4 ma c'è l'ultimo uscito
- **THEN** la serie non compare

#### Scenario: Serie conclusa da anni

- **WHEN** la serie è finita da più di 12 mesi e su Plex mancano le ultime stagioni
- **THEN** non compare tra le novità

### Requirement: Nessuna mancanza inventata

Se la numerazione di Plex non corrisponde a quella di TMDB, il bot SHALL ignorare la serie quando su Plex ci sono almeno tanti episodi quanti ne sono usciti e altrimenti SHALL metterla tra quelle da guardare a mano. Le serie senza dati SHALL comparire come non controllate. Il messaggio SHALL dire che le date sono del paese d'origine e che in italiano un episodio può arrivare dopo.

#### Scenario: Stagioni unite

- **WHEN** su Plex tutti gli episodi stanno in una stagione sola e il loro numero è quello degli usciti
- **THEN** la serie non compare

#### Scenario: Serie senza codice

- **WHEN** una serie su Plex non ha un codice riconoscibile
- **THEN** compare tra quelle non controllate

### Requirement: Lavoro a passi

Il controllo SHALL restare sotto 50 chiamate esterne per esecuzione e riprendere dall'ultimo passo riuscito dopo un errore temporaneo. Dopo tre errori di fila SHALL dire se non risponde Plex o TMDB e offrire "Riprova". Con TMDB spento SHALL dirlo senza leggere nulla.

#### Scenario: Plex spento

- **WHEN** Plex non risponde per tre tentativi
- **THEN** il messaggio lo dice e offre "Riprova"

#### Scenario: Risultato lungo

- **WHEN** le serie da segnalare non stanno in una pagina
- **THEN** il messaggio si sfoglia con "Pagina precedente" e "Pagina successiva"

#### Scenario: Elenco superato

- **WHEN** si sfoglia un risultato sostituito da uno più recente
- **THEN** il bot dice che è vecchio e non lo cambia

### Requirement: Serie finite in un elenco a parte

Quando ce ne sono, il risultato SHALL offrire "Serie finite incomplete" con il numero delle serie concluse o cancellate da più di 12 mesi a cui su Plex mancano stagioni o episodi usciti dopo l'ultimo presente. L'elenco SHALL aprirsi nello stesso messaggio, senza un altro controllo, e SHALL seguire le stesse regole su speciali, episodi mancanti in mezzo e numerazione diversa.

#### Scenario: Apertura dell'elenco

- **WHEN** un amministratore preme "Serie finite incomplete"
- **THEN** il messaggio mostra quelle serie, a pagine, e un pulsante per tornare alle novità

#### Scenario: Serie finita e completa

- **WHEN** su Plex ci sono tutti gli episodi, anche divisi in stagioni diverse
- **THEN** la serie non compare
