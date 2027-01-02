"use strict";
// NOTE: start a Hero Core on this machine first (`pnpm exec hero-core start`, from
// @stag-org/hero-core): new Hero() then finds it with no options. Or import Hero from
// @stag-org/hero-playground to run Core in this process.
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const hero_1 = __importDefault(require("@stag-org/hero"));
const Fs = __importStar(require("fs"));
const sessionPath = `${__dirname}/previousSession.json`;
// the session token lets this script (on a new connection) continue the session. Keep it private.
const { sessionId: resumeSessionId, sessionToken: resumeSessionToken } = Fs.existsSync(sessionPath)
    ? JSON.parse(Fs.readFileSync(sessionPath, 'utf8'))
    : {};
(async () => {
    const hero = new hero_1.default({
        showChromeInteractions: true, // disable to remove mouse movements and node highlights (can be detected by page!)
        showChrome: true,
        sessionKeepAlive: true,
        resumeSessionId,
        resumeSessionToken,
        resumeSessionStartLocation: 'currentLocation', // 'currentLocation | sessionStart', // default: currentLocation
    });
    try {
        const sessionId = await hero.sessionId;
        const sessionToken = await hero.sessionToken;
        Fs.writeFileSync(sessionPath, JSON.stringify({ sessionId, sessionToken }), { mode: 0o600 });
        await hero.goto('https://ulixee.org');
        await hero.waitForPaintingStable();
        await hero.click(hero.document.querySelector('h1'));
        await hero.click(hero.document.querySelector('.search-form  input'));
        // Uncomment one by one to see changes load
        // await hero.type('flightss');
        //
        // await hero.interact({ click: hero.document.querySelectorAll('.datasets .description')[4] });
        //
        // await hero.waitForLocation('change');
        // await hero.waitForPaintingStable();
        //
        // await hero.interact({ click: hero.document.querySelector('.related-datasets a') });
        //
        // await hero.click(hero.document.querySelector('a[href="/pricing"]'));
    }
    finally {
        await hero.close();
    }
})();
//# sourceMappingURL=sessionResume.js.map