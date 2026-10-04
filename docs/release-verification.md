# Verifiche della release e controlli live residui

La release corrente [#94](https://github.com/duckyb/plex-bot/pull/94) è **2.4, build 223**,
verificata il 5 ottobre 2026 (Europe/Rome).
[Deploy 37239383195](https://github.com/duckyb/plex-bot/actions/runs/37239383195)
e [verifica protetta 37239771081](https://github.com/duckyb/plex-bot/actions/runs/37239771081)
sono riusciti. La scheda con pulsanti in HUB Richieste è pubblicata e il messaggio
canonico `967` è stato sincronizzato senza creare ulteriori post. Modalità normale
ogni 30 minuti, timer rapido disabilitato, concorrenza 1, stack `UPDATE_COMPLETE`,
entrambi gli allarmi OK, 75 righe valide senza riferimenti admin mancanti, webhook
senza aggiornamenti pendenti e API 200. Il webhook conserva l'ultimo errore storico
`1791150099`; questa verifica non ne stabilisce la causa.
La validazione automatica passa 56 suite / 536 test. I pulsanti avvio/stop e lo
stop automatico sono coperti dai test, senza clic manuali in produzione.
I tentativi iniziali falliti nel salvataggio del riferimento hanno lasciato copie
senza pulsanti, inattive: solo la scheda registrata consente il controllo.
Dettagli in [admin-recovery-control.md](admin-recovery-control.md).

La release precedente [#87](https://github.com/duckyb/plex-bot/pull/87) è **2.3, build 212**.
[Deploy 37233447305](https://github.com/duckyb/plex-bot/actions/runs/37233447305)
e [verifica protetta 37233629440](https://github.com/duckyb/plex-bot/actions/runs/37233629440)
sono riusciti: modalità normale ogni 30 minuti, timer rapido disabilitato,
concorrenza 1, allarmi OK, 75 righe valide senza riferimenti admin mancanti,
webhook senza aggiornamenti pendenti, build verificata e API 200.
Lo stop automatico è coperto dalle 49 suite / 494 test, inclusi controller,
criteri di backlog e collegamento al bot, senza una prova manuale in produzione.

La release precedente [#84](https://github.com/duckyb/plex-bot/pull/84) è **2.2, build 207**.
[Deploy 37231842093](https://github.com/duckyb/plex-bot/actions/runs/37231842093)
e [verifica protetta 37232363381](https://github.com/duckyb/plex-bot/actions/runs/37232363381)
sono riusciti: modalità normale ogni 30 minuti, timer rapido disabilitato e target
corretto, concorrenza 1, allarmi OK, 75 righe valide senza riferimenti admin
mancanti, webhook senza aggiornamenti pendenti, build verificata e API 200.
Il pannello è un canale e accetta i comandi come nuovi post. Avvio/stop non sono
stati esercitati manualmente in produzione; sono inclusi nelle 48 suite / 484 test.
Dettagli e limiti in [admin-recovery-control.md](admin-recovery-control.md).
Le evidenze seguenti descrivono release precedenti.

Aggiornamento: la release [#81](https://github.com/duckyb/plex-bot/pull/81) ha
distribuito **2.1, build 202** con recupero ogni **30 minuti**.
[Deploy 37229009376](https://github.com/duckyb/plex-bot/actions/runs/37229009376)
e [verifica 37229166505](https://github.com/duckyb/plex-bot/actions/runs/37229166505)
riusciti: regola e target corretti, concorrenza 1, allarmi OK, 75 righe valide,
webhook senza aggiornamenti pendenti, build verificata e API 200.
Il webhook riporta un ultimo errore storico (`1791142199`), senza causa verificata
in questo controllo. Una riga aperta (37) era priva di riferimento admin.
Le evidenze della release precedente riportate sotto restano datate e gli scenari
interattivi non esercitati restano da verificare.

Il 4 ottobre 2026 la release #78 ha distribuito **2.1, build 197** tramite
[CI/CD 37226470439](https://github.com/duckyb/plex-bot/actions/runs/37226470439).
La [verifica protetta 37226631982](https://github.com/duckyb/plex-bot/actions/runs/37226631982)
è riuscita alle 19:01 UTC. Il blocco IAM è risolto; la cronologia è in
[production-release-blocker.md](production-release-blocker.md).

## Evidenze raccolte

- [x] Quality checks: 43 suite / 448 test, senza autenticazione Serverless nella validazione ordinaria.
- [x] Deploy production, registrazione comandi Telegram e ripristino del writer completati.
- [x] Lambda `plex-bot-prod-bot` in `eu-central-1` attiva, runtime `nodejs24.x`, concorrenza riservata 1; stack `UPDATE_COMPLETE`.
- [x] Regola EventBridge abilitata ogni minuto, associata alla Lambda; entrambi gli allarmi di delivery/recovery in stato `OK`.
- [x] Webhook Telegram corrispondente all'endpoint API Gateway, zero aggiornamenti pendenti, nessun ultimo errore riportato; chiamata `getMe` riuscita.
- [x] Menu con `/start`, `/richieste`, `/matflixstatus`, `/about`, senza `/crediti`.
- [x] Build 197 e versione 2.1 nel pacchetto effettivamente distribuito; API HTTP 200 con `{ "ok": true }` per un update senza messaggi.
- [x] Tutte le 74 righe storiche Sheets conservate, ID presenti, nessuna collisione o riga non valida; backup originale `1036259264` mantenuto.
- [x] Intestazioni metadati, `request_id`, `action_ids`, delivery/log e `season_intents` presenti; scheda `season_contexts` e relativi campi verificati.
- [x] Preparazione successiva idempotente: migrazione già applicata, nessuna nuova modifica di migrazione.

La verifica non ha creato richieste né inviato messaggi di test agli utenti.
Alle 19:01 UTC due righe legacy aperte (28 e 32) erano ancora prive di riferimento
admin. Il recupero tratta al massimo una riga dovuta al minuto; la pianificazione
attiva non equivale alla verifica di riparazione dell'intero backlog.

## Scenari non esercitati live

Questi controlli operativi restano esplicitamente non verificati in produzione.
Le implementazioni sono già rilasciate e coperte dalla validazione automatica;
la checklist non riapre feature o design da implementare. Non segnare un controllo
come riuscito senza evidenza specifica.

- [ ] Ricerca, conferma film/serie, accodamento e `/richieste` con metadati IMDb disponibili e non disponibili; preview italiana, filtri, paginazione e aggiornamento dello stesso messaggio.
- [ ] Disponibilità Plex per film e serie, paginazione, assenza e fallback `unknown`; prima scheda serie a container freddo ed eventi `Plex availability` / `Plex inventory refresh`.
- [ ] Risposta `/about`, anche con suffisso bot, con versione, conteggio completo dei commit e data Europe/Rome leggibili: sono verificati pacchetto e menu, non la risposta in chat.
- [ ] Conferme/join concorrenti, azioni terminali, callback storiche e retry webhook sotto throttling con conteggi utenti persistiti, secondo `sheets-writer.md`.
- [ ] Riparazione di tutte le schede legacy, retry a container freddo e feedback pending, secondo `request-log-recovery.md`.
- [ ] Metriche e transizioni degli allarmi sotto guasti indotti; errori di invio, associazione e attivazione con un solo pannello admin canonico. Lo stato attuale `OK` non prova questi scenari.
- [ ] Scelte stagionali invariate, variazioni semantiche, scadenza/cold start, ampliamento esplicito e token consumati dopo chiusura, secondo `season-request-intent.md`.
- [ ] `/resend` conserva bisogni accettati e conteggi; completamento admin applicato all'intera istanza.

Le vecchie attività di packaging Serverless locale sono superate dal workflow
di release. I controlli TMDB, il token TMDB e l'attribuzione/crediti sono superati
dalla change `remove-tmdb-and-credits` e non devono essere reintrodotti.
