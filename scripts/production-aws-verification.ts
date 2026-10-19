import { aws, assert } from './aws-cli';
import type {
  LambdaConfiguration,
  Rule,
  Targets,
  Concurrency,
  Stacks,
  Resources,
  Alarms,
} from './production-contracts';

const functionName = 'plex-bot-prod-bot';
export const verifyAws = (config: LambdaConfiguration) => {
  assert(
    config.State === 'Active' && config.LastUpdateStatus === 'Successful',
    'Lambda is not active'
  );
  assert(config.Runtime === 'nodejs24.x', 'Unexpected runtime');
  console.log('Verifying AWS stack, concurrency, schedule and alarms');
  const concurrency = aws<Concurrency>(
    'lambda',
    'get-function-concurrency',
    '--function-name',
    functionName
  );
  assert(concurrency.ReservedConcurrentExecutions === 1, 'Expected reserved concurrency one');
  const stack = aws<Stacks>('cloudformation', 'describe-stacks', '--stack-name', 'plex-bot-prod')
    .Stacks[0];
  assert(['CREATE_COMPLETE', 'UPDATE_COMPLETE'].includes(stack.StackStatus), 'Stack is not ready');
  const endpoint = stack.Outputs.find(
    (output) => output.OutputKey === 'ServiceEndpoint'
  )?.OutputValue;
  assert(endpoint, 'Missing API endpoint');
  const resources = aws<Resources>(
    'cloudformation',
    'list-stack-resources',
    '--stack-name',
    'plex-bot-prod'
  ).StackResourceSummaries;
  const rules = resources.filter((resource) => resource.ResourceType === 'AWS::Events::Rule');
  assert(
    rules.some((resource) => {
      const name = resource.PhysicalResourceId;
      const rule = aws<Rule>('events', 'describe-rule', '--name', name);
      const targets = aws<Targets>('events', 'list-targets-by-rule', '--rule', name).Targets;
      return (
        rule.State === 'ENABLED' &&
        rule.ScheduleExpression === 'rate(30 minutes)' &&
        targets.some((target) => target.Arn === config.FunctionArn)
      );
    }),
    'Thirty-minute recovery schedule is not enabled'
  );
  const alarms = resources.filter((resource) => resource.ResourceType === 'AWS::CloudWatch::Alarm');
  assert(alarms.length === 2, 'Missing delivery alarms');
  const alarmStates = aws<Alarms>(
    'cloudwatch',
    'describe-alarms',
    '--alarm-names',
    ...alarms.map((alarm) => alarm.PhysicalResourceId)
  ).MetricAlarms;
  console.log(
    JSON.stringify({
      alarmStates: alarmStates.map((alarm) => ({
        name: alarm.AlarmName,
        state: alarm.StateValue,
      })),
    })
  );
  assert(
    alarmStates.length === 2 && alarmStates.every((alarm) => alarm.StateValue !== 'ALARM'),
    'Delivery alarm active'
  );
  return {
    endpoint,
    stack: stack.StackStatus,
    alarmStates: alarmStates.map((alarm) => alarm.StateValue),
  };
};
