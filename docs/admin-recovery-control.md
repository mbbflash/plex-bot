# Controllo admin del recupero schede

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

La modalità rapida sopravvive ai riavvii e torna automaticamente a ogni 30 minuti
quando non resta alcuna consegna aperta recuperabile, oppure con `/verifica_ferma`.
I retry con un'attesa ancora da rispettare mantengono la modalità rapida attiva.
Le richieste con tentativi esauriti non la mantengono attiva: serve un intervento
admin, per esempio `/resend`. Un errore di lettura non viene trattato come fine
del recupero. Lo stop automatico non invia un messaggio nel canale;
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
