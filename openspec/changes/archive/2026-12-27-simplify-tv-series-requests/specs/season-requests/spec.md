## REMOVED Requirements

### Requirement: Selezione di una stagione per una serie

**Reason**: La griglia neutra, il lungo elenco e l'inoltro diretto non rispettano il flusso compatto con conferma unica.
**Migration**: Usare Navigazione compatta delle serie e Riepilogo e conferma unica; mantenere compatibilità dei callback e prompt.

### Requirement: Copertura Plex della stagione selezionata

**Reason**: «Nessuno mancante» non descrive gli episodi finali e non distingue uscite note da copertura incerta.
**Migration**: Usare Confronto attendibile fra uscite e Plex e Navigazione compatta delle serie.

### Requirement: Conferma non bloccante di una richiesta stagionale

**Reason**: Il log basato su soglia e l'inoltro diretto sono sostituiti da obiettivi finiti.
**Migration**: Usare Riepilogo e conferma unica e Riconciliazione finale senza ampliamento.

### Requirement: Scorciatoia sull'ultima stagione

**Reason**: Il pulsante generico di nuovi episodi non identifica il bisogno e inoltra prima del riepilogo.
**Migration**: Usare un'azione contestuale che apre il riepilogo senza nuova domanda di stagione.

### Requirement: Rilevamento degli episodi mancanti

**Reason**: La ricerca di soli buchi fino al massimo presente esclude i finali mancanti.
**Migration**: Usare catalogo meno Plex; senza catalogo chiamare gli eventuali buchi «buchi nella numerazione osservata» e offrire scelta manuale.

### Requirement: Ultimo episodio caricato sulla scheda della serie

**Reason**: La riga obbligatoria e il suo ordinamento sono sostituiti da sintesi compatta e dettagli opzionali.
**Migration**: Conservare il dato nei dettagli, con data di caricamento distinta dall'uscita e senza cambiare il calcolo tra librerie.

### Requirement: Data dell'ultimo episodio nella scheda della stagione

**Reason**: Il requisito impone la domanda È uscito un nuovo episodio e testi non più validi.
**Migration**: Data facoltativa nei dettagli, etichettata caricamento e formattata secondo plex-availability.

### Requirement: Età dell'ultimo episodio nel messaggio amministrativo

**Reason**: Il tipo nuovi episodi dopo una soglia è mantenuto solo per legacy.
**Migration**: Nuovi log mostrano obiettivi esatti; legacy conserva label ed età persistite senza inferenze retroattive.

### Requirement: Contesto persistente dell'intenzione stagionale

**Reason**: La sola soglia non conserva un obiettivo finito e manca il vincolo al proprietario.
**Migration**: Usare Contesti episodici versionati e compatibilità.

### Requirement: Nessuna sostituzione implicita dell'intenzione

**Reason**: La riduzione del bisogno impone una riconferma superflua.
**Migration**: Riconciliazione finale senza ampliamento permette la sola riduzione e protegge identità e ambito.

### Requirement: Accodamento con conservazione delle esigenze

**Reason**: Il consenso all'unione viene chiesto dopo una prima conferma.
**Migration**: Inserire il consenso all'unione nel riepilogo unico e preservare obiettivi per richiedente.

## ADDED Requirements

### Requirement: Navigazione compatta delle serie

Dopo l'identificazione del titolo il bot SHALL mostrare una scheda breve modificabile nello stesso messaggio, con anteprime link disabilitate e al massimo tre azioni principali. Per serie presenti SHALL proporre aggiornamento dell'ultima stagione regolare utile, successiva solo se pertinente e Altre opzioni. SHALL NOT proporre stagioni oltre L+1 nella scheda principale; S00 SHALL NOT contribuire a L. Una successiva annunciata ma futura SHALL offrire solo seguito esplicito, senza affermarne la disponibilità. Stagioni precedenti, speciali, episodi specifici, seguito e segnalazioni SHALL restare raggiungibili in Altre opzioni. Serie assente SHALL proporre S01 e selezione stagioni senza griglia arbitraria; unknown SHALL essere dichiarato senza inferire assenza. Navigazione SHALL modificare lo stesso messaggio, con invio sostitutivo solo quando Telegram non permette modifica.

#### Scenario: Molte stagioni

- **WHEN** Plex contiene stagioni fino a S35
- **THEN** la scheda non elenca dodici stagioni né propone S37, e le precedenti restano raggiungibili tramite selezione paginata

#### Scenario: Soli speciali

- **WHEN** Plex contiene solo S00
- **THEN** il bot tratta S01 come prima stagione regolare e offre speciali separatamente

#### Scenario: Successiva non nota

- **WHEN** Plex arriva a S03 e il catalogo non conferma S04
- **THEN** il bot non presenta Richiedi S04 come stagione esistente e mantiene l'inserimento manuale in Altre opzioni

#### Scenario: Anteprima unica

- **WHEN** l'utente passa dalla scheda identificazione ai dettagli e al riepilogo
- **THEN** le schermate successive disabilitano le anteprime IMDb senza ripetere la locandina

### Requirement: Selezione finita degli episodi

Aggiorna stagione SHALL proporre solo episodi già usciti assenti nel confronto attendibile. Scegli episodi SHALL accettare numeri e intervalli positivi, deduplicati e ordinati, con limiti del design e nessun troncamento silenzioso. Il riepilogo SHALL identificare serie, stagioni, episodi e requisiti non verificabili. Stagioni multiple e tutta la serie SHALL conservare un ambito finito di episodi usciti; con catalogo indisponibile una richiesta generica SHALL essere esplicitamente non verificata. La richiesta SHALL NOT attivare seguito implicito. Episodi futuri scelti manualmente SHALL essere dichiarati futuri e richiedere una conferma esplicita del relativo ambito.

#### Scenario: Intervalli manuali

- **WHEN** l'utente inserisce 2, 5, 7–8, 8
- **THEN** il riepilogo contiene E02, E05, E07–E08 una sola volta

#### Scenario: Input invalido

- **WHEN** l'utente inserisce un intervallo inverso, valori negativi o oltre il limite
- **THEN** nessuna richiesta viene scritta e il bot spiega come correggere o suddividere

#### Scenario: Tutta la serie

- **WHEN** l'utente sceglie tutte le stagioni note
- **THEN** il riepilogo specifica l'ambito finito e la conferma non sottoscrive stagioni o episodi futuri

### Requirement: Riepilogo e conferma unica

Ogni nuova richiesta SHALL avere un solo riepilogo con Conferma, Modifica e Annulla. Il riepilogo SHALL dichiarare che una pratica aperta compatibile verrà ampliata e l'utente iscritto agli aggiornamenti del proprio obiettivo. La conferma SHALL creare o unire senza seconda domanda, conservando separatamente esigenze e utenti nella stessa mutazione stagionale serializzata. Una pratica chiusa SHALL NOT ricevere nuove esigenze. Unknown e inoltro pendente SHALL restare distinguibili dall'esito positivo; il sistema SHALL riusare il recupero log esistente e SHALL NOT chiedere di riconfermare un bisogno già registrato per recuperare un inoltro.

#### Scenario: Esigenza differente nella stessa stagione

- **WHEN** una pratica aperta riguarda E04 e l'utente conferma E07–E08 dopo il riepilogo di unione
- **THEN** il bot conserva entrambe le esigenze con i rispettivi richiedenti senza seconda conferma

#### Scenario: Pratica chiusa dopo il riepilogo

- **WHEN** la pratica precedente è chiusa prima della nuova conferma non consumata
- **THEN** il bot rilegge l'istanza e crea una nuova pratica se serve, senza modificare quella chiusa

#### Scenario: Inoltro non completato

- **WHEN** la registrazione riesce e la consegna al canale admin fallisce
- **THEN** il bot comunica registrata, inoltro in attesa e usa il recupero persistente senza duplicare la richiesta

### Requirement: Riconciliazione finale senza ampliamento

La conferma SHALL rileggere Plex una sola volta ignorando gli esiti recenti, riusando l'inventario valido e senza messaggi ripetitivi. SHALL inoltrare solo episodi dell'insieme confermato ancora insoddisfatti, senza riconferma per riduzione. SHALL NOT aggiungere episodi, cambiare titolo, numerazione o requisiti senza un nuovo riepilogo. Tutti soddisfatti SHALL produrre esito disponibile senza nuova pratica. Unknown SHALL conservare l'intenzione e dichiarare l'incertezza. La verifica SHALL rispettare i requisiti audio/qualità quando presenti; requisiti non verificabili SHALL richiedere attestazione admin prima della soddisfazione definitiva.

#### Scenario: Riduzione fra selezione e clic

- **WHEN** l'insieme è E07–E08 e al controllo finale E07 soddisfa i requisiti
- **THEN** il bot inoltra solo E08 e comunica che E07 è già disponibile senza un altro clic

#### Scenario: Tutti presenti

- **WHEN** E07–E08 sono entrambi disponibili e soddisfano i requisiti
- **THEN** il bot non crea pratica né nuova iscrizione e comunica disponibilità

#### Scenario: Nuova uscita al clic

- **WHEN** dopo il riepilogo E07–E08 è uscito anche E09
- **THEN** E09 non entra nella richiesta confermata

#### Scenario: Audio italiano incerto

- **WHEN** l'episodio è su Plex ma l'audio richiesto non è verificabile
- **THEN** il bot non dichiara definitivamente soddisfatto il requisito e conserva la necessità di verifica amministrativa

### Requirement: Contesti episodici versionati e compatibilità

Ogni pulsante di conferma SHALL riferirsi a un contesto persistito versionato contenente obiettivo, IMDb, stagione, proprietario, chat, provenienza, osservazione e scadenza. Il sistema SHALL validare chat, proprietario e scadenza di 24 ore; callback SHALL restare entro 64 byte e funzionare dopo cold start. Un token consumato SHALL essere idempotente e SHALL NOT riaprire pratiche chiuse. Contesti v1, prompt e callback legacy SHALL aprire un nuovo riepilogo sicuro; riferimenti log legacy SHALL essere ignorati e soglie storiche SHALL NOT diventare episodi inventati. Colonna season e identità IMDb SHALL mantenere retrocompatibilità.

#### Scenario: Processo diverso

- **WHEN** il clic arriva dopo un cold start
- **THEN** lo stesso insieme episodico viene letto dal contesto persistente

#### Scenario: Proprietario o scadenza invalida

- **WHEN** il token è scaduto o appartiene a un altro utente/chat
- **THEN** il bot non muta richieste e permette di riaprire la selezione

#### Scenario: Replay e legacy

- **WHEN** arriva un token già consumato oppure un vecchio pulsante privo di obiettivo v2
- **THEN** il replay non duplica nulla e il legacy richiede un riepilogo aggiornato senza conversione automatica della soglia
