# Controllo admin del recupero schede

Il bot pubblica in **HUB Richieste** una scheda **⚙️ Controllo recupero schede**.
Non occorre poter scrivere nel canale: gli amministratori usano i pulsanti della
scheda. In modalità normale compaiono **▶️ Avvia verifica rapida** e
**🔄 Aggiorna stato**; in modalità rapida il primo diventa **⏹ Ferma verifica rapida**.
I clic aggiornano lo stesso messaggio. La scheda può essere fissata in alto
manualmente per raggiungerla quando arrivano altre richieste.

Il riferimento canonico è salvato nella scheda Sheets `bot_panels`, preparata
dalla pipeline; i pulsanti vengono attivati solo dopo il salvataggio. Ogni clic
verifica che l'utente sia un amministratore attuale e che il messaggio sia quello
registrato: copie, inoltri e schede vecchie non possono cambiare modalità.
Avvio, stop e conclusione automatica aggiornano il testo e i pulsanti.
**Aggiorna stato** legge la modalità persistente e riallinea anche la regola AWS.
Se la sincronizzazione fallisce, la scheda tenta di mostrare un avviso;
la modalità già salvata non viene annullata. Un errore di Telegram può lasciare
temporaneamente il testo non aggiornato: riprovare Aggiorna stato.

Il controllo ordinario aggiorna/ripara anche questa scheda. Se è stata cancellata,
viene ricreata al giro successivo; gli errori di rete o permessi non provocano
reinvia automatici alla cieca. Un invio dall'esito incerto può lasciare una copia
senza pulsanti; una sola scheda registrata è abilitata al controllo.
La pubblicazione iniziale e la verifica protetta drenano il writer Lambda per
evitare aggiornamenti concorrenti e poi ripristinano la concorrenza a uno.
La verifica sincronizza il messaggio registrato senza creare ulteriori post.

## Comandi alternativi

Dal pannello Telegram configurato per le schede admin:

- `/verifica_avvia`: attiva il recupero rapido, circa ogni 30 secondi.
- `/verifica_ferma`: interrompe il recupero rapido e torna a ogni 30 minuti.
- `/verifica_stato`: mostra la modalità salvata.

Sono supportati anche i comandi con suffisso `@nome_bot`. Nei gruppi possono
usarli soltanto proprietario e amministratori, compresi gli admin anonimi.
Nei canali funzionano come nuovi post degli amministratori del canale configurato.
Telegram non supporta un menu di comandi specifico per i canali: scrivere il
comando come post; nei gruppi il menu admin viene registrato automaticamente.
I comandi non sono esposti nel menu pubblico e non funzionano in altre chat.
Sono un accesso alternativo per chi può pubblicare nel canale: per l'uso normale
sono sufficienti i pulsanti della scheda.

La modalità rapida sopravvive ai riavvii e torna automaticamente a ogni 30 minuti
quando non resta alcuna consegna aperta recuperabile, oppure con `/verifica_ferma`.
I retry con un'attesa ancora da rispettare mantengono la modalità rapida attiva.
Le richieste con tentativi esauriti non la mantengono attiva: serve un intervento
admin, per esempio `/resend`. Un errore di lettura non viene trattato come fine
del recupero. Lo stop automatico aggiorna la scheda senza inviare un nuovo post;
`/verifica_stato` mostra la modalità risultante.
Lo stato è nella scheda `bot_control`, preparata dalla pipeline senza modificare
le righe delle richieste. Non modificarla manualmente durante il funzionamento.

Il recupero conserva i criteri di `request-log-recovery.md`: una richiesta dovuta
per giro, esclusione di completate/declinate, riparazione del riferimento admin
esistente oppure ricreazione se manca, massimo cinque tentativi automatici.
I tempi 1/2/4/8 minuti dei retry restano attese minime. La modalità rapida non
azzera i tentativi e non riesuma richieste già chiuse.

Una regola AWS normalmente disabilitata avvia un timer separato ogni minuto.
Il timer invoca il bot subito e dopo 30 secondi. Il bot rimane l'unico writer,
con concorrenza 1 e senza attese interne. Ogni finestra numerata di 30 secondi
viene registrata su Sheets prima del recupero; tick duplicati, scaduti o precedenti
all'avvio vengono ignorati. AWS può introdurre ritardi: l'intervallo è indicativo.
In modalità rapida il controllo ordinario evita un giro aggiuntivo.

Lo stop viene salvato prima di disabilitare la regola: un timer già partito può
finire, ma i suoi tick non recuperano altre richieste dopo lo stop. Una richiesta
già elaborata prima del comando non viene annullata. Se la sincronizzazione AWS
fallisce, il bot lo segnala: ripetere il comando; il giro ordinario riconcilia
comunque la regola con la modalità salvata. `/verifica_stato` mostra lo stato
persistente, non costituisce una verifica in tempo reale della regola AWS.

Il timer non riceve token Telegram, chiavi Google o credenziali Plex e non scrive
su Sheets. In modalità normale la sua regola è disabilitata; in modalità rapida
sono previste circa 120 opportunità di recupero all'ora e 60 esecuzioni del timer,
oltre ai normali messaggi utente. È possibile fermare il recupero anche manualmente.

Il deploy preserva la modalità salvata e risincronizza la regola dopo il provisioning.
La verifica protetta controlla entrambe le regole, i target, la scheda di controllo,
il menu admin dove supportato e la salute del bot, senza creare richieste di test.

## Evidenza della release

La release [#94](https://github.com/duckyb/plex-bot/pull/94) ha distribuito
**2.4, build 223** il 5 ottobre 2026 (Europe/Rome).
[Deploy 37239383195](https://github.com/duckyb/plex-bot/actions/runs/37239383195)
e [verifica 37239771081](https://github.com/duckyb/plex-bot/actions/runs/37239771081)
sono riusciti: scheda pubblicata, messaggio canonico `967` sincronizzato senza
ulteriori post, modalità normale ogni 30 minuti, timer rapido disabilitato,
concorrenza 1, stack `UPDATE_COMPLETE`, allarmi OK, 75 righe valide senza
riferimenti admin mancanti, webhook senza aggiornamenti pendenti e API 200.
Le 56 suite / 536 test includono autorizzazione degli amministratori, ordine di
pubblicazione, identità numerica del canale, ricreazione dopo cancellazione,
transizioni e serializzazione del writer. Avvio/stop non sono stati cliccati
manualmente in produzione. Il webhook conserva l'ultimo errore storico
`1791150099`, la cui causa non è stabilita da questo controllo.

I tentativi iniziali delle release #90/#92 inviavano il testo ma fallivano nel
salvare il riferimento con il nome configurato del canale. La release #94 risolve
l'identità numerica Telegram prima di salvarla e di autorizzare i clic.
Le copie senza pulsanti lasciate dai tentativi iniziali sono inattive; usare
la scheda con i pulsanti. Non sono state eliminate senza un riferimento certo.

### Release dello stop automatico

La release [#87](https://github.com/duckyb/plex-bot/pull/87) ha distribuito
**2.3, build 212** il 4 ottobre 2026, aggiungendo lo stop automatico.
[Deploy 37233447305](https://github.com/duckyb/plex-bot/actions/runs/37233447305)
e [verifica 37233629440](https://github.com/duckyb/plex-bot/actions/runs/37233629440)
sono riusciti: modalità normale ogni 30 minuti, timer rapido disabilitato,
concorrenza 1, allarmi OK, 75 righe valide senza riferimenti admin mancanti,
webhook senza aggiornamenti pendenti, build verificata e API 200.
Le 49 suite / 494 test includono backlog vuoto, retry futuri, errori di lettura,
errore AWS dopo lo stop persistito e collegamento al bot. Lo stop automatico non
è stato esercitato manualmente in produzione durante questa verifica.

### Release iniziale dei comandi

La release [#84](https://github.com/duckyb/plex-bot/pull/84) ha distribuito
**2.2, build 207** il 4 ottobre 2026.
[Deploy 37231842093](https://github.com/duckyb/plex-bot/actions/runs/37231842093)
e [verifica 37232363381](https://github.com/duckyb/plex-bot/actions/runs/37232363381)
sono riusciti: modalità normale, regola rapida disabilitata con target corretto,
controllo ordinario ogni 30 minuti, concorrenza 1, entrambi gli allarmi OK,
75 righe valide senza riferimenti admin mancanti, webhook senza aggiornamenti
pendenti e API 200. Il pannello configurato è un canale: usare nuovi post.

La validazione automatica comprende 48 suite / 484 test, inclusi autorizzazione,
avvio/stop, tick duplicati e ripartenza. I comandi di avvio/stop non sono stati
inviati nel canale durante la verifica: il comportamento interattivo resta
coperto dai test, senza una prova manuale in produzione.
