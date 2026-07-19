## Context

La configurazione Plex corrente contiene un `baseUrl` obbligatorio. `runtimeEnvironment` viene costruito al caricamento del modulo e `CachedPlexAvailability` crea un `PlexClient` riutilizzato dal container Lambda; `PlexClient` costruisce quindi ogni richiesta sul medesimo URL. Il nome `*.plex.direct` configurato incorpora l'IP pubblico e diventa obsoleto quando l'ISP assegna un nuovo indirizzo.

Le applicazioni Plex risolvono questo problema interrogando via HTTPS il servizio account Resources, che restituisce i dispositivi associati e le relative connessioni. La change deve adottare questo meccanismo senza ampliare l'autorità del bot: il `machineIdentifier` configurato, la whitelist delle section ID e la verifica dell'identità server restano i confini di sicurezza. Discovery, verifica, ricerca e fallback devono inoltre rientrare nel budget complessivo di cinque secondi già promesso all'utente.

## Goals / Non-Goals

**Goals:**

- Recuperare automaticamente un endpoint sicuro aggiornato dopo un cambio di IP pubblico.
- Selezionare esclusivamente connessioni pubblicate per il machine identifier configurato.
- Preferire una connessione remota HTTPS diretta, con relay opzionale e URL statico opzionale come fallback.
- Limitare cache, concorrenza e retry affinché la discovery non produca tempeste di richieste né superi il budget corrente.
- Conservare fail-open, whitelist, verifica del server e log privi di dettagli infrastrutturali.
- Migrare senza interrompere l'attuale configurazione di produzione.

**Non-Goals:**

- Configurare Dynamic DNS, port forwarding, UPnP, NAT, CGNAT o Plex Remote Access.
- Aggiornare automaticamente GitHub secrets o la configurazione Lambda.
- Scoprire automaticamente un server alternativo appartenente allo stesso account.
- Implementare streaming o riproduzione multimediale attraverso il bot.
- Garantire una cache condivisa tra container Lambda o un recupero istantaneo prima che Plex abbia pubblicato il nuovo indirizzo.

## Decisions

### 1. Separare risoluzione dell'endpoint e API del server

Introdurre un `PlexEndpointResolver` consumato dal `PlexClient`, con operazioni per ottenere un endpoint entro un `AbortSignal` e invalidare un risultato dopo un errore qualificante. Un `PlexResourceClient` sarà responsabile esclusivamente della chiamata HTTPS al servizio Resources e del parsing della risposta; il resolver applicherà filtro, ordinamento, cache e fallback.

`PlexClient` non conserverà più un semplice booleano `verified`: la verifica sarà associata all'identità dell'endpoint risolto. Dopo invalidazione o cambio endpoint, la verifica del machine identifier sarà obbligatoriamente ripetuta prima di leggere sezioni o contenuti.

Alternativa scartata: aggiornare `PLEX_BASE_URL` tramite automazione AWS/GitHub. Mantiene credenziali di scrittura su un host domestico, ricrea container e trasforma un problema di discovery in un processo di deployment.

### 2. Usare Plex Resources come fonte primaria vincolata al machine identifier

Il resource client chiamerà un endpoint Plex HTTPS costante e invierà il token tramite header, mai nella query string. La risposta sarà analizzata con un parser XML mantenuto e configurato senza risoluzione di entità esterne. Verrà selezionato soltanto il dispositivo server il cui `clientIdentifier` coincide esattamente con `PLEX_SERVER_MACHINE_ID`; zero o più corrispondenze non produrranno mai la selezione di un altro server.

Ogni URI candidato dovrà essere HTTPS, privo di credenziali incorporate e appartenere a un insieme esplicito di suffissi host controllati da Plex verificato con fixture di staging. Le connessioni locali non saranno selezionate da Lambda. L'ordine sarà: remote diretta, relay remoto quando abilitato, URL statico configurato. L'URL statico non deriva dalla risposta Resources e mantiene l'attuale verifica del machine identifier.

Alternativa scartata: Dynamic DNS diretto sulla porta `32400`. Un hostname personalizzato non coincide normalmente con il certificato `plex.direct`; renderlo sicuro richiederebbe anche reverse proxy e gestione dei certificati.

### 3. Token di discovery separabile senza migrazione obbligatoria

`PLEX_DISCOVERY_TOKEN` sarà opzionale e, se assente, la discovery userà `PLEX_TOKEN`. Questo consente di distribuire inizialmente la change senza un nuovo secret obbligatorio, ma permette agli operatori di separare successivamente il token account usato da Resources dal token inviato al server.

Il token di discovery non sarà mai inoltrato agli URI candidati; il token server continuerà a essere inviato soltanto al server verificato. Errori di autenticazione Resources e server resteranno distinguibili internamente ma verranno esposti all'utente soltanto come `unknown`.

Alternativa scartata: richiedere immediatamente un nuovo token di produzione. Renderebbe il rilascio inutilmente interrompente prima di avere verificato se il token corrente possiede già l'autorizzazione necessaria.

### 4. Cache best-effort e coalescing per container

Il resolver conserverà endpoint, origine (`direct`, `relay` o `static`) e scadenza per cinque minuti. Chiamate concorrenti con cache vuota o scaduta condivideranno una sola promise di discovery. La cache non sarà persistita e nessuna correttezza dipenderà dalla sua sopravvivenza tra invocazioni.

Errori DNS, TLS, rete, timeout e HTTP 5xx dell'endpoint invalideranno la risoluzione. Errori di autenticazione, risposta non valida, server mismatch o libreria non valida non verranno interpretati come semplice cambio IP: produrranno `unknown` e diagnostica sicura senza ruotare ciecamente fra host.

Alternativa scartata: risolvere Resources a ogni richiesta. Ridurrebbe la finestra di staleness, ma aumenterebbe latenza e dipendenza da plex.tv anche quando l'endpoint è sano.

### 5. Un solo recupero automatico entro il budget globale

Il controllo di disponibilità continuerà a creare un unico segnale con scadenza a cinque secondi, propagato a discovery e richieste server. Con endpoint in cache, un errore qualificante lo invalida e consente al massimo una nuova discovery e un nuovo tentativo, entrambi soggetti allo stesso segnale. Non saranno avviati nuovi tentativi quando il budget è esaurito; il risultato sarà `unknown` e il tentativo successivo partirà con cache endpoint vuota dopo il cooldown esistente.

La discovery avrà un limite interno breve, non superiore al budget residuo. Il resolver non moltiplicherà il budget per candidato e non eseguirà tentativi paralleli verso più server.

Alternativa scartata: completare sempre discovery e retry oltre i cinque secondi. Migliorerebbe alcuni recuperi al prezzo di violare il contratto di latenza e trattenere più a lungo l'esecuzione Lambda.

### 6. Configurazione compatibile con la migrazione

`PLEX_BASE_URL` diventerà opzionale in produzione quando la configurazione dinamica è completa; se presente, sarà il fallback statico. `PLEX_TOKEN`, `PLEX_SERVER_MACHINE_ID` e le whitelist resteranno obbligatori. `PLEX_ALLOW_RELAY` sarà un booleano opzionale, inizialmente falso finché il percorso relay non sarà verificato in staging.

Lo sviluppo locale potrà continuare a usare un URL statico. I test di configurazione copriranno modalità dinamica, fallback statico, token discovery separato e valori booleani non validi.

## Risks / Trade-offs

- **Plex Resources non è disponibile o ritarda la pubblicazione del nuovo IP** → usare cache valida o fallback statico; altrimenti restituire `unknown` e riprovare automaticamente dopo il cooldown.
- **Un URI inatteso potrebbe trasformare la discovery in SSRF o ricevere il token server** → accettare solo HTTPS e host Plex esplicitamente autorizzati, verificare il machine identifier prima di operare e non includere dettagli dell'URI nei log.
- **Il parsing XML introduce una dipendenza runtime** → scegliere una libreria piccola e mantenuta, disabilitare entità esterne e coprire risposte mancanti, duplicate o malformate con fixture.
- **Il token corrente non autorizza Resources** → supportare `PLEX_DISCOVERY_TOKEN` separato e mantenere temporaneamente il fallback statico.
- **Retry e discovery consumano il budget dell'inventario** → condividere lo stesso segnale, limitare a un recupero e preferire l'endpoint in cache quando valido.
- **Relay non compatibile con il client API o non desiderato** → mantenerlo disabilitato per default e attivarlo soltanto dopo verifica operativa.
- **Cache Lambda non condivisa** → trattarla come ottimizzazione; ogni cold start ricostruisce lo stato in modo autorevole.

## Migration Plan

1. Introdurre resolver, resource client, parser e test senza rimuovere il base URL statico.
2. Distribuire su feature branch e verificare con fixture e test locali che nessun token o URI compaia nella diagnostica.
3. Configurare in staging un token autorizzato a Resources, mantenendo `PLEX_BASE_URL` come fallback; verificare connessione diretta, risposta senza server, IP simulato obsoleto, timeout e machine mismatch.
4. Verificare i suffissi host effettivamente pubblicati da Plex e, separatamente, il percorso relay prima di consentire `PLEX_ALLOW_RELAY` in produzione.
5. Rilasciare tramite feature branch → `develop` e successiva release `develop` → `main`, attendendo tutti i check previsti dal repository.
6. Dopo un periodo stabile, rimuovere il secret `PLEX_BASE_URL` dalla produzione oppure conservarlo come fallback operativo documentato.

Rollback: eseguire un revert su `develop` e la normale release verso `main`; mantenere disponibile il precedente `PLEX_BASE_URL` durante la finestra di migrazione permette alla versione ripristinata di funzionare senza ricostruire la configurazione.

## Open Questions

- Confermare in staging il formato Resources corrente e l'insieme minimo di suffissi host per connessioni dirette e relay prima di fissare la allowlist.
- Verificare se `PLEX_TOKEN` possiede già i permessi Resources o se la produzione richiede `PLEX_DISCOVERY_TOKEN`.
- Misurare se timeout discovery e TTL di cinque minuti rispettano il budget su cold start; i valori possono essere adattati senza cambiare il contratto esterno.
