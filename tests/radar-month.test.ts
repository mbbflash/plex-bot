import { film, setup, show, SATURDAY } from './support/radar-setup';

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

const FIFTEENTH = Date.parse('2026-12-15T18:01:00Z');

const monthly = () => {
  const context = setup();
  context.state.now = SATURDAY;
  context.create().store.markDone('week', '2026-12-27');
  return context;
};

it('lists what is followed, well rated and missing, with films only when they are out', async () => {
  const { data, own, state, steps, texts, command } = monthly();
  own(1);
  state.library!.movie.add('tt21');
  data.shows = [
    show(1),
    show(2, { networks: [{ name: 'HBO' }], first_air_date: '2026-12-25', vote_average: 7.3 }),
    show(3, { networks: [{ name: 'Canale lontano' }] }),
    show(4, { external_ids: {} }),
    show(5, { vote_count: 99 }),
    show(6, { genres: [{ id: 99 }] }),
  ];
  data.trending = [1, 2, 3, 4, 5, 6];
  const nowhere = { 'watch/providers': {} };
  const rent = { results: { IT: { rent: [{ provider_id: 2 }] } } };
  data.films = [
    film(20, { vote_average: 6.6, release_date: '2026-12-16', ...nowhere }),
    film(21),
    film(22, { 'watch/providers': rent }),
    film(23, { vote_average: 6.9 }),
    film(24, { release_date: '2027-04-01', ...nowhere }),
    film(25, { release_date: '2026-03-01', ...nowhere }),
    film(26, { vote_count: 299 }),
  ];
  await command('/tendenze');
  await steps();
  expect(texts()[1]).toBe(
    [
      '🔥 I più seguiti che non hai su Plex',
      '',
      '📺 Serie',
      '1. Serie 2 (2026)',
      'HBO Max · 7,3',
      '',
      '🎬 Film già usciti in digitale',
      '2. Film 22 (2026)',
      'noleggio o acquisto · 8,0',
      '',
      '🍿 Per ora solo al cinema',
      'Film 20',
      '',
      'Tendenze della settimana, voto da 7 in su. Dati TMDB e JustWatch.',
    ].join('\n')
  );
});

it('stops at five and five, and writes on its own on the fifteenth', async () => {
  const { data, state, steps, texts, create } = monthly();
  state.now = FIFTEENTH;
  data.shows = Array.from({ length: 40 }, (_, index) => show(index + 1));
  data.trending = data.shows.map(({ id }) => Number(id));
  data.films = Array.from({ length: 12 }, (_, index) => film(index + 101));
  const calls = await steps();
  expect(Math.max(...calls)).toBeLessThanOrEqual(50);
  expect(data.paths.filter((path) => path.startsWith('tv/'))).toHaveLength(15);
  expect(texts()).toHaveLength(1);
  expect(texts()[0]).toContain('10. Film 105');
  expect(texts()[0]).not.toContain('11.');
  expect(create().store.done('month')).toBe('2026-12-15');
});

const listed = async () => {
  const context = monthly();
  context.data.shows = [show(1), show(2)];
  context.data.trending = [1, 2];
  await context.command('/tendenze');
  await context.steps();
  const [, , options] = context.api.sendMessage.mock.calls[1] as [
    string,
    string,
    { reply_markup: { inline_keyboard: { callback_data: string }[][] } },
  ];
  const id = options.reply_markup.inline_keyboard[0][0].callback_data.split(':')[2];
  return { ...context, id };
};

it('hides a title until someone changes their mind', async () => {
  const { api, press, id, command, steps, texts, create } = await listed();
  await press(`rd:open:${id}`);
  const keyboard = () => {
    const [, , options] = api.editMessageReplyMarkup.mock.calls.at(-1) as [
      number,
      number,
      { reply_markup: { inline_keyboard: { text: string }[][] } },
    ];
    return options.reply_markup.inline_keyboard.map((row) => row.map(({ text }) => text));
  };
  expect(keyboard()).toEqual([['1', '2'], ['Fatto']]);
  await press(`rd:hide:${id}:0`);
  // Telegram può riconsegnare lo stesso tocco.
  await press(`rd:hide:${id}:0`);
  expect(keyboard()).toEqual([['🙈 1', '2'], ['Fatto']]);
  expect(api.answerCallbackQuery.mock.calls.at(-1)?.[1]).toMatchObject({
    text: 'Non ti propongo più Serie 1.',
  });
  await press(`rd:close:${id}`);
  expect(keyboard()).toEqual([['🙈 Non mi interessa...']]);
  await command('/tendenze');
  await steps();
  expect(texts().at(-1)).not.toContain('Serie 1');
  expect(texts().at(-1)).toContain('1. Serie 2');
  // L'elenco di prima non comanda più quello nuovo, anche se arriva subito dopo.
  create().store.hide('s1', false);
  expect(create().store.hidden().size).toBe(0);
});

it('ignores buttons pressed by others, elsewhere, on old lists or with odd numbers', async () => {
  const { api, press, id, create } = await listed();
  await press(`rd:hide:${id}:0`, { user: 2 });
  await press(`rd:hide:${id}:0`, { chat: '-1002' });
  await press('rd:hide:vecchio:0');
  await press(`rd:hide:${id}:99`);
  expect(create().store.hidden().size).toBe(0);
  expect(await press('rd:altro')).toBe(false);
  expect(api.answerCallbackQuery.mock.calls.map(([, options]) => options)).toEqual([
    expect.objectContaining({ text: expect.stringContaining('Solo gli amministratori') }),
    expect.objectContaining({ text: expect.stringContaining('Solo gli amministratori') }),
    expect.objectContaining({ text: expect.stringContaining('Questo elenco è vecchio') }),
    expect.objectContaining({ show_alert: false }),
  ]);
});
