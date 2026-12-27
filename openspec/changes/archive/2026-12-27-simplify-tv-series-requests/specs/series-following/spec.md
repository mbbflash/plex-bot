## ADDED Requirements

### Requirement: Adesione esplicita alle uscite di una stagione

Il bot SHALL offrire Segui uscite come azione separata da richieste finite, con riepilogo che identifica stagione e notifiche di disponibilità Plex. L'adesione SHALL essere persistente, unica per utente/serie/stagione e revocabile da /richieste. SHALL NOT creare richieste di acquisizione né estendersi implicitamente alle stagioni successive. L'attivazione SHALL conservare come baseline gli episodi già presenti, senza inviare notifiche retroattive.

#### Scenario: Aggiornamento senza adesione

- **WHEN** l'utente conferma una richiesta E07–E08
- **THEN** nessun follow viene creato

#### Scenario: Attivazione e revoca

- **WHEN** l'utente conferma Segui S03 e successivamente disattiva il seguito
- **THEN** i nuovi episodi di S03 possono generare notifiche solo durante l'adesione e le richieste finite restano invariate

### Requirement: Notifiche di nuove disponibilità persistenti e limitate

I controlli SHALL passare per il writer schedulato esistente con priorità al recupero inoltri, massimo una serie dovuta per tick e cursore round robin persistente. Il sistema SHALL conservare eventi logici e progresso, raggruppare episodi nuovi per utente/stagione e restare silenzioso sugli invariati e sui soli annunci catalogo. Errori Plex SHALL NOT diventare assenza. La notifica SHALL descrivere ciò che è verificato e dichiarare l'audio italiano non verificato quando pertinente. Retry SHALL essere limitati e gestire blocco chat; esiti Telegram ignoti SHALL NOT duplicare eventi logici, pur potendo produrre una copia di consegna.

#### Scenario: Nuovi episodi insieme

- **WHEN** S03 E07 ed E08 appaiono fra due controlli di un seguito attivo
- **THEN** l'utente riceve un solo evento raggruppato e il controllo successivo invariato resta silenzioso

#### Scenario: Riavvio durante notifica

- **WHEN** il processo riparte dopo aver persistito un evento pendente
- **THEN** riprende lo stesso evento con retry limitato senza rigenerare un'adesione o un nuovo evento logico

#### Scenario: Serie future

- **WHEN** viene aggiunta S04 mentre il seguito riguarda S03
- **THEN** il bot non estende l'adesione né notifica S04 come parte di S03
