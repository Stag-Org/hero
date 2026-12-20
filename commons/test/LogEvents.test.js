"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const Logger_1 = require("../lib/Logger");
test('gives each subscriber its own id, so unsubscribing one leaves the others subscribed (#193)', () => {
    const received = [];
    const first = Logger_1.LogEvents.subscribe(() => received.push('first'));
    const second = Logger_1.LogEvents.subscribe(() => received.push('second'));
    Logger_1.LogEvents.unsubscribe(first);
    const third = Logger_1.LogEvents.subscribe(() => received.push('third'));
    try {
        expect(new Set([first, second, third]).size).toBe(3);
        Logger_1.LogEvents.broadcast({ level: 'info', action: 'test' });
        expect(received.sort()).toEqual(['second', 'third']);
    }
    finally {
        Logger_1.LogEvents.unsubscribe(second);
        Logger_1.LogEvents.unsubscribe(third);
    }
});
//# sourceMappingURL=LogEvents.test.js.map