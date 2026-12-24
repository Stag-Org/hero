// setup must go first
import './lib/SetupAwaitedHandler';
import './lib/DomExtender';
import type {
  ISuperDocument,
  ISuperElement,
  ISuperNode,
  ISuperNodeList,
  ISuperHTMLCollection,
  ISuperText,
  ISuperStyleSheet,
  ISuperHTMLElement,
} from '@stag-org/awaited-dom/base/interfaces/super';
import IUserProfile from '@stag-org/hero-interfaces/IUserProfile';
import {
  IElement,
  IHTMLCollection,
  IHTMLElement,
  INode,
  INodeList,
} from '@stag-org/awaited-dom/base/interfaces/official';
import { BlockedResourceType } from '@stag-org/hero-interfaces/ITabOptions';
import { KeyboardKey } from '@stag-org/unblocked-specification/agent/interact/IKeyboardLayoutUS';
import IResourceType, {
  ResourceType,
} from '@stag-org/unblocked-specification/agent/net/IResourceType';
import {
  InteractionCommand,
  MouseButton,
} from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import { Node, XPathResult } from '@stag-org/hero-interfaces/AwaitedDom';
import {
  LoadStatus,
  LocationStatus,
  LocationTrigger,
} from '@stag-org/unblocked-specification/agent/browser/Location';
import IHeroCreateOptions, { IHeroProxyPoolOptions } from './interfaces/IHeroCreateOptions';
import IHeroReplayCreateOptions from './interfaces/IHeroReplayCreateOptions';
import IConnectionToCoreOptions from './interfaces/IConnectionToCoreOptions';
import { Command } from './interfaces/IInteractions';
import {
  Hero,
  HeroReplay,
  FrameEnvironment,
  Tab,
  Resource,
  WebsocketResource,
} from './lib/extendables';
import ConnectionToHeroCore from './connections/ConnectionToHeroCore';
import DetachedElement from './lib/DetachedElement';
import ProxyPool, {
  IProxyCandidate,
  IProxyPoolEntry,
  IProxyPoolEvents,
  IProxyPoolOptions,
  IProxyStats,
  IProxyStrategy,
  IProxyUrlContext,
  ProxyPoolError,
  redactProxyUrl,
} from './lib/ProxyPool';
import {
  IProxyAcquireOptions,
  IProxyLease,
  IProxyOutcome,
  IProxyProvider,
  IProxyTags,
} from './interfaces/IProxyProvider';
import HttpResponse from './lib/HttpResponse';
import { IHttpRequestInit } from '@stag-org/hero-interfaces/IHttpRequest';
import './env';

export default Hero;

export {
  HeroReplay,
  DetachedElement,
  Command,
  ConnectionToHeroCore,
  InteractionCommand,
  MouseButton,
  IResourceType,
  ResourceType,
  KeyboardKey,
  BlockedResourceType,
  Node,
  FrameEnvironment,
  Tab,
  Resource,
  WebsocketResource,
  XPathResult,
  LoadStatus,
  LocationStatus,
  LocationTrigger,
  IHeroCreateOptions,
  IHeroReplayCreateOptions,
  IConnectionToCoreOptions,
  ISuperElement,
  ISuperNode,
  ISuperHTMLElement,
  ISuperNodeList,
  ISuperHTMLCollection,
  ISuperStyleSheet,
  ISuperDocument,
  ISuperText,
  IElement,
  IUserProfile,
  INode,
  IHTMLElement,
  INodeList,
  IHTMLCollection,
  ProxyPool,
  ProxyPoolError,
  redactProxyUrl,
  IProxyPoolOptions,
  IProxyPoolEntry,
  IProxyPoolEvents,
  IProxyStats,
  IProxyStrategy,
  IProxyCandidate,
  IProxyUrlContext,
  IProxyProvider,
  IProxyLease,
  IProxyOutcome,
  IProxyAcquireOptions,
  IProxyTags,
  IHeroProxyPoolOptions,
  HttpResponse,
  IHttpRequestInit,
};
