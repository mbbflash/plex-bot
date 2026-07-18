## Context

Il bot risolve oggi il testo dell'utente in un IMDb ID, presenta un link `imdb.com/title/...`, deduplica sulla stringa salvata nel primo foglio Google e mostra `/richieste` come un unico elenco senza titoli, filtri o pagine. Telegram genera già una preview ricca del link IMDb nella conferma; duplicare titolo, anno e copertina in quel messaggio non aggiunge valore. La cronologia, invece, disabilita intenzionalmente le preview e necessita di titolo e anno localizzati per essere leggibile.

`name-to-imdb` resta il resolver del singolo risultato e non garantisce il titolo italiano. TMDB offre un lookup read-only per external IMDb ID con `language=it-IT`; questa change lo usa esclusivamente per arricchire lo storico. Google Sheets rimane lo storage e le righe esistenti non possiedono colonne di metadati.

## Goals / Non-Goals

**Goals:**

- Mostrare link IMDb italiani assoluti e lasciare a Telegram la preview ricca della conferma.
- Mostrare in `/richieste` titolo italiano e anno quando disponibili, senza perdere le righe storiche.
- Rendere lo storico filtrabile, paginato e aggiornabile senza produrre nuovi messaggi per ogni interazione.
- Mantenere l'IMDb ID come identità stabile, indipendente dall'URL mostrato.
- Applicare il requisito dello username solamente quando un richiedente crea o sottoscrive una richiesta.
- Integrare TMDB con credenziali, fallback, conservazione e attribuzione conformi.

**Non-Goals:**

- Mostrare manualmente titolo, anno, genere o copertina nella conferma della ricerca.
- Sostituire `name-to-imdb` o mostrare più risultati alternativi.
- Introdurre un flusso conversazionale persistente.
- Supportare richieste per singole stagioni o episodi.
- Ridisegnare la consegna delle notifiche, migrare da Google Sheets o introdurre transazioni distribuite.
- Arricchire i dettagli mostrati nel canale amministrativo oltre all'uso del link IMDb italiano.

## Decisions

### 1. IMDb ID canonico e URL italiano solo come presentazione

Il dominio continuerà a identificare un contenuto tramite `tt...`; un helper unico produrrà `https://www.imdb.com/it/title/<id>/`. La colonna legacy `id` può continuare a contenere `imdb.com/title/<id>` durante questa change per non rompere lookup e righe storiche. Tutti i confronti estrarranno o useranno l'IMDb ID canonico, mai l'intero URL localizzato.

Alternativa scartata: salvare `/it/` nella chiave della riga. Creerebbe due identità testuali per lo stesso contenuto e richiederebbe una migrazione immediata.

### 2. Conferma minimale basata sulla preview Telegram

Il message handler invierà una domanda breve seguita dall'URL italiano in chiaro, senza disabilitare la preview, e manterrà i due pulsanti esistenti. Non effettuerà un lookup TMDB per costruire la conferma e non conserverà poster URL. Se Telegram non genera la preview, l'URL resta sufficiente per aprire IMDb.

Alternativa scartata: inviare una foto e una didascalia costruite dal bot. Duplica la preview, aumenta dipendenze e richiede gestione di immagini non necessaria.

### 3. Adapter TMDB orientato al caso d'uso

Una nuova interfaccia `LocalizedContentMetadata` riceverà IMDb ID e tipo e restituirà un risultato normalizzato opzionale con `title`, `year` e `type`. L'adapter HTTP chiamerà `GET https://api.themoviedb.org/3/find/{imdbId}` con `external_source=imdb_id` e `language=it-IT`, token nell'header Bearer, `Accept: application/json`, redirect non seguito e timeout breve.

Per `movie` userà soltanto `movie_results`; per `series` soltanto `tv_results`. Preferirà il titolo localizzato (`title` o `name`), poi l'originale; deriverà l'anno soltanto da una data valida. Errori, liste vuote e mismatch restituiscono “metadata unavailable” senza bloccare il flusso.

La configurazione production richiederà `TMDB_API_TOKEN`; lo sviluppo userà `TMDB_DEV_API_TOKEN` opzionale e un adapter disabilitato quando assente. Il token non sarà mai inserito in URL o errori.

Alternativa scartata: scraping della pagina IMDb italiana. Sarebbe fragile, dipendente dall'HTML e non offrirebbe un contratto API stabile.

### 4. Metadati opzionali e progressivamente arricchiti

`RequestRecord` aggiungerà campi opzionali `title`, `year`, `content_type` e `metadata_updated_at`. Prima della release verranno aggiunte le relative intestazioni al foglio. Le nuove richieste salveranno i dati disponibili; l'accodamento completerà una riga aperta legacy se possibile.

Quando `/richieste` prepara una pagina, arricchirà con concorrenza limitata soltanto i massimi cinque record visibili che sono privi di metadati o li hanno scaduti, quindi persisterà gli esiti riusciti. Questo evita un backfill bloccante e distribuisce il costo sulle consultazioni effettive.

I dati TMDB avranno una durata inferiore o uguale al limite di conservazione previsto dai termini, configurata nel codice in modo conservativo. Dopo la scadenza non saranno mostrati finché un refresh non riesce; il fallback resta il link IMDb. Non verranno memorizzate immagini TMDB.

Alternativa scartata: arricchire tutto lo Sheet a ogni `/richieste`. Aumenterebbe latenza, chiamate e rischio di timeout senza beneficio per elementi non visibili.

### 5. Vista `/richieste` stateless con cinque elementi

I filtri canonici saranno:

- `active`: stato vuoto o `attesa`;
- `completed`: `completata`;
- `all`: ogni stato, con aperte prima delle chiuse.

Ogni filtro ordinerà per timestamp decrescente all'interno del proprio gruppo. La callback codificherà filtro e indice pagina, ad esempio `requests:active:0`, restando sotto il limite Telegram. Il server rileggerà i dati a ogni callback, applicherà il filtro e limiterà la pagina all'intervallo ancora valido. Non è richiesto uno store di sessione.

Il messaggio mostrerà al massimo cinque elementi, conteggi dei filtri, indicatore pagina, frecce disponibili, `Aggiorna` e `Nuova richiesta`. Le callback useranno `editMessageText`; la lista disabiliterà le preview per restare compatta. `Nuova richiesta` richiamerà lo stesso menu usato da `/start`.

Alternativa scartata: un messaggio per richiesta con preview. Riempirebbe la chat e renderebbe filtri e paginazione più rumorosi.

### 6. Controllo username dopo la classificazione dell'azione

Il callback handler classificherà prima callback amministrative, navigazione dello storico, retry e conferma di richiesta. Il controllo `query.from.username` verrà applicato soltanto alla conferma che può creare o accodare. `/richieste`, retry e callback admin restano accessibili senza username; `madeby` continua a essere valorizzato perché ogni creazione ammessa possiede lo username.

Alternativa scartata: mantenere il guard globale. Contraddice la decisione di prodotto e blocca azioni che non identificano un richiedente nel canale admin.

### 7. Attribuzione TMDB nei crediti

Il bot offrirà un'azione o comando `Crediti` accessibile dall'aiuto. La risposta userà un logo TMDB approvato, con link a TMDB e l'avviso prescritto che dichiara l'uso dell'API senza endorsement o certificazione. L'asset approvato verrà mantenuto secondo le istruzioni TMDB e resterà meno prominente dell'identità primaria del bot.

## Risks / Trade-offs

- **TMDB non contiene o non traduce un IMDb ID** → mostrare titolo originale quando presente, altrimenti il solo link IMDb; nessuna richiesta viene bloccata.
- **Lookup aggiuntivi rallentano una pagina legacy** → limitare il lavoro ai cinque record visibili, usare timeout e concorrenza controllata, poi persistere il risultato.
- **I termini TMDB o il periodo di caching cambiano** → isolare TTL e attribuzione, documentare la fonte e verificarli prima del rilascio.
- **Le colonne Sheet non sono presenti al deploy** → aggiungerle e verificarle come passaggio esplicito prima di distribuire il codice che scrive i nuovi campi.
- **Una callback punta a una pagina non più esistente** → ricalcolare e limitare all'ultima pagina valida.
- **Telegram non produce la preview IMDb** → mantenere sempre visibile il link assoluto cliccabile.
- **Titoli molto lunghi fanno crescere il messaggio** → formatter difensivo, massimo cinque elementi e rispetto del limite di 4096 caratteri.

## Migration Plan

1. Implementare formatter IMDb, contratto metadata e adapter TMDB con fake HTTP nei test.
2. Aggiungere i campi opzionali al dominio e le intestazioni `title`, `year`, `content_type`, `metadata_updated_at` al foglio di sviluppo.
3. Implementare conferma, persistenza e nuova vista `/richieste`, verificando le righe legacy senza eseguire un backfill completo.
4. Aggiungere logo approvato, crediti e attribuzione TMDB.
5. Configurare `TMDB_DEV_API_TOKEN` per una verifica controllata e `TMDB_API_TOKEN` nel GitHub environment `production` senza stamparli.
6. Eseguire `npm run check` e test manuali Telegram per preview, filtri, pagine, refresh, record legacy e username.
7. Rilasciare attraverso feature PR verso `develop`, poi release PR `develop` → `main` secondo il workflow del repository.
8. Verificare la Lambda, la nuova variabile, il comando `/richieste`, i crediti e il fallback con TMDB non disponibile.

Rollback: rilasciare un revert attraverso lo stesso flusso. Le nuove colonne Sheet sono additive e possono restare; rimuovere o revocare il token TMDB dopo il rollback. Nessuna chiave di richiesta esistente viene migrata.

## Open Questions

Nessuna decisione funzionale bloccante. Prima del rilascio occorre ricontrollare i termini TMDB correnti, il periodo massimo di conservazione e l'asset di attribuzione approvato.
