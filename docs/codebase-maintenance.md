# Conservazione dei dati e manutenzione del codebase

Il piano di analisi del 19 ottobre 2026 è stato approvato integralmente. Le
correzioni erano nate sull'archivio Google Sheets e valgono ora sul database del Durable
Object, sempre con un solo writer.

## Archivio notifiche

`notification_archive` contiene `id`, `owner`, `payload`. Conserva integralmente
testo, destinatario, tentativi ed esito di ogni evento trasferito. Non ha una
scadenza automatica. Gli eventi consegnati e definitivamente falliti escono dalle
code operative soltanto dopo essere stati salvati come terminali sulla riga
originaria e confermati nell'archivio. Gli eventi pendenti non vengono eliminati.

La tabella fa parte del database e non richiede preparazione. Un ID ripetuto con
proprietario o payload diverso viene rifiutato. La riga operativa non viene ridotta prima
che l'archiviazione sia confermata. Un fallimento della riduzione lascia l'esito
terminale originale disponibile, così non riattiva la notifica.

Gli aggiornamenti continuano a rispettare il limite operativo di 40.000 caratteri
per cella dopo la compattazione. Un insieme di eventi ancora attivi oltre il
limite viene rifiutato senza troncamento. L'archivio conserva dati personali come
le righe originarie: mantenerne permessi e backup equivalenti. Monitorarne la
dimensione, perché non è un archivio a capacità infinita.

## Pulizia dei contesti

Le scelte scadute in `season_contexts` e `series_request_batches` vengono eliminate dal bot,
con `src/infrastructure/context-retention.ts`. Contesti validi, cursore e batch parzialmente
registrati restano protetti; un payload malformato o con identità incoerente non viene mai
eliminato. Richieste, obiettivi e `action_ids` non vengono toccati.

## Letture e cache

Le righe del database restano in memoria finché l'istanza è attiva e ogni scrittura aggiorna
prima il database e poi la memoria. Un errore di scrittura non lascia in memoria valori non salvati.

Le cache di risultati Plex e metadati IMDb hanno al massimo 256 chiavi ciascuna.
La prima usa il TTL della policy Plex; la seconda scade dopo 24 ore. Le letture
eliminano elementi scaduti e aggiornano l'ordine d'uso; gli inserimenti espellono
gli elementi scaduti e poi quello meno recentemente utilizzato. La cache TMDB
mantiene il limite e il TTL già previsti.

## Limiti e log

I limiti stanno in `src/domain/user-limits.ts` e servono solo contro gli abusi: molto sopra
l'uso normale, con una spiegazione in chat quando scattano. `src/domain/rate-limit.ts` conta
in memoria i messaggi di ogni persona prima di toccare i dati. Le risposte dei servizi esterni
si leggono con `boundedText`, che si ferma oltre una misura massima.

Gli errori non gestiti passano da `withSafeErrors`: nei log restano tipo, codice e righe di
codice. Usare la stessa forma per ogni nuovo errore da registrare.

## Elenco dei componenti (SBOM)

`npm run sbom`, dopo `npm ci`, crea `plex-bot-X.Y.Z.cdx.json` in formato CycloneDX con tutti i
pacchetti di `package-lock.json`, le licenze e gli hash. Non servono credenziali e non pubblica nulla.

- `scope: required` indica i pacchetti con codice nel Worker pubblicato, letti dal pacchetto che
  prepara Wrangler;
- `scope: excluded` indica strumenti di sviluppo e dipendenze che non arrivano nel Worker.

Il file non sta nella repository, perché ripete il lockfile e invecchia a ogni aggiornamento; si
allega alla release di GitHub. Il runtime di Cloudflare e i servizi esterni non sono pacchetti e
non compaiono.

## Google Sheets

`GOOGLE_SPREADSHEET_ID` indica il foglio del report, facoltativo; senza, il bot funziona e non scrive
nulla. Le schede e le loro colonne sono in `src/bot/report.ts`. `IMPORT_SPREADSHEET_ID` indica il foglio da cui importare i dati della versione
precedente, che viene soltanto letto. In sviluppo locale non serve alcun foglio.

## Interventi approvati e verifica

| Intervento | Implementazione                                                                                                                        |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| R01        | Stato, action ID ed eventi destinatari persistiti insieme; consegna e recupero condivisi anche per richieste chiuse senza obiettivi TV |
| R02        | Un tentativo del pannello chiuso per tick e rispetto del backoff                                                                       |
| R03        | Selezione del lavoro effettivo delle segnalazioni in ordine di scadenza                                                                |
| R04        | Archivio completo degli esiti terminali prima della compattazione                                                                      |
| R05        | Vista delle letture limitata alla singola operazione; intestazioni e righe non ricaricate inutilmente                                  |
| R06        | Piano offline con snapshot, digest, archivio e protezione dei batch parziali                                                           |
| R07        | Cache IMDb e risultati Plex con capacità e scadenza                                                                                    |
| R08        | Riconoscimento condiviso degli edit Telegram identici                                                                                  |
| R09        | Selezione esplicita e validata del documento per ambiente                                                                              |
| R10        | Rimozione della tastiera inutilizzata, mantenendo i parser legacy                                                                      |
| R11        | Prompt TV e regola di verifica legacy condivisi                                                                                        |
| R12        | Contratti importati separatamente dallo store; eliminata la riesportazione circolare TV                                                |
| R13        | Validatori sugli oggetti riutilizzati da parsing e serializzazione                                                                     |
| R14        | Raggruppamento episodi senza copie ripetute e ricerca lineare del massimo                                                              |
| R15        | Giorno italiano calcolato una volta per selezione e helper condiviso con la build                                                      |
| R16        | Errori sanitizzati nei comandi; contratti minimi delle operazioni e parsing TMDB da unknown                                            |
| R17        | Documentazione allineata a frequenze, controlli e versione effettivi                                                                   |

La tabella descrive gli interventi di allora; R05, R06 e R09 riguardavano l'archivio su foglio e
sono stati superati dal database. Le regressioni verificano perdita parziale delle notifiche,
riavvio, 403, backoff, code di segnalazione e compattazione interrotta.
