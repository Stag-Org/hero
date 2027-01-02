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
exports.default = downloadFile;
exports.httpGet = httpGet;
const stream_1 = require("stream");
const http = __importStar(require("http"));
const https_proxy_agent_1 = require("https-proxy-agent");
const https = __importStar(require("https"));
const url_1 = require("url");
const fs_1 = require("fs");
const utils_1 = require("./utils");
const getProxyForUrl_1 = require("./getProxyForUrl");
function downloadFile(url, destinationPath, progressCallback) {
    const downloaderPromise = (0, utils_1.createPromise)();
    let downloadedBytes = 0;
    let totalBytes = 0;
    const request = httpGet(url, response => {
        if (response.statusCode !== 200) {
            const error = new Error(`Download failed: server returned code ${response.statusCode}. URL: ${url}`);
            // consume response data to free up memory
            response.resume();
            downloaderPromise.reject(error);
            return;
        }
        const file = (0, fs_1.createWriteStream)(destinationPath);
        (0, stream_1.pipeline)(response, file, error => {
            if (error)
                downloaderPromise.reject(error);
            else
                downloaderPromise.resolve();
        });
        totalBytes = parseInt(response.headers['content-length'] ?? '', 10);
        if (progressCallback)
            response.on('data', onData);
    });
    request.once('error', downloaderPromise.reject);
    return downloaderPromise.promise;
    function onData(chunk) {
        downloadedBytes += Buffer.byteLength(chunk);
        progressCallback?.(downloadedBytes, totalBytes);
    }
}
function httpGet(url, response) {
    return follow(url, 0);
    function follow(current, redirects) {
        const options = getRequestOptionsWithProxy(current);
        const httpModule = options.protocol === 'https:' ? https : http;
        const request = httpModule.request(options, (res) => {
            const statusCode = res.statusCode ?? 0;
            if (statusCode >= 300 && statusCode < 400 && res.headers.location) {
                res.resume();
                let next;
                try {
                    if (redirects >= 20)
                        throw new Error('Too many download redirects');
                    const location = new URL(res.headers.location, current);
                    next = follow(location.href, redirects + 1);
                }
                catch (error) {
                    request.emit('error', error);
                    return;
                }
                next.once('error', error => request.emit('error', error));
            }
            else {
                response(res);
            }
        });
        request.end();
        return request;
    }
}
function getRequestOptionsWithProxy(url) {
    const urlParsed = (0, url_1.parse)(url);
    const options = {
        ...urlParsed,
        method: 'GET',
    };
    const proxyURL = (0, getProxyForUrl_1.getProxyForUrl)(url);
    if (proxyURL) {
        if (url.startsWith('http:')) {
            const headers = { Host: new URL(url).host };
            if (proxyURL.username || proxyURL.password) {
                const user = decodeURIComponent(proxyURL.username);
                const password = decodeURIComponent(proxyURL.password);
                headers['Proxy-Authorization'] =
                    'Basic ' + Buffer.from(user + ':' + password).toString('base64');
            }
            return {
                protocol: proxyURL.protocol,
                headers,
                path: urlParsed.href,
                host: proxyURL.hostname,
                port: proxyURL.port,
            };
        }
        // the proxy tunnels the connection: the server's certificate is verified as without a proxy
        options.agent = new https_proxy_agent_1.HttpsProxyAgent(proxyURL);
    }
    return options;
}
//# sourceMappingURL=downloadFile.js.map