# tv-admin-actions Specification

## Purpose

Definire la gestione delle richieste di serie nel canale degli amministratori tramite pulsanti, conferme e controllo di Plex.

## Requirements

### Requirement: Conferma amministrativa tramite pulsanti

Il pannello TV SHALL offrire «Aggiunto», «Controlla Plex», «In attesa» e «Declina», e SHALL offrire aggiunta parziale per episodi precisi. Completamento e selezione SHALL funzionare nei canali senza risposte testuali. La conferma SHALL dichiarare l'ambito e l'audio richiesto; richieste generiche SHALL essere descritte come prive di episodi specificati. Gli obiettivi rifiutati SHALL restare rifiutati.

#### Scenario: Stagione generica italiana nel canale

- **WHEN** l'amministratore preme Aggiunto e conferma disponibilità e audio
- **THEN** la richiesta generica viene soddisfatta e notificata senza ForceReply o episodi inventati

#### Scenario: Aggiunta parziale

- **WHEN** A richiede E07 e B richiede E07–E08 e l'amministratore conferma E07 per B
- **THEN** soltanto l'esigenza selezionata avanza, E08 resta aperto e la pratica non viene chiusa

### Requirement: Conferme delimitate e compatibili

Ogni conferma SHALL verificare proprietario, chat, scadenza, istanza, messaggio canonico e ambito mostrato. Replay SHALL NOT duplicare eventi. Le vecchie callback di attestazione SHALL aprire un percorso a pulsanti. Le verifiche storiche pendenti SHALL essere esplicite prima della chiusura aggregata.

#### Scenario: Richiesta ampliata durante la conferma

- **WHEN** cambia l'ambito della richiesta tra riepilogo e conferma
- **THEN** la conferma precedente non modifica il progresso e il pannello viene aggiornato

#### Scenario: Callback di altro utente o messaggio sostituito

- **WHEN** un'altra persona usa una conferma o viene usato un pannello superato
- **THEN** nessun obiettivo viene modificato

### Requirement: Controllo Plex comprensibile

Il controllo SHALL leggere dati freschi e aggiornare copertura e osservazione nel log. SHALL distinguere episodi presenti, stagione assente, numerazione sconosciuta e controllo non disponibile. SHALL NOT certificare audio italiano o soddisfare automaticamente richieste generiche.

#### Scenario: Episodi presenti e audio italiano

- **WHEN** Plex contiene gli episodi richiesti in italiano
- **THEN** il pannello mostra gli episodi osservati e richiede conferma manuale dell'audio senza completare automaticamente la richiesta

#### Scenario: Plex non disponibile

- **WHEN** il controllo restituisce unknown
- **THEN** il pannello dichiara che non è stato possibile verificare e conserva la possibilità di confermare manualmente

### Requirement: Feedback senza raffiche nel canale

Errori callback SHALL usare avvisi Telegram senza nuovi messaggi nel canale. Acknowledgement scaduti e modifiche identiche SHALL NOT interrompere un'azione valida. Il log SHALL usare testi italiani e distinguere richieste generiche da episodi selezionati.

#### Scenario: Ripetizione di un errore

- **WHEN** viene rielaborata una callback che fallisce
- **THEN** il bot non pubblica messaggi di errore ripetuti e mantiene l'errore disponibile per il recupero
