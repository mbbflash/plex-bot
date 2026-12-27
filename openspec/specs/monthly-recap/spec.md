# monthly-recap Specification

## Purpose

Preparare il riepilogo delle novità arrivate su Plex e pubblicarlo in un canale solo dopo l'approvazione di chi gestisce il bot.

## Requirements

### Requirement: Anteprima da approvare

Con Plex e un canale per il recap configurati, il primo del mese dalle 18 ora italiana, o con `/recap`, il bot SHALL preparare un'anteprima nel canale amministrativo. SHALL NOT pubblicare senza la pressione di un amministratore. Una pressione doppia o su un'anteprima superata SHALL NOT pubblicare.

#### Scenario: Primo del mese

- **WHEN** è il primo del mese alle 18 e ci sono abbastanza novità
- **THEN** il canale amministrativo riceve l'anteprima e quello pubblico non riceve nulla

#### Scenario: Doppio tocco

- **WHEN** un amministratore preme due volte "Pubblica nel canale"
- **THEN** il recap esce una volta sola

### Requirement: Che cosa è una novità

La prima lettura SHALL servire solo da punto di partenza. Le letture successive SHALL riconoscere film, serie, stagioni nuove e titoli delle librerie di anime e cartoni dagli identificatori, unendo le copie. Un file sostituito o una libreria riletta SHALL NOT diventare una novità.

#### Scenario: Prima attivazione

- **WHEN** il recap viene attivato su una libreria esistente
- **THEN** nessun titolo già presente viene annunciato

#### Scenario: Film sostituito

- **WHEN** un film cambia file o data di aggiunta
- **THEN** non compare nel recap

#### Scenario: Libreria di anime non riconosciuta

- **WHEN** un nome configurato non corrisponde a nessuna libreria
- **THEN** l'anteprima lo segnala a chi gestisce

### Requirement: Soglia delle novità

Il bot SHALL aspettare il mese successivo quando le novità sono meno di dieci, ma non più di tre mesi se ce n'è almeno una. Senza novità SHALL NOT preparare nulla. Oltre 60 titoli SHALL avvisare e oltre 400 SHALL impedire la pubblicazione.

#### Scenario: Poche novità

- **WHEN** nel mese sono arrivati quattro titoli
- **THEN** restano per il recap successivo

#### Scenario: Libreria ricaricata

- **WHEN** risultano nuovi più di 400 titoli
- **THEN** l'anteprima non può essere pubblicata

### Requirement: Titoli rimandati o esclusi

L'amministratore SHALL poter rimandare il recap conservando i titoli, oppure escluderli per sempre dopo una conferma.

#### Scenario: Non ora

- **WHEN** preme "Non ora"
- **THEN** gli stessi titoli tornano nel recap successivo

### Requirement: Pubblicazione completa e interrotta

I messaggi SHALL rispettare i limiti di Telegram senza spezzare un titolo. Se la copertina non è utilizzabile SHALL uscire il solo testo. Una pubblicazione interrotta SHALL riprendere dai messaggi mancanti solo su decisione di un amministratore.

#### Scenario: Interruzione a metà

- **WHEN** il processo si ferma mentre pubblica
- **THEN** il bot chiede di controllare il canale e non ripete da solo ciò che può essere già uscito
