# Changelog

Tutte le modifiche rilevanti del bot, dalla più recente. Le versioni hanno tre numeri e
seguono [Semantic Versioning](https://semver.org/lang/it/); il formato si ispira a
[Keep a Changelog](https://keepachangelog.com/it-IT/1.1.0/).

- Accanto a ogni voce c'è il nome GitHub di chi l'ha firmata nella cronologia. Da luglio
  2026 una parte dei commit di @mbbflash indica Claude come coautore; dove l'autore del
  commit è Claude, la voce riporta «Claude per @mbbflash».
- Le versioni fino alla 2.6.1 sono state ricostruite il 25 dicembre 2026. **Ricostruita**
  accanto a un numero significa che allora non esisteva; è stato assegnato dopo, in ordine
  di uscita.
- Prima della 2.0.0 non c'è traccia dei rilasci e la data è quella dei commit. Dalla 2.0.0
  è quella della messa in produzione, ora italiana.
- Tra luglio e settembre 2026 le nuove funzioni uscirono senza cambiare numero. Sono qui
  come 2.0.1 e seguenti, perché la 2.1 indicava già la versione di ottobre.
- Dalla 2.1 alla 2.6 il bot usava due numeri; la 2.6 di allora è la 2.6.0 di oggi.

## [3.5.0] - 2026-12-29

### Aggiunto

- Nel canale admin `/cerca` e il nome di un attore o di un regista mostrano i suoi film, divisi fra quelli
  su Plex e quelli che mancano. I dati sono quelli di Wikidata (Claude per @mbbflash).

## [3.4.1] - 2026-12-29

### Corretto

- Il bot non segnala più Plex offline quando è soltanto plex.tv a non rispondere; prova l'ultimo indirizzo
  conosciuto del server e avvisa solo se non risponde nemmeno quello (Claude per @mbbflash).

## [3.4.0] - 2026-12-28

### Aggiunto

- In `/aperte` il pulsante "Seguiti e spin-off" elenca, una saga alla volta, i film e le serie usciti che
  mancano su Plex e sono collegati a quelli presenti; ciò che non interessa si nasconde. I legami sono
  quelli di Wikidata (Claude per @mbbflash).

## [3.3.0] - 2026-12-28

### Aggiunto

- Sotto il risultato di "Cerca episodi nuovi" il pulsante "Serie finite incomplete" elenca le serie
  concluse da più di un anno a cui su Plex mancano le ultime stagioni o gli ultimi episodi (Claude per
  @mbbflash).

### Modificato

- Nelle liste del canale admin i pulsanti dicono "Pagina precedente", "Pagina successiva" e "Rifai il
  controllo" invece di "Prima", "Dopo" e "Ricontrolla" (Claude per @mbbflash).

## [3.2.0] - 2026-12-28

### Aggiunto

- In `/aperte` il pulsante "Cerca episodi nuovi" controlla tutte le serie su Plex ancora in corso, o
  finite da meno di un anno, ed elenca le stagioni e gli episodi usciti dopo l'ultimo presente
  (Claude per @mbbflash).

## [3.1.2] - 2026-12-27

### Rimosso

- L'importazione dal foglio Google del bot precedente e ciò che serviva solo alle sue richieste, ormai
  concluse. I backup, anche quelli già fatti, si importano e si ripristinano come prima
  (Claude per @mbbflash).

## [3.1.1] - 2026-12-27

### Corretto

- In "Le mie richieste" un titolo chiesto più volte compare una volta sola, con l'esito più recente
  (Claude per @mbbflash).
- L'avviso di una stagione o di una serie dice "È arrivata!" (Claude per @mbbflash).
- La risposta a `/verifica_stato` ha il titolo in grassetto, come le altre del canale
  (Claude per @mbbflash).

## [3.1.0] - 2026-12-27

### Aggiunto

- "Le mie richieste" mostra anche i problemi segnalati e a che punto sono (Claude per @mbbflash).

### Modificato

- "Le mie richieste" separa ciò che è ancora in corso da ciò che è finito, con lo stato accanto a ogni
  titolo (Claude per @mbbflash).
- Gli avvisi su richieste, serie seguite e problemi hanno in grassetto l'esito e il titolo, come le altre
  schermate (Claude per @mbbflash).
- Il messaggio di `/dona` è più breve (Claude per @mbbflash).
- Nel canale di chi gestisce il bot i titoli di accessi, limiti e recupero sono in grassetto; il simbolo
  della pausa e il pulsante "Indietro" sono uguali ovunque (Claude per @mbbflash).

### Corretto

- "Che cosa manca?" e la risposta a un comando sconosciuto hanno il pulsante per tornare all'inizio
  (Claude per @mbbflash).
- Nell'immagine di `/credits` i nomi di chi ha fatto il bot non arrivano più al bordo; se sono lunghi vanno
  su due righe (Claude per @mbbflash).

## [3.0.5] - 2026-12-27

### Modificato

- L'immagine di `/credits` ha come titolo il nome del server seguito da "Bot" e dice di chi è il server
  (Claude per @mbbflash).

## [3.0.4] - 2026-12-27

### Modificato

- Il nome del server nei messaggi, in `/credits` e nella copertina del recap viene da `RECAP_SERVER_NAME`;
  senza, compare "Plex" (Claude per @mbbflash).
- Gli avvisi già consegnati si conservano per 90 giorni, non più per sempre (Claude per @mbbflash).

### Corretto

- Le vecchie richieste senza tipo dicono se sono film o serie; prima le serie comparivano come film nelle
  schede e senza tipo nel report (Claude per @mbbflash).
- Una segnalazione o una serie seguita con dati illeggibili non ferma più quelle degli altri
  (Claude per @mbbflash).

### Sicurezza

- Istruzioni per segnalare in privato una vulnerabilità, in `SECURITY.md` (Claude per @mbbflash).
- Controlli più uniformi sulle chiamate ai cataloghi dei titoli (Claude per @mbbflash).

### Rimosso

- Le risposte scritte degli amministratori alle vecchie richieste di verifica; si usano i pulsanti
  (Claude per @mbbflash).

## [3.0.3] - 2026-12-27

### Corretto

- I titoli mancanti delle vecchie richieste si recuperano anche quando IMDb non risponde al bot; in quel
  caso li dà TMDB, se è attivo (Claude per @mbbflash).

## [3.0.2] - 2026-12-27

### Modificato

- Nell'elenco delle proprie richieste i titoli arrivati stanno sotto "Già su Plex", al posto di
  "Arrivati da poco" (Claude per @mbbflash).

### Corretto

- Le richieste fatte con il bot precedente mostrano di nuovo il titolo; prima molte dicevano "Titolo non
  disponibile" (Claude per @mbbflash).
- Una sola chiamata fallita non fa più scrivere nel canale che Plex è offline; prima di avvisare il bot
  ricontrolla sempre (Claude per @mbbflash).

## [3.0.1] - 2026-12-27

### Corretto

- Chi segue una serie riceve gli avvisi anche per le stagioni che arrivano dopo; prima il bot smetteva
  dopo la seconda stagione seguita, senza dirlo (Claude per @mbbflash).
- L'elenco per annullare una richiesta le mostra tutte; prima si fermava alle 20 più recenti (Claude per
  @mbbflash).

## [3.0.0] - 2026-12-27

Passaggio della produzione da AWS a Cloudflare. Raccoglie il lavoro che durante lo sviluppo
portava i numeri da 2.7 a 2.15, mai usciti in produzione.

### Aggiunto

- Accesso su approvazione; gli amministratori approvano o rifiutano chi scrive al bot e
  gestiscono le persone con `/utenti`. Chi aveva già fatto richieste resta abilitato
  (Claude per @mbbflash).
- Percorso guidato, con una sola domanda per schermata. Si sceglie
  tra film e serie, si scrive il titolo e il bot ne propone uno alla volta con "È questo?"; il sì
  basta anche per chiederlo, se su Plex non c'è. Ogni percorso finisce con un messaggio che dice
  com'è andata e "Hai finito", e con il solo pulsante "Torna all'inizio". Non serve più uno username
  (Claude per @mbbflash).
- Le mie richieste, i problemi con un titolo e lo stato di Plex stanno sotto un solo pulsante,
  "Richieste e aiuto", e nel menu di Telegram con `/aiuto` (Claude per @mbbflash).
- Risposte a chi non usa i pulsanti; "sì" e "no" scritti a mano valgono come un tocco, "vorrei vedere
  Dune" trova Dune e un "grazie" non diventa più una ricerca (Claude per @mbbflash).
- Bot e database su Cloudflare Workers, con dati nell'Unione europea e comandi per copiare,
  esportare, importare e ripristinare il database (Claude per @mbbflash).
- Avvisi nel canale degli amministratori quando qualcosa non funziona; messaggi non consegnati,
  Telegram, report su Google Sheets e backup. Uno all'inizio, uno al giorno finché dura e
  uno quando è risolto (Claude per @mbbflash).
- Messaggio nel canale degli amministratori quando Plex va offline e quando torna online, con la
  durata dell'interruzione (Claude per @mbbflash).
- Avvisi nel canale degli amministratori sul piano gratuito di Cloudflare; un'informazione al 50% di un
  limite, un allarme al 90% e un messaggio a limite raggiunto, ognuno una volta sola al giorno e con
  l'ora in cui il conto riparte. `/limiti` mostra tutti i consumi di oggi e di ieri. Facoltativo, con
  un token di sola lettura (Claude per @mbbflash).
- Backup cifrato ogni notte su Google Drive, conservato 30 giorni, ed email se il bot smette di
  rispondere; facoltativo, con uno script gratuito nel proprio account Google (Claude per
  @mbbflash).
- Pubblicazione della produzione su Cloudflare, separata dalle prove. Il bot nuovo resta fermo
  finché un comando apposito non gli passa i messaggi di Telegram, dopo aver confrontato i dati
  (Claude per @mbbflash).
- `/credits` prende il posto di `/about`; un'immagine in stile titoli di coda con chi ha realizzato e
  mantiene il bot e con i servizi che usa davvero, e sotto i relativi link. I contatti arrivano dalla
  configurazione. `/about` continua a funzionare (Claude per @mbbflash).
- In fondo a `/credits` gli amministratori trovano il pulsante che attiva o disattiva TMDB senza
  ripubblicare il bot; da spento la ricerca usa solo IMDb (Claude per @mbbflash).
- Recap delle novità su Plex per un canale Telegram, facoltativo. Legge film, serie, stagioni nuove e
  anime dalla libreria, comprese le aggiunte fatte a mano. Il primo del mese, o con `/recap`, gli
  amministratori ricevono l'anteprima e decidono se pubblicarla. Le librerie della sezione "Anime e
  cartoni" si scelgono per nome, e un nome che non corrisponde viene segnalato (Claude per @mbbflash).
- `/statistiche` nel canale degli amministratori; ore guardate, film e serie più visti, chi guarda di
  più, giorni e orari di punta, quante persone guardano insieme. Segnala anche i titoli mai visti con lo
  spazio che occupano, quelli chiesti e mai guardati e le serie lasciate a metà. I dati vengono da Plex,
  una volta a notte, e il bot conserva solo i riepiloghi (Claude per @mbbflash).
- Segnalazioni nel canale degli amministratori. Ogni domenica sera le serie in uscita nei sette giorni
  dopo, con prima quelle che sono già su Plex o che qualcuno ha chiesto; il 15 del mese i titoli più
  seguiti che su Plex mancano, con "Non mi interessa" per non rivederli. Si chiedono anche con
  `/uscite` e `/tendenze`. Servono Plex e TMDB; con TMDB spento si fermano (Claude per @mbbflash).
- `/aperte` nel canale degli amministratori; in un solo messaggio le richieste nuove, i problemi segnalati
  e ciò che è in attesa, ognuno con il collegamento alla sua scheda (Claude per @mbbflash).
- Quando un film chiesto compare su Plex, gli amministratori ricevono un messaggio e decidono se chiudere
  la richiesta e avvisare chi lo aspetta, tutti insieme o uno alla volta. Il bot non chiude mai una
  richiesta da solo (Claude per @mbbflash).
- Avviso nel canale degli amministratori quando qualcuno cerca un film, una serie completa o una
  stagione che su Plex c'è già. Arriva senza suono, al massimo una volta al mese per la stessa persona
  e lo stesso titolo (Claude per @mbbflash).
- Ambiente di prova separato, con misure automatiche dei tempi (Claude per @mbbflash).
- Elenco dei componenti software (SBOM) in formato CycloneDX, creato con `npm run sbom` a ogni
  versione; distingue ciò che gira nel bot dagli strumenti di sviluppo (Claude per @mbbflash).

### Modificato

- Schede più chiare nel canale degli amministratori. Film, serie e segnalazioni aprono con il titolo, senza
  codici, e lo mantengono quando si chiudono; chi chiede la stessa stagione sta in una riga sola e i
  problemi sono scritti per esteso (Claude per @mbbflash).
- Rifiutare una richiesta o una segnalazione chiede conferma, e dopo ogni pulsante un breve avviso dice
  com'è andata. I pulsanti delle schede già pubblicate continuano a funzionare (Claude per @mbbflash).
- La scheda di un titolo mostra l'anteprima della pagina italiana di IMDb, con titolo italiano, voto e
  genere, al posto della sola locandina; la pagina si apre dal titolo o da "Leggi la trama su IMDb"
  (Claude per @mbbflash).
- La stessa anteprima, piccola, accompagna gli avvisi di film, stagioni ed episodi arrivati su Plex
  (Claude per @mbbflash).
- Chi preme Film cercando una serie la trova lo stesso; la scelta decide solo che cosa proporre per
  primo (Claude per @mbbflash).
- Solo l'ultima schermata ha i pulsanti, quindi un doppio tocco non ripete nulla; annullare una
  richiesta chiede conferma (Claude per @mbbflash).
- Le stagioni che mancano di una serie si chiedono tutte insieme, con una sola richiesta (Claude per
  @mbbflash).
- Schede dei titoli più ordinate, con tipo e anno su una riga propria; di un film già su Plex si legge
  da quanto c'è, per esempio "da 12 giorni" o "da marzo 2024" (Claude per @mbbflash).
- Se non si sa quali stagioni sono uscite, si possono chiedere lo stesso i nuovi episodi, la stagione
  successiva o una stagione qualsiasi (Claude per @mbbflash).
- Ricerche e film passano da IMDb; TMDB si chiama solo per un titolo che IMDb non trova e per sapere
  quali stagioni di una serie sono uscite (Claude per @mbbflash).
- Ricerca delle serie più veloce; la libreria di Plex si rilegge in anticipo ogni 30 minuti e chi
  cerca non aspetta più quella lettura (Claude per @mbbflash).
- Avvisi più rapidi sui nuovi episodi; ogni 30 minuti si controllano tutte le serie seguite e le
  richieste aperte, non più una sola serie per volta (Claude per @mbbflash).
- Il foglio Google non è più l'archivio del bot, nemmeno in sviluppo, e diventa un report da leggere, in
  quattro schede; richieste, utenti con quante ne hanno fatte, problemi segnalati e statistiche con i
  soli totali e i titoli più visti. Non contiene ID Telegram (Claude per @mbbflash).
- Sul proprio computer il bot si avvia senza account Google; i dati stanno in un file locale
  (Claude per @mbbflash).
- Link per le donazioni e contatto di chi gestisce il bot si scelgono nella configurazione; senza, il
  bot funziona e non mostra link. Chi ha bisogno di aiuto trova un solo contatto, gli altri autori
  compaiono soltanto in `/credits` (Claude per @mbbflash).
- Richieste, stagioni seguite e segnalazioni hanno un massimo per persona, molto sopra l'uso
  normale; il bot lo spiega in chat (Claude per @mbbflash).
- L'indirizzo fisso di Plex, facoltativo, deve iniziare con `https://` (Claude per @mbbflash).
- `/credits` mostra versione, numero di build e data della pubblicazione solo agli amministratori,
  senza modificare i file del progetto (Claude per @mbbflash).
- Versioni a tre numeri, con questo changelog e controlli automatici (Claude per @mbbflash).

### Rimosso

- Il vecchio percorso delle richieste, con le sue schede, i filtri di `/richieste` e gli elenchi di
  episodi. Un pulsante rimasto da allora risponde che non vale più e riporta all'inizio
  (Claude per @mbbflash).
- Tutto ciò che serviva ad AWS; il bot si pubblica solo su Cloudflare. I dati della versione
  precedente si importano dal suo foglio Google (Claude per @mbbflash).

### Corretto

- Chi si aggiunge alla richiesta di alcune stagioni e ne vuole anche altre le ottiene tutte; la richiesta
  si allarga e gli amministratori ricevono una scheda nuova (Claude per @mbbflash).
- "Ho chiesto i nuovi episodi" compare solo se la richiesta è salvata, anche quando la stagione ne aveva
  già una aperta (Claude per @mbbflash).
- Chi aspetta lo stesso titolo viene avvisato subito, anche se sono in tanti; prima gli avvisi oltre il
  quinto partivano a gruppi ogni mezz'ora (Claude per @mbbflash).
- Un tocco che Telegram consegna di nuovo quando la richiesta è già stata chiusa viene
  riconosciuto e non dà più errore (Claude per @mbbflash).
- Un messaggio che continua a dare errore non trattiene più quelli arrivati dopo; il bot riprova per
  un minuto e poi passa avanti (Claude per @mbbflash).
- Gli avvisi arrivano solo a chi ha ancora accesso al bot (Claude per @mbbflash).
- Una scheda nel canale degli amministratori aggiornata molte volte non smette più di aggiornarsi
  (Claude per @mbbflash).
- Lo stato di Plex chiesto più volte di seguito viene letto una volta sola ogni venti secondi
  (Claude per @mbbflash).

### Sicurezza

- Rafforzati i controlli di sicurezza del bot, dell'archivio, dei comandi di rilascio e dei
  controlli automatici (Claude per @mbbflash).
- Limiti più stretti contro gli abusi, molto sopra l'uso normale (Claude per @mbbflash).

### Dipendenze

- Tutte le librerie e gli strumenti di sviluppo sono all'ultima versione disponibile
  (Claude per @mbbflash).
- Wrangler, lo strumento di Cloudflare, si installa con `npm ci` alla versione fissata nel
  progetto (Claude per @mbbflash).

## [2.6.1] - 2026-10-19 (ricostruita)

### Corretto

- Le notifiche sullo stato delle richieste vengono salvate e recuperate se un invio non
  riesce (@mbbflash).
- Tentativi limitati per il pannello di recupero e gestione più equa delle segnalazioni in
  attesa (@mbbflash).
- Archivio delle notifiche concluse e meno letture ripetute del foglio (@mbbflash).

## [2.6.0] - 2026-10-16

### Modificato

- Amministrazione delle serie più semplice; torna «Aggiunto», con riepilogo e conferma di
  contenuto e audio, e le aggiunte parziali si scelgono con i pulsanti (@mbbflash).
- «Controlla Plex» mostra un esito esplicito e la copertura aggiornata (@mbbflash).

## [2.5.1] - 2026-10-05 (ricostruita)

### Corretto

- I pulsanti funzionano anche quando Telegram non accetta la conferma del tocco
  (@mbbflash).

## [2.5.0] - 2026-10-05

### Aggiunto

- Richiesta di episodi precisi, con una sola conferma e lo stato di ciò che manca
  (@mbbflash).
- «Segui uscite» per una stagione e segnalazioni separate per audio, qualità e file che non
  funzionano (@mbbflash).

### Modificato

- Scheda delle serie più compatta, con episodi e date di uscita presi da TMDB (@mbbflash).

## [2.4.2] - 2026-10-05 (ricostruita)

### Corretto

- La scheda di controllo del recupero viene pubblicata e riconosciuta correttamente nel
  canale; nelle due versioni precedenti la pubblicazione non era riuscita (@mbbflash).

## [2.4.1] - 2026-10-05 (ricostruita)

### Modificato

- Diagnostica più chiara quando la scheda di controllo non può essere pubblicata
  (@mbbflash).

## [2.4.0] - 2026-10-04

### Aggiunto

- Scheda nel canale amministrativo per avviare, fermare e controllare il recupero delle
  richieste (@mbbflash).

## [2.3.0] - 2026-10-04

### Aggiunto

- Il recupero veloce si ferma da solo quando non resta nulla da inviare (@mbbflash).

## [2.2.0] - 2026-10-04

### Aggiunto

- Comandi `/verifica_avvia`, `/verifica_ferma` e `/verifica_stato` per accelerare il
  recupero delle richieste non inoltrate (@mbbflash).

## [2.1.2] - 2026-10-04 (ricostruita)

### Modificato

- Il recupero programmato delle richieste passa a ogni trenta minuti (@mbbflash).

## [2.1.1] - 2026-10-04 (ricostruita)

Due rilasci nella stessa sera.

### Corretto

- Verifiche dopo il rilascio, con diagnostica più chiara e permessi limitati alle risorse
  del bot (@mbbflash).

## [2.1.0] - 2026-10-04

### Aggiunto

- Comando `/about`, con versione, numero di build e data di rilascio (@mbbflash).
- Recupero automatico delle richieste non arrivate nel canale amministrativo (@mbbflash).

### Modificato

- Se la situazione su Plex cambia prima della conferma, il bot mostra lo stato aggiornato e
  chiede di nuovo (@mbbflash).
- Preparazione e verifica del rilascio in produzione più sicure (@mbbflash).

### Corretto

- I comandi hanno la precedenza sulle risposte a una domanda del bot (@mbbflash).
- Ogni pulsante amministrativo agisce solo sulla richiesta che mostra (@mbbflash).
- La copertura di una serie considera tutte le copie presenti su Plex (@mbbflash).
- Le conferme simultanee non duplicano righe e non perdono utenti (@mbbflash).

### Dipendenze

- Integrati sei aggiornamenti in sospeso (@mbbflash).

## [2.0.12] - 2026-09-29 (ricostruita)

### Aggiunto

- La scheda delle serie mostra quando è stato caricato l'ultimo episodio (@mbbflash).

### Modificato

- Stato delle stagioni scritto nel testo e pulsanti solo per le azioni possibili
  (@mbbflash).
- Codice riordinato, senza effetti per chi usa il bot (@mbbflash).

### Corretto

- Il controllo su Plex resiste meglio agli avvii lenti (@mbbflash).

## [2.0.11] - 2026-09-29 (ricostruita)

### Modificato

- Il bot controlla subito Plex e propone le stagioni da una sola scheda, con una conferma
  per stagione (@mbbflash).

## [2.0.10] - 2026-09-28 (ricostruita)

### Aggiunto

- Scorciatoia per chiedere la stagione successiva (@mbbflash).

### Modificato

- Testi più chiari per stagioni ed episodi mancanti (@mbbflash).

## [2.0.9] - 2026-09-28 (ricostruita)

### Corretto

- Si può di nuovo chiedere una stagione di una serie già presente su Plex (@mbbflash).

## [2.0.8] - 2026-07-20 (ricostruita)

### Aggiunto

- Pulsante «Fai una nuova richiesta» alla fine di ogni richiesta (@mbbflash).

## [2.0.7] - 2026-07-20 (ricostruita)

### Modificato

- Il controllo su Plex avviene alla conferma; le richieste già soddisfatte vengono
  registrate (@mbbflash).
- Controllo dello stato di Plex più affidabile, con messaggio di avanzamento
  (@mbbflash).
- Tutti i link IMDb aprono la pagina italiana (@mbbflash).

## [2.0.6] - 2026-07-19 (ricostruita)

### Aggiunto

- Comando per controllare lo stato di Plex (@mbbflash).
- Il bot trova da solo l'indirizzo attuale del server Plex (@mbbflash).

### Modificato

- Titoli e anni arrivano da IMDb al posto di TMDB (@mbbflash).

### Dipendenze

- Aggiornati `@swc/core` e `lint-staged` (@dependabot).

## [2.0.5] - 2026-07-19 (ricostruita)

### Aggiunto

- Richieste per singola stagione (@duckyb).
- `/richieste` con titoli, filtri e pagine (@mbbflash).

### Modificato

- Crediti estesi a IMDb, Plex e TMDB (@mbbflash).

### Dipendenze

- Aggiornato `grammy` (@dependabot).

## [2.0.4] - 2026-07-18 (ricostruita)

### Modificato

- Controllo su Plex più rapido e con un messaggio di avanzamento; se Plex non risponde si
  può chiedere lo stesso (@mbbflash).

## [2.0.3] - 2026-07-18 (ricostruita)

### Modificato

- Date salvate in formato ISO e mostrate in italiano (@duckyb).
- Lo sviluppo in locale non richiede più Serverless (@duckyb).

## [2.0.2] - 2026-07-17 (ricostruita)

### Aggiunto

- Il bot controlla se un titolo è già su Plex (@mbbflash).

### Modificato

- Rilasci in produzione dal branch `main`, con il lavoro raccolto in `develop` (@duckyb).

## [2.0.1] - 2026-07-17 (ricostruita)

Quattro rilasci ravvicinati nello stesso giorno.

### Modificato

- Menu dei comandi di Telegram aggiornato a ogni rilascio (@duckyb).

### Corretto

- Avvio del bot su AWS Lambda con Node.js 24 (@duckyb).

## [2.0.0] - 2026-07-17

Primo rilascio automatico documentato.

### Aggiunto

- Comando `/richieste`; le richieste chiuse restano nello storico (@mbbflash).
- Rilascio automatico e controlli di qualità del codice (@duckyb).
- Guida per Windows e configurazione locale (@duckyb).
- Specifiche del progetto con OpenSpec (@mbbflash).

### Modificato

- Bot riscritto in TypeScript con grammY (@mbbflash).
- Codice riorganizzato (@duckyb).

### Dipendenze

- Aggiornate le azioni GitHub (@dependabot).

## [1.5.1] - 2024-05-02 (ricostruita)

### Modificato

- Passaggio a Node.js 20 e nuova configurazione del servizio (@duckyb).

## [1.5.0] - 2022-06-04 (ricostruita)

### Aggiunto

- Supporto agli speciali TV nella ricerca (@duckyb).

## [1.4.2] - 2021-11-17 (ricostruita)

### Corretto

- Messaggio di richiesta in pausa, che conteneva un carattere non valido (@duckyb).

## [1.4.1] - 2021-09-26 (ricostruita)

### Modificato

- Le richieste chiuse restano nel canale con il loro stato, invece di essere cancellate
  (@duckyb).

## [1.4.0] - 2021-09-23 (ricostruita)

### Modificato

- Richiesta guidata; si sceglie Film o Serie TV e si risponde con il titolo, senza comandi
  da ricordare (@duckyb).

## [1.3.0] - 2021-09-22 (ricostruita)

### Aggiunto

- Gli amministratori possono rifiutare una richiesta e chi l'ha fatta viene avvisato
  (@duckyb).

## [1.2.0] - 2020-11-05 (ricostruita)

### Aggiunto

- Comando `/dona` e prima documentazione (@duckyb).

## [1.1.1] - 2020-07-03 (ricostruita)

### Aggiunto

- Primi test automatici (@duckyb).

### Corretto

- Funzionamento su AWS Lambda e avvii lenti (@duckyb).

## [1.1.0] - 2020-06-27 (ricostruita)

### Aggiunto

- Più persone possono aspettare lo stesso titolo e ricevere l'avviso (@duckyb).
- Comando `/resend` per ripubblicare una richiesta (@duckyb).

## [1.0.0] - 2020-06-27

### Aggiunto

- Prima versione; richieste di film e serie da Telegram, salvate su Google Sheets
  (@duckyb).
