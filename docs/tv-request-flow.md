# Richieste TV v2: flusso e preparazione della release

La feature usa Google Sheets e non introduce DynamoDB. La versione applicativa corrente è definita in `src/domain/app-version.ts`. L’integrazione in `develop` non attiva il bot di produzione.

## Comportamento

Dopo l’identificazione IMDb, la scheda propone l’ultima stagione regolare presente su Plex, al massimo la successiva nota e «Altre opzioni». Se la serie è assente o ha soltanto speciali, propone S01. La navigazione modifica lo stesso messaggio e disattiva le anteprime.

«Aggiorna» confronta gli episodi con prima uscita originale trascorsa con l’unione delle librerie Plex. Il giorno di uscita, una data nulla e un episodio futuro restano fuori dal calcolo automatico. Senza dati attendibili si possono indicare episodi o richiedere una verifica generica. Anime, ordini alternativi e numerazioni incompatibili passano alla selezione manuale. L’intera serie usa al massimo 20 stagioni e 200 episodi per conferma; senza catalogo rimane disponibile una richiesta generica esplicitamente non verificata.

Il riepilogo accetta un insieme finito e consente di cambiarne il requisito audio. Italiano è il default: la presenza su Plex non prova il doppiaggio. L’amministratore deve attestare il requisito italiano; gli obiettivi in qualsiasi lingua possono avanzare automaticamente. TMDB non prova la conclusione della singola stagione: il bot usa «tutti gli episodi usciti risultano su Plex».

Una conferma autorizza la creazione o l’unione nella stessa pratica stagionale. Il controllo finale Plex non amplia l’insieme. Ogni utente conserva il proprio obiettivo e il proprio stato. Le vecchie richieste mantengono il loro ambito: dopo un join v2 occorre confermare anche la richiesta precedente prima della chiusura aggregata.

## Gestione amministrativa delle serie

Il pannello funziona tramite pulsanti sia nei canali sia nei gruppi. Le azioni a pulsanti sono riservate agli amministratori della chat; la conferma appartiene alla persona che l’ha aperta.

- **Aggiunto**: mostra un riepilogo di tutte le richieste ancora aperte della stagione. «Conferma aggiunta» dichiara che il contenuto e l’audio richiesto sono disponibili. Include esplicitamente l’eventuale richiesta precedente ancora da verificare; le parti già rifiutate restano rifiutate.
- **Aggiunti alcuni episodi**: disponibile quando esistono richieste con episodi precisi. Scegli una richiesta, seleziona gli episodi aggiunti e conferma. L’avanzamento riguarda soltanto la richiesta selezionata; le altre restano invariate. La selezione è paginata e si conserva cambiando pagina.
- **Controlla Plex**: aggiorna copertura e data del controllo. Gli episodi precisi in qualsiasi lingua possono avanzare automaticamente. L’audio italiano richiede sempre conferma manuale; una richiesta generica senza episodi specificati resta da verificare anche quando la stagione è presente. Se Plex non risponde, il pannello lo indica e permette la conferma manuale.
- **In attesa** e **Declina**: mettono in pausa o rifiutano le esigenze ancora aperte.

Una richiesta generica viene indicata come «stagione richiesta, episodi non specificati». I vecchi pulsanti di attestazione aprono le nuove conferme a pulsanti: non occorre rispondere nel canale con `VERIFICATA`. Le risposte a prompt testuali già emessi restano supportate nei gruppi.

Se la richiesta cambia durante una selezione o un riepilogo, la conferma viene invalidata e il pannello invita a rileggere la richiesta. «Annulla» ripristina il pannello senza aggiornare il progresso. Clic ripetuti sulla stessa conferma non generano altri eventi logici. Gli errori callback usano un avviso Telegram senza pubblicare nuovi messaggi di errore nella chat.

«Segui» è un’adesione distinta, limitata alla stagione scelta. Stabilisce una baseline e avvisa delle nuove disponibilità Plex, senza acquisizione automatica. La prima osservazione attendibile dopo un errore non genera notifiche retroattive. La revoca resta disponibile anche con il flusso sospeso. Audio, sottotitoli, file e qualità hanno un percorso separato di segnalazione; la presenza su Plex non risolve una segnalazione.

## Schemi e preparazione

La preparazione CI esistente drena il writer prima delle mutazioni. `prepareSheets` aggiunge `episode_goals`, `episode_events` e `legacy_verification`, conservando il backup della tabella richieste e le celle storiche. `prepareTvSheets` crea idempotentemente tre fogli con intestazioni `id`, `payload`: `series_request_batches`, `series_follows`, `content_issues`. Non modifica i payload esistenti. `verifyTvSheets` verifica struttura, identità e notifiche persistite.

Prima della prima release autorizzata:

1. Controllare il backup richieste creato dalla preparazione; esportare anche i tre fogli TV se contengono già dati. Conservare le copie fuori dal percorso di scrittura operativo.
2. Verificare lo schema e mantenere Lambda con un solo writer. I check ordinari non usano Serverless autenticato e non modificano i fogli reali.
3. Configurare `TMDB_READ_ACCESS_TOKEN` come secret dell’environment `production` e `TMDB_ATTRIBUTION_LOGO_URL` come variable. L’URL deve essere pubblico HTTPS, PNG/JPEG e mostrare un [logo approvato TMDB](https://www.themoviedb.org/about/logos-attribution), senza alterazioni. `/about` mostra logo e avviso di attribuzione richiesto dalle [FAQ ufficiali](https://developer.themoviedb.org/docs/faq). Senza entrambe le impostazioni il runtime usa il fallback manuale.
4. Verificare `/about` sul bot di prova, la raggiungibilità del logo e una risposta TMDB per IMDb esatto. Non stampare il token e non inserirlo nell’URL.
5. Impostare `TV_FLOW_ENABLED=true` solo con schema verificato. Il timeout bot è 60 secondi: il tick ha un budget di 45 secondi complessivo, con recupero log prioritario e poi fino a cinque serie. Il batch interattivo conserva il progresso e propone ripresa al raggiungimento del budget.
6. Rilasciare esclusivamente tramite PR `develop` → `main`, attendendo le policy e CI/CD. Verificare Lambda `eu-central-1`, endpoint API Gateway, webhook e menu Telegram come da AGENTS.md. Nessun deploy locale.
7. Provare E01–E06 presenti contro E01–E08 usciti, unione a pratica aperta, arrivo E07, attestazione italiana E07/E08, revoca follow e una segnalazione. Controllare che ogni giro visiti tutte le serie dovute e che un errore provider non blocchi le altre.

## Retry e limiti

Sheets non offre una transazione multiriga. Ogni stagione ha un’azione idempotente, il batch salva il progresso e il retry riprende solo le parti pendenti. Le celle hanno il limite operativo di 40.000 caratteri e vengono validate prima della scrittura; non vengono troncate. Le notifiche persistono il tentativo prima dell’invio e l’esito dopo, con massimo cinque tentativi. Un esito Telegram sconosciuto può produrre una copia al retry. Un 403 disabilita il follow interessato. Gli stati falliti rimangono ispezionabili nei payload operativi.

Ogni 30 minuti su Cloudflare si controllano tutte le serie dovute, cinque per esecuzione e con esecuzioni consecutive; ogni esecuzione invia al massimo 15 avvisi. Una serie si interroga su Plex solo se qualcuno la segue o se una sua richiesta può cambiare senza un amministratore. Su AWS c’è una sola esecuzione per tick, quindi con più di cinque serie il cursore round robin riprende al tick successivo. Il tick rapido del recupero log non riconcilia le serie. Monitorare crescita di celle e backlog prima di aumentare frequenza o volume.

## Sospensione e rollback

Per sospendere gli ingressi e i tick v2, rilasciare la stessa build con `TV_FLOW_ENABLED=false`. Richieste e payload restano salvati; i pannelli v2 sono in sola lettura, le vecchie callback non possono chiuderli e i follow possono essere revocati.

Un rollback avviene tramite revert su `develop` e nuova release `develop` → `main`. La build di rollback deve conservare lettori e guardie v2 oppure mantenere le pratiche v2 in sola lettura. Tornare semplicemente a una build precedente senza tali guardie permetterebbe chiusure legacy improprie. Non eliminare colonne, fogli, eventi o obiettivi per eseguire il rollback. Verificare nuovamente Lambda/API/webhook e provare le callback dei pannelli precedenti.
