> **Vincolo attuale del progetto — 4 ottobre 2026:** Google Sheets resta l’archivio operativo; DynamoDB non è previsto per ora per scelta intenzionale. L’obiettivo di questa correzione resta valido, ma la variante descritta qui dipende da `serialize-request-mutations` e dalla sua ipotesi futura di DynamoDB. Prima di applicare le attività o sincronizzare i delta, rivedere persistenza e dipendenze per renderle compatibili con Sheets oppure rivalutare esplicitamente la scelta architetturale. La richiesta originaria di creare proposte non autorizza una migrazione.

## Context

`createRequest` salva, conferma all'utente, invia il log e infine salva `msg_id`. Ogni confine può fallire; il ramo already-joined non ripara nulla. Questa change usa il repository transazionale di `serialize-request-mutations` e la validazione del messaggio canonico di `bind-admin-actions-to-request-instance`.

## Goals / Non-Goals

**Goals:** non perdere la necessità di inoltro, dare feedback veritiero, recuperare senza nuove richieste e mantenere al massimo un log amministrativo valido per istanza.

**Non-Goals:** exactly-once fisico su Telegram, recupero generalizzato di notifiche personali, trasformazione del logging best-effort dei film già presenti in un flusso bloccante.

## Decisions

1. **Stato di consegna separato.** Persistenza di `pending`, `sending`, `delivered`, `failed`, tentativi, prossimo retry e riferimento canonico. Gli stati funzionali restano nuova/attesa/completata/declinata. Creare richiesta e lavoro outbox nella stessa transazione; conservare snapshot semantico del log e versione. Il numero di utenti e lo stato vengono riletti prima dell'invio.
2. **Un solo protocollo di consegna.** Il primo tentativo inline, il worker e `/resend` usano lo stesso servizio con claim condizionale e token di tentativo. `sendMessage` invia inizialmente il testo senza pulsanti; dopo il salvataggio condizionale del riferimento canonico si attiva la tastiera. Il successo comunicato all'utente richiede messaggio associato e tastiera attivata. Un retry con riferimento noto ripara quel messaggio anziché pubblicarne un altro.
3. **Esiti ambigui espliciti.** Se Telegram accetta il messaggio ma la risposta si perde, un retry può produrre una copia. Non promettere exactly-once. La copia sconosciuta resta senza pulsanti; un worker scaduto non può sostituire il riferimento canonico. Se una vecchia tastiera rimane visibile, la guardia sull'istanza e sul messaggio rende il clic innocuo.
4. **Recupero persistente.** Worker EventBridge ogni minuto, batch limitati, backoff 1/2/4/8 minuti e massimo cinque tentativi automatici complessivi. Dopo esaurimento, stato `failed` persistente e metrica/allarme operativo; `/resend` o una nuova conferma riaprono un ciclo limitato senza creare una riga. L'allarme non dipende dall'invio al canale Telegram guasto.
5. **Feedback coerente.** Dopo salvataggio ma prima della consegna confermata: "Richiesta registrata; l'inoltro non è ancora completato" con il pulsante nuova richiesta e possibilità di riprovare. Il ramo di utente già iscritto controlla prima l'outbox. Dopo il recupero, la successiva consultazione/conferma restituisce l'esito corretto; una notifica personale proattiva non è richiesta da questa change.
6. **Join, chiusura e sostituzione.** Ogni aggiornamento del log produce un lavoro per versione; il worker rende lo stato autorevole più recente e non sovrascrive intenzioni. Se l'istanza viene chiusa prima dell'invio, annullare la creazione di un log aperto; aggiornare un riferimento esistente con stato terminale e senza azioni. `/resend` pubblica una sostituzione esplicita della stessa istanza e invalida la precedente soltanto dopo associazione riuscita.

## Risks / Trade-offs

- [Database committato, Telegram indisponibile] → Outbox durevole, retry limitati, esito pending visibile e nessuna falsa conferma.
- [Consegna riuscita ma attivazione pulsanti fallita] → Ritentare l'attivazione sul riferimento noto senza duplicare il log.
- [Fallimento permanente del worker] → Allarme e procedura `/resend`; non cancellare i lavori falliti.
- [Log legacy senza contesto stagionale] → Non inventare l'intenzione: usare "richiesta stagionale legacy" e copertura attuale etichettata separatamente.

## Migration Plan

Distribuire dopo le due dipendenze. Importare come `delivered` i riferimenti legacy verificati e come `pending` le richieste aperte prive di riferimento; escludere lo storico chiuso dai recuperi. Provare errori prima e dopo ogni confine API. Attivare worker e allarme tramite release ordinaria. Rollback compatibile: fermare nuovi claim, drenare quelli attivi e conservare outbox/stati per il successivo fix, senza eliminarli o affidarsi al solo foglio.

## Open Questions

Nessuna decisione di prodotto bloccante. La destinazione operativa dell'allarme viene scelta durante configurazione della release usando i canali già autorizzati; non vengono inviati messaggi durante questa proposta.
