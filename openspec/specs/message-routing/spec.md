# message-routing Specification

## Purpose

Definire quali aggiornamenti Telegram il bot elabora e in che ordine, tenendo separati comandi, azioni amministrative e testo libero.

## Requirements

### Requirement: Autenticità degli update

L'endpoint HTTP SHALL elaborare un update soltanto se l'header `X-Telegram-Bot-Api-Secret-Token` coincide con il segreto configurato. In caso contrario SHALL rispondere 401 senza leggere il contenuto né eseguire azioni.

#### Scenario: Update privo di segreto

- **WHEN** arriva una richiesta HTTP senza header o con un segreto diverso
- **THEN** l'endpoint risponde 401 e nessun handler viene eseguito

### Requirement: Limiti e origine degli update

Il bot SHALL ignorare i post dei canali diversi da quello amministrativo e SHALL scartare senza rispondere oltre 40 update al minuto o 2.000 al giorno dello stesso mittente, prima di toccare i dati.

#### Scenario: Canale estraneo

- **WHEN** qualcuno aggiunge il bot a un proprio canale e pubblica un comando
- **THEN** il bot non risponde e non legge dati

#### Scenario: Raffica di messaggi

- **WHEN** un mittente supera il limite al minuto
- **THEN** gli update in eccesso non producono risposte né scritture

### Requirement: Update non riusciti

Un update fallito SHALL poter essere riconsegnato da Telegram. SHALL essere abbandonato solo dopo almeno tre tentativi e un minuto. Un rifiuto definitivo di Telegram SHALL NOT provocare altre consegne.

#### Scenario: Errore temporaneo

- **WHEN** l'elaborazione fallisce una volta
- **THEN** la riconsegna riprende senza duplicare le azioni già salvate

#### Scenario: Persona che ha bloccato il bot

- **WHEN** Telegram rifiuta definitivamente una risposta
- **THEN** l'update non viene ripetuto

### Requirement: Precedenza dei comandi

Il bot SHALL riconoscere i comandi prima delle risposte alle proprie domande e del testo libero, con lo stesso comportamento con e senza messaggio citato, senza distinguere maiuscole e minuscole. Un comando sconosciuto SHALL NOT essere cercato come titolo.

#### Scenario: Comando in risposta a una domanda

- **WHEN** la persona risponde con `/richieste` al messaggio che chiede il titolo
- **THEN** il bot mostra le richieste e non cerca quel testo

#### Scenario: Comando sconosciuto

- **WHEN** arriva `/inesistente` in chat privata
- **THEN** il bot dice che non riconosce il comando, senza ricerche o richieste

#### Scenario: Donazioni non configurate

- **WHEN** arriva `/dona` e `DONATION_URL` non è configurata
- **THEN** il bot risponde come a un comando sconosciuto, senza citare le donazioni

#### Scenario: Titolo con una barra

- **WHEN** la persona scrive un titolo che contiene una barra ma non inizia con un comando
- **THEN** il bot lo cerca come titolo

### Requirement: Uso in chat privata

Ricerca, richieste e aiuto SHALL funzionare soltanto in chat privata. Nei gruppi il bot SHALL ignorare i messaggi non rivolti a lui e SHALL invitare a scrivere in privato chi usa un comando del percorso o risponde a un suo messaggio.

#### Scenario: Conversazione in un gruppo

- **WHEN** due persone parlano in un gruppo dove c'è il bot
- **THEN** il bot non risponde

#### Scenario: Pulsante in un gruppo

- **WHEN** viene premuto un pulsante del percorso fuori da una chat privata
- **THEN** il bot avvisa di usare la chat privata e non esegue l'azione

### Requirement: Comandi amministrativi

I comandi di gestione SHALL essere eseguiti soltanto per chi amministra il canale di log. `/aperte`, `/limiti`, `/statistiche`, `/uscite`, `/tendenze`, `/recap` e quelli di verifica SHALL funzionare solo nella chat amministrativa. `/resend` SHALL funzionare anche in privato con un amministratore. Un errore nella verifica dei permessi SHALL equivalere a un accesso negato.

#### Scenario: Resend di un utente ordinario

- **WHEN** una persona che non amministra il canale invia `/resend tt1234567` al bot
- **THEN** il bot dice che il comando è riservato e non legge né ripubblica la richiesta

#### Scenario: Pulsante del canale premuto da altri

- **WHEN** chi non amministra il canale preme un pulsante amministrativo
- **THEN** nulla viene modificato
