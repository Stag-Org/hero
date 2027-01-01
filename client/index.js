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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.HttpResponse = exports.redactProxyUrl = exports.ProxyPoolError = exports.ProxyPool = exports.LocationTrigger = exports.LocationStatus = exports.LoadStatus = exports.XPathResult = exports.WebsocketResource = exports.Resource = exports.Tab = exports.FrameEnvironment = exports.Node = exports.BlockedResourceType = exports.KeyboardKey = exports.ResourceType = exports.MouseButton = exports.InteractionCommand = exports.ConnectionToHeroCore = exports.Command = exports.DetachedElement = exports.HeroReplay = void 0;
// setup must go first
require("./lib/SetupAwaitedHandler");
require("./lib/DomExtender");
const ITabOptions_1 = require("@stag-org/hero-interfaces/ITabOptions");
Object.defineProperty(exports, "BlockedResourceType", { enumerable: true, get: function () { return ITabOptions_1.BlockedResourceType; } });
const IKeyboardLayoutUS_1 = require("@stag-org/unblocked-specification/agent/interact/IKeyboardLayoutUS");
Object.defineProperty(exports, "KeyboardKey", { enumerable: true, get: function () { return IKeyboardLayoutUS_1.KeyboardKey; } });
const IResourceType_1 = require("@stag-org/unblocked-specification/agent/net/IResourceType");
Object.defineProperty(exports, "ResourceType", { enumerable: true, get: function () { return IResourceType_1.ResourceType; } });
const IInteractions_1 = require("@stag-org/unblocked-specification/agent/interact/IInteractions");
Object.defineProperty(exports, "InteractionCommand", { enumerable: true, get: function () { return IInteractions_1.InteractionCommand; } });
Object.defineProperty(exports, "MouseButton", { enumerable: true, get: function () { return IInteractions_1.MouseButton; } });
const AwaitedDom_1 = require("@stag-org/hero-interfaces/AwaitedDom");
Object.defineProperty(exports, "Node", { enumerable: true, get: function () { return AwaitedDom_1.Node; } });
Object.defineProperty(exports, "XPathResult", { enumerable: true, get: function () { return AwaitedDom_1.XPathResult; } });
const Location_1 = require("@stag-org/unblocked-specification/agent/browser/Location");
Object.defineProperty(exports, "LoadStatus", { enumerable: true, get: function () { return Location_1.LoadStatus; } });
Object.defineProperty(exports, "LocationStatus", { enumerable: true, get: function () { return Location_1.LocationStatus; } });
Object.defineProperty(exports, "LocationTrigger", { enumerable: true, get: function () { return Location_1.LocationTrigger; } });
const IInteractions_2 = require("./interfaces/IInteractions");
Object.defineProperty(exports, "Command", { enumerable: true, get: function () { return IInteractions_2.Command; } });
const extendables_1 = require("./lib/extendables");
Object.defineProperty(exports, "HeroReplay", { enumerable: true, get: function () { return extendables_1.HeroReplay; } });
Object.defineProperty(exports, "FrameEnvironment", { enumerable: true, get: function () { return extendables_1.FrameEnvironment; } });
Object.defineProperty(exports, "Tab", { enumerable: true, get: function () { return extendables_1.Tab; } });
Object.defineProperty(exports, "Resource", { enumerable: true, get: function () { return extendables_1.Resource; } });
Object.defineProperty(exports, "WebsocketResource", { enumerable: true, get: function () { return extendables_1.WebsocketResource; } });
const ConnectionToHeroCore_1 = __importDefault(require("./connections/ConnectionToHeroCore"));
exports.ConnectionToHeroCore = ConnectionToHeroCore_1.default;
const DetachedElement_1 = __importDefault(require("./lib/DetachedElement"));
exports.DetachedElement = DetachedElement_1.default;
const ProxyPool_1 = __importStar(require("./lib/ProxyPool"));
exports.ProxyPool = ProxyPool_1.default;
Object.defineProperty(exports, "ProxyPoolError", { enumerable: true, get: function () { return ProxyPool_1.ProxyPoolError; } });
Object.defineProperty(exports, "redactProxyUrl", { enumerable: true, get: function () { return ProxyPool_1.redactProxyUrl; } });
const HttpResponse_1 = __importDefault(require("./lib/HttpResponse"));
exports.HttpResponse = HttpResponse_1.default;
require("./env");
exports.default = extendables_1.Hero;
//# sourceMappingURL=index.js.map