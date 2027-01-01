import SessionDb from '../dbs/SessionDb';

test('post data is binary before and after flush, and legacy text still loads', async () => {
  const db = new SessionDb('binary', ':memory:');
  try {
    const bytes = Buffer.from([0, 254, 0x80, 255, 32]);
    db.resources.insert(
      1,
      { id: 1, type: 'Fetch', request: { method: 'POST', url: 'about:blank' } } as any,
      bytes,
      null,
      {} as any,
    );
    expect(db.resources.getResourcePostDataById(1)).toEqual(bytes);
    db.flush();
    expect(db.resources.getResourcePostDataById(1)).toEqual(bytes);
    db.resources.db.exec('UPDATE Resources SET requestPostData=NULL');
    expect((await db.resources.getMeta(1, true)).request.postData).toBeNull();
    db.resources.db.exec("UPDATE Resources SET requestPostData=X''");
    expect((await db.resources.getMeta(1, true)).request.postData).toEqual(Buffer.alloc(0));
    db.resources.db.exec("UPDATE Resources SET requestPostData='old'");
    expect(db.resources.getResourcePostDataById(1)).toEqual(Buffer.from('old'));
  } finally {
    db.close();
  }
});
