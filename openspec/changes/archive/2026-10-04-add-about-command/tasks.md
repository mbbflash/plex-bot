## 1. Metadati e comando

- [x] 1.1 Implementare vista appVersion e fallback 2.1 / build 0 / 2026-10-04.
- [x] 1.2 Implementare template, routing prioritario e menu /about, anche con suffisso bot.
- [x] 1.3 Verificare testo semplice e fallback tramite test.

## 2. Build e disciplina versione

- [x] 2.1 Generare modulo build da git completo e giorno Europe/Rome, senza commit-back.
- [x] 2.2 Integrare generazione e checkout completo nella CI di deploy.
- [x] 2.3 Implementare guardrail PR: subject/titolo feat, confronto numerico versione e data valida; coprire casi positivi e negativi.
- [x] 2.4 Documentare regola in AGENTS.md e metadati in README.

## 3. Verifica e archiviazione

- [x] 3.1 Eseguire npm run check e validazione OpenSpec strict.
- [x] 3.2 Sincronizzare le specifiche e archiviare la change.

Checkpoint di integrazione: PR esclusivamente verso develop con Quality checks verdi, poi merge e allineamento locale. Il futuro rilascio deve verificare /about e menu su Lambda/Telegram; nessun deploy o smoke live viene dichiarato in questa change.
