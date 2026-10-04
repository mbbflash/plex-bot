## 1. Configurazione e dipendenze

- [x] 1.1 Aggiungere una dipendenza XML mantenuta per le risposte Plex Resources e configurarla senza risoluzione di entità esterne.
- [x] 1.2 Estendere `PlexEnvironment` con base URL statico opzionale, token discovery opzionale e flag relay validato, preservando token server, machine ID e whitelist obbligatori.
- [x] 1.3 Aggiornare `.env.example`, `serverless.yml`, workflow di produzione e test di configurazione per la migrazione compatibile e i nuovi valori opzionali.

## 2. Discovery e selezione endpoint

- [x] 2.1 Definire tipi, ragioni di errore e contratto `PlexEndpointResolver` per risoluzione, origine endpoint e invalidazione sicura.
- [x] 2.2 Implementare `PlexResourceClient` con chiamata HTTPS autenticata via header, timeout propagato, parsing XML robusto e fixture per risposte valide, mancanti, duplicate e malformate.
- [x] 2.3 Implementare filtro esatto sul machine identifier e validazione degli URI candidati per HTTPS, assenza di credenziali, allowlist host e esclusione delle connessioni locali.
- [x] 2.4 Implementare l'ordinamento remote direct → relay abilitato → fallback statico, verificando con fixture di staging i suffissi Plex ammessi prima di fissare la allowlist.
- [x] 2.5 Implementare cache endpoint di cinque minuti, coalescing delle discovery concorrenti e invalidazione selettiva per DNS, TLS, rete, timeout e HTTP 5xx.
- [x] 2.6 Aggiungere test del resolver per priorità, relay disabilitato, fallback, cache, concorrenza, invalidazione e rifiuto di URI non autorizzati senza invio di token.

## 3. Integrazione del client Plex

- [x] 3.1 Modificare `PlexClient` affinché costruisca ogni operazione dall'endpoint risolto e leghi lo stato di verifica all'identità dell'endpoint anziché a un booleano globale.
- [x] 3.2 Ripetere obbligatoriamente la verifica del machine identifier dopo cambio o invalidazione endpoint e impedire qualsiasi lettura di sezioni prima della verifica.
- [x] 3.3 Classificare gli errori endpoint che consentono invalidazione separandoli da autenticazione, risposta non valida, server mismatch e libreria non valida.
- [x] 3.4 Implementare al massimo una nuova discovery e un retry dopo un errore qualificante, propagando lo stesso `AbortSignal` senza moltiplicare il budget.
- [x] 3.5 Aggiornare i test del client per endpoint dinamici, verifica per generazione, cambio IP simulato, retry singolo, fallback statico e mancata rotazione su errori non qualificanti.

## 4. Disponibilità, diagnostica e sicurezza

- [x] 4.1 Collegare il resolver alla costruzione di `CachedPlexAvailability` mantenendo il budget totale di cinque secondi, il risultato `unknown` e il cooldown esistenti.
- [x] 4.2 Estendere la diagnostica con origine, invalidazione, durata ed esito normalizzati senza token, risposta Resources, URL, hostname, IP, porta o machine identifier.
- [x] 4.3 Aggiungere test di disponibilità per discovery lenta, budget esaurito, recupero riuscito, Resources indisponibile e cooldown successivo a un recupero non riuscito.
- [x] 4.4 Aggiungere test espliciti che ispezionino errori e log per impedire la regressione di credenziali e dettagli infrastrutturali.

## 5. Documentazione e verifica

- [x] 5.1 Documentare modalità dinamica, token discovery separato, fallback statico, relay opt-in, prerequisiti Plex Remote Access e procedura di rollback.
- [x] 5.2 Eseguire `npm run check` senza comandi Serverless autenticati locali e correggere ogni regressione di tipo, lint, formato, dimensione o copertura.
- [x] 5.3 Verificare in staging discovery diretta, cambio IP/endpoint obsoleto, token Resources non autorizzato, machine mismatch e assenza di dettagli sensibili nei log.
- [x] 5.4 Seguire il normale flusso feature branch → PR verso `develop`, attendere `Quality checks` e lasciare la produzione invariata fino a una release `develop` → `main` separata.

Integrazione già presente in develop e main; riconciliata con la release #58. Nessun nuovo deploy eseguito.
