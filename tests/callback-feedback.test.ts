import { tvHarness } from './support/tv-flow';

let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  log.mockRestore();
});

it.each(['start:movie', 'start:series'])(
  'still opens %s when Telegram rejects an expired acknowledgement',
  async (action) => {
    const h = tvHarness();
    h.methods.answerCallbackQuery.mockRejectedValueOnce({
      error_code: 400,
      description: 'query is too old',
      token: 'secret',
    });
    await h.click(action);
    expect(h.methods.sendMessage).toHaveBeenCalledWith(
      10,
      expect.stringContaining('titolo'),
      expect.objectContaining({ reply_markup: expect.objectContaining({ force_reply: true }) })
    );
    expect(h.store.saveRequest).not.toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
  }
);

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
