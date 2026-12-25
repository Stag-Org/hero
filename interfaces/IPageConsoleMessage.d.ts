/**
 * A message a page's own code logged, as Hero reports it when a session sets `pageConsole`.
 */
export default interface IPageConsoleMessage {
    frameId: number;
    type: string;
    message: string;
    location: string;
}
