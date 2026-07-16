const { rowBuilder } = require('../modules/helpers');

/**
 * rowBuilder
 */

it('should build a row', () => {
  const d = {
    from: { id: 100000001, username: 'utente_prova' },
    message: { date: 1593612465 },
    data: 'tt6751668',
  };
  expect(rowBuilder(d, '-1000000000001')).toEqual({
    chat_id: '-1000000000001',
    id: 'imdb.com/title/tt6751668',
    madeby: 'utente_prova',
    timestamp: '01 July 2020 @ 16:07',
    users: '100000001',
  });
});

it('should throw an error', () => {
  const d = {
    from: { id: 100000001, username: 'utente_prova' },
    data: 'tt6751668',
  };
  expect(() => {
    rowBuilder();
  }).toThrow(TypeError);

  expect(() => {
    rowBuilder(d, '-1000000000001');
  }).toThrow(TypeError);
});
