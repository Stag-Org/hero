export default interface ICommandMarker {
  // undefined before the first command
  readonly lastId: number | undefined;
  incrementMark?(action: string): void;
  getStartingCommandIdFor(marker: 'waitForLocation'): number;
}
