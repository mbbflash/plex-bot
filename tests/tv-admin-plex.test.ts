import { makeGoal, setup } from './support/tv-admin';
import { IMDB, library } from './support/present-series';

it.each(['it', 'any'] as const)(
  'refreshes observed Plex coverage while keeping generic %s requests manual',
  async (language) => {
    const h = await setup([makeGoal('7', [], language)], { log_coverage: 'Non presente' });
    h.plex.find.mockResolvedValue({
      status: 'present',
      entries: [library('tv', { 3: [1, 2, 3] })],
    });
    await h.click('check');
    expect(h.plex.find).toHaveBeenLastCalledWith(
      IMDB,
      'series',
      expect.objectContaining({ forceRefresh: true })
    );
    expect((await h.row()).log_coverage).toBe('E01–E03');
    expect((await h.row()).log_observed_at).toBeDefined();
    expect((await h.row()).status).toBe('');
    expect(h.panel()[2]).toContain('conferma con “Aggiunta tutta”');
  }
);

it('automatically completes precise any-language requests and keeps Italian ones open', async () => {
  for (const language of ['it', 'any'] as const) {
    const h = await setup([makeGoal('7', [7, 8], language)]);
    h.plex.find.mockResolvedValue({ status: 'present', entries: [library('tv', { 3: [7, 8] })] });
    await h.click('check');
    expect((await h.row()).status).toBe(language === 'any' ? 'completata' : '');
    expect(h.panel()[2]).toContain(language === 'any' ? 'Aggiunta · chiesta da' : 'audio italiano');
  }
});

it.each([
  [{ status: 'unknown', reason: 'timeout' }, 'Controllo non disponibile'],
  [{ status: 'absent' }, 'questa stagione non c’è'],
  [
    { status: 'present', entries: [library('tv', { 3: [] })] },
    'numeri degli episodi non verificabili',
  ],
] as const)(
  'explains an unavailable, absent or unnumbered Plex result',
  async (result, expected) => {
    const h = await setup();
    h.plex.find.mockResolvedValue(result as never);
    await h.click('check');
    expect(h.panel()[2]).toContain(expected);
    expect((await h.row()).status).toBe('');
    expect(h.methods.sendMessage).not.toHaveBeenCalled();
  }
);

it('continues after an expired acknowledgement and ignores identical panels', async () => {
  const h = await setup();
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  h.methods.answerCallbackQuery.mockRejectedValueOnce({
    error_code: 400,
    description: 'query is too old',
  });
  await h.click('all');
  h.methods.editMessageText.mockRejectedValueOnce({
    description: 'Bad Request: message is not modified',
  });
  await expect(h.click(`ta:${h.context().id}:back`)).resolves.toBeUndefined();
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
  log.mockRestore();
});

it('reports repeated channel failures without publishing error messages', async () => {
  const h = await setup();
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  h.store.getRow.mockRejectedValue(new Error('Sheets unavailable secret'));
  await expect(h.click('all')).rejects.toThrow('Sheets unavailable');
  await expect(h.click('all')).rejects.toThrow('Sheets unavailable');
  expect(h.methods.sendMessage).not.toHaveBeenCalled();
  expect(h.methods.answerCallbackQuery).toHaveBeenLastCalledWith(
    expect.any(String),
    expect.objectContaining({ show_alert: true })
  );
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret');
  log.mockRestore();
});
