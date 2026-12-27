import { assert } from './checks';
import { reportFailure } from './deploy-telegram';

// Account GitHub che possono avviare o rilanciare la produzione; l'accesso in scrittura non basta.
const PUBLISHERS = ['mbbflash', 'duckyb'];

/**
 * Su GitHub si pubblica solo la punta di main; in produzione solo se la chiede uno dei PUBLISHERS
 * e se quel commit è già stato pubblicato con successo sul bot di prova.
 */
export const assertPublishable = async (values = process.env): Promise<void> => {
  const { GITHUB_REPOSITORY, GITHUB_SHA } = values;
  const read = async (path: string) => {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${values.GH_TOKEN}`,
      },
      signal: AbortSignal.timeout(15_000),
    });
    assert(response.ok, 'GitHub does not answer; run it again');
    return (await response.json()) as { sha?: string; total_count?: number };
  };
  const { sha } = await read('commits/main');
  assert(GITHUB_SHA && sha === GITHUB_SHA, 'This commit is not the latest of main');
  if (values.GITHUB_EVENT_NAME === 'push') {
    return;
  }
  assert(
    [values.GITHUB_ACTOR, values.GITHUB_TRIGGERING_ACTOR].every((name) =>
      PUBLISHERS.includes(name ?? '')
    ),
    'This account cannot publish production'
  );
  assert(
    values.REQUESTED_COMMIT === GITHUB_SHA,
    'main has moved on since the go-ahead; ask for a new one'
  );
  const runs = await read(
    `actions/workflows/publish.yml/runs?event=push&branch=main&status=success&head_sha=${GITHUB_SHA}`
  );
  assert(runs.total_count, 'This commit was not published on staging yet');
};

if (require.main === module) {
  assertPublishable().catch(reportFailure);
}
