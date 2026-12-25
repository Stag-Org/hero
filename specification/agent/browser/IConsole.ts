export interface IConsoleEvents {
  'callback-received': { id: string; name: string; payload: string };
  // a message the page's own code logged, relayed only once relayPageMessages is set
  'page-message': IPageConsoleMessage;
}

export interface IPageConsoleMessage {
  // log, warning, error, info or debug
  level: string;
  text: string;
  url?: string;
  line?: number;
  column?: number;
}

export type ConsoleCallback = (name: string, payload: string) => void;
