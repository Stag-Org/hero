export default interface ILog extends IBoundLog<ILogData> {
  level?: string;
  flush?(): void;
}

export interface IBoundLog<Base = any> {
  boundContext: any;
  stats<T extends Base>(action: string, data?: T): number;
  info<T extends Base>(action: string, data?: T): number;
  warn<T extends Base>(action: string, data?: T): number;
  error<T extends Base>(action: string, data?: T | { error: Error }): number;
  createChild(module: NodeModule, boundData?: any): IBoundLog;
}

export interface ILogData {
  // null for log lines that belong to no session
  sessionId: string | null;
  parentLogId?: number;
}
