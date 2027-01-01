import BodyRecorder from '../lib/BodyRecorder';
test('string chunks use the UTF-8 byte budget', () => {
  const recorder = new BodyRecorder(2);
  recorder.add('é');
  expect(recorder.body).toEqual(Buffer.from('é'));
  recorder.add('x');
  expect(recorder.body).toBeNull();
});
