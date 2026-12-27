# Controlli live residui

## Scenari non esercitati live

Questi controlli operativi restano esplicitamente non verificati in produzione; vanno ripetuti
sul bot ospitato da Cloudflare.
Le implementazioni sono già rilasciate e coperte dalla validazione automatica;
la checklist non riapre feature o design da implementare. Non segnare un controllo
come riuscito senza evidenza specifica.

- [ ] Ricerca, conferma film/serie, accodamento e `/richieste` con metadati IMDb disponibili e non disponibili; preview italiana, filtri, paginazione e aggiornamento dello stesso messaggio.
- [ ] Disponibilità Plex per film e serie, paginazione, assenza e fallback `unknown`; prima scheda serie dopo un riavvio ed eventi `Plex availability` / `Plex inventory refresh`.
- [ ] `/recap` nel canale admin di prova: anteprima con copertina, «Pubblica», «Non ora» e un secondo `/recap` senza titoli ripetuti.
- [ ] `/statistiche` nel canale admin di prova: riepilogo, titoli, persone, «Da sistemare» e file degli elenchi, confrontando qualche visione con la cronologia di Plex.
- [ ] Un film chiesto e poi aggiunto a Plex: entro mezz'ora il messaggio nel canale admin di prova, poi «Solo», «Non ancora» e «Chiudi tutti e avvisa», con l'avviso a chi lo aveva chiesto.
- [ ] `/aperte` nel canale admin di prova: i titoli aprono la scheda giusta e «Aggiorna» toglie una richiesta appena chiusa.
- [ ] `/uscite` e `/tendenze` nel canale admin di prova: date e piattaforme confrontate con qualche pagina ufficiale, nessun titolo già su Plex tra quelli che mancano, «Non mi interessa», e il messaggio unico dopo aver spento TMDB da `/credits`.
- [ ] Risposta `/credits` scritta da un amministratore, anche con suffisso bot, con immagine, versione, conteggio completo dei commit e data Europe/Rome leggibili: sono verificati pacchetto e menu, non la risposta in chat.
- [ ] Conferme/join concorrenti, azioni terminali, callback storiche e riconsegne del webhook con conteggi utenti persistiti, secondo `single-writer.md`.
- [ ] Riparazione di tutte le schede legacy, retry dopo un riavvio e feedback pending, secondo `request-log-recovery.md`.
- [ ] Avvisi nel canale sotto guasti indotti; errori di invio, associazione e attivazione con un solo pannello admin canonico.
- [ ] Scelte stagionali invariate, variazioni semantiche, scadenza/cold start, ampliamento esplicito e token consumati dopo chiusura, secondo `season-request-intent.md`.
- [ ] `/resend` conserva bisogni accettati e conteggi; completamento admin applicato all'intera istanza.
