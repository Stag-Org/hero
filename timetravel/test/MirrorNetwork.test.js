"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const MirrorNetwork_1 = require("../lib/MirrorNetwork");
function resource(id, url, contentType) {
    return {
        id,
        tabId: 1,
        frameId: 1,
        url,
        method: 'GET',
        type: 'Image',
        statusCode: 200,
        contentType,
        hasResponse: true,
    };
}
function requestFor(url, resourceType = 'Image') {
    return {
        requestId: `request-${url}`,
        resourceType,
        request: { url, method: 'GET', headers: {} },
    };
}
describe('MirrorNetwork', () => {
    it('answers the last recorded response of a URL when each response is used once (#203)', async () => {
        const network = new MirrorNetwork_1.default({
            ignoreJavascriptRequests: true,
            useResourcesOnce: true,
            loadResourceDetails: () => ({
                body: Buffer.from('image bytes'),
                headers: { 'Content-Type': 'image/png' },
                statusCode: 200,
            }),
        });
        const url = 'https://site.test/image.png';
        network.addResource(resource(1, url, 'image/png'));
        network.addResource(resource(2, url, 'image/png'));
        for (let i = 0; i < 2; i += 1) {
            const response = await network.mirrorNetworkRequests(requestFor(url));
            expect(response.responseCode).toBe(200);
            expect(Buffer.from(response.body ?? '', 'base64').toString()).toBe('image bytes');
        }
        // all used: a third request is not found
        await expect(network.mirrorNetworkRequests(requestFor(url))).resolves.toMatchObject({
            responseCode: 404,
        });
    });
    it('blanks a JSON response by its own content type when it is the last one (#203)', async () => {
        const loadResourceDetails = jest.fn();
        const network = new MirrorNetwork_1.default({
            ignoreJavascriptRequests: true,
            useResourcesOnce: true,
            loadResourceDetails,
        });
        const url = 'https://site.test/data';
        network.addResource(resource(1, url, 'application/json'));
        const response = await network.mirrorNetworkRequests(requestFor(url, 'Fetch'));
        expect(response).toMatchObject({
            responseCode: 200,
            body: '',
            responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        });
        expect(loadResourceDetails).not.toHaveBeenCalled();
    });
});
//# sourceMappingURL=MirrorNetwork.test.js.map