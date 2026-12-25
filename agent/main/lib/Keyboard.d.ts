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
import { IKeyboardKey } from '@stag-org/unblocked-specification/agent/interact/IKeyboardLayoutUS';
import { IKeyboard } from '@stag-org/unblocked-specification/agent/interact/IInput';
import DevtoolsSession from './DevtoolsSession';
export declare class Keyboard implements IKeyboard {
    modifiers: number;
    private devtoolsSession;
    private pressedKeys;
    private readonly waitForInputReady;
    /**
     * @param waitForInputReady resolves once the page accepts input (see Page.waitForInputReady)
     */
    constructor(devtoolsSession: DevtoolsSession, waitForInputReady?: () => Promise<void>);
    down(key: IKeyboardKey): Promise<void>;
    command(command: string): Promise<void>;
    up(key: IKeyboardKey): Promise<void>;
    sendCharacter(char: string): Promise<void>;
    press(key: IKeyboardKey, keyupDelay?: number): Promise<void>;
    /**
     * Types one character the way a person does on a US keyboard: a character on the shifted layer of a key (capitals,
     * "!", "?") holds Shift around that key, so the page sees Shift's own events and shiftKey on the key's.
     */
    typeCharacter(char: IKeyboardKey, keyupDelay?: number): Promise<void>;
    insertText(text: string): Promise<void>;
    private keyDescriptionForString;
    private macCommandsForCode;
    private isModifierActive;
    /** The code of the key that types this character with Shift held, or null if it needs no Shift. */
    static shiftedCharacterCode(char: string): IKeyboardKey | null;
    private static modifierBit;
}
