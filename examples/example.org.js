"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
const hero_1 = __importStar(require("@stag-org/hero"));
// NOTE: start a Hero Core on this machine first (`pnpm exec hero-core start`, from
// @stag-org/hero-core): new Hero() then finds it with no options. Or import Hero from
// @stag-org/hero-playground to run Core in this process.
async function run() {
    const hero = new hero_1.default();
    try {
        await hero.goto('https://example.org/');
        await hero.waitForPaintingStable();
        console.log('\n-- PRINTING location.href ---------');
        console.log(await hero.url);
        const outerHtml = await hero.document.documentElement.outerHTML;
        const linkElement = hero.document.querySelector('a');
        console.log('-- PRINTING outerHTML of link ---------------');
        console.log(outerHtml);
        console.log('OUTPUT from https://example.org', {
            outerHtml,
            title: await hero.document.title,
            intro: await hero.document.querySelector('p').textContent,
            linkTag: await linkElement.outerHTML,
        });
        console.log('-------------------------------------');
        await linkElement.$click();
        await hero.waitForLocation(hero_1.LocationTrigger.change);
        console.log('NEW LOCATION: ', await hero.document.location.href);
        console.log('-------------------------------------');
    }
    finally {
        await hero.close();
    }
}
run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
//# sourceMappingURL=example.org.js.map