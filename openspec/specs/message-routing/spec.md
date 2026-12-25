# message-routing Specification

## Purpose

Definire l'instradamento dei messaggi Telegram, dando precedenza uniforme ai comandi rispetto alle risposte ai prompt e preservando i flussi di ricerca e selezione delle stagioni.

## Requirements

### Requirement: Precedenza uniforme dei comandi

Il bot SHALL riconoscere tutti i comandi supportati prima di interpretare risposte ai prompt di film, serie e stagioni o pulsanti testuali legacy. Ogni comando SHALL avere lo stesso comportamento con e senza `reply_to_message`, conservando maiuscole/minuscole, suffisso opzionale `@nome_bot` e argomenti previsti dal parser esistente.

#### Scenario: Cronologia come risposta a prompt film

- **WHEN** l'utente risponde al prompt film con `/richieste`
- **THEN** il bot mostra la cronologia e non cerca il testo su IMDb

#### Scenario: Donazione come risposta a prompt serie

- **WHEN** l'utente risponde al prompt serie con `/dona` e `DONATION_URL` è configurata
- **THEN** il bot mostra le informazioni per donare senza avviare una ricerca

#### Scenario: Donazioni non configurate

- **WHEN** l'utente invia `/dona` e `DONATION_URL` non è configurata
- **THEN** il bot risponde come a un comando sconosciuto, senza citare le donazioni

#### Scenario: Resend come risposta a prompt stagione

- **WHEN** un amministratore invia `/resend tt1234567 S03` in risposta a un prompt stagionale
- **THEN** il bot esegue il percorso resend con gli argomenti e non interpreta il comando come numero di stagione

#### Scenario: Suffisso e maiuscole

- **WHEN** arriva `/RICHIESTE@nome_bot` come risposta a un prompt
- **THEN** viene riconosciuto lo stesso comando secondo la compatibilità del parser corrente

#### Scenario: Comandi già prioritari

- **WHEN** arriva `/start`, `/help` o `/matflixstatus` con o senza reply
- **THEN** il comportamento del comando resta invariato

### Requirement: Autenticità degli update

L'endpoint HTTP SHALL elaborare un update soltanto se l'header `X-Telegram-Bot-Api-Secret-Token` coincide con il segreto configurato. In caso contrario SHALL rispondere 401 senza leggere il contenuto né eseguire azioni.

#### Scenario: Update privo di segreto

- **WHEN** arriva una richiesta HTTP senza header o con un segreto diverso
- **THEN** l'endpoint risponde 401 e nessun handler viene eseguito

### Requirement: Resend riservato agli amministratori

`/resend` SHALL essere eseguito soltanto nel canale di log o in una chat privata da un suo amministratore. Un errore nella verifica SHALL equivalere a un accesso negato.

#### Scenario: Utente ordinario

- **WHEN** un utente che non amministra il canale invia `/resend tt1234567` al bot
- **THEN** il bot segnala che il comando è riservato e non legge né ripubblica la richiesta

### Requirement: Fallback dei comandi separato dalle risposte

Un token iniziale con sintassi di comando ma nome sconosciuto SHALL essere gestito dal fallback dei comandi e SHALL NOT raggiungere IMDb o il parser stagionale. Un comando riconosciuto con argomenti invalidi SHALL restare nel proprio percorso di validazione. Testi non classificati come comando SHALL mantenere i flussi di risposta esistenti.

#### Scenario: Comando sconosciuto durante una selezione

- **WHEN** `/inesistente` viene inviato come risposta a un prompt film, serie o stagione
- **THEN** il bot risponde con il fallback dei comandi senza ricerche o richieste

#### Scenario: Argomenti resend invalidi

- **WHEN** `/resend` riceve un numero di stagione non valido in una reply
- **THEN** il bot mantiene l'esito di validazione del comando e non cerca il testo come titolo

#### Scenario: Titolo ordinario e slash interno

- **WHEN** l'utente risponde al prompt di ricerca con un titolo senza token di comando iniziale, anche contenente uno slash interno
- **THEN** il bot cerca il titolo con il tipo del prompt

#### Scenario: Stagione ordinaria

- **WHEN** l'utente risponde al prompt stagionale con `3`, `S03`, `stagione 3` o `S00`
- **THEN** il bot mantiene la normalizzazione e la scheda stagionale previste
