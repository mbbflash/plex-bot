import { tvHarness } from './support/tv-flow';
import { IMDB, labels } from './support/present-series';

let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  log.mockRestore();
});

it.each(['start:movie', 'start:series', `tv:options:${IMDB}:3`])(
  'still opens %s when Telegram rejects an expired acknowledgement',
  async (action) => {
    const h = tvHarness();
    h.methods.answerCallbackQuery.mockRejectedValueOnce({
      error_code: 400,
      description: 'query is too old',
      token: 'secret',
    });
    await h.click(action);
    if (action.startsWith('start:')) {
      expect(h.methods.sendMessage).toHaveBeenCalledWith(
        10,
        action === 'start:movie'
          ? 'Ok, qual è il titolo del film?'
          : 'Ok, qual è il titolo della serie TV?',
        { reply_markup: { force_reply: true } }
      );
    } else {
      expect(labels(h.methods.editMessageText.mock.calls.at(-1)![3])).toContain('Scegli episodi');
    }
    expect(h.store.saveRequest).not.toHaveBeenCalled();
    expect(h.plex.find).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
  }
);

it('opens the options menu directly without external lookups', async () => {
  const h = tvHarness();
  await h.click(`tv:options:${IMDB}:3`);
  expect(labels(h.methods.editMessageText.mock.calls.at(-1)![3])).toEqual([
    'Altre stagioni',
    'Scegli episodi',
    'Tutte le stagioni uscite',
    'Speciali S00',
    'Segui nuove disponibilità',
    'Segnala un problema',
    'Indietro',
  ]);
  expect(h.catalog.series).not.toHaveBeenCalled();
  expect(h.plex.find).not.toHaveBeenCalled();
});

it('shows recovery instructions and preserves a failed action for webhook retries', async () => {
  const h = tvHarness();
  const error = new Error('external failure secret');
  h.methods.sendMessage.mockRejectedValueOnce(error);
  await expect(h.click('start:series')).rejects.toBe(error);
  expect(h.methods.answerCallbackQuery).toHaveBeenLastCalledWith('query-1', {
    text: expect.stringContaining('Controlla /richieste'),
    show_alert: true,
  });
  expect(h.methods.sendMessage).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
});

it('preserves the original error if sending feedback also fails', async () => {
  const h = tvHarness();
  const error = new Error('first failure');
  h.methods.sendMessage.mockRejectedValueOnce(error);
  h.methods.answerCallbackQuery
    .mockResolvedValueOnce(true)
    .mockRejectedValueOnce(new Error('feedback failure'));
  await expect(h.click('start:series')).rejects.toBe(error);
  expect(log).toHaveBeenCalledTimes(2);
});
