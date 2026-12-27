# guided-requests Specification

## Purpose

Definire il percorso con cui una persona cerca un film o una serie e lo chiede, in chat privata e con una sola domanda per schermata.

## Requirements

### Requirement: Schermata iniziale

In chat privata `/start`, un saluto o una parola come "menu" e "ricomincia" SHALL aprire la schermata iniziale, con la scelta tra film e serie e con "Richieste e aiuto". La scelta SHALL decidere soltanto quale tipo proporre per primo; un titolo dell'altro tipo SHALL restare raggiungibile.

#### Scenario: Scelta sbagliata del tipo

- **WHEN** una persona sceglie Film e scrive il titolo di una serie
- **THEN** il bot propone la serie se nessun film corrisponde meglio

#### Scenario: Titolo scritto subito

- **WHEN** una persona scrive un titolo senza aver scelto nulla
- **THEN** il bot lo cerca come se la domanda fosse già stata fatta

### Requirement: Un titolo alla volta

Il bot SHALL accettare un titolo, un ID o un link IMDb e SHALL proporre un solo titolo per volta, con tipo, anno e collegamento alla pagina IMDb italiana, chiedendo se è quello. Il rifiuto SHALL sostituire la proposta con il risultato successivo nello stesso messaggio. La proposta SHALL dire che il sì vale anche come richiesta.

#### Scenario: Titolo rifiutato

- **WHEN** la persona preme "No, un altro" e ci sono altri risultati
- **THEN** lo stesso messaggio mostra il titolo successivo

#### Scenario: Risultati finiti

- **WHEN** la persona rifiuta l'ultimo risultato
- **THEN** il bot chiede di scrivere il titolo in modo più preciso

#### Scenario: Titolo non trovato due volte

- **WHEN** anche il secondo titolo scritto non produce risultati
- **THEN** il bot indirizza a una persona invece di chiedere ancora

#### Scenario: Ricerca non disponibile

- **WHEN** i cataloghi non rispondono
- **THEN** il bot lo dice e offre "Riprova" con lo stesso titolo, senza affermare che non esiste

### Requirement: Il sì di un film

Dopo il sì il bot SHALL controllare Plex e le richieste aperte della persona, poi SHALL dare un solo esito. Se il film è su Plex SHALL dirlo senza creare una richiesta; se la persona lo ha già chiesto SHALL dire a che punto è; altrimenti SHALL registrare la richiesta. Se Plex non è verificabile SHALL registrarla comunque e SHALL dirlo sia alla persona sia a chi gestisce. Lo username Telegram SHALL NOT essere necessario.

#### Scenario: Film già presente

- **WHEN** il film è in una libreria autorizzata
- **THEN** il bot dice che c'è già, da quando se la data è nota, e non crea righe

#### Scenario: Film già chiesto dalla stessa persona

- **WHEN** la persona ha una richiesta aperta per quel film
- **THEN** il bot risponde che è in arrivo oppure, se è in pausa, che per ora non si trova

#### Scenario: Plex non risponde

- **WHEN** il controllo restituisce `unknown` e non c'è una richiesta aperta
- **THEN** la richiesta viene salvata e la scheda amministrativa riporta che Plex è da controllare

#### Scenario: Persona senza username

- **WHEN** chi chiede non ha uno username
- **THEN** la scheda amministrativa lo indica con nome e ID, senza una menzione Telegram inventata

### Requirement: Una sola schermata attiva

In ogni chat soltanto l'ultima schermata SHALL avere i pulsanti. Il messaggio toccato SHALL conservare il testo e la risposta data. Un secondo tocco sullo stesso pulsante SHALL NOT avere effetti. I pulsanti di versioni precedenti che non sono più riconosciuti SHALL aprire la schermata iniziale spiegando che sono scaduti.

#### Scenario: Doppio tocco

- **WHEN** la persona preme due volte velocemente "Sì, è questo"
- **THEN** viene creata una sola richiesta e arriva una sola risposta

#### Scenario: Pulsante di una versione precedente

- **WHEN** viene premuto un pulsante che questa versione non conosce
- **THEN** il bot non modifica richieste e mostra la schermata iniziale

### Requirement: Risposte scritte a mano

Con una domanda aperta il bot SHALL trattare un sì o un no scritto come il pulsante corrispondente. Un ringraziamento SHALL NOT essere cercato come titolo e, se una domanda è aperta, SHALL ricordare che manca la risposta. Un testo che cita la richiesta di un titolo SHALL essere sempre un titolo. Foto, audio, video e adesivi SHALL ricevere la spiegazione che il bot legge solo il testo.

#### Scenario: Sì scritto

- **WHEN** è aperta la domanda "È questo?" e la persona scrive "ok"
- **THEN** il bot si comporta come se avesse premuto il sì

#### Scenario: Grazie prima di confermare

- **WHEN** la persona scrive "grazie" mentre una domanda è aperta
- **THEN** il bot ricorda che manca la risposta e non crea richieste

#### Scenario: Film che si chiama come una risposta

- **WHEN** la persona scrive "sì" citando la domanda che chiede il titolo
- **THEN** il bot cerca quel testo come titolo

### Requirement: Fine riconoscibile

Ogni percorso SHALL finire con un messaggio che dice che cosa è successo e con il pulsante "Torna all'inizio". Quando la persona non deve fare altro, il messaggio SHALL dirlo. Un limite personale raggiunto SHALL essere spiegato con le stesse vie d'uscita, senza un errore generico.

#### Scenario: Richiesta inviata

- **WHEN** la richiesta di un film viene registrata
- **THEN** il bot conferma, promette un avviso all'arrivo, dice che non serve fare altro e offre soltanto il ritorno all'inizio

### Requirement: Richieste e aiuto

"Richieste e aiuto" e `/aiuto` SHALL raccogliere in una schermata le proprie richieste e ciò che non funziona, distinguendo tra Plex che non si apre e un problema con un titolo. Per Plex che non si apre il bot SHALL controllare il server e, se configurato, offrire un contatto.

#### Scenario: Plex non si apre

- **WHEN** la persona sceglie "Plex non si apre"
- **THEN** il bot controlla il server in quel momento, dice l'esito e indica che cosa fare
