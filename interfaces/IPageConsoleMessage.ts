/**
 * A message a page's own code logged, as Hero reports it when a session sets `pageConsole`.
 */
export default interface IPageConsoleMessage {
  // the frame that logged it: the frame showing the document or script it came from, else the main frame
  frameId: number;
  // log, warning, error, info or debug
  type: string;
  // the arguments, formatted by Chrome: an object shows as [object Object]
  message: string;
  // the document or script and the place in it, as url:line:column
  location: string;
}
