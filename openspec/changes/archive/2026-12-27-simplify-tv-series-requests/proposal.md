## Why

Il flusso attuale confonde l'assenza di buchi fino all'ultimo episodio Plex con la copertura delle uscite, ripete anteprime e conferme e non identifica gli episodi finali mancanti. Una richiesta come S03 E07–E08 deve avere un obiettivo finito, una sola conferma e uno stato comprensibile anche quando esiste una pratica stagionale precedente.

## What Changes

- Scheda compatta: ultima stagione utile, al massimo la successiva e «Altre opzioni»; niente griglia arbitraria S01–S08 né locandine ripetute.
- Catalogo TMDB per episodi e date di prima uscita, con corrispondenza IMDb verificata, cache, limiti e selezione manuale quando i dati sono incerti. L'uscita originale non garantisce disponibilità italiana.
- «Aggiorna stagione» propone solo episodi già usciti e assenti; «Scegli episodi» accetta insiemi e intervalli espliciti. Il riepilogo congela l'insieme: nessuna uscita successiva viene aggiunta implicitamente.
- Un'unica conferma autorizza anche l'unione a una pratica stagionale compatibile. Il controllo Plex finale elimina solo episodi già presenti, senza ulteriori conferme per una semplice riduzione.
- Stato distinto per copertura sconosciuta, aggiornata alle uscite, stagione conclusa completa e disponibilità parziale; soddisfazione e notifiche per obiettivo del singolo richiedente.
- «Segui uscite» separato, limitato alla stagione scelta, revocabile e persistente; avvisa della disponibilità su Plex, senza promettere acquisizione automatica.
- Segnalazioni separate per audio, qualità e file non utilizzabili; gestione prudente di speciali e numerazioni incompatibili.
- Compatibilità di richieste e pulsanti esistenti, riuso del recupero inoltri e del writer seriale Google Sheets.

## Capabilities

### New Capabilities

- `tv-episode-catalog`: identità, date, numerazione, confronto con Plex e degrado manuale.
- `series-following`: adesione esplicita alle uscite di una stagione e notifiche persistenti di disponibilità.
- `series-content-issues`: segnalazioni circoscritte su episodi già presenti.

### Modified Capabilities

- `season-requests`: navigazione compatta, obiettivi finiti, conferma unica e unione senza seconda domanda.
- `request-lifecycle`: avanzamento e completamento per obiettivi, log amministrativo e notifiche verificabili.
- `my-requests`: visibilità di obiettivi, avanzamento, inoltro e sottoscrizioni nella cronologia.

## Impact

Coinvolge viste serie, handler stagionali, intenzioni, cronologia, azioni amministrative e adapter Sheets; aggiunge un adapter TMDB e controlli schedulati attraverso il writer esistente. Richiede preparazione compatibile dei fogli, credenziale TMDB nell'ambiente production, attribuzione conforme al provider e prove isolate con fixture. Non richiede DynamoDB. Questa PR contiene solo pianificazione; versione applicativa invariata. La futura implementazione è una feature con incremento minor e segue PR verso develop; produzione tramite release separata.
