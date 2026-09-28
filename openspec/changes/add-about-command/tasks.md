## 1. Fonte dei metadati di versione

- [ ] 1.1 Creare `src/domain/app-version.ts` che espone `version` (`major.minor`), `buildNumber` e `releaseDate` (ISO), con fallback `2.1`, build number di fallback (es. `0`/`dev`) e `2026-07-20`
- [ ] 1.2 Rendere i valori sovrascrivibili al build: dichiarare i global `__APP_VERSION__`/`__BUILD_NUMBER__`/`__RELEASE_DATE__` (`declare global`) e leggerli con typeof-guard, così che `tsx`/jest funzionino anche senza iniezione
- [ ] 1.3 Aggiungere test unitari per `app-version` che coprano il comportamento di fallback

## 2. Comando /about

- [ ] 2.1 Aggiungere il copy `/about` in `src/bot/templates.ts`: funzione che compone "Matflix bot ver X.Y build N" + "rilasciato il gg/mm/aaaa", data formattata da ISO con `date-fns` (`dd/MM/yyyy`), testo semplice (nessun `parse_mode`)
- [ ] 2.2 Aggiungere il ramo `isCommand(text, 'about')` in `src/bot/handlers/message-handler.ts` che invia il messaggio usando i valori di `app-version`
- [ ] 2.3 Aggiungere la voce `{ command: 'about', description: '…' }` in `telegramCommands` (`src/bot/commands.ts`) con descrizione in italiano
- [ ] 2.4 Aggiungere test dell'handler `/about` (incluso il riconoscimento con suffisso `@nome_bot`) verificando l'assenza di `parse_mode` e il formato del testo

## 3. Iniezione al build (versione, build number, data di deploy)

- [ ] 3.1 Verificare come Serverless v4 espone le opzioni `define` di esbuild in `serverless.yml` (`build.esbuild`); se non praticabile, predisporre uno step/script di build che invoca esbuild con i `define` o genera i valori prima del `deploy`
- [ ] 3.2 Configurare l'iniezione di `__APP_VERSION__` (da `app-version`/env), `__BUILD_NUMBER__` (da `git rev-list --count HEAD`) e `__RELEASE_DATE__` (data del deploy, TZ `Europe/Rome`) al momento del deploy
- [ ] 3.3 In `.github/workflows/ci-cd.yml`, nel job `deploy`, impostare `fetch-depth: 0` nel checkout e calcolare build number e data, passandoli al build come variabili d'ambiente
- [ ] 3.4 Verificare (log o smoke test) che il bundle deployato riporti versione, build number e data reali, senza commit-back sul repo

## 4. Guardrail CI sul bump di versione

- [ ] 4.1 Aggiungere in `.github/workflows/ci-cd.yml` un job sui pull request che rileva la presenza di commit `feat:` nel PR
- [ ] 4.2 Far fallire il job se esiste un commit `feat:` ma il diff del PR non modifica `src/domain/app-version.ts`; farlo passare per PR senza `feat:` o con il bump presente
- [ ] 4.3 Assicurare che il checkout del job abbia la history necessaria per ispezionare i commit del PR (gestione shallow/squash)

## 5. Documentazione della regola di bump

- [ ] 5.1 Documentare in `CLAUDE.md` la regola: `feat:` → incrementa la minor in `app-version.ts` + aggiorna la data; `fix:` → solo build number; `chore:`/`test:` → nessun bump
- [ ] 5.2 Impostare il valore iniziale coerente: versione `2.1`, data `2026-07-20`

## 6. Verifica finale

- [ ] 6.1 Eseguire `npm run check` (size, typecheck, lint, format, test) e correggere eventuali violazioni
- [ ] 6.2 Verificare che dopo il deploy la registrazione comandi (`telegram:register-commands`, già in CI) esponga `/about` nel menu del bot
