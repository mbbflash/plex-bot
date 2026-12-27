import { assert } from './checks';
import { reportFailure } from './deploy-telegram';

// Account GitHub che possono avviare o rilanciare la produzione; l'accesso in scrittura non basta.
const PUBLISHERS = ['mbbflash', 'duckyb'];

type Commit = { sha: string; parents: { sha: string }[]; commit: { tree: { sha: string } } };

/**
 * Su GitHub si pubblica solo la punta di main, se ha superato i controlli. In produzione solo se la
 * chiede uno dei PUBLISHERS e se quel commit è già sul bot di prova e ha superato la prova automatica.
 */
export const assertPublishable = async (values = process.env): Promise<void> => {
  const { GITHUB_REPOSITORY, GITHUB_SHA } = values;
  const read = async <T>(path: string) => {
    const response = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${path}`, {
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${values.GH_TOKEN}`,
      },
      signal: AbortSignal.timeout(15_000),
    });
    assert(response.ok, 'GitHub does not answer; run it again');
    return (await response.json()) as T;
  };
  const succeeded = async (workflow: string, query: string) =>
    (
      await read<{ total_count?: number }>(
        `actions/workflows/${workflow}/runs?status=success&${query}`
      )
    ).total_count;
  const tip = await read<Commit>('commits/main');
  assert(GITHUB_SHA && tip.sha === GITHUB_SHA, 'This commit is not the latest of main');
  // L'unione di una pull request aggiornata ha gli stessi file del suo ultimo commit, già controllato.
  const merged = await read<Commit>(`commits/${tip.parents.at(-1)?.sha}`);
  assert(
    (merged.commit.tree.sha === tip.commit.tree.sha &&
      (await succeeded('ci-cd.yml', `head_sha=${merged.sha}`))) ||
      (await succeeded('ci-cd.yml', `head_sha=${GITHUB_SHA}`)),
    'The checks of this commit have not passed; run it again once they are green'
  );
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
  assert(
    await succeeded('publish.yml', `event=push&branch=main&head_sha=${GITHUB_SHA}`),
    'This commit has not passed its trial on staging yet'
  );
};

if (require.main === module) {
  assertPublishable().catch(reportFailure);
}
