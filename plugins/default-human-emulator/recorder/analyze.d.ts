export interface IRecordedEvent {
    type: string;
    t: number;
    isTrusted: boolean;
    target?: string;
    [key: string]: any;
}
export interface IInputRecording {
    version: number;
    complete: boolean;
    environment: {
        device: string;
        userAgent: string;
        platform: string;
        devicePixelRatio: number;
        window: {
            screenX: number;
            screenY: number;
            outerWidth: number;
            innerWidth: number;
        };
        [key: string]: any;
    };
    events: IRecordedEvent[];
    source?: string;
}
export type IFeatures = Record<string, string>;
export declare function quantiles(values: number[], qs?: number[]): number[];
export declare function summarize(recording: IInputRecording): IFeatures;
export declare function toMarkdown(recordings: {
    name: string;
    recording: IInputRecording;
}[]): string;
