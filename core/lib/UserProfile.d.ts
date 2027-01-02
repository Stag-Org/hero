import IUserProfile from '@stag-org/hero-interfaces/IUserProfile';
import Page from '@stag-org/unblocked-agent/lib/Page';
import Session from './Session';
export default class UserProfile {
    static export(session: Session): Promise<IUserProfile>;
    /**
     * Chrome only reads an origin's IndexedDB through a document of that origin, so a profile export
     * after the page left the origin had no records (#204). Keep a copy of the records as they change
     * instead, as localStorage is kept from its change events.
     */
    static onIndexedDbChanged(page: Page, securityOrigin: string): void;
    static snapshotIndexedDb(page: Page, securityOrigin: string): Promise<void>;
    private static captureKeyGenerators;
    static installCookies(session: Session): Promise<UserProfile>;
    static installStorage(session: Session, page: Page): Promise<void>;
}
