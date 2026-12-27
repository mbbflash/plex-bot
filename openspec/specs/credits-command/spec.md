# credits-command Specification

## Purpose

Definire il comando Telegram /credits e la sua voce di menu, con autori, servizi usati e, per gli amministratori, versione del bot e interruttore di TMDB.

## Requirements

### Requirement: Comando /credits

Il bot SHALL riconoscere `/credits`, anche seguito da `@nome_bot`, e il nome precedente `/about`. SHALL rispondere con un solo messaggio: un'immagine con autori e servizi e una didascalia con i relativi link, scritta con le entità di Telegram e senza `parse_mode`. I servizi SHALL essere solo quelli che la configurazione usa davvero.

#### Scenario: Utente invia /credits

- **WHEN** un utente invia `/credits`, `/credits@nome_bot` o `/about`
- **THEN** riceve l'immagine, con autori e servizi nella didascalia

#### Scenario: Immagine non disponibile

- **WHEN** l'immagine non è stata pubblicata o Telegram non riesce a prenderla
- **THEN** il bot manda lo stesso testo come messaggio, seguito dal logo di TMDB se TMDB è in uso

### Requirement: Versione per gli amministratori

Solo a chi amministra il canale di log la risposta SHALL riportare in fondo versione, build e data di rilascio, nel formato:

```
<server name> bot ver <major>.<minor>.<patch> build <buildNumber>
rilasciato il <gg>/<mm>/<aaaa>
```

#### Scenario: Data formattata in stile italiano

- **WHEN** la data di rilascio corrente è `2026-07-20` e un amministratore invia `/credits`
- **THEN** il testo riporta `rilasciato il 20/07/2026`

### Requirement: Attribuzione di TMDB

Quando TMDB è in uso, la risposta SHALL contenere il suo logo, meno in evidenza del nome del bot, e l'avviso scritto nelle sue condizioni d'uso. Quando è spento SHALL mancare ogni riferimento a TMDB.

#### Scenario: TMDB spento

- **WHEN** TMDB è spento e un utente invia `/credits`
- **THEN** riceve l'immagine senza TMDB e una didascalia che non lo nomina

### Requirement: Autori del bot

La risposta SHALL riportare chi ha realizzato il bot e, quando i contatti sono due, chi lo mantiene, con un link per ogni contatto presente nella configurazione. Un profilo Telegram SHALL comparire come `@nome`, ricavato dall'indirizzo. Senza contatti la riga SHALL mancare. Contatti e loghi MUST NOT stare nel codice.

#### Scenario: Contatti non configurati

- **WHEN** la configurazione non contiene contatti
- **THEN** la risposta non contiene la riga `Realizzato da`

### Requirement: Interruttore di TMDB per gli amministratori

Quando TMDB è configurato, la risposta a `/credits` SHALL mostrare il pulsante per attivare o disattivare TMDB solo a chi amministra il canale di log. Il ruolo SHALL essere verificato di nuovo a ogni pressione.

#### Scenario: Amministratore disattiva TMDB

- **WHEN** un amministratore preme `Disattiva TMDB`
- **THEN** TMDB viene spento e lo stesso messaggio si aggiorna con l'immagine senza TMDB e con il pulsante `Attiva TMDB`

#### Scenario: Persona senza ruolo di amministratore

- **WHEN** chi non amministra il canale invia `/credits`
- **THEN** riceve autori e servizi, senza versione né pulsante di TMDB

### Requirement: Voce /credits nel menu Telegram

Il menu ufficiale dei comandi Telegram (`telegramCommands`) SHALL includere una voce `credits` con una descrizione in italiano, così che appaia nel menu del bot dopo la registrazione dei comandi.

#### Scenario: /credits presente nel menu registrato

- **WHEN** i comandi Telegram vengono registrati tramite `registerTelegramCommands`
- **THEN** l'elenco inviato a `setMyCommands` include una voce con `command: 'credits'` e una descrizione non vuota
