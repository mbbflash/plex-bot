## Context

Le richieste TV v2 mantengono obiettivi personali e notifiche persistite su Sheets. Il pannello attuale richiede ForceReply nel canale: le risposte non raggiungono il gestore TV. Il controllo Plex non certifica audio italiano o richieste generiche; il log conserva inoltre una copertura precedente anche dopo un nuovo controllo.

## Goals / Non-Goals

**Goals:** operazioni complete tramite pulsanti nel messaggio canonico; conferma consapevole di contenuto/audio; progresso parziale per utente; esiti Plex chiari; nessuna raffica di messaggi di errore.

**Non-Goals:** cambiare store, certificare automaticamente audio italiano, riscrivere il flusso film o distribuire in produzione durante l'integrazione.

## Decisions

- «Aggiunto» apre un riepilogo con conferma di tutte le esigenze aperte; quelle già rifiutate restano rifiutate. Una verifica precedente pendente viene inclusa esplicitamente nel riepilogo. Le richieste generiche consentono conferma manuale dell'ambito senza inventare episodi.
- «Aggiunti alcuni episodi» sceglie un'esigenza personale, mostra gli episodi restanti con selezione paginata e conferma. Non usa messaggi testuali. Le vecchie callback di attestazione aprono il nuovo percorso.
- Riutilizzare contesti persistiti con proprietario, chat, scadenza, messaggio canonico e impronta dell'ambito corrente. Se la richiesta cambia dopo il riepilogo, la conferma viene rifiutata e il pannello ripristinato: non completare ampliamenti mai mostrati.
- Scritture e notifiche continuano a usare i servizi di progresso esistenti. Il replay della conferma non produce un nuovo evento; la chiusura aggiorna il pannello canonico.
- «Controlla Plex» forza un controllo fresco, aggiorna copertura e timestamp, distingue assente, presenza senza numerazione e indisponibilità del controllo. L'audio italiano e l'ambito generico richiedono sempre conferma manuale.
- Gli errori callback vengono comunicati con un avviso Telegram, senza pubblicare nuovi messaggi. Le eccezioni restano propagabili per recupero del webhook; gli acknowledgement scaduti e le modifiche identiche sono tollerati.
- Il log traduce stati e requisiti, distingue ambito generico ed episodi, e mostra etichette leggibili per le richieste personali.

## Risks / Trade-offs

- Selezioni vecchie o richiesta ampliata → impronta e rilettura della riga prima della mutazione.
- Esito sconosciuto dell'invio Telegram → conservare outbox e retry limitati esistenti; nessuna promessa exactly-once.
- Elenchi fino a 200 episodi → paginazione e callback inferiori a 64 byte.
- Callback vecchie e contesti testuali già emessi → compatibilità mantenuta; nuovi pannelli usano solo pulsanti.

## Migration Plan

Nessun nuovo foglio o colonna. I campi opzionali dei contesti sono validati e i vecchi payload restano leggibili. Aggiornare minor e manuale, eseguire check e validazione OpenSpec, integrare con PR su develop. La produzione richiede una successiva release develop → main e verifiche operative. Rollback tramite revert e release, preservando dati TV.
