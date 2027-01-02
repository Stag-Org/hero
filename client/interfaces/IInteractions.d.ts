import { IKeyboardKeyCode } from '@stag-org/unblocked-specification/agent/interact/IKeyboardLayoutUS';
import { IKeyboardShortcut } from '@stag-org/unblocked-specification/agent/interact/IKeyboardShortcuts';
import { IElementInteractVerification, IMousePositionXY } from '@stag-org/unblocked-specification/agent/interact/IInteractions';
import { ISuperElement } from '@stag-org/awaited-dom/base/interfaces/super';
export type IInteraction = ICommand | ICommandDetailed;
type IInteractions = IInteraction[];
export default IInteractions;
export declare enum Command {
    scroll = "scroll",
    move = "move",
    click = "click",
    clickLeft = "clickLeft",
    clickMiddle = "clickMiddle",
    clickRight = "clickRight",
    clickDown = "clickDown",
    clickDownLeft = "clickDownLeft",
    clickDownMiddle = "clickDownMiddle",
    clickDownRight = "clickDownRight",
    clickUp = "clickUp",
    clickUpLeft = "clickUpLeft",
    clickUpMiddle = "clickUpMiddle",
    clickUpRight = "clickUpRight",
    doubleclick = "doubleclick",
    doubleclickLeft = "doubleclickLeft",
    doubleclickMiddle = "doubleclickMiddle",
    doubleclickRight = "doubleclickRight",
    keyPress = "keyPress",
    keyDown = "keyDown",
    keyShortcut = "keyShortcut",
    keyUp = "keyUp",
    type = "type",
    waitForMillis = "waitForMillis"
}
export type ICommand = Exclude<keyof typeof Command, 'keyPress' | 'keyDown' | 'keyUp' | 'keyShortcut' | 'type' | 'waitForMillis'>;
export interface ICommandDetailed {
    [Command.scroll]?: null | IMousePositionXY | ISuperElement;
    [Command.move]?: null | IMousePositionXY | ISuperElement;
    [Command.click]?: null | IMousePositionXY | ISuperElement | ISuperElementWithVerification;
    [Command.clickLeft]?: null | IMousePositionXY | ISuperElement;
    [Command.clickMiddle]?: null | IMousePositionXY | ISuperElement;
    [Command.clickRight]?: null | IMousePositionXY | ISuperElement;
    [Command.doubleclick]?: null | IMousePositionXY | ISuperElement | ISuperElementWithVerification;
    [Command.doubleclickLeft]?: null | IMousePositionXY | ISuperElement;
    [Command.doubleclickMiddle]?: null | IMousePositionXY | ISuperElement;
    [Command.doubleclickRight]?: null | IMousePositionXY | ISuperElement;
    [Command.clickUp]?: null | IMousePositionXY | ISuperElement;
    [Command.clickUpLeft]?: null | IMousePositionXY | ISuperElement;
    [Command.clickUpMiddle]?: null | IMousePositionXY | ISuperElement;
    [Command.clickUpRight]?: null | IMousePositionXY | ISuperElement;
    [Command.clickDown]?: null | IMousePositionXY | ISuperElement;
    [Command.clickDownLeft]?: null | IMousePositionXY | ISuperElement;
    [Command.clickDownMiddle]?: null | IMousePositionXY | ISuperElement;
    [Command.clickDownRight]?: null | IMousePositionXY | ISuperElement;
    [Command.type]?: ITypeInteraction | ITypeInteraction[];
    [Command.keyPress]?: IKeyboardKeyCode;
    [Command.keyUp]?: IKeyboardKeyCode;
    [Command.keyDown]?: IKeyboardKeyCode;
    [Command.keyShortcut]?: IKeyboardShortcut;
    [Command.waitForMillis]?: number;
}
export type ITypeInteraction = string | IKeyboardKeyCode;
export type ISuperElementWithVerification = {
    element: ISuperElement;
    verification: IElementInteractVerification;
};
