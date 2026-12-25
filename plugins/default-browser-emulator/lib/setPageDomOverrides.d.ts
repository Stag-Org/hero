import { IPage } from '@stag-org/unblocked-specification/agent/browser/IPage';
import IDevtoolsSession from '@stag-org/unblocked-specification/agent/browser/IDevtoolsSession';
import IBrowserData from '../interfaces/IBrowserData';
import DomOverridesBuilder from './DomOverridesBuilder';
export default function setPageDomOverrides(domOverrides: DomOverridesBuilder, data: IBrowserData, pageOrFrame: IPage | undefined, devtoolsSession?: IDevtoolsSession): Promise<void>;
