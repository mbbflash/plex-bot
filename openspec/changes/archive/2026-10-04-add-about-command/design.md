## Context

Lambda contiene solo il codice importato; git e package.json non sono disponibili a runtime. Il routing prioritario dei comandi è già integrato. I rilasci continuano esclusivamente tramite develop → main; questa change viene integrata solamente in develop.

## Goals / Non-Goals

**Goals:** `/about` in testo semplice, metadati verificabili, build automatico e guardrail sui bump.
**Non-Goals:** deploy in questa lavorazione, letture git a runtime, commit-back o tagging.

## Decisions

- `app-version.ts` espone una sola vista dei metadati. Mantiene versione iniziale 2.1 e data fallback 2026-10-04, importa un piccolo `app-build.ts` con fallback build 0. I consumatori leggono solo appVersion.
- Lo script di build genera app-build.ts nel checkout effimero prima del packaging: build = git rev-list --count HEAD, data = giorno corrente Europe/Rome. Non cambia la versione applicativa né crea commit. Questa scelta è il fallback di generazione già previsto nel design, evita dipendenza dalla superficie define di Serverless e resta verificabile senza autenticazione.
- Il checkout deploy usa fetch-depth 0. Il modulo generato viene incluso automaticamente nel bundle tramite import statico.
- Il comando usa date-fns e non specifica parse_mode. Gestisce suffissi Telegram e precede i prompt come gli altri comandi.
- La regola feat → minor + data viene documentata in AGENTS.md. La CI esamina titolo PR e tutti i subject dei commit base..head, inclusi feat(scope) e breaking feature. Confronta numericamente la versione base/head, verifica data ISO corrente/valida e incremento minor (oppure major per breaking change). Il primo inserimento 2.1 è consentito. Un file solamente toccato non basta. fix/chore/test non richiedono bump.

## Risks / Trade-offs

- Conteggio git richiede storia completa → checkout full history e generatore che rifiuta shallow.
- Giorno locale differente → calcolo esplicito Europe/Rome.
- Checkout di build modificato → solo modulo app-build rigenerato, mai commit-back; sviluppo mantiene fallback.
- Titoli non conventional possono nascondere feature → regola obbligatoria in AGENTS.md; controllo anche commit.

## Migration Plan

Implementare, verificare npm run check, sincronizzare e archiviare la change, PR a develop. Un futuro rilascio verifica /about e menu sul bot live; rollback tramite normale revert in develop.

## Open Questions

Nessuna: si adotta la generazione del modulo prevista come alternativa nel piano iniziale.
