# Intenzioni delle richieste stagionali

Google Sheets resta l'archivio operativo. Questa change richiede, prima di una futura
release, la colonna opzionale `season_intents` sul foglio richieste e una scheda
`season_contexts` con intestazioni `token`, `chat_id`, `expires_at`, `payload`.
Preparare prima anche le colonne documentate in request-id-sheet-migration.md,
sheets-writer.md e request-log-recovery.md. Lo sviluppo non modifica i dati operativi.

I pulsanti `sr:<UUID>` vengono pubblicati dopo il salvataggio dei contesti in batch.
Il payload contiene IMDb, stagione, chat, intenzione immutabile, osservazione e
scadenza applicativa di 24 ore. Il bot controlla chat e scadenza ad ogni clic; il
contesto funziona anche dopo un cold start. Un contesto assente o scaduto richiede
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
copertura aggiornata e consegna pending. Non esiste una transazione distribuita:
valgono i vincoli del writer documentati in sheets-writer.md.

La cronologia permanente `action_ids` contiene `season:<token>` e impedisce di
riaprire con lo stesso pulsante un'istanza chiusa. I contesti di consenso puntano
all'istanza precisa e diventano inapplicabili quando viene chiusa. Nessuna riapertura
automatica e nessuna ricostruzione dell'intenzione storica dal Plex attuale.

Retry e `/resend` usano le esigenze persistite, distinguendole dalla copertura più
recente. Le richieste precedenti prive di intenzione restano generiche; un ampliamento
conserva anche questa esigenza e i suoi utenti. L'azione admin di completamento o
rifiuto riguarda tutte le esigenze della stessa istanza; non ci sono completamenti
parziali automatici.

## Manutenzione dei contesti

Sheets non offre TTL. In una finestra di manutenzione senza writer concorrenti:

1. Esportare una copia della sola scheda `season_contexts`.
2. Filtrare `expires_at` con valore ISO strettamente precedente all'istante UTC corrente.
3. Eliminare soltanto le righe scadute, mantenendo intestazioni e contesti validi.
4. Conservare integralmente il foglio richieste e `action_ids`: la pulizia dei contesti
   non deve eliminare la memoria delle istanze già create o chiuse.

La pulizia è operativa e manuale; la correttezza della scadenza non dipende dalla sua
puntualità. Monitorare dimensione e latenza della scheda: le letture attuali scansionano
i contesti e il timeout Lambda resta un limite, non una garanzia di consegna immediata.
Un errore di persistenza prima del pulsante non espone una scelta priva di contesto.
Una risposta persa può lasciare contesti orfani, eliminabili dopo scadenza.

## Rilascio e rollback

Questa implementazione è integrata soltanto in develop. Preparazione delle schede,
release e smoke test Telegram richiedono la successiva procedura di produzione.
Verificare almeno selezione stabile, cambio copertura, consenso, replay dopo chiusura
e resend con più esigenze. Un rollback compatibile deve conservare i dati e gestire
`sr:` chiedendo una nuova selezione; ripristinare un vecchio bot che ignora `sr:`
renderebbe inerti i pulsanti già pubblicati. Applicare il rollback via develop e
successiva release, senza reset di main o cancellazione delle colonne.
