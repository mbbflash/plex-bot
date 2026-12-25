/** Una riga nei log del Worker, senza titoli, nomi o ID. */
export const deliveryMetric = (
  name: 'Delivered' | 'Pending' | 'Failed' | 'RecoveryError' | 'MirrorError'
): void => {
  console.log(JSON.stringify({ delivery: name }));
};
