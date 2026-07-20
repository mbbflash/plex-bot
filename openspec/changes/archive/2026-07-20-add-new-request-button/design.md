## Context

Il flusso di conferma richiesta termina in `CallbackQueryHandler` con cinque messaggi di esito, tutti inviati come `sendMessage` senza tastiera inline:

- **già su Plex** — `submitRequest`, ramo `availability.status === 'present'` (`callback-query-handler.ts:140-148`), testo `template.requestNotForwarded` + dettagli;
- **richiesta inoltrata / stagione inoltrata** — `createRequest` (`:281-285`), testo `template.creation` o `template.seasonCreation`;
- **accodamento come nuovo utente** e **utente già in lista** — `joinExistingRequest` (`:308-323`).

Il menù iniziale è già prodotto da `template.start` + `startMenuOptions()` ed è invocato oggi solo dal comando `/start` in `message-handler.ts:236-238`. I callback dei pulsanti passano già per `handle()`, dove `startSelection` gestisce `start:movie` / `start:series` (regex `^start:(movie|series)$`).

Vincolo di piattaforma: un inline button Telegram non può "digitare" un comando al posto dell'utente; può solo emettere un `callback_data`. La ripartenza va quindi realizzata come callback che riproduce lato server l'esito di `/start`.

## Goals / Non-Goals

**Goals:**

- Un unico pulsante riutilizzabile "🔎 Fai una nuova richiesta" agganciato a tutti e cinque gli esiti terminali del flusso di conferma e alla notifica di completamento (`success`).
- Alla pressione, comportamento identico a `/start` (stesso testo, stesso menù).
- Sostituzione dell'invito testuale a `/start` nel messaggio `success` con il pulsante.
- Nessun pulsante sulle notifiche di esito negativo (`stall`, `deny`).

**Non-Goals:**

- Nessun comando `/richiesta` nuovo.
- Nessuna modifica ai pulsanti amministrativi del canale di log.
- Nessuna modifica a storage, deduplicazione o verifica Plex.
- Non si rimuove/disattiva il pulsante dopo l'uso (resta scorciatoia idempotente).

## Decisions

**1. Callback `start:new` gestito con un branch dedicato in `handle()`.**
Si aggiunge in `handle()`, prima di `startSelection`, un controllo `if (action === 'start:new')` che invia `template.start` con `startMenuOptions()` e ritorna. Non si estende la regex di `startSelection`: `start:new` non è un `ContentType`, tenerlo separato evita di sporcare quella funzione. In alternativa si sarebbe potuto fare un deep-link `t.me/bot?start=...` (apre esternamente, UX peggiore) o `switch_inline_query_current_chat` (richiede inline mode, non invia). Scartati.

**2. Tastiera centralizzata in `templates.ts`.**
Si aggiunge un export riutilizzabile (es. `newRequestKeyboard`) con la singola riga di pulsante, coerente con `keyboards.log` già presente. Gli esiti terminali passano questa `reply_markup` alle rispettive `sendMessage`. Un helper unico evita divergenze di testo/`callback_data` tra i cinque punti.

**3. Il pulsante convive con `withPlexWarning`.**
Nei rami `createRequest` e `joinExistingRequest` il testo può ricevere il suffisso `plexUnverifiedSuffix`. La tastiera è indipendente dal testo: si aggiunge come opzione `reply_markup` senza toccare la logica dell'avviso.

**4. `success` sostituisce la riga "/start" con il pulsante.**
Il messaggio `success` (notifica di completamento inviata da `notifyRequesters`) oggi contiene "Vuoi richiedere altri contenuti? Usa il comando /start". Il `parse_mode: MarkdownV2` non è un ostacolo alla tastiera inline (`reply_markup` è indipendente dalla formattazione del testo), e quel messaggio è il momento con la maggiore propensione a una nuova richiesta ("contenuto pronto → ne voglio un altro"). Si rimuove quindi la riga testuale e si aggancia `newRequestKeyboard`.

`notifyRequesters` invia con la stessa `sendMessage` anche `stall` (in pausa) e `deny` (rifiutata): il pulsante SHALL essere agganciato **solo** al ramo di successo, dove un invito a ripartire è appropriato, e NON agli esiti negativi. Si aggiunge quindi un condizionale che passa `reply_markup` solo quando l'esito è il completamento (default, `action` non in `stall`/`deny`).

## Risks / Trade-offs

- **Pulsanti storici cliccabili all'infinito** → è voluto: il branch è idempotente (apre solo il menù), nessuno stato da consumare. Nessuna mitigazione necessaria.
- **Duplicazione del `callback_data` in più punti** → mitigata centralizzando la tastiera in `templates.ts`.
- **Regressione sui test esistenti dei messaggi di esito** → i test in `tests/callback-query-handler.test.ts` verificano già gli esiti; vanno estesi per la presenza della tastiera e va aggiunto un test per il callback `start:new`.
- **Coerenza copy** → il testo del pulsante e l'etichetta vanno verificati rispetto al tono degli altri messaggi; rischio minimo.
