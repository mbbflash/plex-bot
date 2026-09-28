## Context

Il flusso delle serie ha due punti di ingresso alla richiesta stagionale:

- la scheda di conferma della ricerca, dove Plex non è ancora stato controllato;
- l'esito "già disponibile", che arriva dopo il controllo Plex sulla serie intera.

La change `restore-season-request-on-present-series` ha aggiunto il secondo punto di ingresso, con le etichette "🔄 Nuovi episodi" e "📺 Altra stagione". Sulla scheda però è rimasto "📺 Richiedi una stagione". Quando si preme un pulsante stagionale, `clearCallbackKeyboard` svuota l'intera tastiera dell'esito.

`PlexAvailability.find` ha due livelli di cache:

- gli esiti recenti per `(type, imdbId)`, validi 2 minuti;
- l'inventario IMDb delle librerie, valido 10 minuti.

`forceRefresh` scavalca entrambi e ricarica l'inventario completo di tutte le librerie, che è l'operazione più costosa. Nessun chiamante l'ha mai passato. Per questo il controllo alla conferma stagionale, che avviene subito dopo quello mostrato nella conferma, restituisce quasi sempre l'esito in cache. Gli episodi di una serie invece vengono letti da Plex (`client.episodes`) a ogni controllo non servito dalla cache degli esiti.

## Goals / Non-Goals

**Goals:**

- Dare nomi coerenti alle azioni equivalenti e rendere esplicito cosa chiede "✅ Richiedi" su una serie.
- Offrire una scorciatoia per la stagione successiva all'ultima presente.
- Lasciare utilizzabile "🔎 Fai una nuova richiesta" sull'esito "già disponibile".
- Rendere davvero aggiornata la copertura rilevata alla conferma stagionale, senza ricaricare l'inventario.
- Conservare il creatore nel testo di ripiego del ritiro.

**Non-Goals:**

- Eliminare la scrittura e il ritiro del log "già soddisfatta": senza stato di conversazione il bot non può sapere in anticipo se l'utente sceglierà una stagione.
- Controllare Plex già sulla scheda di conferma: resta valida la decisione di `defer-plex-check-and-log-satisfied`.
- Cambiare la presentazione delle righe già soddisfatte in `/richieste`.
- Richieste per singolo episodio.

## Decisions

### 1. Etichette

| Punto                          | Prima                      | Dopo                                 |
| ------------------------------ | -------------------------- | ------------------------------------ |
| Scheda di conferma, serie      | `✅ Richiedi`              | `✅ Richiedi la serie`               |
| Scheda di conferma, serie      | `📺 Richiedi una stagione` | `📺 Stagione o episodi mancanti`     |
| Esito "già disponibile", serie | `📺 Altra stagione`        | `📺 Altra stagione o episodi`        |
| Conferma stagionale            | `✅ Richiedi/aggiorna Sxx` | `✅ Richiedi Sxx / episodi mancanti` |
| Scheda di conferma, film       | `✅ Richiedi`              | invariata                            |

Le etichette nominano gli episodi mancanti senza promettere la scelta di un singolo episodio: le richieste restano per stagione e la conferma mostra fin dove arriva Plex (es. `S01E05`), che è l'informazione utile all'admin. Il prompt della stagione aggiunge: "Se mancano degli episodi, indica la stagione a cui appartengono: segnalerò all'admin fin dove arriva Plex." Le etichette restano corte per non essere troncate su mobile.

- _Alternativa scartata_: "Richiedi un episodio". Promette una scelta per episodio che il modello dati (colonna `season`) non supporta, e produce un'etichetta troppo lunga per Telegram mobile.

I `callback_data` non cambiano, quindi i messaggi già presenti nelle chat continuano a funzionare.

### 2. Scorciatoia "🆕 Nuova stagione"

La tastiera `presentSeriesKeyboard(imdbId, latestSeason, logMsgId)` aggiunge, dopo "🔄 Nuovi episodi Sxx", il pulsante "🆕 Nuova stagione S(xx+1)". Usa la stessa callback `season:update:<imdbId>:<xx+1>[:<logMsgId>]` e quindi riusa il percorso di conferma esistente. Non serve una callback nuova: `season:update` accetta qualsiasi stagione. Se `latestSeason` è `undefined` (sono presenti solo speciali), non compare nessuna delle due scorciatoie.

- _Alternativa scartata_: una tastiera con tutte le stagioni. Allunga molto l'esito per le serie lunghe e non copre comunque `S00`.

### 3. Tastiera dell'esito dopo una scelta stagionale

Le callback `season:start` e `season:update` oggi chiamano `clearCallbackKeyboard`. Il messaggio d'origine può essere di due tipi:

- scheda di conferma: nessun pulsante di nuova richiesta;
- esito "già disponibile": ha il pulsante di nuova richiesta.

L'handler non sa da quale dei due arriva. La soluzione: se la tastiera del messaggio d'origine (`query.message.reply_markup`) contiene `start:new`, il bot la sostituisce con `newRequestKeyboard`; altrimenti la svuota come oggi. Il criterio si basa solo su dati che il messaggio porta già e funziona anche con i messaggi più vecchi.

- _Alternativa scartata_: un marcatore in più nei `callback_data`. Allunga il payload e non vale per i pulsanti già inviati.

### 4. Controllo finale senza la cache degli esiti

`find` accetta una nuova opzione `skipRecent?: boolean`. Quando è attiva, `find` ignora la cache degli esiti recenti ma usa l'inventario valido, oppure lo ricarica se è scaduto come avviene oggi. Poi rilegge gli episodi della serie e aggiorna la cache degli esiti.

`submitRequest` passa `{ skipRecent: true }` quando `season` è definita. Le richieste della serie intera restano invariate, perché la scheda non controlla più Plex e la cache raramente è già popolata.

La spec viene riformulata: "ripetere il controllo Plex ignorando gli esiti recenti in cache". È più precisa di "refresh forzato", che faceva pensare a un ricaricamento dell'inventario mai implementato.

- _Alternativa scartata_: passare `forceRefresh: true`. Ricarica tutte le librerie a ogni conferma stagionale, con rischio di timeout (budget) e quindi di un esito `unknown`, per un vantaggio minimo: la serie è già nota come presente.

### 5. Testo di ripiego con il creatore

`retractSatisfiedLog` riceve lo `username` di chi conferma. È lo stesso utente che ha creato il log, perché lo store cancella la riga solo se l'utente è tra i richiedenti. Il testo diventa:

`Creatore: @<username>\nRichiede: <url IMDb>\nStato: ↪️ Ritirata (convertita in richiesta Sxx)`

## Risks / Trade-offs

- [La nuova stagione `S(xx+1)` potrebbe non esistere ancora] → La conferma mostra "Sxx non è attualmente presente" e l'admin può declinare. Vale lo stesso compromesso già accettato per "Nuovi episodi".
- [`skipRecent` aggiunge una lettura degli episodi a ogni conferma stagionale] → È una sola chiamata paginata per una serie già individuata. Si accetta in cambio di una copertura aggiornata.
- [Se Plex non risponde, `skipRecent` restituisce `unknown` invece dell'esito in cache] → È il comportamento fail-open già previsto dalla spec per l'esito sconosciuto.
- [Sui messaggi più vecchi, il riconoscimento di `start:new` dipende da `reply_markup` nella callback] → Telegram include sempre la tastiera inline del messaggio nella `CallbackQuery`. Se manca, il bot svuota la tastiera come oggi.

## Migration Plan

Non serve migrare dati. I `callback_data` non cambiano e i messaggi esistenti nelle chat continuano a funzionare. Per il rollback basta un revert su `develop` e un nuovo rilascio.
