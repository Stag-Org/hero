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
exports.default = createHeroMcpServer;
const mcp_js_1 = require("@modelcontextprotocol/sdk/server/mcp.js");
const zod_1 = require("zod");
const HeroMcpSession_1 = __importStar(require("./HeroMcpSession"));
const { version } = require('../package.json');
const ref = zod_1.z.number().int().positive().describe('An element ref from the latest snapshot');
function text(value) {
    return { content: [{ type: 'text', text: value }] };
}
async function runTool(fn) {
    try {
        const result = await fn();
        return typeof result === 'string' ? text(result) : result;
    }
    catch (error) {
        const thrown = error;
        const message = error instanceof HeroMcpSession_1.ToolError ? error.message : `${thrown?.name ?? 'Error'}: ${thrown?.message}`;
        return { ...text(message), isError: true };
    }
}
/**
 * An MCP server with Hero's browsing tools, backed by one Hero session (created on first use). Connect it to a
 * transport: one server per MCP client session.
 */
function createHeroMcpServer(options = {}) {
    const session = new HeroMcpSession_1.default(options);
    const run = (fn) => runTool(() => session.enqueue(fn));
    const server = new mcp_js_1.McpServer({ name: 'hero', version });
    server.registerTool('navigate', {
        description: 'Open a URL in the browser. Returns the page title and URL.',
        inputSchema: { url: zod_1.z.string().describe('Absolute http(s) URL') },
    }, ({ url }) => run(() => session.navigate(url)));
    server.registerTool('back', { description: 'Go back one page in the current tab. Returns the page title and URL.' }, () => run(() => session.back()));
    server.registerTool('snapshot', {
        description: 'Outline of the visible page: headings, text and every control with a ref to use in click, type and select. Pass a ref to outline only that part.',
        inputSchema: { ref: ref.optional() },
        annotations: { readOnlyHint: true },
    }, ({ ref: root }) => run(() => session.snapshot(root)));
    server.registerTool('read_markdown', {
        description: "The page's main content as Markdown (headings, lists, tables, links). fullPage includes navigation and footers.",
        inputSchema: { fullPage: zod_1.z.boolean().optional() },
        annotations: { readOnlyHint: true },
    }, ({ fullPage }) => run(() => session.readMarkdown(fullPage)));
    server.registerTool('click', {
        description: 'Click an element with human-like mouse movement. Returns the resulting page title and URL.',
        inputSchema: { ref },
    }, ({ ref: target }) => run(() => session.click(target)));
    server.registerTool('type', {
        description: 'Click a text field, replace its text with `text` (keep it with clear: false) and press Enter if submit is true.',
        inputSchema: {
            ref,
            text: zod_1.z.string(),
            submit: zod_1.z.boolean().optional(),
            clear: zod_1.z.boolean().optional(),
        },
    }, ({ ref: target, text: value, submit, clear }) => run(() => session.type(target, value, submit, clear ?? true)));
    server.registerTool('select', {
        description: 'Choose an option of a select element, by its value or its visible text. It uses the ' +
            'keyboard (trusted events). Where the keys do not change the select (Chrome on macOS), it ' +
            'sets the option by script instead and says so: the page then sees untrusted events.',
        inputSchema: { ref, value: zod_1.z.string() },
    }, ({ ref: target, value }) => run(() => session.select(target, value)));
    server.registerTool('scroll', {
        description: 'Scroll the page a screen up or down, or scroll an element into view (ref).',
        inputSchema: { direction: zod_1.z.enum(['up', 'down']).optional(), ref: ref.optional() },
    }, ({ direction, ref: target }) => run(() => session.scroll(direction, target)));
    server.registerTool('wait_for', {
        description: 'Wait until text appears on the page, an element ref is on the page, or the page navigates. Default timeout 10 s.',
        inputSchema: {
            text: zod_1.z.string().optional(),
            ref: ref.optional(),
            navigation: zod_1.z.boolean().optional(),
            timeoutMs: zod_1.z.number().int().positive().max(120e3).optional(),
        },
        annotations: { readOnlyHint: true },
    }, ({ text: value, ref: target, navigation, timeoutMs }) => run(async () => {
        if (!value && !target && !navigation)
            throw new HeroMcpSession_1.ToolError('Give text, ref or navigation.');
        return await session.waitFor({ text: value, ref: target, navigation }, timeoutMs);
    }));
    server.registerTool('screenshot', {
        description: 'A PNG screenshot of the visible part of the page.',
        annotations: { readOnlyHint: true },
    }, () => run(async () => ({
        content: [
            {
                type: 'image',
                data: (await session.screenshot()).toString('base64'),
                mimeType: 'image/png',
            },
        ],
    })));
    server.registerTool('list_tabs', {
        description: 'The open tabs, by index, with their URLs.',
        annotations: { readOnlyHint: true },
    }, () => run(() => session.listTabs()));
    server.registerTool('switch_tab', {
        description: 'Make a tab (index from list_tabs) the one the other tools act on.',
        inputSchema: { index: zod_1.z.number().int().min(0) },
    }, ({ index }) => run(() => session.switchTab(index)));
    server.registerTool('get_cookies', {
        description: 'The cookies of the current page.',
        annotations: { readOnlyHint: true },
    }, () => run(() => session.getCookies()));
    server.registerTool('close', { description: 'Close the browser session. The next tool call starts a new one.' }, () => runTool(async () => {
        await session.close();
        return 'Closed.';
    }));
    if (options.allowJavaScript) {
        server.registerTool('evaluate', {
            description: "Evaluate a JavaScript expression in an isolated world (the page's DOM, not its scripts' variables). Returns the value as JSON.",
            inputSchema: { expression: zod_1.z.string() },
        }, ({ expression }) => run(() => session.evaluate(expression)));
    }
    let closing;
    const closeSession = () => (closing ??= session.close());
    server.server.onclose = () => void closeSession().catch(() => null);
    return { server, session, closeSession };
}
//# sourceMappingURL=createServer.js.map