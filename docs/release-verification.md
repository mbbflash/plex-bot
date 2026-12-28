# Controlli live residui

## Scenari non esercitati live

Questi controlli operativi restano esplicitamente non verificati in produzione; vanno ripetuti
sul bot ospitato da Cloudflare.
Le implementazioni sono già rilasciate e coperte dalla validazione automatica;
la checklist non riapre feature o design da implementare. Non segnare un controllo
come riuscito senza evidenza specifica.

- [ ] Ricerca, conferma di un film e di una serie, accodamento e `/richieste`; anteprima italiana di IMDb.
- [ ] Un pulsante rimasto da prima del passaggio risponde che non vale più e riporta all'inizio.
- [ ] Disponibilità Plex per film e serie, paginazione, assenza e fallback `unknown` ed eventi `Plex availability` / `Plex inventory refresh`.
- [ ] `/recap` nel canale admin di prova: anteprima con copertina, «Pubblica», «Non ora» e un secondo `/recap` senza titoli ripetuti.
- [ ] `/statistiche` nel canale admin di prova: riepilogo, titoli, persone, «Da sistemare» e file degli elenchi, confrontando qualche visione con la cronologia di Plex.
- [ ] Un film chiesto e poi aggiunto a Plex: entro mezz'ora il messaggio nel canale admin di prova, poi «Solo», «Non ancora» e «Chiudi tutti e avvisa», con l'avviso a chi lo aveva chiesto.
- [ ] `/aperte` nel canale admin di prova: i titoli aprono la scheda giusta e «Aggiorna» toglie una richiesta appena chiusa; «Cerca episodi nuovi» arriva al risultato, confrontato con qualche serie su Plex, «Serie finite incomplete» apre l'altro elenco e «Rifai il controllo» riparte; «Seguiti e spin-off» arriva alle saghe, una si apre, «Non mi interessa» nasconde un titolo e lo fa tornare.
- [ ] `/cerca` nel canale admin di prova: con un cognome comune si sceglie la persona, con un nome intero arrivano i film, confrontati con qualche titolo su Plex; pagine e «Solo quelli che mancano».
- [ ] `/uscite` e `/tendenze` nel canale admin di prova: date e piattaforme confrontate con qualche pagina ufficiale, nessun titolo già su Plex tra quelli che mancano, «Non mi interessa», e il messaggio unico dopo aver spento TMDB da `/credits`.
- [ ] Risposta `/credits` scritta da un amministratore, anche con suffisso bot, con immagine, versione, conteggio completo dei commit e data Europe/Rome leggibili: sono verificati pacchetto e menu, non la risposta in chat.
- [ ] Conferme/join concorrenti, azioni terminali, callback storiche e riconsegne del webhook con conteggi utenti persistiti, secondo `single-writer.md`.
- [ ] Riparazione di tutte le schede legacy, retry dopo un riavvio e feedback pending, secondo `request-log-recovery.md`.
- [ ] Avvisi nel canale sotto guasti indotti; errori di invio, associazione e attivazione con un solo pannello admin canonico.
- [ ] `/resend` conserva bisogni accettati e conteggi; completamento admin applicato all'intera istanza.
