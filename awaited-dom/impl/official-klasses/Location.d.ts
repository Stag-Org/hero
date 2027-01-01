import { ILocation } from '../../base/interfaces/official';
import { ILocationProperties } from '../../base/official-klasses/Location';
export declare const { getState, setState }: {
    getState: (instance: ILocation) => ILocationProperties;
    setState: (instance: ILocation, properties: Partial<ILocationProperties>) => void;
};
declare const LocationBaseClass: {
    new (): {
        get hash(): Promise<string> | any;
        set hash(value: string | any);
        get host(): Promise<string> | any;
        set host(value: string | any);
        get hostname(): Promise<string> | any;
        set hostname(value: string | any);
        get href(): Promise<string> | any;
        set href(value: string | any);
        get origin(): Promise<string>;
        get pathname(): Promise<string> | any;
        set pathname(value: string | any);
        get port(): Promise<string> | any;
        set port(value: string | any);
        get protocol(): Promise<string> | any;
        set protocol(value: string | any);
        get search(): Promise<string> | any;
        set search(value: string | any);
        assign(url: string): Promise<void>;
        reload(): Promise<void>;
        replace(url: string): Promise<void>;
        toString(): Promise<string>;
    };
};
export default class Location extends LocationBaseClass implements ILocation {
}
export {};
