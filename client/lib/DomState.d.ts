import IDomState, { IDomStateAssertions } from '@stag-org/hero-interfaces/IDomState';
export default class DomState implements IDomState {
    url?: string | RegExp;
    all: (options: IDomStateAssertions) => void;
    constructor(options: IDomState);
}
