# Design

## Context

I comandi `deploy:cloudflare` e `deploy:production` fanno già tutto il lavoro e i controlli. Leggono un file `.env`, usano l'accesso interattivo di Wrangler e disegnano le immagini con loghi che Git ignora. Un workflow avviato a mano prende il proprio codice dal branch indicato da chi lo avvia, quindi la sola condizione scritta nel file non protegge i segreti.

## Goals / Non-Goals

**Goals:** riusare i comandi esistenti; nessun segreto leggibile da fork, pull request o altri branch; un avvio di produzione possibile dal telefono.

**Non-Goals:** spostare Telegram (`switch:production`), i backup, i tag e le release; pubblicare commit vecchi; un pulsante di approvazione su GitHub.

## Decisions

- **Avvio manuale (`workflow_dispatch`)** invece di un tag o di un branch di rilascio. Porta con sé il commit da pubblicare, non lascia nulla nella repository e si può avviare dall'API o dall'app di GitHub.
- **Solo la punta di `main`.** Workflow, codice pubblicato e commit approvato sono così lo stesso oggetto. Se `main` è avanzato dopo l'ok, la pubblicazione si ferma. Accettare un commit qualsiasi già provato avrebbe permesso di tornare indietro per errore.
- **I controlli non si ripetono.** Prima di pubblicare si cerca un esito verde di `Quality checks` sugli stessi file, sull'ultimo commit della pull request unita o su `main`. Rifarli allungava l'attesa senza provare nulla di nuovo.
- **La prova è l'esito del workflow.** Un avvio su `main` finito bene per quel commit significa che il bot di prova è stato pubblicato e ha risposto. Non serve un registro a parte. Finché la repository è privata l'intero workflow è saltato, quindi un controllo riuscito non può passare per una pubblicazione.
- **Due ambienti GitHub, `staging` e `production`**, limitati al branch `main`. È la barriera che ferma un workflow modificato su un altro branch. I segreti della repository non l'avrebbero.
- **Avviano la produzione solo gli account elencati per nome**, oggi `mbbflash` e `duckyb`. L'accesso in scrittura non basta, perché permette a chiunque lo abbia di avviare i workflow. Il controllo vale per chi avvia e per chi rilancia.
- **Un segreto per ogni valore**, con gli stessi nomi del file `.env`. GitHub nasconde nei log i segreti interi; un solo segreto con tutto il file lascerebbe scoperti i singoli valori.
- **Uscita del comando scartata su GitHub.** Wrangler stampa indirizzi e nomi di file che non sono segreti di GitHub e non verrebbero nascosti. Restano i messaggi d'errore scritti da noi.
- **Token Cloudflare con ruolo Editor su un solo Worker.** Non può leggere il sottodominio dell'account, quindi l'indirizzo si chiede al Worker e solo in mancanza all'account.
- **Loghi in un unico segreto**, un archivio compresso di circa 14 KB contro un limite di 48.

## Risks / Trade-offs

- Chi può unire in `main` può arrivare alle chiavi → regola su `main` con pull request e controlli obbligatori; revisione delle modifiche ai workflow e alle dipendenze.
- Una dipendenza compromessa girerebbe accanto alle chiavi → versioni bloccate, nessuno script di installazione, action fissate a un commit, nessuna cache condivisa.
- Un errore di Cloudflare non è leggibile nei log pubblici → si ripete il comando dal computer.
- Un'interruzione tra la pubblicazione e la registrazione del nuovo segreto del webhook ferma il bot finché non si ripete; Telegram conserva i messaggi per 24 ore. Succede già dal computer.
- L'ambito del token e i ruoli sono documentati da Cloudflare ma non ancora provati qui → il primo avvio è sul bot di prova.

## Migration Plan

1. Rendere pubblica la repository, creare la regola su `main` e i due ambienti.
2. Inserire i segreti di `staging`, unire una modifica in `main` e controllare il bot di prova.
3. Inserire i segreti di `production` e provare al primo rilascio.

Per tornare indietro basta disattivare il workflow; i comandi dal computer restano validi.
