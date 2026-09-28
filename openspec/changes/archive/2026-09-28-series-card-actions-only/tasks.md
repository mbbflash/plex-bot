## 1. Dominio

- [x] 1.1 Aggiungere a `src/domain/series-overview.ts` il formatter della riga di stato di una stagione (`Sxx · E01–Eyy`, `Sxx · fino a Eyy, manca …`, `Sxx · presente`, `Sxx · non presente`)
- [x] 1.2 Aggiungere il calcolo delle azioni ordinate per una serie presente (scorciatoia su `L`, stagioni precedenti con buchi, stagioni intermedie assenti, `L+1`), limitato alla finestra di 12 stagioni
- [x] 1.3 Test unitari in `tests/series-overview.test.ts` per righe, ordine delle azioni, soli speciali e serie con molte stagioni

## 2. Scheda della serie presente

- [x] 2.1 In `src/bot/series-card-view.ts` comporre il testo con le righe per stagione e il riepilogo "…e altre N stagioni"
- [x] 2.2 Sostituire la griglia con i pulsanti d'azione, uno per riga, tutti su `series-season:tt…:N`, seguiti da "✏️ Altra stagione" e "🔎 Fai una nuova richiesta"
- [x] 2.3 Rimuovere `gridLabel`, lasciando invariati la griglia neutra, `seasonCard` e il callback `ss:`

## 3. Test di flusso

- [x] 3.1 Aggiornare `tests/series-card-flow.test.ts`: Lanterns (`S01 · E01–E07`, niente pulsante S01), stati misti, buchi in una stagione precedente, soli speciali, molte stagioni
- [x] 3.2 Test del tap diretto su "📥 Richiedi la Sxx", "🆕 Richiedi la Syy" e "⚠️ Mancano episodi di Sxx", con la riga `Tipo:` nel log
- [x] 3.3 Test del callback legacy `ss:` e della navigazione della griglia neutra con "⬅️ Indietro"
- [x] 3.4 Verificare il limite di 64 byte per i callback delle nuove azioni

## 4. Verifica

- [x] 4.1 `npm run check` verde
- [x] 4.2 `openspec validate series-card-actions-only` senza errori
