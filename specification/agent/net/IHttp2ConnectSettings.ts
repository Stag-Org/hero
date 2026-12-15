import * as http2 from 'http2';

export default interface IHttp2ConnectSettings {
  // both come from the browser's connection, so a request Hero sends itself has neither
  settings?: http2.Settings;
  localWindowSize?: number;
}
