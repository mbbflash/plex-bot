## ADDED Requirements

### Requirement: Instradamento delle callback

Il sistema SHALL rispondere a ogni callback Telegram prima di elaborarla. Poi SHALL instradarla con questa precedenza:

1. una callback proveniente dal canale di log è solo un'azione amministrativa sullo stato della richiesta;
2. le azioni della cronologia (`requests:*`);
3. l'apertura del menu di una nuova richiesta;
4. la scelta del tipo di contenuto;
5. la richiesta di cercare di nuovo il titolo;
6. la navigazione tra le schede della serie;
7. l'invio della richiesta.

Una callback non riconosciuta da nessuno di questi flussi SHALL essere ignorata.

#### Scenario: Callback utente premuta nel canale di log

- **WHEN** nel canale di log arriva una callback che non corrisponde a un cambio di stato
- **THEN** il sistema non avvia né la navigazione né l'invio di una richiesta

#### Scenario: Callback sconosciuta in chat privata

- **WHEN** un utente invia una callback che nessun flusso riconosce
- **THEN** il sistema risponde alla callback e non invia altri messaggi
