import type Hero from '@stag-org/hero';
import ExecuteJsClientPlugin from '../lib/ClientPlugin';

function setup() {
  const hero = {} as Hero;
  const send = vi.fn().mockResolvedValue('ok');
  new ExecuteJsClientPlugin().onHero(hero, send);
  return { hero, send };
}

it('rejects extra arguments on a string without sending a command', async () => {
  const { hero, send } = setup();
  // @ts-expect-error Strings do not accept arguments.
  await expect(hero.executeJs('title', 1)).rejects.toThrow(TypeError);
  expect(send).not.toHaveBeenCalled();
});

it('rejects extra arguments after options and a string', async () => {
  const { hero, send } = setup();
  // @ts-expect-error Options do not change the argument contract.
  await expect(hero.executeJs({}, 'title', undefined)).rejects.toThrow(TypeError);
  expect(send).not.toHaveBeenCalled();
});

it('preserves strings without arguments and typed callbacks with arguments', async () => {
  const { hero, send } = setup();
  const identity = (value: number): number => value;
  await expect(hero.executeJs('title')).resolves.toBe('ok');
  await expect(hero.executeJs({}, 'title')).resolves.toBe('ok');
  await expect(hero.executeJs(identity, 0)).resolves.toBe('ok');
  await expect(hero.executeJs({}, identity, 3)).resolves.toBe('ok');
  expect(send).toHaveBeenCalledTimes(4);
});

it.each([
  ['undefined', undefined],
  ['non-finite number', NaN],
  ['infinity', Infinity],
  ['negative zero', -0],
  ['bigint', BigInt(1)],
  ['missing property', { size: undefined }],
  ['nested value', { sizes: [1, -Infinity] }],
  ['sparse array', new Array(2)],
  ['date', new Date(0)],
] as const)('rejects a lossy %s before sending', async (_, input) => {
  const { hero, send } = setup();
  await expect(hero.executeJs((value: unknown) => value, input)).rejects.toThrow(TypeError);
  expect(send).not.toHaveBeenCalled();
});

it('rejects cyclic data as a promise', async () => {
  const { hero, send } = setup();
  const data: unknown[] = [];
  data.push(data);
  await expect(hero.executeJs({}, (value: unknown) => value, data)).rejects.toThrow(TypeError);
  expect(send).not.toHaveBeenCalled();
});

it('preserves nested JSON data, explicit null and omitted optional arguments', async () => {
  const { hero, send } = setup();
  const data = { sizes: [0, 1.5, null], label: '', enabled: false };
  await expect(hero.executeJs({}, (value: unknown) => value, data)).resolves.toBe('ok');
  expect(send.mock.calls[0][1].args).toEqual([data]);
  await expect(hero.executeJs((value = 7) => value)).resolves.toBe('ok');
  expect(send.mock.calls[1][1].args).toEqual([]);
});
