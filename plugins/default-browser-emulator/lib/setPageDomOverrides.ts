import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IBrowserData from '../interfaces/IBrowserData';
import DomOverridesBuilder from './DomOverridesBuilder';
import INewDocumentInjectedScript from '../interfaces/INewDocumentInjectedScript';

export default async function setPageDomOverrides(
  domOverrides: DomOverridesBuilder,
  data: IBrowserData,
  pageOrFrame: IPage,
  devtoolsSession?: IDevtoolsSession,
): Promise<void> {
  if (!domOverrides.hasScripts('page')) return;
  const script = domOverrides.build('page');
  const callbacks: { [name: string]: INewDocumentInjectedScript['callback']['fn'] } = {};
  for (const { name, fn } of script.callbacks) {
    callbacks[name] = fn;
  }

  // overrides happen in main frame. Callbacks from the main world travel over the console, which a page can watch
  // (#41), so the channel is only set up when an override actually registers one.
  const hasCallbacks = Object.keys(callbacks).length > 0;
  await pageOrFrame.addNewDocumentScript(
    script.script,
    false,
    hasCallbacks ? callbacks : undefined,
    devtoolsSession,
  );
}
