"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const util_1 = require("util");
/**
 * The result of `hero.request()`. The body is already decoded (gzip, deflate, br, zstd).
 */
class HttpResponse {
    get ok() {
        return this.status >= 200 && this.status < 300;
    }
    constructor(response) {
        this.id = response.id;
        this.requestedUrl = response.requestedUrl;
        this.url = response.url;
        this.redirectChain = response.redirectChain ?? [];
        this.status = response.status;
        this.statusText = response.statusText;
        this.headers = response.headers ?? {};
        this.body = response.body ? Buffer.from(response.body) : Buffer.alloc(0);
        this.protocol = response.protocol;
        this.remoteAddress = response.remoteAddress;
    }
    /** A response header, matched without regard to case. Repeated headers are joined with ", ". */
    header(name) {
        const lower = name.toLowerCase();
        for (const [key, value] of Object.entries(this.headers)) {
            if (key.toLowerCase() !== lower)
                continue;
            return Array.isArray(value) ? value.join(', ') : value;
        }
    }
    text() {
        return this.body.toString('utf8');
    }
    json() {
        return JSON.parse(this.text());
    }
    [util_1.inspect.custom]() {
        return `HttpResponse { ${this.status} ${this.url} (${this.body.length} bytes) }`;
    }
}
exports.default = HttpResponse;
//# sourceMappingURL=HttpResponse.js.map