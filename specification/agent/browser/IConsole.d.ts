export interface IConsoleEvents {
    'callback-received': {
        id: string;
        name: string;
        payload: string;
    };
    'page-message': IPageConsoleMessage;
}
export interface IPageConsoleMessage {
    level: string;
    text: string;
    url?: string;
    line?: number;
    column?: number;
}
export type ConsoleCallback = (name: string, payload: string) => void;
