## 1. Prerequisito delle specifiche

- [x] 1.1 Sincronizzare la capability `plex-server-status` da `add-matflix-status-command` nelle specifiche principali e verificare che rappresenti il comportamento attualmente distribuito.
- [x] 1.2 Completare o riconciliare le attività residue di `add-matflix-status-command` e archiviarla prima di finalizzare questa change.

## 2. Budget e recupero endpoint

- [x] 2.1 Aggiungere test deterministici che dimostrino il falso negativo corrente: un endpoint cacheato raggiunge la propria scadenza, viene invalidato e una nuova discovery può fornire un endpoint funzionante.
- [x] 2.2 Separare l'invalidazione dell'endpoint dalla decisione di retry, mantenendo invariato il trattamento degli errori non qualificanti.
- [x] 2.3 Introdurre scadenze configurabili di un secondo per discovery, 2,5 secondi per il primo probe e tre secondi per il secondo probe, tutte subordinate al budget complessivo residuo.
- [x] 2.4 Portare il budget complessivo di `LivePlexServerStatus` a otto secondi e verificare che venga eseguito al massimo un retry.
- [x] 2.5 Coprire con test successo rapido, recupero riuscito, recupero esaurito, budget globale scaduto, machine mismatch e condivisione dei probe concorrenti.

## 3. Feedback Telegram adattivo

- [x] 3.1 Aggiungere il template sicuro `⏳ Sto verificando la connessione a Matflix…` senza dettagli tecnici.
- [x] 3.2 Introdurre nel message handler la gara deterministica fra completamento del controllo e soglia di 1,5 secondi, annullando il timer quando il percorso rapido termina per primo.
- [x] 3.3 Sul percorso lento conservare il `message_id` restituito da `sendMessage` e sostituire il messaggio temporaneo con il risultato tramite `editMessageText`.
- [x] 3.4 Aggiungere test con timer finti per tutti e tre gli esiti sul percorso rapido e lento, inclusi il confine della soglia, una sola risposta persistente e richieste concorrenti.
- [x] 3.5 Verificare che messaggi e log non espongano token, URL, host, IP, porte, machine identifier, origine dell'endpoint o durata del probe.

## 4. Runtime e documentazione

- [x] 4.1 Impostare a dodici secondi il timeout esplicito della funzione `bot` in Serverless e aggiungere o aggiornare la relativa verifica automatizzata.
- [x] 4.2 Aggiornare README e documentazione operativa spiegando fast path, feedback adattivo, budget limitato e significato di raggiungibilità dal bot.
- [x] 4.3 Eseguire `npm run check` e correggere ogni regressione mantenendo l'assenza di autenticazione Serverless durante la validazione ordinaria.
- [x] 4.4 Validare la change OpenSpec e verificare che proposta, design, delta spec e task restino coerenti.

## 5. Integrazione

- [x] 5.1 Ispezionare il diff e includere soltanto le modifiche previste dalla change.
- [x] 5.2 Committare e pushare soltanto `agent/improve-matflix-status-reliability`, aprire una pull request verso `develop` e attendere il completamento di `Quality checks`.
- [x] 5.3 Dopo il merge in `develop`, lasciare l'eventuale rilascio di produzione al processo separato tramite pull request `develop` verso `main`.

L'integrazione è avvenuta tramite agent/integrate-matflix-status (PR #32), con inclusione nelle release successive fino alla #58. La voce 5.2 descrive il flusso originario; non occorre ripeterlo. Nessun nuovo deploy eseguito.
