export default interface ICommandMarker {
    readonly lastId: number | undefined;
    incrementMark?(action: string): void;
    getStartingCommandIdFor(marker: 'waitForLocation'): number;
}
