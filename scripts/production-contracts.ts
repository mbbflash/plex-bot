/** Minimal CLI/API response fields used by release verification, guarded by its runtime checks. */
export interface LambdaConfiguration {
  State: string;
  LastUpdateStatus: string;
  Runtime: string;
  FunctionArn: string;
  Timeout: number;
  Environment: { Variables: Record<string, string> };
}
export interface Rule {
  State: string;
  ScheduleExpression: string;
}
export interface Targets {
  Targets: { Arn: string }[];
}
export interface Concurrency {
  ReservedConcurrentExecutions: number;
}
export interface Stacks {
  Stacks: { StackStatus: string; Outputs: { OutputKey: string; OutputValue: string }[] }[];
}
export interface Resources {
  StackResourceSummaries: { ResourceType: string; PhysicalResourceId: string }[];
}
export interface Alarms {
  MetricAlarms: { AlarmName: string; StateValue: string }[];
}
export interface Webhook {
  url: string;
  allowed_updates?: string[];
  pending_update_count: number;
  last_error_date?: number;
}
