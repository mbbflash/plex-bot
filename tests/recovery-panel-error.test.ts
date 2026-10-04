import { RecoveryPanelFailure } from '../src/bot/recovery-panel-error';

it('reports API stage/status/reason without retaining raw credentials or response content', () => {
  const error = new RecoveryPanelFailure('send', {
    error_code: 403,
    description: 'Forbidden: bot is not an administrator token=do-not-print',
  });
  expect(error.message).toBe('Recovery panel send failed: PERMISSION_DENIED (status 403)');
  expect(JSON.stringify(error)).not.toContain('do-not-print');
});

it('keeps unknown transport errors generic and omits secret URLs', () => {
  const error = new RecoveryPanelFailure(
    'send',
    new Error('Unexpected URL https://api.telegram.org/botSECRET/sendMessage')
  );
  expect(error.message).toBe('Recovery panel send failed: UNKNOWN (status unknown)');
  expect(error.message).not.toContain('SECRET');
});
