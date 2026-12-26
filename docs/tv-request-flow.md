# Richieste TV v2: flusso e preparazione della release

Obiettivi, scelte, follow e segnalazioni stanno nel database del bot. L’integrazione in `develop` non attiva il bot di produzione.

## Comportamento

Dopo l’identificazione IMDb, la scheda propone l’ultima stagione regolare presente su Plex, al massimo la successiva nota e «Altre opzioni». Se la serie è assente o ha soltanto speciali, propone S01. La navigazione modifica lo stesso messaggio e disattiva le anteprime.

«Aggiorna» confronta gli episodi con prima uscita originale trascorsa con l’unione delle librerie Plex. Il giorno di uscita, una data nulla e un episodio futuro restano fuori dal calcolo automatico. Senza dati attendibili si possono indicare episodi o richiedere una verifica generica. Anime, ordini alternativi e numerazioni incompatibili passano alla selezione manuale. L’intera serie usa al massimo 20 stagioni e 200 episodi per conferma; senza catalogo rimane disponibile una richiesta generica esplicitamente non verificata.

Il riepilogo accetta un insieme finito e consente di cambiarne il requisito audio. Italiano è il default: la presenza su Plex non prova il doppiaggio. L’amministratore deve attestare il requisito italiano; gli obiettivi in qualsiasi lingua possono avanzare automaticamente. TMDB non prova la conclusione della singola stagione: il bot usa «tutti gli episodi usciti risultano su Plex».

Una conferma autorizza la creazione o l’unione nella stessa pratica stagionale. Il controllo finale Plex non amplia l’insieme. Ogni utente conserva il proprio obiettivo e il proprio stato. Le vecchie richieste mantengono il loro ambito: dopo un join v2 occorre confermare anche la richiesta precedente prima della chiusura aggregata.

## Gestione amministrativa delle serie

Il pannello funziona tramite pulsanti sia nei canali sia nei gruppi. Le azioni a pulsanti sono riservate agli amministratori della chat; la conferma appartiene alla persona che l’ha aperta.

- **Aggiunta tutta**: mostra un riepilogo di tutte le richieste ancora aperte della stagione. «Conferma aggiunta» dichiara che il contenuto e l’audio richiesto sono disponibili. Include esplicitamente l’eventuale richiesta precedente ancora da verificare; le parti già rifiutate restano rifiutate.
- **Solo alcuni episodi**: disponibile quando esistono richieste con episodi precisi. Scegli una richiesta, seleziona gli episodi aggiunti e conferma. L’avanzamento riguarda soltanto la richiesta selezionata; le altre restano invariate. La selezione è paginata e si conserva cambiando pagina.
- **Controlla Plex**: aggiorna ciò che risulta su Plex. Gli episodi precisi in qualsiasi lingua possono avanzare automaticamente. L’audio italiano richiede sempre conferma manuale; una richiesta generica senza episodi specificati resta da verificare anche quando la stagione è presente. Se Plex non risponde, il pannello lo indica e permette la conferma manuale.
- **In attesa**: mette in pausa le esigenze ancora aperte.
- **Rifiuta**: chiede conferma e poi rifiuta le esigenze ancora aperte. Vale anche per i film e per le segnalazioni. La conferma porta l’impronta della richiesta mostrata; se intanto qualcuno si è aggiunto o un altro amministratore l’ha gestita, non vale più e la scheda si aggiorna. Anche i pulsanti delle schede già pubblicate passano dalla conferma.

La scheda apre con il titolo, che porta alla pagina IMDb. Chi chiede la stessa cosa sta in una riga sola; quando la richiesta si chiude restano titolo ed esito.

Una richiesta generica viene indicata come «episodi non precisati». I vecchi pulsanti di attestazione aprono le nuove conferme a pulsanti: non occorre rispondere nel canale con `VERIFICATA`. Le risposte a prompt testuali già emessi restano supportate nei gruppi.

Se la richiesta cambia durante una selezione o un riepilogo, la conferma viene invalidata e il pannello invita a rileggere la richiesta. «Annulla» ripristina il pannello senza aggiornare il progresso. Clic ripetuti sulla stessa conferma non generano altri eventi logici. Gli errori callback usano un avviso Telegram senza pubblicare nuovi messaggi di errore nella chat.

«Segui» è un’adesione distinta, limitata alla stagione scelta. Stabilisce una baseline e avvisa delle nuove disponibilità Plex, senza acquisizione automatica. La prima osservazione attendibile dopo un errore non genera notifiche retroattive. La revoca resta disponibile anche con il flusso sospeso. Audio, sottotitoli, file e qualità hanno un percorso separato di segnalazione; la presenza su Plex non risolve una segnalazione.

## Dati e preparazione

Le colonne `episode_goals`, `episode_events` e `legacy_verification` delle richieste e le tabelle `series_request_batches`, `series_follows` e `content_issues`, con `id` e `payload`, fanno parte del database e non richiedono preparazione.

Prima di un rilascio:

1. Impostare insieme `TMDB_READ_ACCESS_TOKEN` e `TMDB_ATTRIBUTION_LOGO_URL`. L’URL deve essere pubblico HTTPS, PNG/JPEG e mostrare un [logo approvato TMDB](https://www.themoviedb.org/about/logos-attribution), senza alterazioni. `/credits` mostra logo e avviso richiesti dalle [condizioni d’uso](https://www.themoviedb.org/api-terms-of-use), paragrafo 3; il logo deve notarsi meno del nome del bot. Senza entrambe le impostazioni il runtime usa il fallback manuale. Il comando di pubblicazione controlla token e logo.
2. Verificare `/credits` sul bot di prova. Non stampare il token e non inserirlo nell’URL.
3. Provare E01–E06 presenti contro E01–E08 usciti, unione a pratica aperta, arrivo E07, attestazione italiana E07/E08, revoca follow e una segnalazione. Controllare che ogni giro visiti tutte le serie dovute e che un errore provider non blocchi le altre.

Il batch interattivo conserva il progresso e propone la ripresa quando esaurisce il tempo previsto. `TV_FLOW_ENABLED=false` sospende il flusso.

## Retry e limiti

Ogni stagione ha un’azione idempotente, il batch salva il progresso e il retry riprende solo le parti pendenti. Le celle hanno il limite operativo di 40.000 caratteri e vengono validate prima della scrittura; non vengono troncate. Le notifiche persistono il tentativo prima dell’invio e l’esito dopo, con massimo cinque tentativi. Un esito Telegram sconosciuto può produrre una copia al retry. Un 403 disabilita il follow interessato. Gli stati falliti rimangono ispezionabili nei payload operativi.

Ogni 30 minuti si controllano tutte le serie dovute, cinque per esecuzione e con esecuzioni consecutive; ogni esecuzione invia al massimo 15 avvisi. Una serie si interroga su Plex solo se qualcuno la segue o se una sua richiesta può cambiare senza un amministratore. Il tick rapido del recupero log non riconcilia le serie. Monitorare crescita di celle e backlog prima di aumentare frequenza o volume.

## Sospensione e rollback

Per sospendere gli ingressi e i tick v2, rilasciare la stessa build con `TV_FLOW_ENABLED=false`. Richieste e payload restano salvati; i pannelli v2 sono in sola lettura, le vecchie callback non possono chiuderli e i follow possono essere revocati.

Un rollback avviene tramite revert su `develop` e nuova release `develop` → `main`. La build di rollback deve conservare lettori e guardie v2 oppure mantenere le pratiche v2 in sola lettura. Tornare semplicemente a una build precedente senza tali guardie permetterebbe chiusure legacy improprie. Non eliminare colonne, tabelle, eventi o obiettivi per eseguire il rollback. Verificare nuovamente il webhook e provare le callback dei pannelli precedenti.
