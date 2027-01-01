import DomNode from './DomNode';
import { IDomFrameContext } from './DomRebuilder';

export default class XPathGenerator {
  constructor(readonly domContext: IDomFrameContext) {}

  getTagPath(domNode: DomNode, includeLastTagIndex = true): string {
    let path = '';
    do {
      const includeIndices = !path && includeLastTagIndex;
      path = this.getNodeRelativePath(domNode, includeIndices) + path;

      const parentNode = domNode.parentNode;
      if (!parentNode) break;
      domNode = parentNode;
    } while (domNode.tagName);
    return path;
  }

  count(path: string): string {
    return `count(${path})`;
  }

  countTagsWithText(tag: string | DomNode, text: string): string {
    return `count(//${typeof tag === 'string' ? tag : this.step(tag)}[text()=${literal(text)}])`;
  }

  textContent(path: string): string {
    return `string(${path})`;
  }

  attributeSelector(basePath: string, domNode: DomNode): string {
    let newPath = basePath;
    if (domNode.attributes) {
      for (const [name, value] of Object.entries(domNode.attributes)) {
        newPath += value === null ? `[not(@${name})]` : `[@${name}=${literal(value)}]`;
      }
    }
    return newPath;
  }

  getIdPath(domNode: DomNode): string {
    return `//${this.step(domNode)}[@id=${literal(domNode.id ?? '')}]`;
  }

  private step(node: DomNode): string {
    if (!node.namespaceUri) return node.tagName ?? '*';
    const name = node.tagName?.split(':').pop() ?? '';
    return `*[local-name()=${literal(name)} and namespace-uri()=${literal(node.namespaceUri)}]`;
  }

  private getNodeRelativePath(domNode: DomNode, includeTagIndex = true): string {
    let nodePath = `/${this.step(domNode)}`;
    const parent = domNode.parentNode;
    if (parent && includeTagIndex) {
      const siblingsOfTag = parent.children.filter(
        x => x.tagName === domNode.tagName && x.namespaceUri === domNode.namespaceUri,
      );
      if (siblingsOfTag.length > 1) {
        nodePath += `[${siblingsOfTag.indexOf(domNode) + 1}]`;
      }
    }
    return nodePath;
  }

  static createEvaluateExpression(xpaths: string[]): string {
    return `${JSON.stringify(xpaths)}.map(query => {
    try {
      const result = document.evaluate(query, document);
      if (result.resultType === XPathResult.NUMBER_TYPE) return result.numberValue;
      else if (result.resultType === XPathResult.BOOLEAN_TYPE) return result.booleanValue;
      else if (result.resultType === XPathResult.STRING_TYPE) return result.stringValue;
    } catch(err) {
      return err.message;
    }
})`;
  }
}

function literal(value: string): string {
  if (!value.includes('"')) return `"${value}"`;
  if (!value.includes("'")) return `'${value}'`;
  const parts = value.split('"').map(part => `"${part}"`);
  return `concat(${parts.join(`, '"', `)})`;
}
