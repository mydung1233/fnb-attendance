import { cameraPermissionState, createTemporaryCapture } from '@/src/phase4/faceCapture';

it.each([
  [null, 'loading'],
  [{ granted: true, canAskAgain: false }, 'granted'],
  [{ granted: false, canAskAgain: true }, 'ask'],
  [{ granted: false, canAskAgain: false }, 'blocked'],
] as const)('classifies camera permission %j as %s', (permission, expected) => {
  expect(cameraPermissionState(permission)).toBe(expected);
});

it('retakes through a new temporary capture and deletes each previous preview once', async () => {
  const dispose = jest.fn();
  const session = createTemporaryCapture(dispose);
  const first = { uri: 'file:///temporary/front.jpg' };
  const second = { uri: 'file:///temporary/retake.jpg' };
  expect(await session.take(async () => first)).toEqual({ status: 'captured', ...first });
  expect(await session.take(async () => second)).toEqual({ status: 'busy' });
  session.clear();
  expect(await session.take(async () => second)).toEqual({ status: 'captured', ...second });
  session.clear();
  session.clear();
  expect(dispose.mock.calls).toEqual([[first.uri], [second.uri]]);
});

it('disposes a late image after camera teardown without replacing the next preview', async () => {
  const dispose = jest.fn();
  const session = createTemporaryCapture(dispose);
  let resolve!: (value: { uri: string }) => void;
  const pending = session.take(() => new Promise((complete) => { resolve = complete; }));
  session.clear();
  await session.take(async () => ({ uri: 'file:///current.jpg' }));
  resolve({ uri: 'file:///late.jpg' });
  await expect(pending).resolves.toEqual({ status: 'discarded' });
  expect(dispose.mock.calls).toEqual([['file:///late.jpg']]);
  session.clear();
  expect(dispose.mock.calls).toEqual([['file:///late.jpg'], ['file:///current.jpg']]);
});

it('permits retry after the camera returns no picture or rejects', async () => {
  const session = createTemporaryCapture(jest.fn());
  await expect(session.take(async () => undefined)).resolves.toEqual({ status: 'failed' });
  await expect(session.take(async () => { throw new Error('camera unavailable'); })).resolves.toEqual({ status: 'failed' });
  await expect(session.take(async () => ({ uri: 'data:image/jpeg;base64,YQ==' })))
    .resolves.toEqual({ status: 'captured', uri: 'data:image/jpeg;base64,YQ==' });
});
