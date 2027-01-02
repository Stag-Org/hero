import {
  IInteractionGroups,
  IInteractionStep,
  IKeyboardCommand,
  IMousePosition,
  IMousePositionXY,
  InteractionCommand,
  isMousePositionXY,
} from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import { IBoundLog } from '@stag-org/commons/interfaces/ILog';
import IInteractionsHelper, {
  IRectLookup,
} from '@stag-org/unblocked-specification/agent/interact/IInteractionsHelper';
import IPoint from '@stag-org/unblocked-specification/agent/browser/IPoint';
import IRect from '@stag-org/unblocked-specification/agent/browser/IRect';
import IMouseResult from '@stag-org/unblocked-specification/agent/interact/IMouseResult';
import logger from '@stag-org/commons/lib/Logger';
import IUnblockedPlugin, {
  UnblockedPluginClassDecorator,
} from '@stag-org/unblocked-specification/plugin/IUnblockedPlugin';
import IEmulationProfile from '@stag-org/unblocked-specification/plugin/IEmulationProfile';
import generateVector from './generateVector';
import { name } from './package.json';

const { log } = logger(module);

// ATTRIBUTION: heavily borrowed/inspired by https://github.com/Xetera/ghost-cursor

@UnblockedPluginClassDecorator
export default class DefaultHumanEmulator implements IUnblockedPlugin {
  public static id = name;
  public static overshootSpread = 2;
  public static overshootRadius = 5;
  public static overshootThreshold = 250;
  public static boxPaddingPercent = { width: 33, height: 33 };
  // NOTE: max steps are not total max if you overshoot. It's max per section
  public static minMoveVectorPoints = 5;
  public static maxMoveVectorPoints = 50;
  public static minScrollVectorPoints = 10;
  public static maxScrollVectorPoints = 25;
  public static maxScrollIncrement = 500;
  public static maxScrollDelayMillis = 15;
  public static maxDelayBetweenInteractions = 200;

  public static wordsPerMinuteRange = [80, 100];

  private millisPerCharacter?: number;
  private readonly logger: IBoundLog;

  constructor(options?: IEmulationProfile) {
    this.logger = options?.logger ?? log.createChild(module);
  }

  // A person's mouse enters a page somewhere, where a new page's starts in the top left corner
  public adjustStartingMousePoint(point: IPoint, helper: IInteractionsHelper): void {
    // the mouse has moved already
    if (point.x !== 0 || point.y !== 0) return;
    const { width, height } = helper.viewportSize;
    const { x, y } = helper.createPointInRect({ x: 0, y: 0, width, height });
    point.x = x;
    point.y = y;
  }

  public async playInteractions(
    interactionGroups: IInteractionGroups,
    runFn: (interactionStep: IInteractionStep) => Promise<void>,
    helper: IInteractionsHelper,
  ): Promise<void> {
    for (let i = 0; i < interactionGroups.length; i += 1) {
      if (i > 0) {
        const millis = Math.random() * DefaultHumanEmulator.maxDelayBetweenInteractions;
        await delay(millis);
      }
      for (const step of interactionGroups[i]) {
        if (step.command === InteractionCommand.scroll) {
          await this.scroll(step, runFn, helper);
          continue;
        }

        if (step.command === InteractionCommand.move) {
          await this.moveMouse(step, runFn, helper);
          continue;
        }

        if (
          step.command === InteractionCommand.click ||
          step.command === InteractionCommand.clickUp ||
          step.command === InteractionCommand.clickDown ||
          step.command === InteractionCommand.doubleclick
        ) {
          await this.moveMouseAndClick(step, runFn, helper);
          continue;
        }

        if (step.command === InteractionCommand.type) {
          for (const keyboardCommand of step.keyboardCommands ?? []) {
            const millisPerCharacter = this.calculateMillisPerChar();

            if ('string' in keyboardCommand) {
              for (const char of keyboardCommand.string.replace(/\r\n/g, '\n')) {
                await runFn(this.getKeyboardCommandWithDelay({ string: char }, millisPerCharacter));
              }
            } else {
              await runFn(this.getKeyboardCommandWithDelay(keyboardCommand, millisPerCharacter));
            }
          }
          continue;
        }

        if (step.command === InteractionCommand.willDismissDialog) {
          const millis = Math.random() * DefaultHumanEmulator.maxDelayBetweenInteractions;
          await delay(millis);
          continue;
        }

        await runFn(step);
      }
    }
  }

  protected async scroll(
    interactionStep: IInteractionStep,
    run: (interactionStep: IInteractionStep) => Promise<void>,
    helper: IInteractionsHelper,
  ): Promise<void> {
    const { mousePosition, verification } = interactionStep;
    const isElement = !!mousePosition && !isMousePositionXY(mousePosition);
    // The wheel scrolls what is under the pointer, so it can't be planned for an element in an iframe
    if (isElement && (await helper.frameBounds)) {
      await this.scrollElementIntoView(interactionStep, run, helper);
      return;
    }

    const scrollVector = await this.getScrollVector(interactionStep, helper);

    let counter = 0;
    for (const { x, y } of scrollVector) {
      await delay(Math.random() * DefaultHumanEmulator.maxScrollDelayMillis);

      const shouldAddMouseJitter = counter % Math.round(Math.random() * 6) === 0;
      if (shouldAddMouseJitter) {
        await this.jitterMouse(helper, run);
      }
      await run({
        mousePosition: [x, y],
        command: InteractionCommand.scroll,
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
  private async scrollElementIntoView(
    { mousePosition, verification }: IInteractionStep,
    run: (interactionStep: IInteractionStep) => Promise<void>,
    helper: IInteractionsHelper,
  ): Promise<void> {
    await run({ command: InteractionCommand.scroll, mousePosition, verification });
    // a last known position is adjusted for the page's own scroll only, so read it again
    if (mousePosition && verification === 'none') await helper.lookupBoundingRect(mousePosition);
  }

  protected async moveMouseAndClick(
    interactionStep: IInteractionStep,
    runFn: (interactionStep: IInteractionStep) => Promise<void>,
    helper: IInteractionsHelper,
  ): Promise<void> {
    const { mousePosition, command, relativeToScrollOffset } = interactionStep;
    interactionStep.delayMillis ??= Math.floor(Math.random() * 100);
    delete interactionStep.relativeToScrollOffset;

    if (!mousePosition) {
      return runFn(interactionStep);
    }

    const retries = 3;
    let missedTarget: IMouseResult | undefined;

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
        interactionStep.mousePosition = await this.resolveMoveAndClickForInvisibleNode(
          interactionStep,
          runFn,
          helper,
          targetRect,
        );

        if (!interactionStep.simulateOptionClickOnNodeId) {
          continue;
        }
      }

      const targetPoint = await this.getTargetPoint(mousePosition, targetRect, helper);
      await this.moveMouseToPoint(interactionStep, runFn, helper, targetPoint, targetRect.width);

      let mouseResultVerifier: (() => Promise<IMouseResult>) | undefined;
      if (
        targetRect.nodeId &&
        command !== InteractionCommand.clickUp &&
        interactionStep.verification !== 'none'
      ) {
        const listener = await helper.createMousedownTrigger(targetRect.nodeId);
        if (listener.nodeVisibility.isClickable === false) {
          targetRect.nodeVisibility = listener.nodeVisibility;
          interactionStep.mousePosition = await this.resolveMoveAndClickForInvisibleNode(
            interactionStep,
            runFn,
            helper,
            targetRect,
          );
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
      throw new Error(
        `"Interaction.${interactionStep.command}" click verification failed after ${retries} attempts. Hit ${target} instead of ${expected}.`,
      );
    }
    throw new Error(
      `"Interaction.${interactionStep.command}" element invisible after ${retries} attempts to move it into view.`,
    );
  }

  protected async moveMouse(
    interactionStep: IInteractionStep,
    run: (interactionStep: IInteractionStep) => Promise<void>,
    helper: IInteractionsHelper,
  ): Promise<IPoint> {
    if (!interactionStep.mousePosition) throw new Error('"Interaction.move" needs a mousePosition');
    const rect = await helper.lookupBoundingRect(interactionStep.mousePosition, {
      relativeToScrollOffset: interactionStep.relativeToScrollOffset,
      useLastKnownPosition: interactionStep.verification === 'none',
    });
    const targetPoint = await this.getTargetPoint(interactionStep.mousePosition, rect, helper);

    await this.moveMouseToPoint(interactionStep, run, helper, targetPoint, rect.width);
    return targetPoint;
  }

  private async getTargetPoint(
    mousePosition: IMousePosition,
    rect: IRectLookup,
    helper: IInteractionsHelper,
  ): Promise<IPoint> {
    if (isMousePositionXY(mousePosition)) return { x: rect.x, y: rect.y };

    const visible = helper.intersectRects(rect, await this.getVisibleBounds(helper));
    return helper.createPointInRect(visible.width && visible.height ? visible : rect, {
      paddingPercent: DefaultHumanEmulator.boxPaddingPercent,
    });
  }

  private async getVisibleBounds(helper: IInteractionsHelper): Promise<IRect> {
    return (await helper.frameBounds) ?? { x: 0, y: 0, ...helper.viewportSize };
  }

  protected async moveMouseToPoint(
    interactionStep: IInteractionStep,
    runFn: (interactionStep: IInteractionStep) => Promise<void>,
    helper: IInteractionsHelper,
    targetPoint: IPoint,
    targetWidth: number,
  ): Promise<boolean> {
    const mousePosition = helper.mousePosition;

    const vector = generateVector(
      mousePosition,
      targetPoint,
      targetWidth,
      DefaultHumanEmulator.minMoveVectorPoints,
      DefaultHumanEmulator.maxMoveVectorPoints,
      {
        threshold: DefaultHumanEmulator.overshootThreshold,
        radius: DefaultHumanEmulator.overshootRadius,
        spread: DefaultHumanEmulator.overshootSpread,
      },
    );

    if (!vector.length) return false;
    for (const { x, y } of vector) {
      await runFn({
        mousePosition: [x, y],
        command: InteractionCommand.move,
      });
    }
    return true;
  }

  protected async jitterMouse(
    helper: IInteractionsHelper,
    runFn: (interactionStep: IInteractionStep) => Promise<void>,
  ): Promise<void> {
    const mousePosition = helper.mousePosition;
    const jitterX = Math.max(mousePosition.x + Math.round(getRandomPositiveOrNegativeNumber()), 0);
    const jitterY = Math.max(mousePosition.y + Math.round(getRandomPositiveOrNegativeNumber()), 0);
    if (jitterX !== mousePosition.x || jitterY !== mousePosition.y) {
      // jitter mouse
      await runFn({
        mousePosition: [jitterX, jitterY],
        command: InteractionCommand.move,
      });
    }
  }

  /////// KEYBOARD /////////////////////////////////////////////////////////////////////////////////////////////////////

  protected getKeyboardCommandWithDelay(
    keyboardCommand: IKeyboardCommand,
    millisPerChar: number,
  ): IInteractionStep {
    const randomFactor = getRandomPositiveOrNegativeNumber() * (millisPerChar / 2);
    const delayMillis = Math.floor(randomFactor + millisPerChar);
    const keyboardKeyupDelay = Math.max(Math.ceil(Math.random() * 60), 10);
    return {
      command: InteractionCommand.type,
      keyboardCommands: [keyboardCommand],
      keyboardDelayBetween: delayMillis - keyboardKeyupDelay,
      keyboardKeyupDelay,
    };
  }

  protected calculateMillisPerChar(): number {
    if (!this.millisPerCharacter) {
      const wpmRange =
        DefaultHumanEmulator.wordsPerMinuteRange[1] - DefaultHumanEmulator.wordsPerMinuteRange[0];
      const wpm =
        Math.floor(Math.random() * wpmRange) + DefaultHumanEmulator.wordsPerMinuteRange[0];

      const averageWordLength = 5;
      const charsPerSecond = (wpm * averageWordLength) / 60;
      this.millisPerCharacter = Math.round(1000 / charsPerSecond);
    }
    return this.millisPerCharacter;
  }

  private async getScrollVector(
    interactionStep: IInteractionStep,
    helper: IInteractionsHelper,
  ): Promise<IPoint[]> {
    let shouldScrollX: boolean;
    let shouldScrollY: boolean;
    let scrollToPoint: IPoint;
    const currentScrollOffset = await helper.scrollOffset;

    const { mousePosition, relativeToScrollOffset, verification } = interactionStep;
    if (!mousePosition) throw new Error('"Interaction.scroll" needs a mousePosition');
    if (isMousePositionXY(mousePosition)) {
      const [x, y] = mousePosition as IMousePositionXY;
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
    } else {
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
      if (shouldScrollY) scrollToPoint.y += currentScrollOffset.y;
      else scrollToPoint.y = currentScrollOffset.y;

      if (shouldScrollX) scrollToPoint.x += currentScrollOffset.x;
      else scrollToPoint.x = currentScrollOffset.x;
    }

    if (!shouldScrollY && !shouldScrollX) return [];

    let lastPoint: IPoint = currentScrollOffset;
    const maxVectorPoints = helper.doesBrowserAnimateScrolling
      ? 2
      : DefaultHumanEmulator.maxScrollVectorPoints;

    const scrollVector = generateVector(
      currentScrollOffset,
      scrollToPoint,
      200,
      DefaultHumanEmulator.minScrollVectorPoints,
      maxVectorPoints,
      {
        threshold: DefaultHumanEmulator.overshootThreshold,
        radius: DefaultHumanEmulator.overshootRadius,
        spread: DefaultHumanEmulator.overshootSpread,
      },
    );

    const points: IPoint[] = [];
    for (let point of scrollVector) {
      // convert points into deltas from previous scroll point
      const scrollX = shouldScrollX ? Math.round(point.x) : currentScrollOffset.x;
      const scrollY = shouldScrollY ? Math.round(point.y) : currentScrollOffset.y;
      if (scrollY === lastPoint.y && scrollX === lastPoint.x) continue;
      if (scrollY < 0 || scrollX < 0) continue;

      point = {
        x: scrollX,
        y: scrollY,
      };

      const scrollYPixels = Math.abs(scrollY - lastPoint.y);
      // if too big a jump, backfill smaller jumps
      if (scrollYPixels > DefaultHumanEmulator.maxScrollIncrement) {
        const isNegative = scrollY < lastPoint.y;
        const chunks = splitIntoMaxLengthSegments(
          scrollYPixels,
          DefaultHumanEmulator.maxScrollIncrement,
        );
        for (const chunk of chunks) {
          const deltaY = isNegative ? -chunk : chunk;
          const scrollYChunk = Math.max(lastPoint.y + deltaY, 0);
          if (scrollYChunk === lastPoint.y) continue;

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

  private async resolveMoveAndClickForInvisibleNode(
    interactionStep: IInteractionStep,
    runFn: (interactionStep: IInteractionStep) => Promise<void>,
    helper: IInteractionsHelper,
    targetRect: IRectLookup,
  ): Promise<IMousePosition> {
    const viewport = helper.viewportSize;

    const interactionName = `"Interaction.${interactionStep.command}"`;
    const { nodeVisibility } = targetRect;
    // callers come here only after looking up targetRect, with its visibility, from mousePosition
    const mousePosition = interactionStep.mousePosition as IMousePosition;
    if (!nodeVisibility) throw new Error(`${interactionName} element visibility is unknown.`);
    const { hasDimensions, isConnected, nodeExists } = nodeVisibility;
    helper.logger.warn(`${interactionName} element not visible.`, {
      interactionStep,
      target: targetRect,
      viewport,
    });

    if (!nodeExists) throw new Error(`${interactionName} element does not exist.`);

    // if node is not connected, we need to pick our strategy
    if (!isConnected) {
      const { verification } = interactionStep;
      if (verification === 'elementAtPath') {
        // a disconnected node means the position was a node path, not x/y
        const nodePointer = await helper.reloadJsPath(
          mousePosition as Exclude<IMousePosition, IMousePositionXY>,
        );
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
      const y =
        roomAbove > roomBelow
          ? obstructedByElementRect.y - gap - targetRect.height
          : obstructionBottom + gap;
      const scrollOffset = await helper.scrollOffset;
      const scrollBeyondObstruction = {
        ...interactionStep,
        mousePosition: [
          scrollOffset.x,
          Math.max(0, Math.round(scrollOffset.y + targetRect.y - y)),
        ] as IMousePositionXY,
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
}

async function delay(millis: number): Promise<void> {
  if (!millis) return;
  await new Promise<void>(resolve => setTimeout(resolve, Math.floor(millis)).unref());
}

function scrollOffsetToShow(
  position: number,
  scrollOffset: number,
  viewportLength: number,
): number {
  if (position >= scrollOffset && position < scrollOffset + viewportLength) return scrollOffset;
  return Math.max(0, Math.round(position - viewportLength / 2));
}

function splitIntoMaxLengthSegments(total: number, maxValue: number): number[] {
  const values: number[] = [];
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

function getRandomPositiveOrNegativeNumber(): number {
  const negativeMultiplier = Math.random() < 0.5 ? -1 : 1;

  return Math.random() * negativeMultiplier;
}
