import { DOMParser } from 'linkedom';

export default class DetachedElement {
  static #domParser = new DOMParser();

  public static load(outerHTML: string | undefined | null): Element {
    if (!outerHTML) throw new Error('This detached element has no outerHTML');
    return this.#domParser.parseFromString(outerHTML, 'text/html').firstChild;
  }
}
