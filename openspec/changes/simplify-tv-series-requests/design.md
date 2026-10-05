## Context

Le viste `series-card-view.ts` derivano soltanto da Plex. `seasonState` cerca buchi fino all'indice massimo; `SeasonIntent` distingue buchi e nuovi episodi oltre una soglia, senza un insieme finito per questi ultimi. `requestSeasonConsent` aggiunge una seconda conferma. `submitRequest` mostra un controllo anche quando l'handler ne passa già il risultato. Contesti, richieste e recupero log sono persistenti su Sheets; aggiornamenti Telegram e tick EventBridge attraversano il writer seriale esistente.

## Goals / Non-Goals

**Goals:** una conferma di richiesta, pochi pulsanti, copertura onesta, obiettivi per episodi, unione automatica esplicita nel riepilogo, avanzamento parziale, seguito revocabile e funzionamento degradato.

**Non-Goals:** acquisizione automatica dei file, garanzia di doppiaggio o qualità dal catalogo, migrazione database, modifica del flusso film, sottoscrizione implicita a tutte le stagioni future, riscrittura retroattiva delle richieste storiche.

## Decisions

### 1. Catalogo separato da Plex

Introdurre `TvEpisodeCatalog` e un adapter TMDB con risoluzione attraverso IMDb ID esatto (`find`, external_source imdb_id). Non scegliere per solo titolo. Il modello conserva provider ID, stagione/episodio, prima data di uscita, momento di osservazione, stato e affidabilità della numerazione. I dettagli di stagione includono gli episodi. Incompatibilità fra catalogo e Plex rende la riconciliazione incerta, non genera falsi mancanti.

Cache breve in memoria (15 minuti), timeout di 5 secondi per chiamata, massimo tre chiamate catalogo per interazione e nessun retry senza limite. Un piano vecchio oltre 15 minuti viene aggiornato prima di mostrare un nuovo riepilogo; non allargare mai una scelta già confermata. Una cache persistente può essere aggiunta solo se le misure ne dimostrano l'utilità. Senza credenziale/provider usare selezione manuale; mai bloccare richieste esplicite a causa del catalogo.

La data indica la prima uscita originale riportata dal provider. Una data senza orario è trattata come sicuramente trascorsa solo dal giorno seguente in Europe/Rome; il giorno stesso è «uscita prevista oggi», selezionabile esplicitamente. Date nulle/future non entrano nell'aggiornamento automatico. Non dedurre disponibilità italiana da lingua della scheda, paese o data originale. «Stagione completa» richiede elenco affidabile e prova di conclusione della stagione; lo stato della serie da solo non basta. In assenza di prova usare «Tutti gli episodi usciti risultano su Plex».

Alternativa solo Plex: evita una dipendenza ma non identifica E07–E08 oltre E06. Rimane il fallback con episodi espliciti o richiesta generica marcata non verificata.

### 2. Navigazione e testi

Identificazione titolo con anteprima una sola volta; scheda Plex, dettagli, riepilogo ed esiti disabilitano anteprime. La scheda usa al massimo tre azioni contestuali: aggiornamento ultima stagione utile, stagione successiva pertinente, altre opzioni. Nessun pulsante per stagioni oltre L+1; S00 non contribuisce a L. Se L+1 è ignota non inventarla; se annunciata ma futura proporre solo il seguito, non l'aggiornamento. Anomalie precedenti sono riassunte con un accesso da altre opzioni. Nessuna lista arbitraria per una serie assente: S01, scegli stagioni, altre opzioni.

Altre opzioni contiene selezione paginata delle stagioni note, inserimento manuale, episodi specifici, speciali, segui uscite e segnala problema. La richiesta di tutte le stagioni è finita: mostra stagioni ed episodi già usciti inclusi, ne conserva l'ambito, riusa la selezione multipla con obiettivi stagionali e non crea una sottoscrizione. Quando il catalogo è indisponibile una richiesta intera legacy generica resta possibile, dichiarata non verificata. Griglie massimo tre colonne, pagine di sei stagioni. Episodi numerici positivi, intervalli crescenti, deduplicazione, massimo 200 episodi e 20 stagioni per conferma; input superiore propone suddivisione senza troncamento. Mostrare un riepilogo completo paginabile anche se il messaggio riassume intervalli.

Esempio con E07–E08 identificati dal catalogo:

```text
House of the Dragon · S03
Su Plex: E01–E06
Mancano rispetto alle uscite originali: E07–E08
[Richiedi E07–E08] [Altre opzioni]

Richiedi S03 · E07–E08
Se esiste una richiesta aperta compatibile, aggiungerò questi episodi.
Ti avviserò della loro disponibilità su Plex.
[Conferma] [Modifica] [Annulla]

Richiesta registrata per S03 · E07–E08.
```

### 3. Obiettivi finiti e conferma unica

Intenzione v2 discriminata: `episode-set` con episodi espliciti, oppure `unverified-season` per una richiesta generica manuale. Conservare azione origine, fonte, timestamp, ambito linguistico richiesto (italiano predefinito, esplicitamente non verificato), chat e proprietario Telegram. L'aggiornamento congela l'insieme nel riepilogo: nessun episodio uscito dopo viene aggiunto al clic finale. Il token persistito, con schema versionato, scadenza 24 ore e callback entro 64 byte, funziona dopo cold start; chat e proprietario devono coincidere.

Il riepilogo spiega sempre l'unione eventuale. La conferma rilegge Plex una volta, riusa l'inventario valido ed elimina episodi già presenti dall'obiettivo da inoltrare. Ridurre E07–E08 a E08 non cambia il consenso e non richiede un altro clic. Tutti presenti produce un esito senza nuova pratica. Unknown conserva l'insieme con avviso. Cambiamento di identità, numerazione o passaggio da richiesta generica a obiettivo specifico richiede un nuovo riepilogo; non sostituire l'intenzione. Doppio clic riusa lo stesso risultato.

Una richiesta episodica non garantisce qualità/lingua: quando verificabili usare metadati Plex; altrimenti conservare il requisito per gestione amministrativa e non dichiararlo soddisfatto automaticamente. Rimuovere automaticamente dalla richiesta solo episodi che soddisfano i requisiti verificabili; per requisiti non verificabili serve validazione amministrativa. Il riepilogo indica chiaramente il limite.

### 4. Sheets e progressione per richiedente

Una pratica stagionale aperta mantiene identità `(IMDb, season)` e request_id; ogni obiettivo ha ID, richiedente, episodi richiesti, soddisfatti, restanti e stato. Una colonna nullable versionata `episode_goals` affianca `season_intents`, senza modificare celle storiche. User e obiettivo sono salvati insieme nella stessa mutazione di riga tramite writer; Google Sheets non fornisce transazioni multi-riga. La selezione multistagione è un batch persistito con ID e progresso in `series_request_batches`; retry per singola stagione e esito esplicito se parzialmente registrato.

Gli insiemi equivalenti non duplicano obiettivi o iscrizioni. Obiettivi diversi possono condividere la pratica, senza riscrivere il bisogno precedente. Un obiettivo soddisfatto resta visibile come completato per quell'utente anche se la pratica contiene obiettivi aperti di altri. La chiusura della pratica richiede tutti gli obiettivi verificati o una decisione amministrativa esplicita motivata; una notifica di rifiuto/pausa è distinta da disponibilità. Un nuovo bisogno dopo chiusura crea nuova istanza; replay del vecchio token non la riapre. Legacy `after` non diventa un insieme inventato: conservare tipo generico e richiedere nuova selezione per conversione.

Aggiornare log e pannello admin con «Verifica disponibilità», «Conferma obiettivi selezionati», pausa e rifiuto. La disponibilità automatica usa il confronto attendibile; senza verifica sufficiente l'admin può attestare episodi/requisiti specifici, senza completare tutti gli utenti indiscriminatamente. Conservare audit minimo e istanza corrente. Riutilizzare delivery state, bounded recovery e riferimento canonico; feedback distingue «registrata», «inoltrata» e «inoltro in attesa».

### 5. Segui una stagione

Persistenza separata in `series_follows`: ID, IMDb, stagione, user/chat, stato, baseline, episodi notificati, eventi pendenti e timestamp. «Segui uscite» significa notificare nuove disponibilità su Plex di quella stagione; non aggiunge automaticamente richieste operative. Per altre stagioni serve una nuova adesione. Attivazione mostra riepilogo e conferma dedicata; disattivazione immediata da /richieste, senza eliminare richieste finite.

Baseline = episodi già presenti alla prima adesione: niente raffica iniziale. Unisci le nuove disponibilità per stagione/utente per tick; nessun messaggio sui soli cambiamenti non azionabili del catalogo. Usare tick del writer esistente ogni 30 minuti: recupero inoltri prioritario, poi massimo una serie dovuta per riconciliazione, richieste finite e follow insieme. Round robin con cursore persistito e debounce; nessuna promessa di controllo di tutte le serie entro 30 minuti. Il lavoro viene limitato al budget residuo di esecuzione, backlog visibile agli admin.

Eventi di notifica persistiti prima dell'invio e completati dopo; ritentativi limitati e silenzio sugli invariati. Telegram non offre exactly-once: un esito d'invio sconosciuto può produrre una copia al retry, ma non duplica obiettivi né eventi logici. Chat bloccata disattiva la consegna con stato visibile agli admin. Non inferire disponibilità italiana dai dati TMDB; in assenza di verifica notificare «aggiunto su Plex, audio italiano non verificato».

### 6. Segnalazioni di contenuto

Percorso separato, con serie/stagione/episodi, motivo enumerato (audio, sottotitoli, file, qualità, altro) e nota breve facoltativa. Registro `content_issues` con ID, utenti interessati, stato e consegna amministrativa; duplicati compatibili uniti attraverso conferma unica. Una presenza Plex non chiude la segnalazione: solo attestazione amministrativa di risoluzione. Numerazioni incompatibili possono essere segnalate qui con nota manuale.

## Risks / Trade-offs

- Catalogo incompleto, data errata o anime con ordine diverso → stato incerto e selezione manuale, nessun falso «completa».
- Italianità non verificabile → requisito conservato per admin e testo esplicito; niente garanzia dalla prima uscita.
- Rate limit e tempi Lambda → timeout, cache, budget, round robin e massimo una serie per tick.
- Crescita celle Sheets → validazione preventiva sotto limite operativo esistente; niente troncamento. Se una pratica non può accettare altri obiettivi, nessuna scrittura parziale: errore recuperabile e segnalazione admin per archiviazione/rotazione compatibile.
- Notifiche dopo esito Telegram ignoto → eventi logici deduplicati e limite dichiarato alle copie di consegna.
- Ampliamento e completamento concorrenti → stessa serializzazione di callback, tick e azioni admin; rilettura istanza corrente al clic.

## Migration Plan

1. Implementare modello v2 e lettori compatibili; fixture legacy e callback vecchie restano leggibili ma aprono nuovo riepilogo.
2. Preparare colonne `episode_goals` e fogli `series_request_batches`, `series_follows`, `content_issues` con schema validato e backup operativo, senza stampare credenziali. Validare anche la struttura degli eventi di notifica persistiti.
3. Configurare credenziale TMDB e attribuzione conforme alla documentazione ufficiale; test di contratto su fixture, probe limitato non bloccante. Manuale funzionante senza credenziale.
4. Implementare richieste finite e UX, poi progresso/admin, follow e segnalazioni. Abilitare funzionalità schedulate solo dopo verifica della compatibilità dei fogli.
5. Feature PR verso develop con incremento minor rispetto alla versione allora corrente e data ISO corrente. `npm run check`, Quality checks, integrazione develop; release separata develop → main con policy e verifica produzione previste da AGENTS.md.
6. Rollback tramite revert su develop e release; preservare i nuovi dati. Prevedere un interruttore per sospendere nuovi ingressi e tick v2 prima di tornare a una build incompatibile; non consentire chiusure legacy di pratiche v2 con obiettivi aperti. La build di rollback deve mantenere lettori/guardie v2 oppure mettere tali pratiche in sola lettura.

## Open Questions

Nessuna preferenza utente blocca la proposta. Le risposte confermano aggiornamento finito, unione nella singola conferma e catalogo con fallback. Il seguito è limitato alla stagione e non richiede acquisizione; l'uscita originale è esplicita e l'italiano è un requisito di servizio non garantito dal catalogo. Restano verifiche tecniche: segnale attendibile di conclusione stagione TMDB, metadati audio Plex effettivamente disponibili e costo/backlog dei tick; quando insufficienti si applicano i fallback definiti.

Fonti provider: https://developer.themoviedb.org/reference/find-by-id, https://developer.themoviedb.org/reference/tv-season-details, https://developer.themoviedb.org/docs/faq.

## Implementation notes (5 October 2026)

La feature implementata usa Sheets con `episode_goals`, `episode_events` e `legacy_verification`. Un join a una pratica pre-v2 registra una verifica legacy separata, senza inventare episodi storici; il pannello richiede attestazione esplicita dell’ambito originale prima della chiusura aggregata. Se tutti gli obiettivi sono terminali ma alcuni sono rifiutati, l’esito aggregato è negativo, distinto dal completamento.

Il catalogo runtime richiede token e URL di un logo approvato per l’attribuzione in `/about`; senza entrambi il percorso manuale rimane operativo. Fixture HTTP e documentazione provider non forniscono una prova affidabile di conclusione della singola stagione. I dati Plex disponibili non attestano audio o qualità, quindi italiano è verificato dall’admin.

Il tick normale conserva un cursore persistente, verifica una serie alla volta dopo il recupero log e usa il budget complessivo di 45 secondi. La release porta il timeout Lambda a 60 secondi. Il batch interattivo ha un budget proprio e conserva il progresso per ripresa. La verifica con dati e configurazione di produzione resta un’attività della release autorizzata, non dell’integrazione in develop. Preparazione e rollback sono descritti in `docs/tv-request-flow.md`.
