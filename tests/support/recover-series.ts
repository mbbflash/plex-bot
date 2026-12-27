import { newSeriesRound, recoverSeriesPass } from '../../src/bot/tv-recovery';
import type { ResolvedDependencies } from '../../src/bot/types';

/** Un'esecuzione isolata del controllo delle serie, senza coda. */
export const recoverTvSeries = (
  deps: ResolvedDependencies,
  deadline = Date.now() + 35_000,
  round = newSeriesRound()
) => recoverSeriesPass(deps, { round, deadline, turn: (work) => work() });
