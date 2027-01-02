"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
class XPathGenerator {
    constructor(domContext) {
        this.domContext = domContext;
    }
    getTagPath(domNode, includeLastTagIndex = true) {
        let path = '';
        do {
            const includeIndices = !path && includeLastTagIndex;
            path = this.getNodeRelativePath(domNode, includeIndices) + path;
            const parentNode = domNode.parentNode;
            if (!parentNode)
                break;
            domNode = parentNode;
        } while (domNode.tagName);
        return path;
    }
    count(path) {
        return `count(${path})`;
    }
    countTagsWithText(tag, text) {
        return `count(//${typeof tag === 'string' ? tag : this.step(tag)}[text()=${literal(text)}])`;
    }
    textContent(path) {
        return `string(${path})`;
    }
    attributeSelector(basePath, domNode) {
        let newPath = basePath;
        if (domNode.attributes) {
            for (const [name, value] of Object.entries(domNode.attributes)) {
                newPath += value === null ? `[not(@${name})]` : `[@${name}=${literal(value)}]`;
            }
        }
        return newPath;
    }
    getIdPath(domNode) {
        return `//${this.step(domNode)}[@id=${literal(domNode.id ?? '')}]`;
    }
    step(node) {
        if (!node.namespaceUri)
            return node.tagName ?? '*';
        const name = node.tagName?.split(':').pop() ?? '';
        return `*[local-name()=${literal(name)} and namespace-uri()=${literal(node.namespaceUri)}]`;
    }
    getNodeRelativePath(domNode, includeTagIndex = true) {
        let nodePath = `/${this.step(domNode)}`;
        const parent = domNode.parentNode;
        if (parent && includeTagIndex) {
            const siblingsOfTag = parent.children.filter(x => x.tagName === domNode.tagName && x.namespaceUri === domNode.namespaceUri);
            if (siblingsOfTag.length > 1) {
                nodePath += `[${siblingsOfTag.indexOf(domNode) + 1}]`;
            }
        }
        return nodePath;
    }
    static createEvaluateExpression(xpaths) {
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
exports.default = XPathGenerator;
function literal(value) {
    if (!value.includes('"'))
        return `"${value}"`;
    if (!value.includes("'"))
        return `'${value}'`;
    const parts = value.split('"').map(part => `"${part}"`);
    return `concat(${parts.join(`, '"', `)})`;
}
//# sourceMappingURL=XPathGenerator.js.map