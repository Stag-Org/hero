"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * The fields of the input events a page receives from Hero's interactions, against what Chrome sends for a real
 * mouse and keyboard (issue #53, step 2).
 */
const hero_testing_1 = require("@stag-org/hero-testing");
let koaServer;
const pageHtml = `<!DOCTYPE html><html><body style="margin:0; height: 4000px">
<button id="one" style="position:absolute; left:100px; top:120px; width:120px; height:40px">One</button>
<button id="two" style="position:absolute; left:400px; top:300px; width:120px; height:40px">Two</button>
<input id="text" style="position:absolute; left:100px; top:400px; width:300px">
<button id="far" style="position:absolute; left:200px; top:3200px; width:120px; height:40px">Far</button>
<script>
  window.events = [];
  const fields = ['clientX', 'clientY', 'button', 'buttons', 'detail', 'pressure', 'pointerType', 'key', 'code', 'shiftKey', 'inputType', 'data'];
  for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'keydown', 'keyup', 'input']) {
    document.addEventListener(type, e => {
      const entry = { type, target: e.target.id };
      for (const field of fields) if (field in e) entry[field] = e[field];
      window.events.push(entry);
    }, true);
  }
</script>
</body></html>`;
beforeAll(async () => {
    koaServer = await hero_testing_1.Helpers.runKoaServer();
    koaServer.get('/input-events', ctx => {
        ctx.body = pageHtml;
    });
});
afterAll(hero_testing_1.Helpers.afterAll);
afterEach(hero_testing_1.Helpers.afterEach);
async function openPage() {
    const hero = new hero_testing_1.Hero();
    hero_testing_1.Helpers.needsClosing.push(hero);
    await hero.goto(`${koaServer.baseUrl}/input-events`);
    await hero.waitForPaintingStable();
    return hero;
}
async function takeEvents(hero, types) {
    const events = await hero.getJsValue(`JSON.parse(JSON.stringify(window.events.splice(0)))`, { world: 'main' });
    return events.filter(e => types.includes(e.type));
}
test('a click presses with the pressure and buttons of a real mouse', async () => {
    const hero = await openPage();
    await hero.click(hero.document.querySelector('#one'));
    const events = await takeEvents(hero, [
        'pointerdown',
        'pointerup',
        'mousedown',
        'mouseup',
        'click',
    ]);
    expect(events.map(e => e.type)).toEqual([
        'pointerdown',
        'mousedown',
        'pointerup',
        'mouseup',
        'click',
    ]);
    const [pointerdown, mousedown, pointerup, mouseup, click] = events;
    expect(pointerdown).toMatchObject({ pressure: 0.5, buttons: 1, button: 0, pointerType: 'mouse' });
    expect(mousedown).toMatchObject({ buttons: 1, detail: 1 });
    expect(pointerup).toMatchObject({ pressure: 0, buttons: 0 });
    expect(mouseup).toMatchObject({ buttons: 0, detail: 1 });
    expect(click.detail).toBe(1);
});
test('a double click is two presses with detail 1 and 2', async () => {
    const hero = await openPage();
    await hero.interact({ doubleclick: hero.document.querySelector('#two') });
    const events = await takeEvents(hero, ['mousedown', 'mouseup', 'click', 'dblclick']);
    expect(events.map(e => `${e.type}:${e.detail}`)).toEqual([
        'mousedown:1',
        'mouseup:1',
        'click:1',
        'mousedown:2',
        'mouseup:2',
        'click:2',
        'dblclick:2',
    ]);
});
test('wheel events happen where the pointer is', async () => {
    const hero = await openPage();
    await hero.interact({ move: hero.document.querySelector('#one') });
    await hero.click(hero.document.querySelector('#far'));
    const events = await takeEvents(hero, ['pointermove', 'wheel']);
    const wheels = events.filter(e => e.type === 'wheel');
    expect(wheels.length).toBeGreaterThan(0);
    for (const wheel of wheels) {
        const lastMove = events
            .slice(0, events.indexOf(wheel))
            .filter(e => e.type === 'pointermove')
            .pop();
        expect(wheel.clientX).toBe(lastMove.clientX);
        expect(wheel.clientY).toBe(lastMove.clientY);
        expect(wheel.clientX).toBeGreaterThan(0);
        expect(wheel.clientY).toBeGreaterThan(0);
    }
});
test('typing sends key events, not inserted text', async () => {
    const hero = await openPage();
    await hero.click(hero.document.querySelector('#text'));
    await takeEvents(hero, []);
    await hero.type('Hi!');
    const events = await takeEvents(hero, ['keydown', 'keyup', 'input']);
    const inputs = events.filter(e => e.type === 'input');
    expect(inputs.map(e => e.data)).toEqual(['H', 'i', '!']);
    for (const input of inputs) {
        const index = events.indexOf(input);
        expect(events[index - 1].type).toBe('keydown');
        expect(input.inputType).toBe('insertText');
    }
    // capitals and shifted symbols hold Shift, as on a real keyboard
    expect(events.filter(e => e.type !== 'input').map(e => `${e.type}:${e.key}:${e.shiftKey}`)).toEqual([
        'keydown:Shift:true',
        'keydown:H:true',
        'keyup:H:true',
        'keyup:Shift:false',
        'keydown:i:false',
        'keyup:i:false',
        'keydown:Shift:true',
        'keydown:!:true',
        'keyup:!:true',
        'keyup:Shift:false',
    ]);
    expect(events.find(e => e.key === 'H').code).toBe('KeyH');
    expect(events.find(e => e.key === '!').code).toBe('Digit1');
    expect(await hero.document.querySelector('#text').value).toBe('Hi!');
});
//# sourceMappingURL=inputEvents.test.js.map