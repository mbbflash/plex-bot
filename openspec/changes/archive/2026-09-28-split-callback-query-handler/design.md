## Context

Dopo `cleanup-duplication-and-dead-code`, `CallbackQueryHandler` è una classe di circa 420 righe. Tutti i suoi metodi privati leggono `this.dependencies` e nient'altro: la classe fa solo da contenitore. L'unico export usato altrove è `createCallbackQueryHandler`, sia da `createPlexBot` sia dai test.

## Goals / Non-Goals

**Goals:**

- Un modulo per flusso, ciascuno sotto le 300 righe senza deroghe al lint.
- Un router che renda leggibile l'ordine di instradamento.

**Non-Goals:**

- Cambiare comportamento, testi o callback.
- Riscrivere la logica dei flussi: si sposta, non si riprogetta.

## Decisions

- **Funzioni al posto della classe.** Ogni modulo esporta funzioni che ricevono `ResolvedDependencies` in modo esplicito, come già fanno `message-handler.ts` e `request-history-handler.ts`. Alternativa scartata: tre classi, che reintrodurrebbero un contenitore senza stato.
- **Contratto dei flussi.** I flussi che possono non riconoscere un'azione (navigazione, cronologia) restituiscono `Promise<boolean>`, come fa già `handleRequestHistoryCallback`. Il router li prova in ordine.
- **Ordine del router, invariato:**
  1. canale di log;
  2. cronologia;
  3. `start:new`;
  4. scelta del tipo;
  5. "cerca ancora";
  6. navigazione della serie;
  7. invio della richiesta.
- **`parseRequestData` sta in `request-submission.ts`,** accanto a chi consuma il risultato.
- **Messaggi utente del join e della creazione** restano nel modulo di invio. Spostarli in `templates.ts` sarebbe una modifica di copy fuori scopo.

## Risks / Trade-offs

- [Un ramo del router finisce in un ordine diverso e un'azione viene intercettata dal flusso sbagliato] → l'ordine è elencato qui e riprodotto una riga per ramo; i test degli handler coprono ogni tipo di callback.
