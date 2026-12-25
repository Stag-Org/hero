"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.setState = void 0;
exports.createAbstractRange = createAbstractRange;
exports.createAttr = createAttr;
exports.createAudioTrack = createAudioTrack;
exports.createAudioTrackList = createAudioTrackList;
exports.createBlob = createBlob;
exports.createCSSRule = createCSSRule;
exports.createCSSRuleList = createCSSRuleList;
exports.createCSSStyleDeclaration = createCSSStyleDeclaration;
exports.createCSSStyleSheet = createCSSStyleSheet;
exports.createCaretPosition = createCaretPosition;
exports.createCharacterData = createCharacterData;
exports.createDOMImplementation = createDOMImplementation;
exports.createDOMParser = createDOMParser;
exports.createDOMRect = createDOMRect;
exports.createDOMRectList = createDOMRectList;
exports.createDOMRectReadOnly = createDOMRectReadOnly;
exports.createDOMTokenList = createDOMTokenList;
exports.createDocument = createDocument;
exports.createDocumentFragment = createDocumentFragment;
exports.createDocumentType = createDocumentType;
exports.createElement = createElement;
exports.createFeaturePolicy = createFeaturePolicy;
exports.createFile = createFile;
exports.createFileList = createFileList;
exports.createHTMLAnchorElement = createHTMLAnchorElement;
exports.createHTMLAreaElement = createHTMLAreaElement;
exports.createHTMLAudioElement = createHTMLAudioElement;
exports.createHTMLBRElement = createHTMLBRElement;
exports.createHTMLBaseElement = createHTMLBaseElement;
exports.createHTMLBodyElement = createHTMLBodyElement;
exports.createHTMLButtonElement = createHTMLButtonElement;
exports.createHTMLCanvasElement = createHTMLCanvasElement;
exports.createHTMLCollection = createHTMLCollection;
exports.createHTMLCollectionBase = createHTMLCollectionBase;
exports.createHTMLDListElement = createHTMLDListElement;
exports.createHTMLDataElement = createHTMLDataElement;
exports.createHTMLDataListElement = createHTMLDataListElement;
exports.createHTMLDetailsElement = createHTMLDetailsElement;
exports.createHTMLDialogElement = createHTMLDialogElement;
exports.createHTMLDirectoryElement = createHTMLDirectoryElement;
exports.createHTMLDivElement = createHTMLDivElement;
exports.createHTMLDocument = createHTMLDocument;
exports.createHTMLElement = createHTMLElement;
exports.createHTMLEmbedElement = createHTMLEmbedElement;
exports.createHTMLFieldSetElement = createHTMLFieldSetElement;
exports.createHTMLFontElement = createHTMLFontElement;
exports.createHTMLFormControlsCollection = createHTMLFormControlsCollection;
exports.createHTMLFormElement = createHTMLFormElement;
exports.createHTMLFrameElement = createHTMLFrameElement;
exports.createHTMLFrameSetElement = createHTMLFrameSetElement;
exports.createHTMLHRElement = createHTMLHRElement;
exports.createHTMLHeadElement = createHTMLHeadElement;
exports.createHTMLHeadingElement = createHTMLHeadingElement;
exports.createHTMLHtmlElement = createHTMLHtmlElement;
exports.createHTMLIFrameElement = createHTMLIFrameElement;
exports.createHTMLImageElement = createHTMLImageElement;
exports.createHTMLInputElement = createHTMLInputElement;
exports.createHTMLLIElement = createHTMLLIElement;
exports.createHTMLLabelElement = createHTMLLabelElement;
exports.createHTMLLegendElement = createHTMLLegendElement;
exports.createHTMLLinkElement = createHTMLLinkElement;
exports.createHTMLMapElement = createHTMLMapElement;
exports.createHTMLMediaElement = createHTMLMediaElement;
exports.createHTMLMetaElement = createHTMLMetaElement;
exports.createHTMLMeterElement = createHTMLMeterElement;
exports.createHTMLModElement = createHTMLModElement;
exports.createHTMLOListElement = createHTMLOListElement;
exports.createHTMLObjectElement = createHTMLObjectElement;
exports.createHTMLOptGroupElement = createHTMLOptGroupElement;
exports.createHTMLOptionElement = createHTMLOptionElement;
exports.createHTMLOptionsCollection = createHTMLOptionsCollection;
exports.createHTMLParagraphElement = createHTMLParagraphElement;
exports.createHTMLParamElement = createHTMLParamElement;
exports.createHTMLPreElement = createHTMLPreElement;
exports.createHTMLProgressElement = createHTMLProgressElement;
exports.createHTMLQuoteElement = createHTMLQuoteElement;
exports.createHTMLScriptElement = createHTMLScriptElement;
exports.createHTMLSelectElement = createHTMLSelectElement;
exports.createHTMLSlotElement = createHTMLSlotElement;
exports.createHTMLSourceElement = createHTMLSourceElement;
exports.createHTMLSpanElement = createHTMLSpanElement;
exports.createHTMLStyleElement = createHTMLStyleElement;
exports.createHTMLTableCaptionElement = createHTMLTableCaptionElement;
exports.createHTMLTableCellElement = createHTMLTableCellElement;
exports.createHTMLTableColElement = createHTMLTableColElement;
exports.createHTMLTableElement = createHTMLTableElement;
exports.createHTMLTableRowElement = createHTMLTableRowElement;
exports.createHTMLTableSectionElement = createHTMLTableSectionElement;
exports.createHTMLTemplateElement = createHTMLTemplateElement;
exports.createHTMLTextAreaElement = createHTMLTextAreaElement;
exports.createHTMLTimeElement = createHTMLTimeElement;
exports.createHTMLTitleElement = createHTMLTitleElement;
exports.createHTMLTrackElement = createHTMLTrackElement;
exports.createHTMLUListElement = createHTMLUListElement;
exports.createHTMLVideoElement = createHTMLVideoElement;
exports.createHeaders = createHeaders;
exports.createImageBitmap = createImageBitmap;
exports.createLocation = createLocation;
exports.createMediaError = createMediaError;
exports.createMediaKeys = createMediaKeys;
exports.createMediaList = createMediaList;
exports.createMediaStream = createMediaStream;
exports.createNamedNodeMap = createNamedNodeMap;
exports.createNode = createNode;
exports.createNodeList = createNodeList;
exports.createOffscreenCanvas = createOffscreenCanvas;
exports.createRadioNodeList = createRadioNodeList;
exports.createRange = createRange;
exports.createRequest = createRequest;
exports.createResponse = createResponse;
exports.createSelection = createSelection;
exports.createShadowRoot = createShadowRoot;
exports.createStorage = createStorage;
exports.createStyleSheet = createStyleSheet;
exports.createText = createText;
exports.createTextTrack = createTextTrack;
exports.createTextTrackCue = createTextTrackCue;
exports.createTextTrackCueList = createTextTrackCueList;
exports.createTextTrackList = createTextTrackList;
exports.createTimeRanges = createTimeRanges;
exports.createValidityState = createValidityState;
exports.createVideoPlaybackQuality = createVideoPlaybackQuality;
exports.createVideoTrack = createVideoTrack;
exports.createVideoTrackList = createVideoTrackList;
exports.createXMLSerializer = createXMLSerializer;
exports.createXPathEvaluator = createXPathEvaluator;
exports.createXPathExpression = createXPathExpression;
exports.createXPathResult = createXPathResult;
exports.createSuperDocument = createSuperDocument;
exports.createSuperElement = createSuperElement;
exports.createSuperNode = createSuperNode;
exports.createSuperNodeList = createSuperNodeList;
exports.createSuperHTMLCollection = createSuperHTMLCollection;
exports.createSuperText = createSuperText;
exports.createSuperHTMLElement = createSuperHTMLElement;
exports.createSuperStyleSheet = createSuperStyleSheet;
const StateMachine_1 = __importDefault(require("../base/StateMachine"));
({ setState: exports.setState } = (0, StateMachine_1.default)());
function createAbstractRange(awaitedPath, awaitedOptions) {
    const AbstractRange = require('./official-klasses/AbstractRange').default; // tslint:disable-line:variable-name
    const instance = new AbstractRange();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createAttr(awaitedPath, awaitedOptions) {
    const Attr = require('./official-klasses/Attr').default; // tslint:disable-line:variable-name
    const instance = new Attr();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createAudioTrack(awaitedPath, awaitedOptions) {
    const AudioTrack = require('./official-klasses/AudioTrack').default; // tslint:disable-line:variable-name
    const instance = new AudioTrack();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createAudioTrackList(awaitedPath, awaitedOptions) {
    const AudioTrackList = require('./official-klasses/AudioTrackList').default; // tslint:disable-line:variable-name
    const instance = new AudioTrackList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createBlob(awaitedPath, awaitedOptions) {
    const Blob = require('./official-klasses/Blob').default; // tslint:disable-line:variable-name
    const instance = new Blob();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createCSSRule(awaitedPath, awaitedOptions) {
    const CSSRule = require('./official-klasses/CSSRule').default; // tslint:disable-line:variable-name
    const instance = new CSSRule();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createCSSRuleList(awaitedPath, awaitedOptions) {
    const CSSRuleList = require('./official-klasses/CSSRuleList').default; // tslint:disable-line:variable-name
    const instance = new CSSRuleList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createCSSStyleDeclaration(awaitedPath, awaitedOptions) {
    const CSSStyleDeclaration = require('./official-klasses/CSSStyleDeclaration').default; // tslint:disable-line:variable-name
    const instance = new CSSStyleDeclaration();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createCSSStyleSheet(awaitedPath, awaitedOptions) {
    const CSSStyleSheet = require('./official-klasses/CSSStyleSheet').default; // tslint:disable-line:variable-name
    const instance = new CSSStyleSheet();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createCaretPosition(awaitedPath, awaitedOptions) {
    const CaretPosition = require('./official-klasses/CaretPosition').default; // tslint:disable-line:variable-name
    const instance = new CaretPosition();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createCharacterData(awaitedPath, awaitedOptions) {
    const CharacterData = require('./official-klasses/CharacterData').default; // tslint:disable-line:variable-name
    const instance = new CharacterData();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDOMImplementation(awaitedPath, awaitedOptions) {
    const DOMImplementation = require('./official-klasses/DOMImplementation').default; // tslint:disable-line:variable-name
    const instance = new DOMImplementation();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDOMParser(awaitedPath, awaitedOptions) {
    const DOMParser = require('./official-klasses/DOMParser').default; // tslint:disable-line:variable-name
    const instance = new DOMParser();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDOMRect(awaitedPath, awaitedOptions) {
    const DOMRect = require('./official-klasses/DOMRect').default; // tslint:disable-line:variable-name
    const instance = new DOMRect();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDOMRectList(awaitedPath, awaitedOptions) {
    const DOMRectList = require('./official-klasses/DOMRectList').default; // tslint:disable-line:variable-name
    const instance = new DOMRectList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDOMRectReadOnly(awaitedPath, awaitedOptions) {
    const DOMRectReadOnly = require('./official-klasses/DOMRectReadOnly').default; // tslint:disable-line:variable-name
    const instance = new DOMRectReadOnly();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDOMTokenList(awaitedPath, awaitedOptions) {
    const DOMTokenList = require('./official-klasses/DOMTokenList').default; // tslint:disable-line:variable-name
    const instance = new DOMTokenList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDocument(awaitedPath, awaitedOptions) {
    const Document = require('./official-klasses/Document').default; // tslint:disable-line:variable-name
    const instance = new Document();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDocumentFragment(awaitedPath, awaitedOptions) {
    const DocumentFragment = require('./official-klasses/DocumentFragment').default; // tslint:disable-line:variable-name
    const instance = new DocumentFragment();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createDocumentType(awaitedPath, awaitedOptions) {
    const DocumentType = require('./official-klasses/DocumentType').default; // tslint:disable-line:variable-name
    const instance = new DocumentType();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createElement(awaitedPath, awaitedOptions) {
    const Element = require('./official-klasses/Element').default; // tslint:disable-line:variable-name
    const instance = new Element();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createFeaturePolicy(awaitedPath, awaitedOptions) {
    const FeaturePolicy = require('./official-klasses/FeaturePolicy').default; // tslint:disable-line:variable-name
    const instance = new FeaturePolicy();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createFile(awaitedPath, awaitedOptions) {
    const File = require('./official-klasses/File').default; // tslint:disable-line:variable-name
    const instance = new File();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createFileList(awaitedPath, awaitedOptions) {
    const FileList = require('./official-klasses/FileList').default; // tslint:disable-line:variable-name
    const instance = new FileList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLAnchorElement(awaitedPath, awaitedOptions) {
    const HTMLAnchorElement = require('./official-klasses/HTMLAnchorElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLAnchorElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLAreaElement(awaitedPath, awaitedOptions) {
    const HTMLAreaElement = require('./official-klasses/HTMLAreaElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLAreaElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLAudioElement(awaitedPath, awaitedOptions) {
    const HTMLAudioElement = require('./official-klasses/HTMLAudioElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLAudioElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLBRElement(awaitedPath, awaitedOptions) {
    const HTMLBRElement = require('./official-klasses/HTMLBRElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLBRElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLBaseElement(awaitedPath, awaitedOptions) {
    const HTMLBaseElement = require('./official-klasses/HTMLBaseElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLBaseElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLBodyElement(awaitedPath, awaitedOptions) {
    const HTMLBodyElement = require('./official-klasses/HTMLBodyElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLBodyElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLButtonElement(awaitedPath, awaitedOptions) {
    const HTMLButtonElement = require('./official-klasses/HTMLButtonElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLButtonElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLCanvasElement(awaitedPath, awaitedOptions) {
    const HTMLCanvasElement = require('./official-klasses/HTMLCanvasElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLCanvasElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLCollection(awaitedPath, awaitedOptions) {
    const HTMLCollection = require('./official-klasses/HTMLCollection').default; // tslint:disable-line:variable-name
    const instance = new HTMLCollection();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLCollectionBase(awaitedPath, awaitedOptions) {
    const HTMLCollectionBase = require('./official-klasses/HTMLCollectionBase').default; // tslint:disable-line:variable-name
    const instance = new HTMLCollectionBase();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLDListElement(awaitedPath, awaitedOptions) {
    const HTMLDListElement = require('./official-klasses/HTMLDListElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLDListElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLDataElement(awaitedPath, awaitedOptions) {
    const HTMLDataElement = require('./official-klasses/HTMLDataElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLDataElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLDataListElement(awaitedPath, awaitedOptions) {
    const HTMLDataListElement = require('./official-klasses/HTMLDataListElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLDataListElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLDetailsElement(awaitedPath, awaitedOptions) {
    const HTMLDetailsElement = require('./official-klasses/HTMLDetailsElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLDetailsElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLDialogElement(awaitedPath, awaitedOptions) {
    const HTMLDialogElement = require('./official-klasses/HTMLDialogElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLDialogElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLDirectoryElement(awaitedPath, awaitedOptions) {
    const HTMLDirectoryElement = require('./official-klasses/HTMLDirectoryElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLDirectoryElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLDivElement(awaitedPath, awaitedOptions) {
    const HTMLDivElement = require('./official-klasses/HTMLDivElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLDivElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLDocument(awaitedPath, awaitedOptions) {
    const HTMLDocument = require('./official-klasses/HTMLDocument').default; // tslint:disable-line:variable-name
    const instance = new HTMLDocument();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLElement(awaitedPath, awaitedOptions) {
    const HTMLElement = require('./official-klasses/HTMLElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLEmbedElement(awaitedPath, awaitedOptions) {
    const HTMLEmbedElement = require('./official-klasses/HTMLEmbedElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLEmbedElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLFieldSetElement(awaitedPath, awaitedOptions) {
    const HTMLFieldSetElement = require('./official-klasses/HTMLFieldSetElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLFieldSetElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLFontElement(awaitedPath, awaitedOptions) {
    const HTMLFontElement = require('./official-klasses/HTMLFontElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLFontElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLFormControlsCollection(awaitedPath, awaitedOptions) {
    const HTMLFormControlsCollection = require('./official-klasses/HTMLFormControlsCollection').default; // tslint:disable-line:variable-name
    const instance = new HTMLFormControlsCollection();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLFormElement(awaitedPath, awaitedOptions) {
    const HTMLFormElement = require('./official-klasses/HTMLFormElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLFormElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLFrameElement(awaitedPath, awaitedOptions) {
    const HTMLFrameElement = require('./official-klasses/HTMLFrameElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLFrameElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLFrameSetElement(awaitedPath, awaitedOptions) {
    const HTMLFrameSetElement = require('./official-klasses/HTMLFrameSetElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLFrameSetElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLHRElement(awaitedPath, awaitedOptions) {
    const HTMLHRElement = require('./official-klasses/HTMLHRElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLHRElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLHeadElement(awaitedPath, awaitedOptions) {
    const HTMLHeadElement = require('./official-klasses/HTMLHeadElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLHeadElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLHeadingElement(awaitedPath, awaitedOptions) {
    const HTMLHeadingElement = require('./official-klasses/HTMLHeadingElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLHeadingElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLHtmlElement(awaitedPath, awaitedOptions) {
    const HTMLHtmlElement = require('./official-klasses/HTMLHtmlElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLHtmlElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLIFrameElement(awaitedPath, awaitedOptions) {
    const HTMLIFrameElement = require('./official-klasses/HTMLIFrameElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLIFrameElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLImageElement(awaitedPath, awaitedOptions) {
    const HTMLImageElement = require('./official-klasses/HTMLImageElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLImageElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLInputElement(awaitedPath, awaitedOptions) {
    const HTMLInputElement = require('./official-klasses/HTMLInputElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLInputElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLLIElement(awaitedPath, awaitedOptions) {
    const HTMLLIElement = require('./official-klasses/HTMLLIElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLLIElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLLabelElement(awaitedPath, awaitedOptions) {
    const HTMLLabelElement = require('./official-klasses/HTMLLabelElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLLabelElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLLegendElement(awaitedPath, awaitedOptions) {
    const HTMLLegendElement = require('./official-klasses/HTMLLegendElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLLegendElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLLinkElement(awaitedPath, awaitedOptions) {
    const HTMLLinkElement = require('./official-klasses/HTMLLinkElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLLinkElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLMapElement(awaitedPath, awaitedOptions) {
    const HTMLMapElement = require('./official-klasses/HTMLMapElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLMapElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLMediaElement(awaitedPath, awaitedOptions) {
    const HTMLMediaElement = require('./official-klasses/HTMLMediaElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLMediaElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLMetaElement(awaitedPath, awaitedOptions) {
    const HTMLMetaElement = require('./official-klasses/HTMLMetaElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLMetaElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLMeterElement(awaitedPath, awaitedOptions) {
    const HTMLMeterElement = require('./official-klasses/HTMLMeterElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLMeterElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLModElement(awaitedPath, awaitedOptions) {
    const HTMLModElement = require('./official-klasses/HTMLModElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLModElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLOListElement(awaitedPath, awaitedOptions) {
    const HTMLOListElement = require('./official-klasses/HTMLOListElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLOListElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLObjectElement(awaitedPath, awaitedOptions) {
    const HTMLObjectElement = require('./official-klasses/HTMLObjectElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLObjectElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLOptGroupElement(awaitedPath, awaitedOptions) {
    const HTMLOptGroupElement = require('./official-klasses/HTMLOptGroupElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLOptGroupElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLOptionElement(awaitedPath, awaitedOptions) {
    const HTMLOptionElement = require('./official-klasses/HTMLOptionElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLOptionElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLOptionsCollection(awaitedPath, awaitedOptions) {
    const HTMLOptionsCollection = require('./official-klasses/HTMLOptionsCollection').default; // tslint:disable-line:variable-name
    const instance = new HTMLOptionsCollection();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLParagraphElement(awaitedPath, awaitedOptions) {
    const HTMLParagraphElement = require('./official-klasses/HTMLParagraphElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLParagraphElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLParamElement(awaitedPath, awaitedOptions) {
    const HTMLParamElement = require('./official-klasses/HTMLParamElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLParamElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLPreElement(awaitedPath, awaitedOptions) {
    const HTMLPreElement = require('./official-klasses/HTMLPreElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLPreElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLProgressElement(awaitedPath, awaitedOptions) {
    const HTMLProgressElement = require('./official-klasses/HTMLProgressElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLProgressElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLQuoteElement(awaitedPath, awaitedOptions) {
    const HTMLQuoteElement = require('./official-klasses/HTMLQuoteElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLQuoteElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLScriptElement(awaitedPath, awaitedOptions) {
    const HTMLScriptElement = require('./official-klasses/HTMLScriptElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLScriptElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLSelectElement(awaitedPath, awaitedOptions) {
    const HTMLSelectElement = require('./official-klasses/HTMLSelectElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLSelectElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLSlotElement(awaitedPath, awaitedOptions) {
    const HTMLSlotElement = require('./official-klasses/HTMLSlotElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLSlotElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLSourceElement(awaitedPath, awaitedOptions) {
    const HTMLSourceElement = require('./official-klasses/HTMLSourceElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLSourceElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLSpanElement(awaitedPath, awaitedOptions) {
    const HTMLSpanElement = require('./official-klasses/HTMLSpanElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLSpanElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLStyleElement(awaitedPath, awaitedOptions) {
    const HTMLStyleElement = require('./official-klasses/HTMLStyleElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLStyleElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTableCaptionElement(awaitedPath, awaitedOptions) {
    const HTMLTableCaptionElement = require('./official-klasses/HTMLTableCaptionElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTableCaptionElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTableCellElement(awaitedPath, awaitedOptions) {
    const HTMLTableCellElement = require('./official-klasses/HTMLTableCellElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTableCellElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTableColElement(awaitedPath, awaitedOptions) {
    const HTMLTableColElement = require('./official-klasses/HTMLTableColElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTableColElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTableElement(awaitedPath, awaitedOptions) {
    const HTMLTableElement = require('./official-klasses/HTMLTableElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTableElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTableRowElement(awaitedPath, awaitedOptions) {
    const HTMLTableRowElement = require('./official-klasses/HTMLTableRowElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTableRowElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTableSectionElement(awaitedPath, awaitedOptions) {
    const HTMLTableSectionElement = require('./official-klasses/HTMLTableSectionElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTableSectionElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTemplateElement(awaitedPath, awaitedOptions) {
    const HTMLTemplateElement = require('./official-klasses/HTMLTemplateElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTemplateElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTextAreaElement(awaitedPath, awaitedOptions) {
    const HTMLTextAreaElement = require('./official-klasses/HTMLTextAreaElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTextAreaElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTimeElement(awaitedPath, awaitedOptions) {
    const HTMLTimeElement = require('./official-klasses/HTMLTimeElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTimeElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTitleElement(awaitedPath, awaitedOptions) {
    const HTMLTitleElement = require('./official-klasses/HTMLTitleElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTitleElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLTrackElement(awaitedPath, awaitedOptions) {
    const HTMLTrackElement = require('./official-klasses/HTMLTrackElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLTrackElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLUListElement(awaitedPath, awaitedOptions) {
    const HTMLUListElement = require('./official-klasses/HTMLUListElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLUListElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHTMLVideoElement(awaitedPath, awaitedOptions) {
    const HTMLVideoElement = require('./official-klasses/HTMLVideoElement').default; // tslint:disable-line:variable-name
    const instance = new HTMLVideoElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createHeaders(awaitedPath, awaitedOptions) {
    const Headers = require('./official-klasses/Headers').default; // tslint:disable-line:variable-name
    const instance = new Headers();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createImageBitmap(awaitedPath, awaitedOptions) {
    const ImageBitmap = require('./official-klasses/ImageBitmap').default; // tslint:disable-line:variable-name
    const instance = new ImageBitmap();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createLocation(awaitedPath, awaitedOptions) {
    const Location = require('./official-klasses/Location').default; // tslint:disable-line:variable-name
    const instance = new Location();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createMediaError(awaitedPath, awaitedOptions) {
    const MediaError = require('./official-klasses/MediaError').default; // tslint:disable-line:variable-name
    const instance = new MediaError();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createMediaKeys(awaitedPath, awaitedOptions) {
    const MediaKeys = require('./official-klasses/MediaKeys').default; // tslint:disable-line:variable-name
    const instance = new MediaKeys();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createMediaList(awaitedPath, awaitedOptions) {
    const MediaList = require('./official-klasses/MediaList').default; // tslint:disable-line:variable-name
    const instance = new MediaList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createMediaStream(awaitedPath, awaitedOptions) {
    const MediaStream = require('./official-klasses/MediaStream').default; // tslint:disable-line:variable-name
    const instance = new MediaStream();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createNamedNodeMap(awaitedPath, awaitedOptions) {
    const NamedNodeMap = require('./official-klasses/NamedNodeMap').default; // tslint:disable-line:variable-name
    const instance = new NamedNodeMap();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createNode(awaitedPath, awaitedOptions) {
    const Node = require('./official-klasses/Node').default; // tslint:disable-line:variable-name
    const instance = new Node();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createNodeList(awaitedPath, awaitedOptions) {
    const NodeList = require('./official-klasses/NodeList').default; // tslint:disable-line:variable-name
    const instance = new NodeList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createOffscreenCanvas(awaitedPath, awaitedOptions) {
    const OffscreenCanvas = require('./official-klasses/OffscreenCanvas').default; // tslint:disable-line:variable-name
    const instance = new OffscreenCanvas();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createRadioNodeList(awaitedPath, awaitedOptions) {
    const RadioNodeList = require('./official-klasses/RadioNodeList').default; // tslint:disable-line:variable-name
    const instance = new RadioNodeList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createRange(awaitedPath, awaitedOptions) {
    const Range = require('./official-klasses/Range').default; // tslint:disable-line:variable-name
    const instance = new Range();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createRequest(awaitedPath, awaitedOptions) {
    const Request = require('./official-klasses/Request').default; // tslint:disable-line:variable-name
    const instance = new Request();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createResponse(awaitedPath, awaitedOptions) {
    const Response = require('./official-klasses/Response').default; // tslint:disable-line:variable-name
    const instance = new Response();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSelection(awaitedPath, awaitedOptions) {
    const Selection = require('./official-klasses/Selection').default; // tslint:disable-line:variable-name
    const instance = new Selection();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createShadowRoot(awaitedPath, awaitedOptions) {
    const ShadowRoot = require('./official-klasses/ShadowRoot').default; // tslint:disable-line:variable-name
    const instance = new ShadowRoot();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createStorage(awaitedPath, awaitedOptions) {
    const Storage = require('./official-klasses/Storage').default; // tslint:disable-line:variable-name
    const instance = new Storage();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createStyleSheet(awaitedPath, awaitedOptions) {
    const StyleSheet = require('./official-klasses/StyleSheet').default; // tslint:disable-line:variable-name
    const instance = new StyleSheet();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createText(awaitedPath, awaitedOptions) {
    const Text = require('./official-klasses/Text').default; // tslint:disable-line:variable-name
    const instance = new Text();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createTextTrack(awaitedPath, awaitedOptions) {
    const TextTrack = require('./official-klasses/TextTrack').default; // tslint:disable-line:variable-name
    const instance = new TextTrack();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createTextTrackCue(awaitedPath, awaitedOptions) {
    const TextTrackCue = require('./official-klasses/TextTrackCue').default; // tslint:disable-line:variable-name
    const instance = new TextTrackCue();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createTextTrackCueList(awaitedPath, awaitedOptions) {
    const TextTrackCueList = require('./official-klasses/TextTrackCueList').default; // tslint:disable-line:variable-name
    const instance = new TextTrackCueList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createTextTrackList(awaitedPath, awaitedOptions) {
    const TextTrackList = require('./official-klasses/TextTrackList').default; // tslint:disable-line:variable-name
    const instance = new TextTrackList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createTimeRanges(awaitedPath, awaitedOptions) {
    const TimeRanges = require('./official-klasses/TimeRanges').default; // tslint:disable-line:variable-name
    const instance = new TimeRanges();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createValidityState(awaitedPath, awaitedOptions) {
    const ValidityState = require('./official-klasses/ValidityState').default; // tslint:disable-line:variable-name
    const instance = new ValidityState();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createVideoPlaybackQuality(awaitedPath, awaitedOptions) {
    const VideoPlaybackQuality = require('./official-klasses/VideoPlaybackQuality').default; // tslint:disable-line:variable-name
    const instance = new VideoPlaybackQuality();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createVideoTrack(awaitedPath, awaitedOptions) {
    const VideoTrack = require('./official-klasses/VideoTrack').default; // tslint:disable-line:variable-name
    const instance = new VideoTrack();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createVideoTrackList(awaitedPath, awaitedOptions) {
    const VideoTrackList = require('./official-klasses/VideoTrackList').default; // tslint:disable-line:variable-name
    const instance = new VideoTrackList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createXMLSerializer(awaitedPath, awaitedOptions) {
    const XMLSerializer = require('./official-klasses/XMLSerializer').default; // tslint:disable-line:variable-name
    const instance = new XMLSerializer();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createXPathEvaluator(awaitedPath, awaitedOptions) {
    const XPathEvaluator = require('./official-klasses/XPathEvaluator').default; // tslint:disable-line:variable-name
    const instance = new XPathEvaluator();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createXPathExpression(awaitedPath, awaitedOptions) {
    const XPathExpression = require('./official-klasses/XPathExpression').default; // tslint:disable-line:variable-name
    const instance = new XPathExpression();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createXPathResult(awaitedPath, awaitedOptions) {
    const XPathResult = require('./official-klasses/XPathResult').default; // tslint:disable-line:variable-name
    const instance = new XPathResult();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSuperDocument(awaitedPath, awaitedOptions) {
    const SuperDocument = require('./super-klasses/SuperDocument').default; // tslint:disable-line:variable-name
    const instance = new SuperDocument();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSuperElement(awaitedPath, awaitedOptions) {
    const SuperElement = require('./super-klasses/SuperElement').default; // tslint:disable-line:variable-name
    const instance = new SuperElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSuperNode(awaitedPath, awaitedOptions) {
    const SuperNode = require('./super-klasses/SuperNode').default; // tslint:disable-line:variable-name
    const instance = new SuperNode();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSuperNodeList(awaitedPath, awaitedOptions) {
    const SuperNodeList = require('./super-klasses/SuperNodeList').default; // tslint:disable-line:variable-name
    const instance = new SuperNodeList();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSuperHTMLCollection(awaitedPath, awaitedOptions) {
    const SuperHTMLCollection = require('./super-klasses/SuperHTMLCollection').default; // tslint:disable-line:variable-name
    const instance = new SuperHTMLCollection();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSuperText(awaitedPath, awaitedOptions) {
    const SuperText = require('./super-klasses/SuperText').default; // tslint:disable-line:variable-name
    const instance = new SuperText();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSuperHTMLElement(awaitedPath, awaitedOptions) {
    const SuperHTMLElement = require('./super-klasses/SuperHTMLElement').default; // tslint:disable-line:variable-name
    const instance = new SuperHTMLElement();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
function createSuperStyleSheet(awaitedPath, awaitedOptions) {
    const SuperStyleSheet = require('./super-klasses/SuperStyleSheet').default; // tslint:disable-line:variable-name
    const instance = new SuperStyleSheet();
    (0, exports.setState)(instance, { awaitedPath, awaitedOptions });
    return instance;
}
//# sourceMappingURL=create.js.map