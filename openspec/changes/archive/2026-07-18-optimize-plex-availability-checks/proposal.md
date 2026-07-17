## Why

Il controllo Plex introdotto da `add-plex-library-check` può lasciare l'utente senza feedback mentre una cache vuota o scaduta rilegge intere librerie, e oggi degrada silenziosamente quando Plex è irraggiungibile. Il server reale ha inoltre dimostrato che il filtro diretto per GUID IMDb non restituisce i contenuti presenti, mentre una ricerca per titolo limitata alle librerie autorizzate individua rapidamente pochi candidati che possono essere verificati in modo esatto tramite IMDb ID.

## What Changes

- Inviare subito un messaggio di avanzamento durante la risoluzione IMDb e il controllo Plex, quindi conservare quel messaggio e inviare l'esito o la conferma come nuovo messaggio, rendendo visibile lo storico del percorso del bot.
- Aggiungere una ricerca rapida per titolo, eseguita soltanto nelle librerie autorizzate e accettata come match positivo esclusivamente dopo il confronto esatto dell'IMDb ID moderno o legacy.
- Usare l'inventario completo come fallback quando la ricerca rapida non trova un match, così l'assenza non viene dedotta dal solo titolo e non vengono introdotti falsi negativi.
- Applicare un budget temporale complessivo al controllo Plex, oltre ai timeout delle singole richieste HTTP.
- Rendere esplicito all'utente lo stato `unknown`: il bot comunica che non ha potuto verificare Plex ma permette comunque di creare o accodare la richiesta.
- Memorizzare brevemente gli errori Plex per evitare timeout ripetuti e non riprovare immediatamente alla conferma dopo un fallimento recente.
- Riutilizzare un esito recente alla conferma invece di forzare sempre una nuova scansione completa, accettando una breve finestra di consistenza in cambio di una latenza prevedibile.
- Registrare diagnostica sicura su percorso usato, durata ed errore, senza includere token, URL sensibili o dettagli infrastrutturali nei messaggi Telegram.

## Capabilities

### New Capabilities

- Nessuna.

### Modified Capabilities

- `plex-availability`: aggiunge lookup rapido per titolo con verifica IMDb esatta, fallback completo, budget complessivo e cooldown degli errori.
- `request-lifecycle`: aggiunge feedback immediato, comunicazione esplicita dell'esito sconosciuto e riuso del controllo recente durante la conferma.

## Impact

- Prerequisito: la change `add-plex-library-check` deve essere completata e le sue delta spec devono essere disponibili come base delle modifiche qui descritte.
- Codice interessato: client e adapter Plex, cache e policy di refresh, message handler, callback handler, template Telegram e composizione delle dipendenze.
- Test interessati: ricerca mirata e fallback, corrispondenza IMDb, timeout complessivo, cooldown, cache recente, persistenza e ordine dei messaggi di avanzamento e tutti i rami `present`/`absent`/`unknown`.
- Sistemi esterni: sole richieste HTTP GET verso Matflix Plex Server e chiamate Telegram per invio messaggi e disattivazione delle tastiere inline già usate; nessuna nuova dipendenza o scrittura su Plex.
