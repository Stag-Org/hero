"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const config_1 = require("@double-agent/config");
const IUserAgentToTest_1 = require("@double-agent/config/interfaces/IUserAgentToTest");
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const http = require("http");
const net_1 = require("net");
const Os = require("os");
const Path = require("path");
const path_to_regexp_1 = require("path-to-regexp");
const stream_1 = require("stream");
const promises_1 = require("stream/promises");
const Tar = require("tar");
const url = require("url");
const zlib_1 = require("zlib");
const IAssignment_1 = require("../interfaces/IAssignment");
const buildAllAssignments_1 = require("./buildAllAssignments");
const buildAssignment_1 = require("./buildAssignment");
// user ids name folders: letters, digits, - and _
const userIdPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
// an assignment id is a user id, or "<pickType>-<n>:<userAgentId>" for an over-time session
const assignmentIdPattern = /^[A-Za-z0-9][A-Za-z0-9_:-]{0,199}$/;
const maxRequestBodyBytes = 10 * 1024 * 1024;
const MB = 1028 * 1028;
// a gzipped tar archive with no files: two empty 512-byte blocks
const emptyTarGz = (0, zlib_1.gzipSync)(Buffer.alloc(1024));
class Server {
    constructor(collect, httpServerPort, options = {}) {
        this.activeUsersById = new Map();
        this.routeMetaByRegexp = new Map();
        this.endpointsByRoute = {
            '/': this.createBasicAssignment.bind(this),
            '/create': this.createAssignments.bind(this),
            '/activate/:assignmentId': this.activateAssignment.bind(this),
            '/download': this.downloadAll.bind(this),
            '/download/:assignmentId': this.downloadAssignmentProfiles.bind(this),
            '/finish': this.finishAssignments.bind(this),
            '/favicon.ico': this.sendFavicon.bind(this),
        };
        this.collect = collect;
        this.httpServerPort = httpServerPort;
        const token = options.token ?? config_1.default.collect.controllerToken ?? '';
        this.tokenDigest = token ? sha256(token) : null;
        this.host =
            options.host ?? config_1.default.collect.controllerListenHost ?? (token ? undefined : '127.0.0.1');
        this.dataDir = Path.resolve(options.dataDir ?? Path.join(Os.tmpdir(), 'double-agent-download-data'));
        this.httpServer = new http.Server(this.handleRequest.bind(this));
        Object.keys(this.endpointsByRoute).forEach(route => {
            const keys = [];
            const regexp = (0, path_to_regexp_1.pathToRegexp)(route, keys);
            this.routeMetaByRegexp.set(regexp, { route, keys });
        });
    }
    async start() {
        if (!this.tokenDigest && !isLoopback(this.host)) {
            throw new Error(`collect-controller needs DA_CONTROLLER_TOKEN to listen on ${this.host || 'every interface'}. ` +
                'Set it, or listen on a loopback address (DA_CONTROLLER_LISTEN_HOST=127.0.0.1).');
        }
        await this.prepareDataDir();
        await new Promise((resolve, reject) => {
            this.httpServer.once('error', reject);
            this.httpServer.listen(this.httpServerPort, this.host, () => {
                this.httpServer.off('error', reject);
                this.httpServer.on('error', error => console.log('collect-controller error', error));
                resolve();
            });
        });
        if (!this.tokenDigest) {
            console.log('collect-controller listens on %s only: set DA_CONTROLLER_TOKEN to take requests from other machines', this.host);
        }
    }
    async close() {
        this.httpServer.close();
        await this.collect.shutdown();
    }
    async handleRequest(req, res) {
        try {
            await this.routeRequest(req, res);
        }
        catch (error) {
            console.log('ERROR answering %s', String(req.url).replace(/\n|\r/g, ''), error);
            if (res.headersSent)
                res.destroy();
            else
                sendJson(res, { message: 'Internal Server Error' }, 500);
        }
    }
    async routeRequest(req, res) {
        const requestUrl = url.parse(req.url, true);
        console.log('Assignment %s', `${req.headers.host}${req.url}`);
        if (!this.isAuthorized(req)) {
            return sendJson(res, {
                message: 'Send the collect-controller token: "Authorization: Bearer <DA_CONTROLLER_TOKEN>"',
            }, 401);
        }
        const { query } = requestUrl;
        if (query.dataDir !== undefined || query.userAgentsToTestPath !== undefined) {
            return sendJson(res, {
                message: 'dataDir and userAgentsToTestPath are not accepted: download the profiles (/download), and POST the user agents to test to /create',
            }, 400);
        }
        let endpoint;
        const params = {};
        if (typeof query.userId === 'string')
            params.userId = query.userId;
        if (typeof query.userAgentId === 'string')
            params.userAgentId = query.userAgentId;
        // match endpoint and pull from url parameters
        for (const [regexp, meta] of this.routeMetaByRegexp.entries()) {
            const matches = requestUrl.pathname.match(regexp);
            if (matches) {
                endpoint = this.endpointsByRoute[meta.route];
                meta.keys.forEach((key, index) => {
                    params[key.name] = matches[index + 1];
                });
                break;
            }
        }
        if (!endpoint) {
            return sendJson(res, { message: 'Not Found' }, 404);
        }
        if (params.userId !== undefined && !userIdPattern.test(params.userId)) {
            return sendJson(res, {
                message: 'A userId has 1 to 100 letters, digits, - and _, and starts with a letter or digit',
            }, 400);
        }
        if (params.assignmentId !== undefined && !assignmentIdPattern.test(params.assignmentId)) {
            return sendJson(res, { message: 'Invalid assignmentId' }, 400);
        }
        await endpoint(req, res, params);
    }
    isAuthorized(req) {
        if (!this.tokenDigest)
            return true;
        const match = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
        // both sides are hashed to the same length, so the comparison takes the same time for any token
        const isMatch = (0, crypto_1.timingSafeEqual)(sha256(match?.[1] ?? ''), this.tokenDigest);
        return isMatch && !!match;
    }
    async sendFavicon(_, res) {
        this.favicon ??= await fs_1.promises.readFile(`${__dirname}/../public/favicon.ico`);
        res.writeHead(200, { 'Content-Type': 'image/x-icon' });
        res.end(this.favicon);
    }
    async createBasicAssignment(_, res, params) {
        const { userId } = params;
        if (!userId)
            return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);
        let activeScraper = this.activeUsersById.get(userId);
        if (!activeScraper) {
            activeScraper = createActiveUser(userId);
            activeScraper.isBasic = true;
            this.activeUsersById.set(userId, activeScraper);
        }
        for (const assignment of activeScraper.assignmentsById.values()) {
            const session = this.collect.getSession(assignment.sessionId);
            await this.collect.deleteSession(session);
        }
        const assignment = (0, buildAssignment_1.default)(userId, 0, params.userAgentId);
        activeScraper.assignmentsById = new Map([[assignment.id, assignment]]);
        params.assignmentId = assignment.id.toString();
        await this.activateAssignment(_, res, params);
    }
    async createAssignments(req, res, params) {
        console.log('CREATE ASSIGNMENT');
        const { userId } = params;
        if (!userId) {
            return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);
        }
        if (req.method !== 'POST') {
            return sendJson(res, { message: 'POST the user agents to test as JSON: { "userAgentsToTest": [...] }' }, 405);
        }
        const body = await readJsonBody(req, maxRequestBodyBytes);
        if ('error' in body)
            return sendJson(res, { message: body.error }, body.status);
        const userAgentsToTest = body.value?.userAgentsToTest;
        const invalid = findInvalidUserAgentToTest(userAgentsToTest);
        if (invalid)
            return sendJson(res, { message: invalid }, 400);
        const activeScraper = createActiveUser(userId);
        for (const assignment of await (0, buildAllAssignments_1.default)(userAgentsToTest)) {
            activeScraper.assignmentsById.set(assignment.id, assignment);
        }
        this.activeUsersById.set(userId, activeScraper);
        const assignments = [...activeScraper.assignmentsById.values()].map(assignment => {
            return { ...assignment, pagesByPlugin: undefined };
        });
        sendJson(res, { assignments });
    }
    async activateAssignment(_, res, params) {
        const { userId, assignmentId } = params;
        if (!userId) {
            return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);
        }
        if (!assignmentId) {
            return sendJson(res, { message: 'Please provide a assignmentId header or query param' }, 500);
        }
        const activeScraper = this.activeUsersById.get(userId);
        const assignment = activeScraper?.assignmentsById.get(assignmentId);
        if (!assignment)
            return sendJson(res, { message: 'Assignment not found' }, 500);
        if (assignment.sessionId)
            return sendJson(res, { message: 'Assignment already activated' }, 500);
        const session = await this.collect.createSession(assignment.type, assignment.userAgentId, assignment.userAgentString);
        assignment.sessionId = session.id;
        assignment.pagesByPlugin = session.generatePages();
        session.onSavePluginProfile = (plugin, data, filenameSuffix) => {
            const filename = `${plugin.id}${filenameSuffix ? `--${filenameSuffix}` : ''}`;
            this.saveFile(activeScraper, [...assignmentDirParts(assignment), 'raw-data'], `${filename}.json`, data);
        };
        sendJson(res, { assignment });
    }
    async downloadAssignmentProfiles(_, res, params) {
        const { userId, assignmentId } = params;
        if (!userId)
            return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);
        if (!assignmentId)
            return sendJson(res, { message: 'Please provide a assignmentId header or query param' }, 500);
        const activeScraper = this.activeUsersById.get(userId);
        const assignment = activeScraper?.assignmentsById.get(assignmentId);
        if (!assignment)
            return sendJson(res, { message: 'Assignment not found' }, 500);
        this.saveMetaFiles(activeScraper, assignment);
        await waitForWrites(activeScraper);
        const session = this.collect.getSession(assignment.sessionId);
        try {
            const profilesDir = await this.userPath(activeScraper, ...assignmentDirParts(assignment), 'raw-data');
            await pipeDirToStream(profilesDir, res);
        }
        catch (error) {
            console.error('ERROR sending the profiles of %s', assignmentId, error);
            res.destroy();
        }
        finally {
            await this.collect.deleteSession(session);
            // only this assignment is done: the user's others can still be downloaded (#234)
            activeScraper.assignmentsById.delete(assignmentId);
            const isLastAssignment = activeScraper.assignmentsById.size === 0;
            if (isLastAssignment)
                this.activeUsersById.delete(userId);
            await waitForWrites(activeScraper);
            // what was sent stays on this machine no longer; once the user is gone, nothing can download the rest
            const removePath = isLastAssignment
                ? await this.userPath(activeScraper)
                : await this.userPath(activeScraper, ...assignmentDirParts(assignment));
            await fs_1.promises.rm(removePath, { recursive: true, force: true }).catch(error => console.error('ERROR removing the profiles of %s', assignmentId, error));
        }
    }
    async downloadAll(_, res, params) {
        const { userId } = params;
        if (!userId)
            return sendJson(res, { message: 'Please provide a userId query param' }, 500);
        const activeScraper = this.activeUsersById.get(userId);
        if (!activeScraper) {
            return sendJson(res, { message: `No assignments were found for ${userId}` }, 404);
        }
        for (const assignment of activeScraper.assignmentsById.values()) {
            this.saveMetaFiles(activeScraper, assignment, this.collect.getSession(assignment.sessionId));
        }
        await waitForWrites(activeScraper);
        try {
            await pipeDirToStream(await this.userPath(activeScraper), res);
        }
        catch (error) {
            console.error('ERROR sending the profiles of %s', userId, error);
            res.destroy();
        }
    }
    async finishAssignments(_, res, params) {
        const { userId } = params;
        if (!userId)
            return sendJson(res, { message: 'Please provide a userId header or query param' }, 500);
        const activeScraper = this.activeUsersById.get(userId);
        if (!activeScraper) {
            return sendJson(res, { message: `No assignments were found for ${userId}` }, 500);
        }
        console.log('Finish assignments %s', `${userId}`);
        for (const assignment of activeScraper.assignmentsById.values()) {
            const session = this.collect.getSession(assignment.sessionId);
            await this.collect.deleteSession(session);
        }
        this.activeUsersById.delete(userId);
        // the profiles were downloaded (/download): nothing stays on this machine
        await waitForWrites(activeScraper);
        await fs_1.promises.rm(await this.userPath(activeScraper), { recursive: true, force: true });
        sendJson(res, { finished: true });
    }
    saveMetaFiles(activeScraper, assignment, session) {
        const dirParts = assignmentDirParts(assignment);
        this.saveFile(activeScraper, dirParts, 'assignment.json', assignment);
        // when each page was requested, for how fast a scraper goes over time (paths only: no addresses or hosts)
        if (session?.requests?.length) {
            this.saveFile(activeScraper, dirParts, 'requests.json', session.requests.map(x => ({
                time: x.time,
                path: new URL(x.url, 'https://x').pathname,
                resourceType: x.resourceType,
            })));
        }
        // TODO: We need to save session.json but without the DOM export (and other unneeded data) -- too large
        // this.saveFile(baseDirPath, 'session.json', session.toJSON());
    }
    saveFile(activeScraper, dirParts, fileName, data) {
        const write = this.writeFile(activeScraper, dirParts, fileName, data).catch(error => {
            console.log('ERROR trying to save file', { dirParts, fileName, error });
        });
        activeScraper.pendingWrites.add(write);
        void write.then(() => activeScraper.pendingWrites.delete(write));
    }
    async writeFile(activeScraper, dirParts, fileName, data) {
        const dirPath = await this.userPath(activeScraper, ...dirParts);
        // only this user can read the profiles
        await fs_1.promises.mkdir(dirPath, { recursive: true, mode: 0o700 });
        await this.userPath(activeScraper, ...dirParts);
        const json = JSON.stringify(data, null, 2);
        // greater than 1mb
        if (Buffer.byteLength(json) > 1 * MB)
            fileName += '.gz';
        const filePath = Path.resolve(dirPath, fileName);
        assertInside(dirPath, filePath);
        if (fileName.endsWith('.gz')) {
            await (0, promises_1.pipeline)(new stream_1.PassThrough().end(json), (0, zlib_1.createGzip)(), (0, fs_1.createWriteStream)(filePath, { mode: 0o600 }));
        }
        else {
            await fs_1.promises.writeFile(filePath, json, { mode: 0o600 });
        }
        console.log(`SAVED ${filePath}`);
    }
    // A path in the user's folder. Refuses one outside the data folder, also when links in it point elsewhere.
    async userPath(activeScraper, ...parts) {
        const root = this.realDataDir ?? this.dataDir;
        const path = Path.resolve(root, activeScraper.id, ...parts);
        assertInside(root, path);
        const realPath = await fs_1.promises.realpath(path).catch(() => null);
        if (realPath)
            assertInside(root, realPath);
        return path;
    }
    // Empties the data folder (what an earlier run left) and lets only this user read it.
    async prepareDataDir() {
        await fs_1.promises.rm(this.dataDir, { recursive: true, force: true });
        await fs_1.promises.mkdir(this.dataDir, { recursive: true, mode: 0o700 });
        const stats = await fs_1.promises.lstat(this.dataDir);
        if (!stats.isDirectory() || (process.getuid && stats.uid !== process.getuid())) {
            throw new Error(`${this.dataDir} must be a folder that this user owns`);
        }
        await fs_1.promises.chmod(this.dataDir, 0o700);
        this.realDataDir = await fs_1.promises.realpath(this.dataDir);
    }
}
exports.default = Server;
function createActiveUser(id) {
    return { id, assignmentsById: new Map(), pendingWrites: new Set() };
}
async function waitForWrites(activeScraper) {
    // a write can start while others finish
    while (activeScraper.pendingWrites.size)
        await Promise.all([...activeScraper.pendingWrites]);
}
function sha256(value) {
    return (0, crypto_1.createHash)('sha256').update(value).digest();
}
function isLoopback(host) {
    if (!host)
        return false;
    if (host === 'localhost' || host === '::1')
        return true;
    const ipv4 = host.replace(/^::ffff:/, '');
    return (0, net_1.isIP)(ipv4) === 4 && ipv4.startsWith('127.');
}
function assertInside(root, path) {
    if (path !== root && !path.startsWith(`${root}${Path.sep}`)) {
        throw new Error(`${path} is outside ${root}`);
    }
}
function isId(value) {
    return typeof value === 'string' && userIdPattern.test(value);
}
function findInvalidUserAgentToTest(userAgentsToTest) {
    if (!Array.isArray(userAgentsToTest) || !userAgentsToTest.length) {
        return 'userAgentsToTest must be a list of user agents';
    }
    const pickTypes = Object.values(IUserAgentToTest_1.UserAgentToTestPickType);
    for (const userAgent of userAgentsToTest) {
        if (!userAgent || typeof userAgent !== 'object')
            return 'Each user agent to test is an object';
        if (!isId(userAgent.operatingSystemId) || !isId(userAgent.browserId)) {
            return 'operatingSystemId and browserId have letters, digits, - and _';
        }
        if (typeof userAgent.string !== 'string')
            return 'Each user agent to test needs its string';
        if (!Array.isArray(userAgent.pickTypes) ||
            userAgent.pickTypes.some(x => !pickTypes.includes(x))) {
            return `pickTypes may hold ${pickTypes.join(' and ')}`;
        }
        const usage = userAgent.usagePercent;
        if (!usage || typeof usage !== 'object' || pickTypes.some(x => !Number.isFinite(usage[x]))) {
            return `usagePercent needs a number for ${pickTypes.join(' and ')}`;
        }
    }
    return null;
}
// Reads a JSON body of at most maxBytes. A larger one is read to its end and dropped, so the caller gets the answer.
function readJsonBody(req, maxBytes) {
    return new Promise(resolve => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size <= maxBytes)
                chunks.push(chunk);
            else
                chunks.length = 0;
        });
        req.once('end', () => {
            if (size > maxBytes) {
                resolve({ error: `The body is over ${maxBytes} bytes`, status: 413 });
                return;
            }
            try {
                resolve({ value: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
            }
            catch {
                resolve({ error: 'The body is not JSON', status: 400 });
            }
        });
        req.once('error', () => resolve({ error: 'The body could not be read', status: 400 }));
    });
}
function sendJson(res, json, status = 200) {
    res.writeHead(status, {
        'content-type': 'application/json',
    });
    res.end(JSON.stringify(json));
}
function assignmentDirParts(assignment) {
    const isIndividual = assignment.type === IAssignment_1.AssignmentType.Individual;
    const folder = (isIndividual ? assignment.type : `${assignment.type}-${assignment.pickType}`).toLowerCase();
    return [folder, assignment.id];
}
async function pipeDirToStream(dirPath, res) {
    const entries = (await fs_1.promises.readdir(dirPath).catch(() => [])).filter(x => !x.startsWith('.'));
    res.writeHead(200, { 'content-type': 'application/gzip' });
    if (!entries.length) {
        res.end(emptyTarGz);
        return;
    }
    await (0, promises_1.pipeline)(Tar.create({
        gzip: true,
        cwd: dirPath,
        portable: true,
        filter: path => !path.startsWith('.'),
    }, entries), res);
}
//# sourceMappingURL=Server.js.map