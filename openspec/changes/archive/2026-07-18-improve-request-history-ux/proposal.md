## Why

La conferma di una richiesta sfrutta già efficacemente l'anteprima del link IMDb, mentre `/richieste` diventa poco leggibile quando lo storico cresce perché mostra soltanto stato, URL ed età in un unico messaggio. Vogliamo mantenere semplice la conferma e rendere la consultazione dello storico più riconoscibile, navigabile e coerente con un pubblico italiano.

## What Changes

- Mostrare all'utente link IMDb assoluti nella variante italiana `https://www.imdb.com/it/title/<id>/`, mantenendo l'anteprima Telegram nella conferma e senza duplicare titolo, anno o copertina nel testo.
- Arricchire le nuove richieste con titolo italiano, anno e tipo ottenuti da TMDB tramite IMDb ID e `language=it-IT`, con fallback sicuri quando i metadati non sono disponibili.
- Attribuire TMDB nell'esperienza del bot con il logo approvato e l'avviso richiesto dai termini del servizio, accessibili da una sezione crediti.
- Ridisegnare `/richieste` con titolo italiano, anno, stato, età relativa e link IMDb italiano, mantenendo disabilitate le anteprime nella lista.
- Aggiungere filtri inline per richieste attive, completate e tutte, paginazione di cinque elementi, aggiornamento dello stesso messaggio e azioni per aggiornare o creare una richiesta.
- Mantenere compatibili le righe storiche prive dei nuovi metadati, mostrandone stato, link ed età senza richiedere una migrazione bloccante.
- Confermare lo username Telegram come requisito obbligatorio soltanto per creare una richiesta o accodarsi a una richiesta esistente; le azioni amministrative nel canale di log non devono dipendere dallo username dell'admin.
- Lasciare fuori da questa change il redesign generale dell'affidabilità di creazione/notifiche, il flusso conversazionale e le richieste per stagioni mancanti.

## Capabilities

### New Capabilities

- `localized-content-metadata`: risoluzione di titolo italiano, anno e tipo tramite IMDb ID, generazione uniforme dei link IMDb italiani e fallback quando TMDB non fornisce metadati.

### Modified Capabilities

- `my-requests`: l'elenco personale diventa localizzato, filtrabile e paginato, modifica lo stesso messaggio e gestisce sia record arricchiti sia righe storiche.
- `request-lifecycle`: la conferma usa il link IMDb italiano con anteprima, persiste i metadati disponibili e applica il requisito dello username soltanto alle azioni dei richiedenti.

## Impact

- Nuovo adapter HTTP read-only per TMDB e nuova configurazione sicura `TMDB_API_TOKEN` negli ambienti di sviluppo e produzione.
- Estensione retrocompatibile di `RequestRecord` e delle colonne del Google Sheet con titolo, anno e tipo opzionali.
- Aggiornamenti agli handler Telegram, ai formatter, alle tastiere inline e alle callback di `/richieste`.
- Aggiornamenti a template, configurazione Serverless, `.env.example`, README e secret del GitHub environment di produzione.
- Nuovi test unitari e di handler per localizzazione, fallback, username, filtri, paginazione, record storici e link IMDb italiani.
