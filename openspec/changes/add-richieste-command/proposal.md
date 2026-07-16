## Why

Oggi un utente invia una richiesta e poi non ha alcun modo di sapere a che punto è: vive nel buio finché non arriva la notifica di completamento. Inoltre le richieste completate o declinate vengono cancellate dallo Sheet, quindi non esiste alcuno storico consultabile.

## What Changes

- Nuovo comando Telegram `/richieste` che elenca le richieste dell'utente (quelle in cui il suo id compare nella colonna `users`) con stato ed età relativa: 📨 nuova, ⏸ in attesa, ✅ completata, ❌ declinata.
- **BREAKING (comportamento interno)**: `closeRequest` non cancella più la riga dallo Sheet su "success"/"deny"; imposta invece `status: 'completata'` / `status: 'declinata'` (soft-delete). Lo Sheet diventa storico permanente e cresce nel tempo.
- Il comando `/richieste` viene registrato in `setMyCommands` accanto a `/start`.
- Nuovo metodo `getRowsByUser(uid)` in `modules/sheetsapi.js` per filtrare le righe per utente.
- I punti che oggi trattano "riga presente = richiesta aperta" devono ignorare le righe con stato `completata`/`declinata` (es. una nuova richiesta per un titolo già completato deve creare una nuova richiesta, non accodare l'utente a quella chiusa).

## Capabilities

### New Capabilities

- `my-requests`: elenco delle proprie richieste con stato tramite comando `/richieste`.
- `request-lifecycle`: ciclo di vita delle richieste con soft-delete — gli stati finali (`completata`, `declinata`) vengono registrati sullo Sheet invece di cancellare la riga, e le richieste chiuse non bloccano nuove richieste per lo stesso titolo.

### Modified Capabilities

<!-- Nessuna: non esistono spec preesistenti in openspec/specs/. -->

## Impact

- `index.js`: `handleMessage` (nuovo ramo `/richieste`), `closeRequest` (soft-delete), `handleCallbackQuery` (il lookup di richieste esistenti deve escludere quelle chiuse), `setMyCommands`.
- `modules/sheetsapi.js`: nuovo metodo `getRowsByUser`; `deleteRequest` resta ma non viene più chiamato dal flusso di chiusura.
- `templates.js`: eventuali nuovi testi per la lista `/richieste` e il caso vuoto.
- Google Sheet: la colonna `status` acquisisce due nuovi valori (`completata`, `declinata`); il volume di righe cresce senza limite (nessuna pulizia automatica).
- `/resend` e i punti che leggono `existing.status` devono gestire i nuovi valori.
