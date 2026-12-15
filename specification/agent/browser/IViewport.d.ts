export default interface IViewport {
    width: number;
    height: number;
    deviceScaleFactor?: number;
    screenWidth?: number;
    colorDepth?: number;
    screenHeight?: number;
    positionX?: number;
    positionY?: number;
    windowWidth?: number;
    windowHeight?: number;
    screenAvailLeft?: number;
    screenAvailTop?: number;
    screenAvailWidth?: number;
    screenAvailHeight?: number;
    isDefault?: boolean;
}
