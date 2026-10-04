> **Decisione attuale del progetto — 4 ottobre 2026:** mantenere Google Sheets come archivio operativo e non usare DynamoDB per ora è una scelta intenzionale. L’assenza di DynamoDB non costituisce di per sé un difetto. La soluzione transazionale descritta in questi artefatti resta una variante futura da valutare, non una migrazione approvata. Prima di applicare le attività o sincronizzare i delta, la proposta deve essere ripianificata per l’architettura Sheets attuale oppure deve esserci una nuova decisione esplicita di adottare DynamoDB.

## MODIFIED Requirements

### Requirement: Elenco delle proprie richieste con /richieste

Il bot SHALL rispondere a `/richieste` con le richieste in cui l'ID Telegram del mittente appartiene all’insieme `users` del repository autorevole. Ogni elemento SHALL mostrare stato, titolo italiano e anno quando disponibili, link IMDb italiano, l'eventuale stagione formattata come `Sxx` ed età relativa localizzata in italiano. Una cella `season` vuota SHALL mantenere il formato senza etichetta di stagione. Il messaggio SHALL disabilitare le anteprime dei link, mostrare al massimo cinque elementi per pagina e offrire filtri inline `Attive`, `Completate` e `Tutte`, paginazione, aggiornamento e creazione di una nuova richiesta. Le interazioni SHALL modificare lo stesso messaggio invece di aggiungere una nuova risposta alla chat.

#### Scenario: Utente con richieste aperte e chiuse

- **WHEN** un utente con una richiesta `S03` in attesa e una richiesta dell'intero contenuto completata invia `/richieste`
- **THEN** la vista `Attive` mostra la richiesta in attesa con `S03`; passando a `Tutte`, la richiesta completata compare senza stagione dopo le richieste aperte

#### Scenario: Utente con due stagioni dello stesso titolo

- **WHEN** l'utente partecipa a richieste per `S03` e `S04` dello stesso link IMDb
- **THEN** `/richieste` mostra due elementi distinguibili con i rispettivi codici stagione

#### Scenario: Vista attiva predefinita

- **WHEN** un utente con richieste nuove, in attesa e chiuse invia `/richieste`
- **THEN** il bot mostra la prima pagina del filtro `Attive` contenente soltanto richieste nuove e in attesa ordinate dalla più recente

#### Scenario: Filtro completate

- **WHEN** l'utente seleziona `Completate`
- **THEN** lo stesso messaggio mostra soltanto richieste con stato `completata`, ordinate dalla più recente, e aggiorna indicatore di pagina e conteggi

#### Scenario: Filtro tutte

- **WHEN** l'utente seleziona `Tutte`
- **THEN** lo stesso messaggio mostra richieste aperte prima di quelle chiuse e include anche le richieste declinate

#### Scenario: Navigazione tra pagine

- **WHEN** il filtro selezionato contiene più di cinque richieste e l'utente preme la freccia successiva
- **THEN** lo stesso messaggio mostra i successivi cinque elementi e un indicatore pagina coerente

#### Scenario: Aggiornamento dopo una variazione

- **WHEN** l'utente preme `Aggiorna` e il numero di pagine è diminuito
- **THEN** il bot ricarica i dati e riconduce la selezione all'ultima pagina ancora valida

#### Scenario: Utente aggiunto a una richiesta altrui

- **WHEN** un utente che si è accodato a una richiesta creata da un altro invia `/richieste`
- **THEN** la richiesta compare nel suo elenco perché il filtro usa l’insieme `users` e non `madeby`

#### Scenario: Record arricchito

- **WHEN** una richiesta contiene titolo italiano e anno validi
- **THEN** l'elemento mostra `Titolo (anno)` sopra il link IMDb italiano

#### Scenario: Record storico senza metadati

- **WHEN** una richiesta storica non contiene titolo o anno e l'arricchimento non è disponibile
- **THEN** l'elemento resta visibile con stato, link IMDb italiano ed età relativa senza placeholder ingannevoli

#### Scenario: Arricchimento progressivo dello storico

- **WHEN** la pagina contiene una richiesta senza metadati e il provider di metadati configurato restituisce titolo e anno
- **THEN** il bot mostra i dati localizzati e li persiste sulla riga per le consultazioni successive

#### Scenario: Filtro senza risultati

- **WHEN** il filtro selezionato non contiene richieste
- **THEN** lo stesso messaggio mostra uno stato vuoto dedicato e mantiene disponibili gli altri filtri e l'azione per creare una richiesta

#### Scenario: Utente senza richieste

- **WHEN** un utente il cui ID non compare in alcuna riga invia `/richieste`
- **THEN** il bot indica che non ci sono richieste e offre l'azione per avviarne una nuova
