"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const TimeoutError_1 = require("../interfaces/TimeoutError");
const Queue_1 = require("../lib/Queue");
test('drops an entry whose timeout expired while it waited, without running it (#191)', async () => {
    const queue = new Queue_1.default('TEST', 1);
    let releaseFirst;
    const first = queue.run(() => new Promise(resolve => (releaseFirst = resolve)));
    let didRunExpired = false;
    const expired = queue.run(async () => {
        didRunExpired = true;
    }, { timeoutMillis: 20 });
    await expect(expired).rejects.toBeInstanceOf(TimeoutError_1.default);
    const third = queue.run(() => Promise.resolve('third'));
    releaseFirst();
    await first;
    await expect(third).resolves.toBe('third');
    expect(didRunExpired).toBe(false);
    expect(queue.size).toBe(0);
    expect(queue.activeCount).toBe(0);
});
//# sourceMappingURL=Queue.test.js.map