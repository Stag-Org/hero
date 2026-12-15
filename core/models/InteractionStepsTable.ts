import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import {
  IElementInteractVerification,
  IInteractionCommand,
  IInteractionStep,
  IKeyboardCommand,
  isMousePositionXY,
} from '@stag-org/unblocked-specification/agent/interact/IInteractions';

export default class InteractionStepsTable extends SqliteTable<IInteractionStepRecord> {
  constructor(db: SqliteDatabase) {
    super(db, 'InteractionSteps', [
      ['tabId', 'INTEGER'],
      ['frameId', 'INTEGER'],
      ['commandId', 'INTEGER'],
      ['command', 'TEXT'],
      ['mousePositionX', 'INTEGER'],
      ['mousePositionY', 'INTEGER'],
      ['mousePositionJsPath', 'TEXT'],
      ['mouseButton', 'TEXT'],
      ['simulateOptionClickOnNodeId', 'INTEGER'],
      ['keyboardCommands', 'TEXT'],
      ['keyboardDelayBetween', 'INTEGER'],
      ['keyboardKeyupDelay', 'INTEGER'],
      ['delayMillis', 'INTEGER'],
      ['verification', 'TEXT'],
      ['relativeToScrollOffsetX', 'INTEGER'],
      ['relativeToScrollOffsetY', 'INTEGER'],
      ['startTimestamp', 'DATETIME'],
      ['endTimestamp', 'DATETIME'],
    ]);
  }

  public insert(
    tabId: number,
    frameId: number,
    commandId: number | undefined,
    step: IInteractionStep,
    startTimestamp: number,
    endTimestamp: number,
  ): void {
    const mouseXY = isMousePositionXY(step.mousePosition) ? step.mousePosition : null;
    super.queuePendingInsert([
      tabId,
      frameId,
      commandId,
      step.command,
      mouseXY ? mouseXY[0] : null,
      mouseXY ? mouseXY[1] : null,
      !mouseXY ? JSON.stringify(step.mousePosition) : null,
      step.mouseButton,
      step.simulateOptionClickOnNodeId,
      step.keyboardCommands ? JSON.stringify(step.keyboardCommands) : null,
      step.keyboardDelayBetween,
      step.keyboardKeyupDelay,
      step.delayMillis,
      step.verification,
      step.relativeToScrollOffset?.x,
      step.relativeToScrollOffset?.y,
      startTimestamp,
      endTimestamp,
    ]);
  }
}

export interface IInteractionStepRecord {
  tabId: number;
  frameId: number;
  commandId: number;
  command: IInteractionCommand;
  mousePositionX: number;
  mousePositionY: number;
  mousePositionJsPath: string;
  mouseButton: string;
  simulateOptionClickOnNodeId?: number;
  keyboardCommands?: IKeyboardCommand[];
  keyboardDelayBetween?: number;
  keyboardKeyupDelay?: number;
  delayMillis?: number;
  verification?: IElementInteractVerification;
  relativeToScrollOffsetX: number;
  relativeToScrollOffsetY: number;
  startTimestamp: number;
  endTimestamp: number;
}
