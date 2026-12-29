## Context

La libreria salvata contiene solo i codici IMDb. IMDb non offre le filmografie senza pagina web e TMDB dà i propri numeri, da tradurre uno a uno. Wikidata dà persone, film e codici IMDb con due ricerche.

## Goals / Non-Goals

**Goals:** scrivere un nome e leggere la risposta dal telefono, anche con il solo cognome o un piccolo errore.

**Non-Goals:** serie, richieste dai film mancanti, ricerca per chi usa il bot in privato.

## Decisions

- Un comando, perché in un canale un nome si può solo scrivere.
- Tutto nell'esecuzione del messaggio, senza stato: i pulsanti portano il codice della persona e una filmografia resta in memoria per 15 minuti. Un nuovo tentativo dopo un errore, poi il messaggio lo dice.
- Regia, cast e voci originali; le voci servono per i film d'animazione. Fuori corti, speciali e miniserie TV e i documentari in cui la persona compare senza dirigerli.
- Fra i mancanti solo i film già usciti. Un film su Plex compare sempre.
- Prima chi ha davvero quel nome, poi chi è più noto. Un solo nome uguale apre subito i film.
- Del testo scritto passano solo lettere, cifre, spazi e apostrofi, perché entra nella ricerca. Ciò che torna da Wikidata passa solo se ha la forma attesa.

## Risks / Trade-offs

- Wikidata non ha tutti i cast completi. Il messaggio nomina la fonte e lo dice.
- Mentre Wikidata risponde gli altri messaggi aspettano, al peggio circa mezzo minuto.
- Wikidata limita gli indirizzi, e quelli di Cloudflare sono condivisi. Da provare sul bot di prova.
