# Controllo admin del recupero schede

Il bot pubblica nel canale admin una scheda **⚙️ Controllo recupero schede**.
Non occorre poter scrivere nel canale: gli amministratori usano i pulsanti della
scheda. In modalità normale compaiono **▶️ Avvia verifica rapida** e
**🔄 Aggiorna stato**; in modalità rapida il primo diventa **⏹ Ferma verifica rapida**.
I clic aggiornano lo stesso messaggio. La scheda può essere fissata in alto
manualmente per raggiungerla quando arrivano altre richieste.

Il riferimento canonico è salvato nella tabella `bot_panels` del database; i pulsanti vengono attivati solo dopo il salvataggio. Ogni clic
verifica che l'utente sia un amministratore attuale e che il messaggio sia quello
registrato: copie, inoltri e schede vecchie non possono cambiare modalità.
Avvio, stop e conclusione automatica aggiornano il testo e i pulsanti.
**Aggiorna stato** legge la modalità persistente e riallinea anche la sveglia di Cloudflare.
Se la sincronizzazione fallisce, la scheda tenta di mostrare un avviso;
la modalità già salvata non viene annullata. Un errore di Telegram può lasciare
temporaneamente il testo non aggiornato: riprovare Aggiorna stato.

Il controllo ordinario aggiorna/ripara anche questa scheda. Se è stata cancellata,
viene ricreata al giro successivo; gli errori di rete o permessi non provocano
reinvia automatici alla cieca. Un invio dall'esito incerto può lasciare una copia
senza pulsanti; una sola scheda registrata è abilitata al controllo.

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
Lo stato è nella tabella `bot_control` del database.

Il recupero conserva i criteri di `request-log-recovery.md`: una richiesta dovuta
per giro, esclusione di completate/declinate, riparazione del riferimento admin
esistente oppure ricreazione se manca, massimo cinque tentativi automatici.
I tempi 1/2/4/8 minuti dei retry restano attese minime. La modalità rapida non
azzera i tentativi e non riesuma richieste già chiuse.

In modalità rapida la sveglia del Durable Object chiama il bot ogni 30 secondi circa; in
modalità normale questo lavoro non è in programma. Ogni finestra numerata di 30 secondi
viene registrata nel database prima del recupero; tick duplicati, scaduti o precedenti
all'avvio vengono ignorati. Cloudflare può introdurre ritardi: l'intervallo è indicativo.
In modalità rapida il controllo ordinario evita un giro aggiuntivo.

Lo stop viene salvato prima di togliere la sveglia, quindi un giro già partito non recupera
altre richieste dopo lo stop. Una richiesta già elaborata prima del comando non viene
annullata. Se la sincronizzazione della sveglia fallisce, il bot lo segnala: ripetere il
comando; il giro ordinario riconcilia comunque la sveglia con la modalità salvata.

Il deploy preserva la modalità salvata.
