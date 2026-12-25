# Conservazione dei dati e manutenzione del codebase

Il piano di analisi del 19 ottobre 2026 è stato approvato integralmente. Le
correzioni restano sull'architettura Google Sheets con writer unico e non
autorizzano una release o una pulizia dei dati di produzione.

## Archivio notifiche

`notification_archive` contiene `id`, `owner`, `payload`. Conserva integralmente
testo, destinatario, tentativi ed esito di ogni evento trasferito. Non ha una
scadenza automatica. Gli eventi consegnati e definitivamente falliti escono dalle
code operative soltanto dopo essere stati salvati come terminali sulla riga
originaria e confermati nell'archivio. Gli eventi pendenti non vengono eliminati.

La preparazione della release crea il foglio; la verifica lo richiede prima
dell'attivazione. Il runtime con schema precedente conserva gli eventi nella
riga, senza compattarli. Gli aggiornamenti successivi compattano quelli già
conclusi. Un ID ripetuto con proprietario o payload diverso viene rifiutato.
Una risposta persa durante l'append viene riconciliata rileggendo il foglio,
senza ripetere ciecamente la scrittura. La riga operativa non viene ridotta prima
che l'archiviazione sia confermata. Un fallimento della riduzione lascia l'esito
terminale originale disponibile, così non riattiva la notifica.

Gli aggiornamenti continuano a rispettare il limite operativo di 40.000 caratteri
per cella dopo la compattazione. Un insieme di eventi ancora attivi oltre il
limite viene rifiutato senza troncamento. L'archivio conserva dati personali come
le righe originarie: mantenerne permessi e backup equivalenti. Monitorarne la
dimensione, perché non è un archivio a capacità infinita.

## Piano offline dei contesti

Esportare le due schede in un file JSON privato con questa forma:

```json
{
  "season_contexts": [],
  "series_request_batches": []
}
```

Ogni riga deve essere un oggetto con celle testuali, incluse le intestazioni
esistenti. Quindi, dalla directory del repository:

```powershell
npx --no-install tsx scripts/plan-context-maintenance.ts exported-contexts.json plan.json
```

Senza il secondo argomento stampa soltanto conteggi e digest. Con un file di
output nuovo produce un piano contenente snapshot completo, SHA-256, righe da
archiviare e righe da conservare. Non sovrascrive file esistenti e non accede a
Google, AWS o Telegram. Non applica cancellazioni.

Sono candidati all'archiviazione solo i contesti scaduti strettamente prima
dell'istante del piano. Contesti validi, cursore e batch parzialmente registrati
restano protetti. Payload malformati, identità incoerenti e tabelle incompatibili
richiedono riconciliazione manuale; non vengono scartati per liberare spazio.

L'applicazione di un piano ai dati reali richiede autorizzazione separata: fermare
e drenare il writer con la procedura protetta, esportare nuovamente le schede,
verificare che lo snapshot coincida con quello del piano e conservarne il backup.
Archiviare le righe candidate prima di rimuoverle. Ripristinare il writer e
verificare contesti validi, cursore e batch protetti. Non modificare richieste,
obiettivi o `action_ids` per pulire i contesti.

## Letture e cache

Le letture di informazioni del documento e righe sono condivise solo nella
singola operazione serializzata. Le mutazioni dei row handle aggiornano la vista
locale; gli append invalidano la lista interessata. Errori di scrittura ed esiti
ambigui invalidano le letture del documento. Nessuna vista delle righe viene
riutilizzata tra due aggiornamenti Telegram o tick di recupero.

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

## Documento per ambiente e preparazione della release

Lo sviluppo richiede `GOOGLE_DEV_SPREADSHEET_ID` in `.env`; non ripiega mai sul
documento di produzione. Il runtime Lambda richiede `GOOGLE_SPREADSHEET_ID`.
L'ID deve essere quello di un documento già condiviso con il service account.

Prima della prossima release autorizzata configurare il secret GitHub
`GOOGLE_SPREADSHEET_ID` nell'environment `production`, mantenendo esattamente il
documento operativo attuale. Non creare un nuovo documento per soddisfare la
configurazione.

La preparazione della prima release può ricevere l'ID dal secret protetto
prima che sia presente nella vecchia configurazione Lambda. Se l'ID fornito e
quello già distribuito sono entrambi presenti ma diversi, la preparazione si
ferma. La configurazione e i dati di produzione non vengono modificati dai check
ordinari. La release segue sempre PR `develop` → `main`, policy, CI/CD e verifiche
Lambda/API/webhook previste da AGENTS.md.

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
| R16        | Wrapper AWS comune con errori sanitizzati; contratti minimi delle operazioni e parsing TMDB da unknown                                 |
| R17        | Documentazione allineata a frequenze, controlli e versione effettivi                                                                   |

Le regressioni verificano perdita parziale delle notifiche, riavvio, 403, errori
Sheets, backoff, code di segnalazione, compattazione interrotta e append dall'esito
ambiguo. Una pagina di cinque richieste senza metadati passa da sei chiamate
`loadInfo`/`getRows` a una ciascuna nello scope, mantenendo cinque salvataggi.
Gli aggiornamenti successivi rileggono i dati. Non è una misura di latenza o di
traffico HTTP in produzione.
