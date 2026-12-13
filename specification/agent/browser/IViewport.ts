export default interface IViewport {
  width: number;
  height: number;
  deviceScaleFactor?: number;
  screenWidth?: number;
  colorDepth?: number;
  screenHeight?: number;
  positionX?: number;
  positionY?: number;
  // the window's outer size (window.outerWidth and outerHeight). Unset: the browser's own window size.
  windowWidth?: number;
  windowHeight?: number;
  // the part of the screen outside the taskbar or menu bar (screen.availLeft, availTop, availWidth
  // and availHeight). Unset: from the emulator data of the operating system.
  screenAvailLeft?: number;
  screenAvailTop?: number;
  screenAvailWidth?: number;
  screenAvailHeight?: number;
  isDefault?: boolean;
}
