"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("@double-agent/config");
const fs_1 = require("fs");
const node_fetch_1 = require("node-fetch");
const qs = require("querystring");
const Tar = require("tar");
class AssignmentsClient {
    constructor(userId) {
        this.userId = userId;
        this.baseUrl = config_1.default.runner.assignmentsHost;
        this.token = config_1.default.runner.controllerToken;
    }
    async downloadAssignmentProfiles(assignmentId, filesDir) {
        const filesStream = await this.get(`/download/${assignmentId}`, {
            userId: this.userId,
        });
        await fs_1.promises.mkdir(filesDir, { recursive: true }).catch(() => null);
        await new Promise((resolve, reject) => {
            filesStream
                .pipe(Tar.extract({
                cwd: filesDir,
                preserveOwner: false,
            }))
                .on('finish', resolve)
                .on('error', reject);
        });
    }
    /**
     * Downloads the profiles of all this user's assignments into filesDir (individual/<id>/raw-data/..., and
     * overtime-<pickType>/<id>/...).
     */
    async downloadAll(filesDir) {
        const filesStream = await this.get(`/download`, { userId: this.userId });
        await fs_1.promises.mkdir(filesDir, { recursive: true }).catch(() => null);
        await new Promise((resolve, reject) => {
            filesStream
                .pipe(Tar.extract({
                cwd: filesDir,
                preserveOwner: false,
            }))
                .on('finish', resolve)
                .on('error', reject);
        });
    }
    async activate(assignmentId) {
        const result = await this.get(`/activate/${assignmentId}`, {
            userId: this.userId,
        });
        return result.assignment;
    }
    /**
     * Create and activate a single assignment. Its profiles stay with collect-controller until they are downloaded
     * (downloadAssignmentProfiles or downloadAll).
     */
    async createSingleUserAgentIdAssignment(userAgentId) {
        const { assignment } = await this.get('/', {
            userId: this.userId,
            userAgentId,
        });
        return assignment;
    }
    /**
     * Creates an assignment for each user agent in the file (and the over-time sessions). The file is read here and
     * its contents sent, so collect-controller can run on another machine.
     */
    async start(params) {
        const userAgentsToTest = JSON.parse(await fs_1.promises.readFile(params.userAgentsToTestPath, 'utf8'));
        const result = await this.request('/create', { userId: this.userId }, { userAgentsToTest });
        return result.assignments;
    }
    async finish() {
        await this.get('/finish', { userId: this.userId });
    }
    get(path, params) {
        return this.request(path, params);
    }
    async request(path, params, jsonBody) {
        const paramStrs = qs.stringify(params);
        const headers = {};
        if (this.token)
            headers.authorization = `Bearer ${this.token}`;
        if (jsonBody !== undefined)
            headers['content-type'] = 'application/json';
        const res = await (0, node_fetch_1.default)(`${this.baseUrl}${path}?${paramStrs}`, {
            method: jsonBody === undefined ? 'GET' : 'POST',
            headers,
            body: jsonBody === undefined ? undefined : JSON.stringify(jsonBody),
        });
        const contentType = res.headers.get('content-type');
        if (contentType === 'application/json') {
            const data = (await res.json());
            if (res.status >= 400) {
                throw new Error(data.message);
            }
            return data;
        }
        if (res.status >= 400) {
            throw new Error(`collect-controller answered ${res.status} to ${path}`);
        }
        return res.body;
    }
}
exports.default = AssignmentsClient;
//# sourceMappingURL=AssignmentsClient.js.map