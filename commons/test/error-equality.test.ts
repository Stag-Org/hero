import { CanceledPromiseError } from '../interfaces/IPendingWaitEvent';
import TypeSerializer from '../lib/TypeSerializer';

test('same message does not make a different error class equal', () => {
  const canceled = new CanceledPromiseError('closed');
  const plain = Object.assign(new Error('closed'), { name: canceled.name });
  expect({ error: plain }).not.toEqual({ error: canceled });
});
test('the name must also survive a round trip', () => {
  expect(Object.assign(new Error('closed'), { name: 'InvalidStateError' })).not.toEqual(
    new Error('closed'),
  );
});
test('a revived error can have a different stack and enumerable message', () => {
  const error = new CanceledPromiseError('closed');
  const decoded = TypeSerializer.parse(TypeSerializer.stringify(error));
  expect(decoded).toBeInstanceOf(CanceledPromiseError);
  expect(decoded).toEqual(error);
});
