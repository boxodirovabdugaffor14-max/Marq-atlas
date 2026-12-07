import postgres from 'postgres';

export function openDatabase(url) {
  const sql = postgres(url,{max:2,prepare:false,idle_timeout:20,connect_timeout:8,ssl:'require'});
  function prepare(query,values=[]) {
    let index = 0;
    let statement = query.replaceAll('?',() => '$' + ++index);
    if (statement.startsWith('INSERT OR IGNORE INTO ')) {
      statement = statement.replace('INSERT OR IGNORE INTO ','INSERT INTO ') + ' ON CONFLICT DO NOTHING';
    }
    const run = client => client.unsafe(statement,values);
    return {
      bind: (...parameters) => prepare(query,parameters),
      first: async () => (await run(sql))[0] ?? null,
      all: async () => ({results:await run(sql)}),
      run: () => run(sql),
      transaction: run,
    };
  }
  return {
    prepare,
    batch: statements => sql.begin(tx => statements.map(statement => statement.transaction(tx))),
  };
}
