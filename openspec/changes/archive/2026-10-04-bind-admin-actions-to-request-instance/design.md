## Context

`requestKeyFromLog` estrae `(id, season)` dal testo e `getRow` restituisce la prima riga aperta. Il messaggio cliccato non viene confrontato con `msg_id`. `/resend` crea un nuovo messaggio lasciando il precedente utilizzabile. Film, serie intere e stagioni condividono il difetto.

## Goals / Non-Goals

**Goals:** ogni azione modifica soltanto l'istanza rappresentata dal messaggio corrente; riaperture e storico restano distinti; i pulsanti legacy sicuri continuano a funzionare.

**Non-Goals:** atomicità distribuita, recupero automatico delle notifiche, autenticazione aggiuntiva del canale admin. La sola identità non risolve le corse tra lettura e scrittura: quella garanzia appartiene a `serialize-request-mutations`.

## Decisions

1. **Identità indipendente dalla chiave funzionale.** Aggiungere `request_id` UUID alle nuove righe, anche ai tentativi di film già soddisfatti. `(IMDb ID, season)` continua a identificare il contenuto su cui deduplicare; `request_id` identifica una singola richiesta nel tempo. Timestamp e numero di riga non sono identità affidabili.
2. **Callback nuove autocontenute.** Formato versionato `rq:<request_id>:<azione-breve>`, entro 64 byte. Il testo del log resta leggibile e mostra il riferimento; non è la fonte primaria per risolvere callback nuove. Il canale configurato resta il confine amministrativo esistente.
3. **Messaggio corrente obbligatorio.** Leggere l'istanza e confrontare stato aperto, chat e message ID prima di mutarla. Un mismatch produce un feedback neutro, nessuna notifica ai richiedenti e nessuna modifica. La rimozione best-effort dei pulsanti vecchi migliora l'interfaccia ma non costituisce la protezione.
4. **Scrittura per istanza.** Introdurre operazioni per `request_id` anche per riferimenti del log e metadati. Lo store Sheets identifica la riga esatta; non riesegue `findOpenRow` per titolo al momento di salvare. Una chiusura già applicata non va riapplicata. La futura versione transazionale aggiunge condizioni atomiche su versione, stato e messaggio.
5. **Legacy conservativo.** Le callback `stall`, `success`, `deny` risolvono prima il messaggio persistito. Sono accettate soltanto se esiste una sola riga aperta con quel riferimento e chiave compatibile. Una riga senza riferimento, o un match ambiguo, richiede `/resend`. Il backfill assegna ID senza alterare utenti, timestamp e stati.
6. **Sostituzione del log.** `/resend` pubblica un nuovo messaggio, ne salva il riferimento sulla stessa istanza e invalida il precedente. Se il salvataggio del riferimento fallisce il messaggio nuovo non diventa valido; il precedente resta canonico. `recover-request-log-delivery` completerà il recupero dei fallimenti.

## Risks / Trade-offs

- [Righe duplicate o riferimenti legacy incompleti] → Segnalare i casi ambigui nel dry-run e richiedere rigenerazione del log, senza scegliere arbitrariamente una riga.
- [Due admin agiscono contemporaneamente] → L'identità impedisce di colpire una riapertura diversa; l'esclusione delle transizioni concorrenti richiede la change transazionale.
- [Rollback a codice che ignora `request_id`] → I pulsanti nuovi non saranno compresi; ripristinare con un fix compatibile tramite release, senza cancellare gli ID.

## Migration Plan

Preparare colonna e backfill idempotente con dry-run; assegnare ID alle righe prive, verificare unicità e riferimenti. Integrare la change via PR a `develop`, poi rilasciare soltanto via `develop` → `main`. Verificare un log corrente, un log sostituito e una riapertura per film e stagione. Nessuna migrazione viene eseguita nella fase di proposta.

## Open Questions

Nessuna decisione di prodotto bloccante. Il dry-run deve stabilire quanti riferimenti legacy richiedono un `/resend` prima del rilascio.
