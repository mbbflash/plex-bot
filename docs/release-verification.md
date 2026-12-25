# Controlli live residui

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
