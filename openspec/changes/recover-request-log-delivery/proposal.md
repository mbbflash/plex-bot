> **Vincolo attuale del progetto — 4 ottobre 2026:** Google Sheets resta l’archivio operativo; DynamoDB non è previsto per ora per scelta intenzionale. L’obiettivo di questa correzione resta valido, ma la variante descritta qui dipende da `serialize-request-mutations` e dalla sua ipotesi futura di DynamoDB. Prima di applicare le attività o sincronizzare i delta, rivedere persistenza e dipendenze per renderle compatibili con Sheets oppure rivalutare esplicitamente la scelta architetturale. La richiesta originaria di creare proposte non autorizza una migrazione.

## Why

Il bot salva una richiesta e dice che è stata inoltrata prima di pubblicarla nel canale admin. Se l'invio fallisce, la riga aperta impedisce un nuovo tentativo senza offrire recupero: l'utente crede di essere in attesa di una richiesta che l'admin non vede.

## What Changes

- Persistenza dell'intenzione di inviare il log insieme alla richiesta, con stati di consegna separati dallo stato della richiesta.
- Conferma "inoltrata" soltanto dopo invio e associazione persistita del messaggio admin; negli altri casi comunicazione esplicita di richiesta registrata e inoltro da completare.
- Recupero automatico dei log pendenti e recupero su nuova conferma, accodamento o `/resend`, anche quando l'utente è già iscritto.
- Conservazione dei dati necessari a rigenerare il log, compresi tipo e copertura stagionale.
- Gestione esplicita dell'esito ambiguo di Telegram: eventuali duplicati fisici non diventano più messaggi amministrativi validi.
- Correzione dello scenario obsoleto che vieta qualsiasi nuova riga per un film già presente: i tentativi già soddisfatti restano righe chiuse e best-effort.

Non-goal: garantire l'invio fisico exactly-once tramite Telegram o implementare qui il recupero di tutte le notifiche personali.

## Capabilities

### New Capabilities

Nessuna.

### Modified Capabilities

- `request-lifecycle`: stato della consegna, conferme veritiere e recupero degli inoltri amministrativi.

## Impact

Dipende da `bind-admin-actions-to-request-instance` e `serialize-request-mutations`: usa l'identità stabile e l'outbox persistente del repository autorevole. Coinvolge submission, join, `/resend`, formattazione del log, worker di recupero e infrastruttura AWS. Le righe legacy senza messaggio richiedono riconciliazione. Il logging dei film già presenti conserva la sua semantica best-effort.
