"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// The answer to a request from the tls-server child: end() sends it to the child, which writes it to the connection.
class ServerResponse {
    constructor(child, { connectionId }) {
        this.finished = false;
        this.child = child;
        this.connectionId = connectionId;
    }
    writeHead(status, headers) {
        this.statusCode = status;
        if (headers)
            this.headers = { ...this.headers, ...headers };
        return this;
    }
    end(body, headers) {
        if (this.finished)
            return;
        this.finished = true;
        if (headers)
            this.headers = { ...this.headers, ...headers };
        this.child.send({
            response: {
                connectionId: this.connectionId,
                status: this.statusCode,
                body,
                headers: this.headers,
            },
        });
    }
}
exports.default = ServerResponse;
//# sourceMappingURL=ServerResponse.js.map