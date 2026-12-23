export const deliveryMetric = (
  name: 'Delivered' | 'Pending' | 'Failed' | 'RecoveryError' | 'MirrorError'
): void => {
  process.stdout.write(
    JSON.stringify({
      _aws: {
        Timestamp: Date.now(),
        CloudWatchMetrics: [
          {
            Namespace: 'PlexBot/Delivery',
            Dimensions: [[]],
            Metrics: [{ Name: name, Unit: 'Count' }],
          },
        ],
      },
      [name]: 1,
    }) + '\n'
  );
};
