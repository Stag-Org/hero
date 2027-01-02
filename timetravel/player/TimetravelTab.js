"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const EventSubscriber_1 = __importDefault(require("@stag-org/commons/lib/EventSubscriber"));
const eventUtils_1 = require("@stag-org/commons/lib/eventUtils");
class TimetravelTab extends eventUtils_1.TypedEventEmitter {
    get id() {
        return this.tabDetails.tabId;
    }
    get ticks() {
        return this.tabDetails.ticks;
    }
    get currentTick() {
        return this.ticks[this.currentTickIndex];
    }
    get nextTick() {
        return this.ticks[this.currentTickIndex + 1];
    }
    get previousTick() {
        return this.ticks[this.currentTickIndex - 1];
    }
    get focusedPaintIndexes() {
        if (!this.focusedTickRange) {
            return [this.currentTick?.paintEventIndex, this.currentTick?.paintEventIndex];
        }
        const [start, end] = this.focusedTickRange;
        const startTick = this.ticks[start];
        const endTick = this.ticks[end];
        return [startTick?.paintEventIndex ?? -1, endTick?.paintEventIndex ?? -1];
    }
    constructor(tabDetails, mirrorPage) {
        super();
        this.tabDetails = tabDetails;
        this.mirrorPage = mirrorPage;
        this.currentTimelineOffsetPct = 0;
        this.isPlaying = false;
        this.currentTickIndex = -1;
        this.focusedOffsetRange = null;
        this.events = new EventSubscriber_1.default();
        this.playbackId = 0;
        // put in placeholder
        this.focusedTickRange = null;
        this.events.once(this.mirrorPage, 'close', () => {
            this.stopPlayback();
            this.currentTickIndex = -1;
            this.currentTimelineOffsetPct = 0;
        });
    }
    updateTabDetails(tabDetails) {
        Object.assign(this.tabDetails, tabDetails);
        if (this.currentTickIndex >= 0) {
            this.currentTimelineOffsetPct =
                this.tabDetails.ticks[this.currentTickIndex]?.timelineOffsetPercent;
        }
    }
    async step(direction) {
        const tickIndex = this.currentTickIndex;
        if (direction === 'forward') {
            if (tickIndex === this.ticks.length - 1)
                return false;
            await this.loadTick(this.nextTick);
        }
        else {
            if (tickIndex <= 0)
                return false;
            await this.loadTick(this.previousTick);
        }
        return true;
    }
    async play(onTick) {
        this.stopPlayback();
        const id = this.playbackId;
        this.isPlaying = true;
        const start = Math.max(0, this.currentTickIndex);
        const origin = Date.now();
        try {
            for (let i = start; i < this.ticks.length; i += 1) {
                if (id !== this.playbackId)
                    return;
                await this.loadTick(i);
                if (id !== this.playbackId)
                    return;
                onTick?.(this.ticks[i]);
                if (id !== this.playbackId || i + 1 === this.ticks.length)
                    return;
                // An absolute deadline charges an overrun only until playback catches up.
                const delay = origin + (this.ticks[i + 1].timestamp - this.ticks[start].timestamp) - Date.now();
                if (delay > 0)
                    await new Promise(resolve => {
                        const timer = setTimeout(resolve, delay);
                        this.cancelDelay = () => {
                            clearTimeout(timer);
                            resolve();
                        };
                    });
            }
        }
        finally {
            if (id === this.playbackId) {
                this.stopPlayback();
                this.emitOffset();
            }
        }
    }
    stopPlayback() {
        this.playbackId += 1;
        this.isPlaying = false;
        this.cancelDelay?.();
        this.cancelDelay = undefined;
    }
    pause() {
        this.stopPlayback();
        this.emitOffset();
    }
    close() {
        this.stopPlayback();
        this.events.close();
    }
    setFocusedOffsetRange(offsetRange) {
        if (!offsetRange) {
            this.focusedTickRange = null;
            this.focusedOffsetRange = null;
            return;
        }
        const [startPercent, endPercent] = offsetRange;
        this.focusedOffsetRange = offsetRange;
        this.focusedTickRange = [-1, -1];
        for (let i = 0; i < this.ticks.length; i += 1) {
            const offset = this.ticks[i].timelineOffsetPercent;
            if (offset < startPercent)
                continue;
            if (offset > endPercent)
                break;
            if (this.focusedTickRange[0] === -1) {
                this.focusedTickRange[0] = i;
            }
            this.focusedTickRange[1] = i;
        }
        if (this.focusedTickRange[1] === -1)
            this.focusedTickRange[1] = this.currentTickIndex;
    }
    findClosestTickIndex(timelineOffset) {
        const ticks = this.ticks;
        if (ticks.length &&
            this.currentTickIndex < 0 &&
            timelineOffset <= ticks[0].timelineOffsetPercent)
            return 0;
        if (!ticks.length || this.currentTimelineOffsetPct === timelineOffset)
            return this.currentTickIndex;
        let newTickIdx = this.currentTickIndex;
        // if going forward, load next ticks
        if (timelineOffset > this.currentTimelineOffsetPct) {
            for (let i = newTickIdx; i < ticks.length; i += 1) {
                if (i < 0)
                    continue;
                if (ticks[i].timelineOffsetPercent > timelineOffset)
                    break;
                newTickIdx = i;
            }
        }
        else {
            for (let i = newTickIdx; i >= 0; i -= 1) {
                newTickIdx = i;
                if (ticks[i].timelineOffsetPercent <= timelineOffset)
                    break;
            }
        }
        return newTickIdx;
    }
    async setTimelineOffset(timelineOffset) {
        if (timelineOffset === undefined)
            return this.loadEndState();
        const newTickIdx = this.findClosestTickIndex(timelineOffset);
        if (this.currentTickIndex === newTickIdx) {
            if (newTickIdx >= 0 && timelineOffset !== this.currentTimelineOffsetPct) {
                this.currentTimelineOffsetPct = timelineOffset;
                this.emitOffset();
                await this.showLoadStatus();
            }
            return;
        }
        await this.loadTick(newTickIdx, timelineOffset);
    }
    async loadEndState() {
        await this.loadTick(this.ticks.length - 1);
    }
    async loadTickWithCommandId(commandId) {
        for (const tick of this.ticks) {
            if (tick.commandId === commandId) {
                await this.loadTick(tick);
            }
        }
    }
    async loadTick(newTickOrIdx, specificTimelineOffset) {
        if (newTickOrIdx === this.currentTickIndex || newTickOrIdx === this.currentTick) {
            return;
        }
        const mirrorPage = this.mirrorPage;
        let newTick = newTickOrIdx;
        let newTickIdx = newTickOrIdx;
        if (typeof newTickOrIdx === 'number') {
            newTick = this.ticks[newTickOrIdx];
        }
        else {
            newTickIdx = this.ticks.indexOf(newTick);
        }
        const startTick = this.currentTick;
        const startOffset = this.currentTimelineOffsetPct;
        const id = this.playbackId;
        await mirrorPage.load(newTick.paintEventIndex);
        if (id !== this.playbackId)
            return;
        const { mouseEventIndex, scrollEventIndex } = newTick;
        const mouseEvent = mouseEventIndex === undefined ? undefined : this.tabDetails.mouse?.[mouseEventIndex];
        const scrollEvent = scrollEventIndex === undefined ? undefined : this.tabDetails.scroll?.[scrollEventIndex];
        const nodesToHighlight = newTick.highlightNodeIds;
        if (nodesToHighlight || mouseEvent || scrollEvent) {
            await mirrorPage.showInteractions(nodesToHighlight, mouseEvent, scrollEvent);
        }
        if (id !== this.playbackId)
            return;
        this.currentTickIndex = newTickIdx;
        this.currentTimelineOffsetPct = specificTimelineOffset ?? newTick.timelineOffsetPercent;
        if (newTick.commandId !== startTick?.commandId) {
            this.emit('new-tick-command', {
                commandId: newTick.commandId,
                paintIndex: newTick.paintEventIndex,
            });
        }
        if (newTick.paintEventIndex !== startTick?.paintEventIndex) {
            this.emit('new-paint-index', {
                paintIndexRange: this.focusedPaintIndexes,
                documentLoadPaintIndex: newTick.documentLoadPaintIndex,
            });
        }
        if (this.currentTimelineOffsetPct !== startOffset) {
            this.emitOffset();
        }
        await this.showLoadStatus();
    }
    async showLoadStatus() {
        const metadata = this.latestStatusMetadata;
        const timelineOffsetPercent = this.currentTimelineOffsetPct;
        if (!metadata || timelineOffsetPercent === 100)
            return;
        let currentUrl;
        let activeStatus;
        for (const url of metadata.urls) {
            if (url.offsetPercent > timelineOffsetPercent)
                break;
            currentUrl = url;
        }
        for (const status of currentUrl?.loadStatusOffsets ?? []) {
            if (status.offsetPercent > timelineOffsetPercent)
                break;
            activeStatus = status;
        }
        if (activeStatus) {
            await this.showStatusText(activeStatus.status);
        }
    }
    async showStatusText(text) {
        await this.mirrorPage.showStatusText(text);
    }
    getPaintEventAtIndex(index) {
        return this.tabDetails.domRecording?.paintEvents[index];
    }
    emitOffset() {
        this.emit('new-offset', {
            playback: this.isPlaying ? 'automatic' : 'manual',
            url: this.mirrorPage.page?.mainFrame.url,
            percentOffset: this.currentTimelineOffsetPct,
            focusedRange: this.focusedOffsetRange,
        });
    }
}
exports.default = TimetravelTab;
//# sourceMappingURL=TimetravelTab.js.map