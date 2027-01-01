import StateMachine from '../../base/StateMachine';
import { IHTMLDataListElement } from '../../base/interfaces/official';
import { HTMLDataListElementGenerator, IHTMLDataListElementProperties } from '../../base/official-klasses/HTMLDataListElement';
import { createSuperHTMLCollection } from '../create';
import { ISuperHTMLCollection } from '../../base/interfaces/super';
import HTMLElement from './HTMLElement';

// tslint:disable:variable-name
export const { getState, setState } = StateMachine<IHTMLDataListElement, IHTMLDataListElementProperties>();
const HTMLDataListElementBaseClass = HTMLDataListElementGenerator(HTMLElement);

export default class HTMLDataListElement extends HTMLDataListElementBaseClass implements IHTMLDataListElement {
  public override get options(): Promise<ISuperHTMLCollection> {
    const { awaitedPath, awaitedOptions } = getState(this);
    return Promise.resolve(createSuperHTMLCollection(awaitedPath.addProperty(this, 'options'), awaitedOptions));
  }

  constructor() {
    super();
  }
}
