import setScreensize from '../lib/helpers/setScreensize';
import setGeolocation from '../lib/helpers/setGeolocation';
test('partial bounds and zero-size metrics preserve the configured device scale', async () => {
  const viewport = { width: 0, height: 0, windowWidth: 800, deviceScaleFactor: 2 };
  const send = vi.fn(async () => ({
    windowId: 12,
    cssVisualViewport: { clientHeight: 600, clientWidth: 780, scale: 1.5 },
  }));
  await setScreensize(
    { viewport, browserEngine: { isHeaded: false } } as any,
    { devtoolsSession: { send } } as any,
    { send } as any,
  );
  expect(send).toHaveBeenCalledWith('Browser.setWindowBounds', {
    windowId: 12,
    bounds: { width: 800, windowState: 'normal' },
  });
  expect(viewport).toMatchObject({ width: 780, height: 600, deviceScaleFactor: 2 });
});
test('zero is a valid accuracy', async () => {
  const send = vi.fn();
  await setGeolocation(
    { geolocation: { latitude: 0, longitude: 0, accuracy: 0 } } as any,
    { devtoolsSession: { send } } as any,
  );
  expect(send).toHaveBeenCalledWith('Emulation.setGeolocationOverride', {
    latitude: 0,
    longitude: 0,
    accuracy: 0,
  });
});
