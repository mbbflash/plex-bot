## Context

Il bot è una Lambda Node.js (webhook Telegram) con un Google Sheet come database (`modules/sheetsapi.js`, un'unica tab). Ogni riga rappresenta una richiesta: `id` (link imdb), `madeby` (username creatore), `users` (id Telegram concatenati con `&`), `timestamp`, `chat_id`, `msg_id`, `status`.

Stato attuale del ciclo di vita:

- `rowBuilder` non imposta `status`: una richiesta nuova ha `status` vuoto.
- L'admin, dal canale di log, può marcare "stall" (`status: 'attesa'`), "success" o "deny".
- "success" e "deny" **cancellano la riga** (`sheet.deleteRequest` in `closeRequest`, `index.js`): non esiste storico e l'utente non può interrogare lo stato delle proprie richieste.

## Goals / Non-Goals

**Goals:**

- Comando `/richieste` che mostra all'utente le proprie richieste (aperte e chiuse) con stato ed età relativa.
- Soft-delete: gli esiti finali restano sullo Sheet come `status: 'completata'` / `'declinata'`.
- Le richieste chiuse non devono interferire con nuove richieste per lo stesso titolo.

**Non-Goals:**

- Recupero dei titoli leggibili da IMDb (la lista mostra i link `imdb.com/title/...`).
- Pulizia/purge periodico dello Sheet (accettiamo la crescita illimitata).
- Paginazione della lista `/richieste`.
- Migrazione dei dati storici già cancellati (irrecuperabili).

## Decisions

1. **Soft-delete via colonna `status` esistente** — nessuna nuova colonna. Valori: vuoto = nuova, `attesa`, `completata`, `declinata`. Alternativa scartata: tab "archivio" separata — più API call e più complessità senza beneficio per un volume così piccolo.

2. **Definizione di "richiesta aperta"**: `status` vuoto o `attesa`. Helper unico (es. `isClosed(row)`) usato sia da `handleCallbackQuery` sia da `getRow`. Il lookup di duplicati in `handleCallbackQuery` deve ignorare le righe chiuse: richiedere un titolo già completato crea una **nuova riga**. Conseguenza: `id` non è più univoco nello Sheet; `getRow` deve restituire la riga **aperta** per quell'id (al più una). Le funzioni che operano sulla chiusura (`closeRequest`, `/resend`) operano anch'esse sulla riga aperta.

3. **`closeRequest`**: sostituire `sheet.deleteRequest({ id })` con `sheet.updateRequest({ id }, { status: 'completata' | 'declinata' })`. I guard esistenti sul testo del messaggio di log (che evitano doppie transizioni) restano invariati. `deleteRequest` rimane nel modulo per usi manuali ma non è più chiamato dal flusso.

4. **`/richieste` in `handleMessage`**: nuovo ramo `else if (/^\/richieste/i.test(msg.text))` prima del fallback. Filtro: `row.users.split('&').includes(String(msg.from.id))`. Nuovo metodo `getRowsByUser(uid)` in `sheetsapi.js` (una passata su `getRows()`). Ordinamento: aperte prima, poi chiuse, entro il gruppo per timestamp discendente. Formato riga: `<emoji stato> <id> — <moment(...).fromNow()>`. Messaggio inviato con `disable_web_page_preview: true` per evitare anteprime dei link imdb. Caso vuoto: messaggio dedicato che rimanda a `/start`.

5. **Mappatura stato → emoji** centralizzata in un helper (oggi la stringa `'📨 Nuova' / '⏸ In attesa'` è duplicata inline in due punti di `index.js`): vuoto → 📨 nuova, `attesa` → ⏸ in attesa, `completata` → ✅ completata, `declinata` → ❌ declinata.

6. **Registrazione comando**: aggiungere `/richieste` a `setMyCommands` (attivo solo in modalità polling, come oggi per `/start`; la registrazione in produzione resta un'operazione manuale, invariata rispetto a oggi).

## Risks / Trade-offs

- [Crescita illimitata dello Sheet] → accettata esplicitamente (opzione B scelta dall'utente); `getRows()` carica tutte le righe a ogni chiamata, con volumi da bot personale resta trascurabile. Se in futuro degradasse, si può aggiungere un purge (opzione C) senza cambiare il modello dati.
- [Righe duplicate per lo stesso `id` (una chiusa + una aperta)] → tutte le letture per id passano da `getRow`, che restituisce solo la riga aperta; le righe chiuse sono terminali e non vengono più aggiornate.
- [Messaggio `/richieste` oltre il limite Telegram di 4096 caratteri per utenti con moltissime richieste] → improbabile nel contesto; non gestito (non-goal la paginazione).
- [Bug preesistente `if (i)` in `addUser` (indice 0)] → fuori scope di questa change, tracciato separatamente.

## Migration Plan

- Nessuna migrazione dati: le righe esistenti hanno già `status` vuoto o `attesa`, entrambi valori validi.
- Deploy standard della Lambda. Rollback: ripristinare la versione precedente; le righe `completata`/`declinata` accumulate nel frattempo verrebbero trattate dal vecchio codice come duplicati attivi per lo stesso id — in caso di rollback prolungato vanno cancellate a mano dallo Sheet.

## Open Questions

- Nessuna bloccante. (Eventuale: mostrare anche il conteggio di utenti in attesa per ogni richiesta in `/richieste` — omesso per semplicità.)
