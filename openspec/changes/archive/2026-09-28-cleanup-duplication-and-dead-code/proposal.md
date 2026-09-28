## Why

Una revisione di tutto il codice su `develop` ha trovato codice morto e diverse logiche scritte più volte. Il caso più rischioso è il testo del messaggio nel canale di log: viene costruito in tre punti diversi, mentre il pannello admin lo rilegge con una regex. Se i tre punti divergono, `/resend` e la chiusura delle richieste possono smettere di funzionare. Conviene sistemare adesso, prima di spezzare il callback handler (change successiva), così lo split sposta codice già pulito.

## What Changes

Refactoring senza cambi di comportamento visibili a utenti o admin.

- **Codice morto rimosso:**
  - `formatRequestList` (sostituita dalla cronologia paginata);
  - i template `searchFail` e `myRequests`, mai usati;
  - il tipo `PlexContentType`, identico a `ContentType`.
- **Un solo costruttore per i metadati non disponibili:** `metadataUnavailable()` sostituisce i letterali `{ status: 'unavailable' }` e la copia locale nell'enrichment.
- **Helper condivisi al posto dei duplicati:**
  - testo del messaggio nel canale di log, usato da creazione, join, `/resend` e richieste già soddisfatte;
  - riconoscimento dell'errore Telegram "message is not modified";
  - riconoscimento del timeout (`DOMException` `AbortError`/`TimeoutError`) nell'infrastruttura Plex;
  - lettura dei metadati con fallback e completamento dei metadati mancanti, condivisi tra callback handler e cronologia;
  - dimensione pagina della cronologia in un'unica costante;
  - codici stagione ed episodio (`Sxx`, `Exx`, `SxxEyy`) formattati da un solo modulo;
  - prompt "prova a correggere il nome";
  - `clearCallbackKeyboard` e `deleteCallbackMessage`, identiche, unite in una funzione.
- **Default delle dipendenze risolti in un solo punto:** metadati IMDb, Plex disabilitato e stato Plex disabilitato vengono applicati da un'unica funzione, non più con `??` sparsi negli handler.
- **`index.ts` semplificato:** tolta la condizione ridondante sulla costruzione di `CachedPlexAvailability`.

Non-goal:

- spezzare `callback-query-handler.ts` (change successiva);
- rimuovere i callback e i testi legacy;
- modificare il controllo Plex, i testi mostrati o il formato del foglio.

## Capabilities

### New Capabilities

<!-- Nessuna. -->

### Modified Capabilities

- `request-lifecycle`: rende esplicito come requisito il formato unico, già in uso, del messaggio nel canale di log. Vale per creazione, join e `/resend`. Il comportamento non cambia.

## Impact

- `src/bot/handlers/*`, `src/bot/*` (templates, satisfied-log, series-card, request-history, enrichment, create-bot, types);
- `src/domain/request.ts`, `plex-format.ts`, `series-overview.ts`, `content-metadata.ts`, `plex-availability.ts`, `request-history*.ts`;
- `src/infrastructure/plex-*.ts`, `src/index.ts`;
- test: rimozione del test di `formatRequestList`, eventuali aggiornamenti degli import. Il comportamento osservato dai test esistenti non cambia.
