import { TypedEventEmitter } from '@stag-org/commons/lib/eventUtils';
import Resolvable from '@stag-org/commons/lib/Resolvable';
import SessionDb from '@stag-org/hero-core/dbs/SessionDb';
import EventSubscriber from '@stag-org/commons/lib/EventSubscriber';
import TimetravelTab from './TimetravelTab';
import MirrorPage from '../lib/MirrorPage';
import { ITabDetails } from './TimetravelTicks';

export default class TimetravelPlayer extends TypedEventEmitter<{
  'new-tick-command': {
    commandId: number;
    paintIndex: number | undefined;
  };
  'new-paint-index': {
    tabId: number;
    paintIndexRange: [start: number | undefined, end: number | undefined];
    documentLoadPaintIndex: number;
  };
  'new-offset': {
    tabId: number;
    url: string | undefined;
    playback: 'automatic' | 'manual';
    percentOffset: number;
    focusedRange: [start: number, end: number] | null;
  };
}> {
  public shouldReloadTicks = false;
  public activeTabId?: number;
  private tabsById = new Map<number, TimetravelTab>();
  private loadedPromise: Resolvable<void> | null = null;
  private events = new EventSubscriber();

  constructor(
    readonly sessionDb: SessionDb,
    readonly context: IMirrorPageContext,
  ) {
    super();
  }

  public async loadTab(tabId?: number): Promise<TimetravelTab | undefined> {
    await this.load();
    tabId ??= this.activeTabId ?? [...this.tabsById.keys()][0];
    if (tabId) this.activeTabId = tabId;
    return tabId === undefined ? undefined : this.tabsById.get(tabId);
  }

  public async close(): Promise<void> {
    this.loadedPromise = null;
    this.events.close();
    for (const tab of this.tabsById.values()) {
      await tab.close();
    }
    this.activeTabId = undefined;
    this.tabsById.clear();
  }

  public async setTabState(state: ITabDetails[]): Promise<void> {
    const loading = (this.loadedPromise ??= new Resolvable());
    try {
      for (const tabDetails of state) {
        const timetravelTab = this.tabsById.get(tabDetails.tabId);
        if (timetravelTab) {
          timetravelTab.updateTabDetails(tabDetails);
          continue;
        }
        const mirrorPage = await this.context.getMirrorPage(tabDetails.tabId);
        const tab = new TimetravelTab(tabDetails, mirrorPage);
        this.events.on(tab, 'new-offset', this.onNewOffset.bind(this, tabDetails.tabId));
        this.events.on(tab, 'new-paint-index', this.onNewPaintIndex.bind(this, tabDetails.tabId));
        this.events.on(tab, 'new-tick-command', this.onNewTickCommand.bind(this));
        this.tabsById.set(tabDetails.tabId, tab);

        this.activeTabId ??= tabDetails.tabId;
      }
      loading.resolve();
    } catch (error) {
      if (this.loadedPromise === loading) this.loadedPromise = null;
      loading.reject(error as Error, true);
      throw error;
    }
  }

  private async load(): Promise<void> {
    if (this.loadedPromise && !this.shouldReloadTicks) return this.loadedPromise;
    const state = this.context.loadTimelineTicks();
    this.shouldReloadTicks = false;
    await this.setTabState(state);
  }

  private onNewOffset(tabId: number, event: TimetravelTab['EventTypes']['new-offset']): void {
    this.emit('new-offset', { ...event, tabId });
  }

  private onNewTickCommand(event: TimetravelTab['EventTypes']['new-tick-command']): void {
    this.emit('new-tick-command', event);
  }

  private onNewPaintIndex(
    tabId: number,
    event: TimetravelTab['EventTypes']['new-paint-index'],
  ): void {
    this.emit('new-paint-index', { ...event, tabId });
  }
}

export interface IMirrorPageContext {
  getMirrorPage(tabId: number): Promise<MirrorPage>;
  loadTimelineTicks(): ITabDetails[];
}
