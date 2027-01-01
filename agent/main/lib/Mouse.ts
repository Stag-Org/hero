/**
 * Copyright 2018 Google Inc. All rights reserved.
 * Modifications copyright (c) Data Liberation Foundation Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { IMouseButton } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import { IMouseOptions } from '@stag-org/unblocked-specification/agent/interact/IInput';
import IPoint from '@stag-org/unblocked-specification/agent/browser/IPoint';
import DevtoolsSession from './DevtoolsSession';
import { Keyboard } from './Keyboard';

/**
 * The Mouse class operates in main-frame CSS pixels
 * relative to the top-left corner of the viewport.
 * @remarks
 * Every `page` object has its own Mouse, accessible with [`page.mouse`](#pagemouse).
 *
 * @example
 * ```js
 * // Using ‘page.mouse’ to trace a 100x100 square.
 * await page.mouse.move(0, 0);
 * await page.mouse.down();
 * await page.mouse.move(0, 100);
 * await page.mouse.move(100, 100);
 * await page.mouse.move(100, 0);
 * await page.mouse.move(0, 0);
 * await page.mouse.up();
 * ```
 *
 * **Note**: The mouse events trigger synthetic `MouseEvent`s.
 * This means that it does not fully replicate the functionality of what a normal user
 * would be able to do with their mouse.
 *
 * For example, dragging and selecting text is not possible using `page.mouse`.
 * Instead, you can use the {@link https://developer.mozilla.org/en-US/docs/Web/API/DocumentOrShadowRoot/getSelection | `DocumentOrShadowRoot.getSelection()`} functionality implemented in the platform.
 *
 * @public
 */

// MouseEvent.buttons bits
const buttonBits: Record<IMouseButton, number> = { left: 1, right: 2, middle: 4 };

export default class Mouse {
  public position: IPoint = { x: 0, y: 0 };

  private devtoolsSession: DevtoolsSession;
  private keyboard: Keyboard;
  private button: IMouseButton | 'none' = 'none';
  private readonly waitForInputReady: () => Promise<void>;
  private buttons = 0;
  private pending: Promise<void> = Promise.resolve();

  // Compute each event from the last successful dispatch. A rejection belongs
  // to that caller only and must not strand later input behind a rejected promise.
  private enqueue(dispatch: () => Promise<void>): Promise<void> {
    const result = this.pending.then(dispatch);
    this.pending = result.catch(() => {});
    return result;
  }

  /**
   * @param waitForInputReady resolves once the page accepts input (see Page.waitForInputReady)
   */
  constructor(
    devtoolsSession: DevtoolsSession,
    keyboard: Keyboard,
    waitForInputReady?: () => Promise<void>,
  ) {
    this.devtoolsSession = devtoolsSession;
    this.keyboard = keyboard;
    this.waitForInputReady = waitForInputReady ?? (() => Promise.resolve());
  }

  async move(x: number, y: number): Promise<void> {
    const roundedX = Math.round(x ?? 0);
    const roundedY = Math.round(y ?? 0);
    return this.enqueue(async () => {
      if (roundedX === this.position.x && roundedY === this.position.y) return;

      await this.waitForInputReady();
      await this.devtoolsSession.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        button: this.button,
        buttons: this.buttons,
        // a mouse reports pressure 0.5 while a button is down, and 0 otherwise (Pointer Events spec)
        force: this.buttons ? 0.5 : 0,
        x: roundedX,
        y: roundedY,
        modifiers: this.keyboard.modifiers,
      });
      this.position.x = roundedX;
      this.position.y = roundedY;
    });
  }

  async down(options: IMouseOptions = {}): Promise<void> {
    const { button = 'left', clickCount = 1 } = options;
    return this.enqueue(async () => {
      const buttons = this.buttons | (buttonBits[button] ?? 0);
      await this.waitForInputReady();
      await this.devtoolsSession.send('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        button,
        buttons,
        force: 0.5,
        x: this.position.x,
        y: this.position.y,
        modifiers: this.keyboard.modifiers,
        clickCount,
      });
      this.button = button;
      this.buttons = buttons;
    });
  }

  async up(options: IMouseOptions = {}): Promise<void> {
    const { button = 'left', clickCount = 1 } = options;
    return this.enqueue(async () => {
      const buttons = this.buttons & ~(buttonBits[button] ?? 0);
      await this.waitForInputReady();
      await this.devtoolsSession.send('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        button,
        buttons,
        force: buttons ? 0.5 : 0,
        x: this.position.x,
        y: this.position.y,
        modifiers: this.keyboard.modifiers,
        clickCount,
      });
      this.buttons = buttons;
      this.button =
        (Object.keys(buttonBits) as IMouseButton[]).find(key => buttons & buttonBits[key]) ??
        'none';
    });
  }

  async wheel(options: { deltaX?: number; deltaY?: number } = {}): Promise<void> {
    const deltaX = Math.round(options.deltaX ?? 0);
    const deltaY = Math.round(options.deltaY ?? 0);

    if (deltaX === 0 && deltaY === 0) return;

    return this.enqueue(async () => {
      // a wheel event is a mouse event: it happens where the pointer is (and scrolls what is under it)
      await this.waitForInputReady();
      await this.devtoolsSession.send('Input.dispatchMouseEvent', {
        type: 'mouseWheel',
        x: this.position.x,
        y: this.position.y,
        buttons: this.buttons,
        deltaX,
        deltaY,
        modifiers: this.keyboard.modifiers,
        pointerType: 'mouse',
      });
    });
  }
}
