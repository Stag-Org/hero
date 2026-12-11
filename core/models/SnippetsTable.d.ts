import { Database as SqliteDatabase } from 'better-sqlite3';
import SqliteTable from '@stag-org/commons/lib/SqliteTable';
import IDataSnippet from '@stag-org/hero-interfaces/IDataSnippet';
export default class SnippetsTable extends SqliteTable<IDataSnippet> {
    constructor(db: SqliteDatabase);
    getByName(name: string): IDataSnippet[];
    insert(name: string, value: any, timestamp: number, commandId: number): IDataSnippet;
}
