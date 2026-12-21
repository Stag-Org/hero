declare global {
    interface Window {
        showReplayStatus(text: string): void;
        overlay(options?: {
            notify?: string;
            hide?: boolean;
        }): void;
        reattachUI(): void;
    }
}
export {};
