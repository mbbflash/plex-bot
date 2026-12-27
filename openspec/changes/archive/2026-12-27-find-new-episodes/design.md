## Context

Plex elenca le serie in poche pagine, ma nell'elenco delle stagioni non dice quanti episodi hanno; per saperlo si leggono gli episodi di una serie. TMDB dà stato, stagioni e ultimo episodio uscito con una sola lettura per serie. Un'esecuzione su Workers Free ha 50 chiamate esterne e pochi millisecondi di calcolo.

## Goals / Non-Goals

**Goals:** controllare centinaia di serie senza rallentare il resto; non segnalare mancanze false; restare leggibile dal telefono.

**Non-Goals:** trovare buchi nelle stagioni vecchie, sapere se esiste l'audio italiano, controllare da solo a intervalli.

## Decisions

- Il pulsante sta in `/aperte`, che risponde subito ed è già il punto da cui si gestisce il bot.
- TMDB viene prima: per una serie finita da più di un anno non si chiede niente a Plex. Per le altre si leggono tutti gli episodi, che danno conteggio e ultimo numero esatti anche con più copie e senza gli speciali.
- L'ultima stagione su Plex è il punto di riferimento. Se TMDB non la conosce o ne prevede meno episodi, la numerazione è diversa; allora contano i totali e, se su Plex ce ne sono meno, la serie va guardata a mano.
- Dieci serie per esecuzione. Ne servono al massimo tre chiamate l'una nei casi normali, sotto il limite di 50.
- Titolo da Plex e collegamento a IMDb, così di TMDB restano solo date e numeri. Il risultato si conserva per le pagine e si cancella dopo 150 giorni; TMDB ne permette al massimo sei mesi.
- Un solo controllo alla volta, con lo stato salvato a ogni passo.

## Risks / Trade-offs

- Le date sono del paese d'origine. Il messaggio dice che in italiano un episodio può arrivare dopo.
- Se TMDB è in ritardo, un episodio appena uscito compare al controllo successivo.
