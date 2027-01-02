"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var DefaultHumanEmulator_1;
Object.defineProperty(exports, "__esModule", { value: true });
const IInteractions_1 = require("@stag-org/unblocked-specification/agent/interact/IInteractions");
const Logger_1 = __importDefault(require("@stag-org/commons/lib/Logger"));
const IUnblockedPlugin_1 = require("@stag-org/unblocked-specification/plugin/IUnblockedPlugin");
const generateVector_1 = __importDefault(require("./generateVector"));
const package_json_1 = require("./package.json");
const { log } = (0, Logger_1.default)(module);
// ATTRIBUTION: heavily borrowed/inspired by https://github.com/Xetera/ghost-cursor
let DefaultHumanEmulator = DefaultHumanEmulator_1 = class DefaultHumanEmulator {
    constructor(options) {
        this.logger = options?.logger ?? log.createChild(module);
    }
    // A person's mouse enters a page somewhere, where a new page's starts in the top left corner
    adjustStartingMousePoint(point, helper) {
        // the mouse has moved already
        if (point.x !== 0 || point.y !== 0)
            return;
        const { width, height } = helper.viewportSize;
        const { x, y } = helper.createPointInRect({ x: 0, y: 0, width, height });
        point.x = x;
        point.y = y;
    }
    async playInteractions(interactionGroups, runFn, helper) {
        for (let i = 0; i < interactionGroups.length; i += 1) {
            if (i > 0) {
                const millis = Math.random() * DefaultHumanEmulator_1.maxDelayBetweenInteractions;
                await delay(millis);
            }
            for (const step of interactionGroups[i]) {
                if (step.command === IInteractions_1.InteractionCommand.scroll) {
                    await this.scroll(step, runFn, helper);
                    continue;
                }
                if (step.command === IInteractions_1.InteractionCommand.move) {
                    await this.moveMouse(step, runFn, helper);
                    continue;
                }
                if (step.command === IInteractions_1.InteractionCommand.click ||
                    step.command === IInteractions_1.InteractionCommand.clickUp ||
                    step.command === IInteractions_1.InteractionCommand.clickDown ||
                    step.command === IInteractions_1.InteractionCommand.doubleclick) {
                    await this.moveMouseAndClick(step, runFn, helper);
                    continue;
                }
                if (step.command === IInteractions_1.InteractionCommand.type) {
                    for (const keyboardCommand of step.keyboardCommands ?? []) {
                        const millisPerCharacter = this.calculateMillisPerChar();
                        if ('string' in keyboardCommand) {
                            for (const char of keyboardCommand.string.replace(/\r\n/g, '\n')) {
                                await runFn(this.getKeyboardCommandWithDelay({ string: char }, millisPerCharacter));
                            }
                        }
                        else {
                            await runFn(this.getKeyboardCommandWithDelay(keyboardCommand, millisPerCharacter));
                        }
                    }
                    continue;
                }
                if (step.command === IInteractions_1.InteractionCommand.willDismissDialog) {
                    const millis = Math.random() * DefaultHumanEmulator_1.maxDelayBetweenInteractions;
                    await delay(millis);
                    continue;
                }
                await runFn(step);
            }
        }
    }
    async scroll(interactionStep, run, helper) {
        const { mousePosition, verification } = interactionStep;
        const isElement = !!mousePosition && !(0, IInteractions_1.isMousePositionXY)(mousePosition);
        // The wheel scrolls what is under the pointer, so it can't be planned for an element in an iframe
        if (isElement && (await helper.frameBounds)) {
            await this.scrollElementIntoView(interactionStep, run, helper);
            return;
        }
        const scrollVector = await this.getScrollVector(interactionStep, helper);
        let counter = 0;
        for (const { x, y } of scrollVector) {
            await delay(Math.random() * DefaultHumanEmulator_1.maxScrollDelayMillis);
            const shouldAddMouseJitter = counter % Math.round(Math.random() * 6) === 0;
            if (shouldAddMouseJitter) {
                await this.jitterMouse(helper, run);
            }
            await run({
                mousePosition: [x, y],
                command: IInteractions_1.InteractionCommand.scroll,
            });
            counter += 1;
        }
        if (isElement && scrollVector.length) {
            const rect = await helper.lookupBoundingRect(mousePosition, {
                useLastKnownPosition: verification === 'none',
            });
            const inViewport = helper.isRectInViewport(rect, helper.viewportSize, 50);
            // the page can't scroll to it, eg because it is in an element that scrolls by itself
            if (!inViewport.width || !inViewport.height) {
                await this.scrollElementIntoView(interactionStep, run, helper);
            }
        }
    }
    /**
     * Has the browser scroll everything around the element: the page, iframes and scroll containers.
     */
    async scrollElementIntoView({ mousePosition, verification }, run, helper) {
        await run({ command: IInteractions_1.InteractionCommand.scroll, mousePosition, verification });
        // a last known position is adjusted for the page's own scroll only, so read it again
        if (mousePosition && verification === 'none')
            await helper.lookupBoundingRect(mousePosition);
    }
    async moveMouseAndClick(interactionStep, runFn, helper) {
        const { mousePosition, command, relativeToScrollOffset } = interactionStep;
        interactionStep.delayMillis ??= Math.floor(Math.random() * 100);
        delete interactionStep.relativeToScrollOffset;
        if (!mousePosition) {
            return runFn(interactionStep);
        }
        const retries = 3;
        let missedTarget;
        for (let i = 0; i < retries; i += 1) {
            const targetRect = await helper.lookupBoundingRect(mousePosition, {
                relativeToScrollOffset,
                includeNodeVisibility: true,
                useLastKnownPosition: interactionStep.verification === 'none',
            });
            if (targetRect.elementTag === 'option') {
                // options need a browser level call
                interactionStep.simulateOptionClickOnNodeId = targetRect.nodeId;
                interactionStep.verification = 'none';
            }
            if (targetRect.nodeVisibility?.isClickable === false) {
                interactionStep.mousePosition = await this.resolveMoveAndClickForInvisibleNode(interactionStep, runFn, helper, targetRect);
                if (!interactionStep.simulateOptionClickOnNodeId) {
                    continue;
                }
            }
            const targetPoint = await this.getTargetPoint(mousePosition, targetRect, helper);
            await this.moveMouseToPoint(interactionStep, runFn, helper, targetPoint, targetRect.width);
            let mouseResultVerifier;
            if (targetRect.nodeId &&
                command !== IInteractions_1.InteractionCommand.clickUp &&
                interactionStep.verification !== 'none') {
                const listener = await helper.createMousedownTrigger(targetRect.nodeId);
                if (listener.nodeVisibility.isClickable === false) {
                    targetRect.nodeVisibility = listener.nodeVisibility;
                    interactionStep.mousePosition = await this.resolveMoveAndClickForInvisibleNode(interactionStep, runFn, helper, targetRect);
                    continue;
                }
                mouseResultVerifier = listener.didTrigger;
            }
            await runFn({
                ...interactionStep,
                mousePosition: [targetPoint.x, targetPoint.y],
                mouseResultVerifier,
            });
            if (mouseResultVerifier) {
                const mouseUpResult = await mouseResultVerifier();
                if (!mouseUpResult.didClickLocation) {
                    missedTarget = mouseUpResult;
                    continue;
                }
            }
            return;
        }
        if (missedTarget) {
            const target = missedTarget.targetNodePreview ?? 'an unknown target';
            const expected = missedTarget.expectedNodePreview ?? 'the requested element';
            throw new Error(`"Interaction.${interactionStep.command}" click verification failed after ${retries} attempts. Hit ${target} instead of ${expected}.`);
        }
        throw new Error(`"Interaction.${interactionStep.command}" element invisible after ${retries} attempts to move it into view.`);
    }
    async moveMouse(interactionStep, run, helper) {
        if (!interactionStep.mousePosition)
            throw new Error('"Interaction.move" needs a mousePosition');
        const rect = await helper.lookupBoundingRect(interactionStep.mousePosition, {
            relativeToScrollOffset: interactionStep.relativeToScrollOffset,
            useLastKnownPosition: interactionStep.verification === 'none',
        });
        const targetPoint = await this.getTargetPoint(interactionStep.mousePosition, rect, helper);
        await this.moveMouseToPoint(interactionStep, run, helper, targetPoint, rect.width);
        return targetPoint;
    }
    async getTargetPoint(mousePosition, rect, helper) {
        if ((0, IInteractions_1.isMousePositionXY)(mousePosition))
            return { x: rect.x, y: rect.y };
        const visible = helper.intersectRects(rect, await this.getVisibleBounds(helper));
        return helper.createPointInRect(visible.width && visible.height ? visible : rect, {
            paddingPercent: DefaultHumanEmulator_1.boxPaddingPercent,
        });
    }
    async getVisibleBounds(helper) {
        return (await helper.frameBounds) ?? { x: 0, y: 0, ...helper.viewportSize };
    }
    async moveMouseToPoint(interactionStep, runFn, helper, targetPoint, targetWidth) {
        const mousePosition = helper.mousePosition;
        const vector = (0, generateVector_1.default)(mousePosition, targetPoint, targetWidth, DefaultHumanEmulator_1.minMoveVectorPoints, DefaultHumanEmulator_1.maxMoveVectorPoints, {
            threshold: DefaultHumanEmulator_1.overshootThreshold,
            radius: DefaultHumanEmulator_1.overshootRadius,
            spread: DefaultHumanEmulator_1.overshootSpread,
        });
        if (!vector.length)
            return false;
        for (const { x, y } of vector) {
            await runFn({
                mousePosition: [x, y],
                command: IInteractions_1.InteractionCommand.move,
            });
        }
        return true;
    }
    async jitterMouse(helper, runFn) {
        const mousePosition = helper.mousePosition;
        const jitterX = Math.max(mousePosition.x + Math.round(getRandomPositiveOrNegativeNumber()), 0);
        const jitterY = Math.max(mousePosition.y + Math.round(getRandomPositiveOrNegativeNumber()), 0);
        if (jitterX !== mousePosition.x || jitterY !== mousePosition.y) {
            // jitter mouse
            await runFn({
                mousePosition: [jitterX, jitterY],
                command: IInteractions_1.InteractionCommand.move,
            });
        }
    }
    /////// KEYBOARD /////////////////////////////////////////////////////////////////////////////////////////////////////
    getKeyboardCommandWithDelay(keyboardCommand, millisPerChar) {
        const randomFactor = getRandomPositiveOrNegativeNumber() * (millisPerChar / 2);
        const delayMillis = Math.floor(randomFactor + millisPerChar);
        const keyboardKeyupDelay = Math.max(Math.ceil(Math.random() * 60), 10);
        return {
            command: IInteractions_1.InteractionCommand.type,
            keyboardCommands: [keyboardCommand],
            keyboardDelayBetween: delayMillis - keyboardKeyupDelay,
            keyboardKeyupDelay,
        };
    }
    calculateMillisPerChar() {
        if (!this.millisPerCharacter) {
            const wpmRange = DefaultHumanEmulator_1.wordsPerMinuteRange[1] - DefaultHumanEmulator_1.wordsPerMinuteRange[0];
            const wpm = Math.floor(Math.random() * wpmRange) + DefaultHumanEmulator_1.wordsPerMinuteRange[0];
            const averageWordLength = 5;
            const charsPerSecond = (wpm * averageWordLength) / 60;
            this.millisPerCharacter = Math.round(1000 / charsPerSecond);
        }
        return this.millisPerCharacter;
    }
    async getScrollVector(interactionStep, helper) {
        let shouldScrollX;
        let shouldScrollY;
        let scrollToPoint;
        const currentScrollOffset = await helper.scrollOffset;
        const { mousePosition, relativeToScrollOffset, verification } = interactionStep;
        if (!mousePosition)
            throw new Error('"Interaction.scroll" needs a mousePosition');
        if ((0, IInteractions_1.isMousePositionXY)(mousePosition)) {
            const [x, y] = mousePosition;
            scrollToPoint = { x, y };
            if (relativeToScrollOffset) {
                // a point to click or move to: bring it to the middle of the viewport, unless it's in view
                const { width, height } = helper.viewportSize;
                const pageX = x + relativeToScrollOffset.x;
                const pageY = y + relativeToScrollOffset.y;
                scrollToPoint = {
                    x: scrollOffsetToShow(pageX, currentScrollOffset.x, width),
                    y: scrollOffsetToShow(pageY, currentScrollOffset.y, height),
                };
            }
            shouldScrollY = scrollToPoint.y !== currentScrollOffset.y;
            shouldScrollX = scrollToPoint.x !== currentScrollOffset.x;
        }
        else {
            const targetRect = await helper.lookupBoundingRect(mousePosition, {
                useLastKnownPosition: verification === 'none',
            });
            // figure out if target is in view
            const viewportSize = helper.viewportSize;
            const isRectVisible = helper.isRectInViewport(targetRect, viewportSize, 50);
            shouldScrollY = !isRectVisible.height;
            shouldScrollX = !isRectVisible.width;
            scrollToPoint = helper.createScrollPointForRect(targetRect, viewportSize);
            // positions are all relative to viewport, so normalize based on the current offsets
            if (shouldScrollY)
                scrollToPoint.y += currentScrollOffset.y;
            else
                scrollToPoint.y = currentScrollOffset.y;
            if (shouldScrollX)
                scrollToPoint.x += currentScrollOffset.x;
            else
                scrollToPoint.x = currentScrollOffset.x;
        }
        if (!shouldScrollY && !shouldScrollX)
            return [];
        let lastPoint = currentScrollOffset;
        const maxVectorPoints = helper.doesBrowserAnimateScrolling
            ? 2
            : DefaultHumanEmulator_1.maxScrollVectorPoints;
        const scrollVector = (0, generateVector_1.default)(currentScrollOffset, scrollToPoint, 200, DefaultHumanEmulator_1.minScrollVectorPoints, maxVectorPoints, {
            threshold: DefaultHumanEmulator_1.overshootThreshold,
            radius: DefaultHumanEmulator_1.overshootRadius,
            spread: DefaultHumanEmulator_1.overshootSpread,
        });
        const points = [];
        for (let point of scrollVector) {
            // convert points into deltas from previous scroll point
            const scrollX = shouldScrollX ? Math.round(point.x) : currentScrollOffset.x;
            const scrollY = shouldScrollY ? Math.round(point.y) : currentScrollOffset.y;
            if (scrollY === lastPoint.y && scrollX === lastPoint.x)
                continue;
            if (scrollY < 0 || scrollX < 0)
                continue;
            point = {
                x: scrollX,
                y: scrollY,
            };
            const scrollYPixels = Math.abs(scrollY - lastPoint.y);
            // if too big a jump, backfill smaller jumps
            if (scrollYPixels > DefaultHumanEmulator_1.maxScrollIncrement) {
                const isNegative = scrollY < lastPoint.y;
                const chunks = splitIntoMaxLengthSegments(scrollYPixels, DefaultHumanEmulator_1.maxScrollIncrement);
                for (const chunk of chunks) {
                    const deltaY = isNegative ? -chunk : chunk;
                    const scrollYChunk = Math.max(lastPoint.y + deltaY, 0);
                    if (scrollYChunk === lastPoint.y)
                        continue;
                    const newPoint = {
                        x: scrollX,
                        y: scrollYChunk,
                    };
                    points.push(newPoint);
                    lastPoint = newPoint;
                }
            }
            const lastEntry = points[points.length - 1];
            // if same point added, yank it now
            if (!lastEntry || lastEntry.x !== point.x || lastEntry.y !== point.y) {
                points.push(point);
                lastPoint = point;
            }
        }
        if (lastPoint.y !== scrollToPoint.y || lastPoint.x !== scrollToPoint.x) {
            points.push(scrollToPoint);
        }
        return points;
    }
    async resolveMoveAndClickForInvisibleNode(interactionStep, runFn, helper, targetRect) {
        const viewport = helper.viewportSize;
        const interactionName = `"Interaction.${interactionStep.command}"`;
        const { nodeVisibility } = targetRect;
        // callers come here only after looking up targetRect, with its visibility, from mousePosition
        const mousePosition = interactionStep.mousePosition;
        if (!nodeVisibility)
            throw new Error(`${interactionName} element visibility is unknown.`);
        const { hasDimensions, isConnected, nodeExists } = nodeVisibility;
        helper.logger.warn(`${interactionName} element not visible.`, {
            interactionStep,
            target: targetRect,
            viewport,
        });
        if (!nodeExists)
            throw new Error(`${interactionName} element does not exist.`);
        // if node is not connected, we need to pick our strategy
        if (!isConnected) {
            const { verification } = interactionStep;
            if (verification === 'elementAtPath') {
                // a disconnected node means the position was a node path, not x/y
                const nodePointer = await helper.reloadJsPath(mousePosition);
                helper.logger.warn(`${interactionName} - checking for new element matching query.`, {
                    interactionStep,
                    nodePointer,
                    didFindUpdatedPath: !!nodePointer && nodePointer.id !== targetRect.nodeId,
                });
                if (nodePointer && nodePointer.id !== targetRect.nodeId) {
                    return [nodePointer.id];
                }
            }
            throw new Error(`${interactionName} element isn't connected to the DOM.`);
        }
        const isOffscreen = !nodeVisibility.isOnscreenVertical || !nodeVisibility.isOnscreenHorizontal;
        if (hasDimensions && isOffscreen) {
            await this.scroll(interactionStep, runFn, helper);
            return mousePosition;
        }
        if (hasDimensions && !!nodeVisibility.obstructedByElementRect) {
            const { obstructedByElementRect } = nodeVisibility;
            if (obstructedByElementRect.tag === 'html' && targetRect.elementTag === 'option') {
                return mousePosition;
            }
            if (obstructedByElementRect.height >= viewport.height * 0.9)
                throw new Error(`${interactionName} element is obstructed by a full screen element`);
            // move to the side of the obstruction with the most room, by as much as the page has to scroll
            const bounds = await this.getVisibleBounds(helper);
            const obstructionBottom = obstructedByElementRect.y + obstructedByElementRect.height;
            const roomAbove = obstructedByElementRect.y - bounds.y;
            const roomBelow = bounds.y + bounds.height - obstructionBottom;
            const room = Math.max(roomAbove, roomBelow);
            // without room for all of it, center it there
            const gap = Math.min(2, (room - targetRect.height) / 2);
            const y = roomAbove > roomBelow
                ? obstructedByElementRect.y - gap - targetRect.height
                : obstructionBottom + gap;
            const scrollOffset = await helper.scrollOffset;
            const scrollBeyondObstruction = {
                ...interactionStep,
                mousePosition: [
                    scrollOffset.x,
                    Math.max(0, Math.round(scrollOffset.y + targetRect.y - y)),
                ],
            };
            helper.logger.info('Scrolling to avoid obstruction', {
                obstructedByElementRect,
                scrollBeyondObstruction,
            });
            // the wheel scrolls what is under the pointer
            if (await helper.frameBounds) {
                const point = helper.createPointInRect(bounds);
                await this.moveMouseToPoint(interactionStep, runFn, helper, point, bounds.width);
            }
            await this.scroll(scrollBeyondObstruction, runFn, helper);
            return mousePosition;
        }
        throw new Error(`${interactionName} element isn't a ${interactionStep.command}-able target.`);
    }
};
DefaultHumanEmulator.id = package_json_1.name;
DefaultHumanEmulator.overshootSpread = 2;
DefaultHumanEmulator.overshootRadius = 5;
DefaultHumanEmulator.overshootThreshold = 250;
DefaultHumanEmulator.boxPaddingPercent = { width: 33, height: 33 };
// NOTE: max steps are not total max if you overshoot. It's max per section
DefaultHumanEmulator.minMoveVectorPoints = 5;
DefaultHumanEmulator.maxMoveVectorPoints = 50;
DefaultHumanEmulator.minScrollVectorPoints = 10;
DefaultHumanEmulator.maxScrollVectorPoints = 25;
DefaultHumanEmulator.maxScrollIncrement = 500;
DefaultHumanEmulator.maxScrollDelayMillis = 15;
DefaultHumanEmulator.maxDelayBetweenInteractions = 200;
DefaultHumanEmulator.wordsPerMinuteRange = [80, 100];
DefaultHumanEmulator = DefaultHumanEmulator_1 = __decorate([
    IUnblockedPlugin_1.UnblockedPluginClassDecorator
], DefaultHumanEmulator);
exports.default = DefaultHumanEmulator;
async function delay(millis) {
    if (!millis)
        return;
    await new Promise(resolve => setTimeout(resolve, Math.floor(millis)).unref());
}
function scrollOffsetToShow(position, scrollOffset, viewportLength) {
    if (position >= scrollOffset && position < scrollOffset + viewportLength)
        return scrollOffset;
    return Math.max(0, Math.round(position - viewportLength / 2));
}
function splitIntoMaxLengthSegments(total, maxValue) {
    const values = [];
    let currentSum = 0;
    while (currentSum < total) {
        let nextValue = Math.round(Math.random() * maxValue * 10) / 10;
        if (currentSum + nextValue > total) {
            nextValue = total - currentSum;
        }
        currentSum += nextValue;
        values.push(nextValue);
    }
    return values;
}
function getRandomPositiveOrNegativeNumber() {
    const negativeMultiplier = Math.random() < 0.5 ? -1 : 1;
    return Math.random() * negativeMultiplier;
}
//# sourceMappingURL=index.js.map