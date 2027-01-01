import ICommandMeta from '@stag-org/hero-interfaces/ICommandMeta';
import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
export default class CommandsTable extends SqliteTable<ICommandMeta> {
    history: ICommandMeta[];
    get last(): ICommandMeta | undefined;
    get lastId(): number | undefined;
    private historyById;
    constructor(db: SqliteDatabase);
    loadHistory(): ICommandMeta[];
    hasCommand(id: number, retry: number): boolean;
    insert(commandMeta: ICommandMeta): void;
}
