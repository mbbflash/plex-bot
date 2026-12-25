# credits-command Specification

## Purpose

Definire il comando Telegram /credits e la sua voce di menu per mostrare versione, build e data di rilascio del bot.

## Requirements

### Requirement: Comando /credits

Il bot SHALL riconoscere il comando `/credits` e rispondere con un messaggio testuale che riporta la versione, il build number e la data di rilascio del bot.

Il messaggio SHALL essere inviato come testo semplice, senza `parse_mode` MarkdownV2, per evitare escaping di caratteri come `.` e `/`.

Il comando SHALL essere riconosciuto anche quando è seguito dal suffisso `@nome_bot` (coerentemente con gli altri comandi gestiti da `isCommand`).

Il formato del messaggio SHALL essere:

```
Matflix bot ver <major>.<minor>.<patch> build <buildNumber>
rilasciato il <gg>/<mm>/<aaaa>
```

La versione SHALL essere mostrata come `major.minor.patch`. La data SHALL essere formattata come `gg/mm/aaaa` a partire dalla data di rilascio in formato ISO, usando `date-fns`.

#### Scenario: Utente invia /credits

- **WHEN** un utente invia il messaggio `/credits`
- **THEN** il bot risponde con `Matflix bot ver 3.0.0 build 47` sulla prima riga e `rilasciato il 20/07/2026` sulla seconda, come testo semplice senza `parse_mode`

#### Scenario: Comando con suffisso del nome bot

- **WHEN** un utente invia `/credits@nome_bot`
- **THEN** il bot lo riconosce come comando `/credits` e risponde con lo stesso messaggio versione/build/data

#### Scenario: Data formattata in stile italiano

- **WHEN** la data di rilascio corrente è `2026-07-20` in formato ISO
- **THEN** il messaggio riporta `rilasciato il 20/07/2026`

#### Scenario: Nome precedente del comando

- **WHEN** un utente invia `/about`
- **THEN** il bot risponde come a `/credits`

### Requirement: Autori del bot

La risposta SHALL riportare, dopo versione e data, chi ha realizzato il bot, con un link per ogni contatto presente nella configurazione. Un profilo Telegram SHALL comparire come `@nome`, ricavato dall'indirizzo. Senza contatti la riga SHALL mancare.

#### Scenario: Contatti non configurati

- **WHEN** la configurazione non contiene contatti
- **THEN** la risposta non contiene la riga `Realizzato da`

### Requirement: Interruttore di TMDB per gli amministratori

Quando TMDB è configurato, la risposta a `/credits` SHALL mostrare lo stato di TMDB e il pulsante per cambiarlo solo a chi amministra il canale di log. Il ruolo SHALL essere verificato di nuovo a ogni pressione.

#### Scenario: Amministratore disattiva TMDB

- **WHEN** un amministratore preme `Disattiva TMDB`
- **THEN** TMDB viene spento e lo stesso messaggio si aggiorna senza la voce TMDB e con il pulsante `Attiva TMDB`

#### Scenario: Persona senza ruolo di amministratore

- **WHEN** chi non amministra il canale invia `/credits`
- **THEN** riceve versione e servizi, senza stato né pulsante di TMDB

### Requirement: Voce /credits nel menu Telegram

Il menu ufficiale dei comandi Telegram (`telegramCommands`) SHALL includere una voce `credits` con una descrizione in italiano, così che appaia nel menu del bot dopo la registrazione dei comandi.

#### Scenario: /credits presente nel menu registrato

- **WHEN** i comandi Telegram vengono registrati tramite `registerTelegramCommands`
- **THEN** l'elenco inviato a `setMyCommands` include una voce con `command: 'credits'` e una descrizione non vuota
