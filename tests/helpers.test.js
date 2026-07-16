const { rowBuilder } = require('../modules/helpers');

/**
 * rowBuilder
 */

it('should build a row', () => {
  const d = {
    from: { id: 321583791, username: 'duckyb' },
    message: { date: 1593612465 },
    data: 'tt6751668',
  };
  expect(rowBuilder(d, '-1001324355588')).toEqual({
    chat_id: '-1001324355588',
    id: 'imdb.com/title/tt6751668',
    madeby: 'duckyb',
    timestamp: '01 July 2020 @ 16:07',
    users: '321583791',
  });
});

it('should throw an error', () => {
  const d = {
    from: { id: 321583791, username: 'duckyb' },
    data: 'tt6751668',
  };
  expect(() => {
    rowBuilder();
  }).toThrow(TypeError);

  expect(() => {
    rowBuilder(d, '-1001324355588');
  }).toThrow(TypeError);
});
