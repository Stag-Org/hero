import type { IDomChangeEvent } from '@stag-org/hero-interfaces/IDomChangeEvent';
import type { IMouseEvent } from '@stag-org/hero-interfaces/IMouseEvent';
import type { IFocusEvent } from '@stag-org/hero-interfaces/IFocusEvent';
import type { IScrollEvent } from '@stag-org/hero-interfaces/IScrollEvent';
import type { ILoadEvent } from '@stag-org/hero-interfaces/ILoadEvent';
import type ITypeSerializer from '@stag-org/commons/interfaces/ITypeSerializer';
declare global {
    let TypeSerializer: ITypeSerializer;
    interface Window {
        extractDomChanges(): PageRecorderResultSet;
        flushPageRecorder(id: string): void;
        checkForShadowRoot(path: {
            localName: string;
            id: string;
            index: number;
            hasShadowHost: boolean;
        }[]): void;
        listenToInteractionEvents(): void;
        trackElement(element: Element): void;
        doNotTrackElement(element: Element): void;
    }
}
export type PageRecorderResultSet = [
    IDomChangeEvent[],
    IMouseEvent[],
    IFocusEvent[],
    IScrollEvent[],
    ILoadEvent[],
    string?
];
