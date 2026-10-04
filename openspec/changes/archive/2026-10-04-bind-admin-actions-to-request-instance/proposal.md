## Why

Un pulsante amministrativo identifica oggi soltanto titolo e stagione: dopo un `/resend` o una riapertura può completare una richiesta diversa da quella mostrata. Occorre legare ogni azione alla singola istanza e al suo messaggio amministrativo corrente.

## What Changes

- Assegnare un `request_id` immutabile a ogni nuova richiesta; una riapertura riceve un ID diverso.
- Verificare istanza, stato aperto e coppia `chat_id`/`msg_id` prima di applicare azioni amministrative.
- Rendere innocui i messaggi sostituiti da `/resend`, le callback ripetute e i pulsanti di richieste chiuse.
- Accettare i pulsanti legacy soltanto quando il messaggio coincide univocamente con quello persistito sulla riga aperta.
- Aggiornare le righe per identità dell'istanza, senza cercare nuovamente la prima riga aperta del titolo.

Non-goal: risolvere in questa change le scritture concorrenti tra processi o gli errori di consegna Telegram; sono oggetto di proposte dedicate.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `request-lifecycle`: chiusura della singola istanza, validazione del messaggio corrente e compatibilità dei pulsanti legacy.

## Impact

Dominio `RequestRecord`, contratto `RequestStore`, `SheetRequestStore`, callback amministrative, formattazione del log e `/resend`. Colonna opzionale `request_id` sul foglio e procedura di migrazione compatibile con lo storico. Test di regressione per film, serie intere e stagioni.

Questa change precede `serialize-request-mutations` e `recover-request-log-delivery`. La consegna comprende soltanto artefatti di pianificazione; nessuna migrazione o release viene eseguita durante la proposta.
