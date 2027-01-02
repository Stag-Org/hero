export interface ICookie {
    name: string;
    value: string;
    domain?: string;
    url?: string;
    path?: string;
    expires?: string;
    httpOnly?: boolean;
    secure?: boolean;
    sameParty?: boolean;
    /** Preserve partition boundaries on browsers using either CDP representation. */
    partitionKey?: string | {
        topLevelSite: string;
        hasCrossSiteAncestor: boolean;
    };
    partitionKeyOpaque?: boolean;
    sameSite?: 'Strict' | 'Lax' | 'None';
}
