export default interface IGotoOptions {
    timeoutMs?: number;
    referrer?: string;
    /**
     * Wait out a challenge page (eg, Cloudflare's "Just a moment...") before resolving, and resolve with the page
     * behind it. A widget's checkbox is clicked at most once. Off by default. Pass { timeoutMs } to change how long
     * to wait for the challenge (30 seconds by default).
     */
    handleChallenges?: boolean | {
        timeoutMs?: number;
    };
}
