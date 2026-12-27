# Conservazione dei dati e manutenzione del codebase

## Archivio notifiche

`notification_archive` contiene `id`, `owner`, `payload`. Conserva integralmente
testo, destinatario, tentativi ed esito di ogni evento trasferito. Dopo 90 giorni
dall'ultimo tentativo la riga viene eliminata, poche alla volta, con
`src/infrastructure/context-retention.ts`. Gli eventi consegnati e definitivamente falliti escono dalle
code operative soltanto dopo essere stati salvati come terminali sulla riga
originaria e confermati nell'archivio. Gli eventi pendenti non vengono eliminati.

La tabella fa parte del database e non richiede preparazione. Un ID ripetuto con
proprietario o payload diverso viene rifiutato. La riga operativa non viene ridotta prima
che l'archiviazione sia confermata. Un fallimento della riduzione lascia l'esito
terminale originale disponibile, così non riattiva la notifica.

Gli aggiornamenti continuano a rispettare il limite operativo di 40.000 caratteri
per cella dopo la compattazione. Un insieme di eventi ancora attivi oltre il
limite viene rifiutato senza troncamento. L'archivio conserva dati personali come
le righe originarie: mantenerne permessi e backup equivalenti.

## Pulizia dei contesti

Le scelte scadute in `season_contexts` e `series_request_batches` vengono eliminate dal bot,
con lo stesso file. Contesti validi, cursore e batch parzialmente
registrati restano protetti; un payload malformato o con identità incoerente non viene mai
eliminato. Richieste, obiettivi e `action_ids` non vengono toccati.

## Letture e cache

Le righe del database restano in memoria finché l'istanza è attiva e ogni scrittura aggiorna
prima il database e poi la memoria. Un errore di scrittura non lascia in memoria valori non salvati.

Una riga illeggibile di `content_issues`, `series_follows` o `series_request_batches` viene saltata e
segnalata nei log una volta per istanza, senza il contenuto; non viene eliminata.

La cache dei risultati Plex ha al massimo 256 chiavi e usa il TTL della policy Plex. Le letture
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
