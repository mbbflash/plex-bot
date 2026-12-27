## 1. Pannello amministrativo

- [x] 1.1 Introdurre conferma Aggiunto e selezione parziale a pulsanti, con guardie su proprietario, scadenza, messaggio e ambito; conservare callback precedenti e verifica storica.
- [x] 1.2 Aggiornare log e controllo Plex con dati freschi, testi italiani e distinzione generico/episodico.
- [x] 1.3 Correggere feedback errori senza nuovi messaggi e tollerare acknowledgement scaduti e modifiche identiche.

## 2. Verifica e integrazione

- [x] 2.1 Verificare canali, generiche italiane, progresso parziale, replay, ambito cambiato, contesto estraneo/scaduto, Plex offline e regressioni film.
- [x] 2.2 Aggiornare versione minor e manuale; eseguire npm run check e validazione OpenSpec senza metadata o autenticazione Serverless.
- [x] 2.3 Aprire feature PR verso develop, attendere Quality checks e integrare; riportare che la produzione richiede release separata.

Verifica integrazione: PR #107 integrata in develop il 2026-10-16 (Europe/Rome), commit `11fbea7b9fea0f493134b8e95093f4bc80c53889`, dopo Quality checks superati. Validazione locale: `npm run check`, 625 test in 66 suite; OpenSpec strict e policy versione superati. La produzione richiede una release separata develop → main e le verifiche operative previste da AGENTS.md.
