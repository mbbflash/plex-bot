## Context

`simplify-series-request-flow` ha introdotto la scheda Plex della serie con scorciatoia e griglia. La verifica in produzione su Lanterns ha mostrato che per le stagioni senza buchi la griglia duplica la scorciatoia (ultima stagione) oppure propone una domanda inutile (stagioni vecchie). Il modello di dominio `series-overview.ts` calcola già tutto il necessario: stato per stagione, buchi, finestra di 12 stagioni.

## Goals / Non-Goals

**Goals:**

- Nessun pulsante senza un'azione reale dietro.
- Un tap per ogni richiesta proposta nella scheda di una serie presente.
- Lo stato di ogni stagione resta visibile, nel testo.

**Non-Goals:**

- Cambiare la scheda della serie assente o non verificabile, la griglia neutra, il prompt o il submit.
- Cambiare il controllo Plex.

## Decisions

### D1. Righe di stato nel testo

La finestra `seasonGrid(result)` (fino a `L+1`, al massimo 12) resta la fonte. Il testo elenca le stagioni della finestra fino a `L`; la stagione `L+1` compare solo come azione. Se la finestra non parte da `S01`, una riga finale "…e altre N stagioni" indica quante ne restano fuori (`N = primaStagioneDellaFinestra - 1`). Serve un formatter puro della riga per stagione (`Sxx · E01–Eyy`, `Sxx · fino a Eyy, manca …`, `Sxx · presente`, `Sxx · non presente`), testato a parte.

### D2. Azioni in ordine fisso, una per riga

Ordine: scorciatoia su `L`, stagioni precedenti con buchi, stagioni intermedie assenti, `L+1`, "✏️ Altra stagione", "🔎 Fai una nuova richiesta". Un pulsante per riga perché le etichette sono lunghe e, su mobile, due per riga verrebbero troncate. L'ordine mette prima ciò che è più probabile (l'ultima stagione) e alla fine le richieste di stagioni intere.

- _Alternativa scartata:_ ordinare tutte le azioni per numero di stagione. Sposterebbe la scorciatoia, che è il caso più frequente, lontano dalla prima riga.

### D3. Tap diretto senza conferma

Tutti i pulsanti d'azione usano `series-season:tt…:N`, lo stesso callback della scorciatoia: un solo percorso di submit, con la riga `Tipo:` calcolata dal controllo finale. Il testo della scheda ha già spiegato cosa manca, quindi una conferma aggiuntiva sarebbe ridondante.

- _Rischio accettato:_ un tap per errore inoltra una richiesta. Le etichette sono esplicite ("Richiedi la S04"), e un doppio tap sulla stessa stagione accoda l'utente alla stessa riga senza crearne un'altra.

### D4. Cosa resta della scheda della stagione

`seasonCard` e il callback `ss:` restano:

- per la griglia neutra delle serie assenti o non verificabili;
- per la risposta al prompt "✏️ Altra stagione";
- per i pulsanti legacy (`season:update:` e i vecchi `ss:` di una serie presente).

`gridLabel` non serve più e viene rimossa.

## Risks / Trade-offs

- **[Testo lungo su serie con molte stagioni e molti buchi]** → Finestra di 12 stagioni ed elenco dei buchi già limitato a 10 per stagione. Il testo resta ben sotto il limite Telegram di 4096 caratteri.
- **[Un utente vuole l'ultimo episodio mancante di una stagione vecchia]** → Non ha un pulsante dedicato: usa "✏️ Altra stagione", che apre la scheda della stagione con la domanda "È uscito un nuovo episodio?".
- **[Messaggi già inviati con la vecchia griglia]** → I callback `ss:` continuano a funzionare.

## Migration Plan

Nessuna migrazione di dati. Rilascio con il normale flusso `develop` → `main`. Rollback con revert.
