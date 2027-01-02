"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.Console = void 0;
// Currently this only used to support communication from chrome (injected scripts) to unblocked agent
const Resolvable_1 = __importDefault(require("@stag-org/commons/lib/Resolvable"));
const TypedEventEmitter_1 = __importDefault(require("@stag-org/commons/lib/TypedEventEmitter"));
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
// biome-ignore lint/correctness/noUnusedVariables: named in the text of the function the page runs
const SCRIPT_PLACEHOLDER = '';
class Console extends TypedEventEmitter_1.default {
    constructor(devtoolsSession, secretKey) {
        super();
        this.devtoolsSession = devtoolsSession;
        this.secretKey = secretKey;
        // the page's session, and the session of each out-of-process iframe whose scripts have callbacks
        this.readyBySession = new WeakMap();
        /**
         * Also emit the page's own console messages, as 'page-message'. Off by default: it needs the Console domain
         * switched on, which a real browser never has and which a page may be able to detect (#41).
         */
        this.relayPageMessages = false;
        this.events = new EventSubscriber_1.default();
        // We store resolvable when we received websocket message before, receiving
        // targetId, this way we can await this, and still trigger to get proper ids.
        this.clientIdToTargetId = new Map();
    }
    initialize(devtoolsSession = this.devtoolsSession) {
        let ready = this.readyBySession.get(devtoolsSession);
        if (!ready) {
            ready = this.enable(devtoolsSession);
            this.readyBySession.set(devtoolsSession, ready);
        }
        return ready;
    }
    async enable(devtoolsSession) {
        const subscription = this.events.on(devtoolsSession, 'Console.messageAdded', this.handleConsoleMessage.bind(this, devtoolsSession));
        this.events.once(devtoolsSession, 'disconnected', () => this.events.off(subscription));
        try {
            await devtoolsSession.send('Console.enable');
        }
        catch (error) {
            this.events.off(subscription);
            this.readyBySession.delete(devtoolsSession);
            throw error;
        }
    }
    isConsoleRegisterUrl(url) {
        return url.includes(`hero.localhost/?secretKey=${this.secretKey}&action=registerConsoleClientId&clientId=`);
    }
    registerFrameId(url, frameId) {
        const parsed = new URL(url);
        const clientId = parsed.searchParams.get('clientId');
        if (!clientId)
            return;
        const targetId = this.clientIdToTargetId.get(clientId);
        if (targetId instanceof Resolvable_1.default) {
            targetId.resolve(frameId);
        }
        this.clientIdToTargetId.set(clientId, frameId);
    }
    injectCallbackIntoScript(script) {
        // We could do this as a simple template script but this logic might get
        // complex over time and we want typescript to be able to check proxyScript();
        const scriptFn = injectedScript
            .toString()
            .replaceAll('${this.secretKey}', this.secretKey)
            // Use function otherwise replace will try todo some magic
            .replace('SCRIPT_PLACEHOLDER', () => script);
        const wsScript = `(${scriptFn})();`;
        return wsScript;
    }
    async handleConsoleMessage(devtoolsSession, msgAdded) {
        const { message } = msgAdded;
        if (message.source !== 'console-api')
            return;
        if (message.level !== 'debug' || !this.isCallbackMessage(message.text)) {
            // an iframe's session is only switched on for callbacks
            if (this.relayPageMessages && devtoolsSession === this.devtoolsSession) {
                this.emit('page-message', {
                    level: message.level,
                    text: message.text,
                    url: message.url,
                    line: message.line,
                    column: message.column,
                });
            }
            return;
        }
        let clientId;
        let name;
        let payload;
        try {
            // Doing this is much much cheaper than json parse on everything logged in console debug
            const text = msgAdded.message.text;
            const [secret, maybeClientId, serializedData] = [
                text.slice(6, 27),
                text.slice(29, 39),
                text.slice(41),
            ];
            if (secret !== this.secretKey)
                return;
            const data = JSON.parse(serializedData);
            name = data.name;
            payload = data.payload;
            clientId = maybeClientId;
        }
        catch {
            return;
        }
        let frameId = this.clientIdToTargetId.get(clientId);
        if (!frameId) {
            const resolvable = new Resolvable_1.default();
            this.clientIdToTargetId.set(clientId, resolvable);
            frameId = await resolvable.promise;
        }
        else if (frameId instanceof Resolvable_1.default) {
            frameId = await frameId.promise;
        }
        this.emit('callback-received', { id: frameId, name, payload });
    }
    isCallbackMessage(text) {
        return text.startsWith('hero: ') && text.slice(6, 27) === this.secretKey;
    }
}
exports.Console = Console;
/** This function will be stringified and inserted as a wrapper script so all injected
 * scripts have access to a callback function (over a websocket). This function takes
 * care of setting up that websocket and all other logic it needs as glue to make it all work.
 * */
// `this.secretKey` is text that injectCallbackIntoScript replaces before the script runs
function injectedScript() {
    const clientId = Math.random().toString().slice(2, 12);
    // This will signal to network manager we are trying to make websocket connection
    // This is needed later to map clientId to frameId
    const scheme = location.href.startsWith('chrome://') ? 'data' : 'http';
    const url = `${scheme}://hero.localhost/?secretKey=${this.secretKey}&action=registerConsoleClientId&clientId=${clientId}`;
    if (scheme === 'data') {
        // biome-ignore lint/suspicious/noConsole: prints to the console on purpose
        console.info('Using fetch with data:// scheme, http:// not supported inside chrome:// urls, ignore fetch errors including data:// scheme');
    }
    void fetch(url, { mode: 'no-cors' }).catch(() => undefined);
    // biome-ignore lint/correctness/noUnusedVariables: the script put in below calls it
    const callback = (name, payload) => {
        const serializedData = JSON.stringify({ name, payload });
        // biome-ignore lint/suspicious/noConsole: prints to the console on purpose
        console.debug(`hero: ${this.secretKey}, ${clientId}, ${serializedData}`);
    };
    SCRIPT_PLACEHOLDER;
}
//# sourceMappingURL=Console.js.map