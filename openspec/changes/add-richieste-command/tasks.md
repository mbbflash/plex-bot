## 1. Fondamenta: stati e accesso allo Sheet

- [ ] 1.1 Aggiungere in `modules/helpers.js` la mappatura stato → etichetta (vuoto → "📨 Nuova", `attesa` → "⏸ In attesa", `completata` → "✅ Completata", `declinata` → "❌ Declinata") e un helper `isClosed(row)` (`status` ∈ {completata, declinata})
- [ ] 1.2 In `modules/sheetsapi.js`, far sì che `getRow` restituisca solo la riga **aperta** per l'id richiesto (ignorando le righe chiuse)
- [ ] 1.3 Aggiungere `getRowsByUser(uid)` a `modules/sheetsapi.js`: filtra `getRows()` con `row.users.split('&').includes(String(uid))`

## 2. Soft-delete in closeRequest

- [ ] 2.1 In `closeRequest` (index.js), sostituire `sheet.deleteRequest({ id })` con `sheet.updateRequest({ id }, { status: 'completata' })` per "success" e `{ status: 'declinata' }` per "deny"
- [ ] 2.2 Verificare che `updateRequest` aggiorni solo la riga aperta (coerente con il nuovo `getRow`) e che i guard sulle doppie transizioni nel testo del log restino funzionanti
- [ ] 2.3 Sostituire le stringhe di stato inline in `handleCallbackQuery` e `/resend` con l'helper di mappatura del punto 1.1

## 3. Comando /richieste

- [ ] 3.1 Aggiungere il ramo `else if (/^\/richieste/i.test(msg.text))` in `handleMessage` prima del fallback: recupera le righe con `getRowsByUser(msg.from.id)`, ordina aperte prima delle chiuse (timestamp discendente nel gruppo), formatta ogni riga come `<emoji> <id> — <fromNow()>`
- [ ] 3.2 Gestire il caso vuoto con messaggio dedicato che rimanda a `/start`; inviare la lista con `disable_web_page_preview: true` (testi in `templates.js` se coerente con lo stile esistente)
- [ ] 3.3 Aggiungere `/richieste` a `setMyCommands` accanto a `/start`

## 4. Verifica

- [ ] 4.1 Aggiornare/aggiungere test Jest per gli helper (mappatura stati, `isClosed`) e per il filtro di `getRowsByUser`
- [ ] 4.2 Test manuale in polling: creare richiesta, accodarsi con secondo utente, `/richieste` in ogni stato (nuova, attesa, completata, declinata), nuova richiesta per titolo già completato → nuova riga
- [ ] 4.3 Eseguire lint e suite di test del repo
