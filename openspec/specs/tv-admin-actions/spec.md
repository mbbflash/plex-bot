# tv-admin-actions Specification

## Purpose

Definire la gestione delle richieste di serie nel canale degli amministratori tramite pulsanti, conferme e controllo di Plex.

## Requirements

### Requirement: Azioni tramite pulsanti

La scheda di una stagione SHALL permettere di segnare tutto come aggiunto, scegliere alcuni episodi o una singola esigenza, controllare Plex, mettere in attesa e rifiutare. La scheda di un film o di una serie intera SHALL permettere di segnarla come aggiunta, metterla in attesa e rifiutarla. Le azioni SHALL funzionare nei canali senza risposte testuali. La conferma di una stagione SHALL dichiarare ambito e audio, e SHALL dire quando gli episodi non sono precisati. Le esigenze rifiutate SHALL restare rifiutate.

#### Scenario: Stagione italiana senza episodi precisati

- **WHEN** l'amministratore preme "✅ Aggiunta tutta" e conferma
- **THEN** la richiesta viene completata e notificata senza inventare episodi

#### Scenario: Aggiunta parziale

- **WHEN** A aspetta l'episodio 7, B gli episodi 7 e 8, e l'amministratore conferma il 7 per B
- **THEN** avanza soltanto l'esigenza di B, l'episodio 8 resta atteso e la richiesta non si chiude

#### Scenario: Molti episodi

- **WHEN** l'esigenza comprende più episodi di quanti ne entrino in una pagina
- **THEN** la selezione resta salvata passando da una pagina all'altra

### Requirement: Rifiuto confermato

Il rifiuto di una richiesta SHALL chiedere conferma prima di avvisare qualcuno. La conferma SHALL valere solo per la richiesta mostrata; se cambia SHALL aggiornare la scheda senza rifiutare.

#### Scenario: Conferma del rifiuto

- **WHEN** l'amministratore preme "❌ Rifiuta" e poi "❌ Sì, rifiuta"
- **THEN** la richiesta si chiude e chi aspetta riceve un solo avviso

#### Scenario: Persona aggiunta nel frattempo

- **WHEN** qualcuno si aggiunge tra la domanda e la conferma
- **THEN** nulla viene rifiutato e l'amministratore vede la scheda aggiornata

### Requirement: Conferme delimitate e compatibili

Ogni conferma di aggiunta SHALL valere 24 ore e SHALL verificare proprietario, chat, istanza, messaggio canonico e ambito mostrato. Replay SHALL NOT duplicare eventi. Le vecchie callback di attestazione SHALL aprire un percorso a pulsanti. Le verifiche storiche pendenti SHALL essere esplicite prima della chiusura aggregata.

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

Errori callback SHALL usare avvisi Telegram senza nuovi messaggi nel canale. Acknowledgement scaduti e modifiche identiche SHALL NOT interrompere un'azione valida. Dopo ogni azione un breve avviso SHALL dire com'è andata.

#### Scenario: Ripetizione di un errore

- **WHEN** viene rielaborata una callback che fallisce
- **THEN** il bot non pubblica messaggi di errore ripetuti e mantiene l'errore disponibile per il recupero
