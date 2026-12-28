## Context

TMDB raccoglie le saghe dei film ma non lega una serie ai suoi spin-off. Wikidata ha franchise, serie di film, precedente, successivo e derivati, con i codici IMDb. Su una libreria di circa tremila titoli le ricerche sono una quindicina.

## Goals / Non-Goals

**Goals:** film e serie insieme; un elenco leggibile dal telefono; poche ricerche.

**Non-Goals:** sapere se esiste l'audio italiano o l'uscita in digitale, l'ordine di visione, elenchi curati a mano.

## Decisions

- Solo Wikidata. I suoi titoli in italiano e le sue date bastano; TMDB aggiungerebbe una lettura per titolo.
- Una sola esecuzione, senza passi intermedi da salvare: le chiamate sono lontane dal limite di 50. Tre minuti al massimo, perché gli altri lavori della sveglia aspettano.
- Dieci pagine nei progetti Wikimedia come soglia: tolgono fuori scena e programmi di commento e tengono gli spin-off recenti.
- Una saga i cui titoli mancanti stanno tutti in un'altra non si ripete.
- Prima le saghe con l'uscita più recente.
- Ciò che arriva da Wikidata, che chiunque può modificare, passa solo se ha la forma attesa; i testi stanno su una riga e senza formattazione.

## Risks / Trade-offs

- Wikidata limita il tempo di calcolo di ogni indirizzo, e quelli di Cloudflare sono condivisi. Il controllo riprova dopo un minuto, tre volte, poi lo dice.
- Un legame assente su Wikidata non si vede. Il messaggio nomina la fonte.
