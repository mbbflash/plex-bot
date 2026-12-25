# Intenzioni delle richieste stagionali

Le esigenze accettate stanno nella colonna `season_intents` della richiesta; le scelte mostrate
dai pulsanti nella tabella `season_contexts`, con `token`, `chat_id`, `expires_at` e `payload`.

I pulsanti `sr:<UUID>` vengono pubblicati dopo il salvataggio dei contesti in batch.
Il payload contiene IMDb, stagione, chat, intenzione immutabile, osservazione e
scadenza applicativa di 24 ore. Il bot controlla chat e scadenza ad ogni clic; il
contesto funziona anche dopo un riavvio. Un contesto assente o scaduto richiede
una nuova selezione. Il vecchio `series-season:` apre una nuova scheda da confermare.

L'intenzione distingue stagione assente, tutti i buchi numerati (anche oltre i dieci
mostrati), nuovi episodi oltre una soglia e richiesta non verificata. Al clic il bot
rilegge gli episodi Plex. Un cambiamento semantico richiede una nuova conferma;
se tutti i buchi selezionati sono colmati non viene creata una richiesta. Un esito
non verificabile conserva l'intenzione originaria con avviso.

`season_intents` conserva le esigenze accettate e gli utenti di ciascuna esigenza.
Accodamenti equivalenti o già coperti non sovrascrivono le osservazioni originarie.
Una nuova esigenza richiede consenso esplicito riferito al `request_id` aperto.
Il writer unico rilegge la riga e salva insieme utenti, esigenze, cronologia azioni,
copertura aggiornata e consegna pending. Valgono le regole
descritte in `single-writer.md`.

La cronologia permanente `action_ids` contiene `season:<token>` e impedisce di
riaprire con lo stesso pulsante un'istanza chiusa. I contesti di consenso puntano
all'istanza precisa e diventano inapplicabili quando viene chiusa. Nessuna riapertura
automatica e nessuna ricostruzione dell'intenzione storica dal Plex attuale.

Retry e `/resend` usano le esigenze persistite, distinguendole dalla copertura più
recente. Le richieste precedenti prive di intenzione restano generiche; un ampliamento
conserva anche questa esigenza e i suoi utenti. L'azione admin di completamento o
rifiuto riguarda tutte le esigenze della stessa istanza; non ci sono completamenti
parziali automatici.

## Pulizia e rollback

Il bot elimina da solo le scelte scadute, senza toccare le richieste e `action_ids`; la
correttezza della scadenza non dipende dalla puntualità della pulizia. Un errore di
persistenza prima del pulsante non espone una scelta priva di contesto.

Un rollback compatibile deve conservare i dati e gestire `sr:` chiedendo una nuova selezione;
un bot che ignora `sr:` renderebbe inerti i pulsanti già pubblicati.
