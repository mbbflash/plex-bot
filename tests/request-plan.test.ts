import { validatedPlan } from '../scripts/database-source';

const historical = {
  id: 'tt1234567',
  madeby: 'legacy',
  users: '123',
  timestamp: '2026-01-01',
  status: 'completata',
  season: '',
  chat_id: '-100123',
  msg_id: '10',
};

describe('requests read from an older spreadsheet', () => {
  beforeEach(() => jest.spyOn(console, 'log').mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it('preserves historical cells and assigns reproducible instance IDs', () => {
    const result = validatedPlan([historical]);
    expect(result[0]).toEqual({ ...historical, request_id: expect.any(String) });
    expect(validatedPlan(result)).toEqual(result);
  });

  it('rejects ambiguous open instances rather than merging history', () => {
    const open = { ...historical, status: '' };
    expect(() => validatedPlan([open, { ...open, msg_id: '11' }])).toThrow('reconciliation');
  });

  it('rejects malformed history', () => {
    expect(() => validatedPlan([{ ...historical, id: 'invalid' }])).toThrow('reconciliation');
  });
});
