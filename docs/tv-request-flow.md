# Richieste e segnalazioni delle serie

Che cosa vede chi chiede sta in [simple-request-flow.md](simple-request-flow.md). Qui ci sono gli
obiettivi per episodio, la gestione nel canale degli amministratori, le stagioni seguite e i tentativi.

## Obiettivi

Una richiesta riguarda una stagione e conserva, per ogni persona, gli episodi voluti e l’audio.
Italiano è il default; la presenza su Plex non prova il doppiaggio, quindi un amministratore lo deve
confermare. Gli obiettivi in qualsiasi lingua avanzano da soli. Le richieste arrivate dal bot
precedente mantengono il loro ambito; se qualcuno si aggiunge, prima della chiusura va confermata
anche la richiesta precedente.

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

Chi segue una serie riceve un avviso per i nuovi episodi della stagione in corso e della successiva,
contati da quelli già presenti. Quando arriva una stagione si aggiunge da sola quella dopo. La prima osservazione attendibile dopo un errore non genera avvisi
retroattivi. Un problema con un titolo ha una scheda propria, e la presenza su Plex non lo risolve.

## Dati

Le colonne `episode_goals`, `episode_events` e `legacy_verification` delle richieste e le tabelle
`series_request_batches`, `series_follows` e `content_issues`, con `id` e `payload`, fanno parte del
database e non richiedono preparazione. `season_intents` conserva le esigenze delle richieste
importate dal bot precedente; quelle nuove non la scrivono.

TMDB è facoltativo. `TMDB_READ_ACCESS_TOKEN` e `TMDB_ATTRIBUTION_LOGO_URL` si impostano insieme;
l’indirizzo deve essere HTTPS pubblico, PNG o JPEG, e mostrare un
[logo approvato TMDB](https://www.themoviedb.org/about/logos-attribution) senza alterazioni, come
chiedono le [condizioni d’uso](https://www.themoviedb.org/api-terms-of-use), paragrafo 3. Il comando
di pubblicazione controlla token e logo.

## Retry e limiti

Le celle hanno il limite operativo di 40.000 caratteri e vengono validate prima della scrittura; non vengono troncate. Le notifiche persistono il tentativo prima dell’invio e l’esito dopo, con massimo cinque tentativi. Un esito Telegram sconosciuto può produrre una copia al retry. Un 403 disabilita il follow interessato. Gli stati falliti rimangono ispezionabili nei payload operativi.

Ogni 30 minuti si controllano tutte le serie dovute, cinque per esecuzione e con esecuzioni consecutive; ogni esecuzione invia al massimo 15 avvisi. Una serie si interroga su Plex solo se qualcuno la segue o se una sua richiesta può cambiare senza un amministratore. Il tick rapido del recupero log non riconcilia le serie. Monitorare crescita di celle e backlog prima di aumentare frequenza o volume.
