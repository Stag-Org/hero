"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.default = selectUserAgentOption;
const UserAgentSelector_1 = __importDefault(require("../UserAgentSelector"));
function selectUserAgentOption(userAgentSelector, userAgentOptions) {
    userAgentSelector = userAgentSelector?.trim();
    if (userAgentSelector === 'chrome-latest')
        userAgentSelector = '';
    if (!userAgentSelector) {
        return userAgentOptions.getDefaultAgentOption();
    }
    if (userAgentSelector.startsWith('~')) {
        const selectors = new UserAgentSelector_1.default(userAgentSelector);
        const option = userAgentOptions.findWithSelector(selectors);
        if (!option) {
            throw new Error(`No installed UserAgent Emulators match your criteria (${selectors.userAgentSelector})`);
        }
        return option;
    }
    return userAgentOptions.findClosestInstalledToUserAgentString(userAgentSelector);
}
//# sourceMappingURL=selectUserAgentOption.js.map