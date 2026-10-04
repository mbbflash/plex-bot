# about-command Specification

## Purpose

Definire il comando Telegram /about e la sua voce di menu per mostrare versione, build e data di rilascio del bot.

## Requirements

### Requirement: Comando /about

Il bot SHALL riconoscere il comando `/about` e rispondere con un messaggio testuale che riporta la versione, il build number e la data di rilascio del bot.

Il messaggio SHALL essere inviato come testo semplice, senza `parse_mode` MarkdownV2, per evitare escaping di caratteri come `.` e `/`.

Il comando SHALL essere riconosciuto anche quando è seguito dal suffisso `@nome_bot` (coerentemente con gli altri comandi gestiti da `isCommand`).

Il formato del messaggio SHALL essere:

```
Matflix bot ver <major>.<minor> build <buildNumber>
rilasciato il <gg>/<mm>/<aaaa>
```

La versione SHALL essere mostrata come `major.minor` (senza patch). La data SHALL essere formattata come `gg/mm/aaaa` a partire dalla data di rilascio in formato ISO, usando `date-fns`.

#### Scenario: Utente invia /about

- **WHEN** un utente invia il messaggio `/about`
- **THEN** il bot risponde con `Matflix bot ver 2.1 build 47` sulla prima riga e `rilasciato il 20/07/2026` sulla seconda, come testo semplice senza `parse_mode`

#### Scenario: Comando con suffisso del nome bot

- **WHEN** un utente invia `/about@matflix_bot`
- **THEN** il bot lo riconosce come comando `/about` e risponde con lo stesso messaggio versione/build/data

#### Scenario: Data formattata in stile italiano

- **WHEN** la data di rilascio corrente è `2026-07-20` in formato ISO
- **THEN** il messaggio riporta `rilasciato il 20/07/2026`

### Requirement: Voce /about nel menu Telegram

Il menu ufficiale dei comandi Telegram (`telegramCommands`) SHALL includere una voce `about` con una descrizione in italiano, così che appaia nel menu del bot dopo la registrazione dei comandi.

#### Scenario: /about presente nel menu registrato

- **WHEN** i comandi Telegram vengono registrati tramite `registerTelegramCommands`
- **THEN** l'elenco inviato a `setMyCommands` include una voce con `command: 'about'` e una descrizione non vuota
