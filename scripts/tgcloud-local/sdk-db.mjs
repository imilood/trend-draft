// Local stand-in for the `sdk/db` module (schema DSL + sql tag). Just enough to create tables from tgcloud/schema.js and run raw SQL.
export function sql(strings, ...values) {
  let text = '';
  const params = [];
  strings.forEach((s, i) => {
    text += s;
    if (i < values.length) {
      const v = values[i];
      if (v && v.__sql) { text += v.text; params.push(...v.params); }
      else if (v && v.__col) text += `"${v.name}"`;
      else { text += '?'; params.push(v === undefined ? null : v); }
    }
  });
  return { __sql: true, text, params };
}
sql.raw = (t) => ({ __sql: true, text: t, params: [] });

class Col {
  constructor(type, name, opts = {}) { this.type = type; this.name = name; this.opts = opts; this.mods = {}; }
  primaryKey(o) { this.mods.pk = true; if (o?.autoIncrement) this.mods.auto = true; return this; }
  notNull() { this.mods.notNull = true; return this; }
  unique() { this.mods.unique = true; return this; }
  default(v) { this.mods.default = v; return this; }
  deprecated() { return this; }
  references() { throw new Error('foreign keys are not supported by Telegram Serverless'); }
}
const col = (type) => (name, opts) => new Col(type, name, opts);
export const text = col('TEXT'), integer = col('INTEGER'), real = col('REAL'), numeric = col('NUMERIC'), blob = col('BLOB');
export const boolean = col('INTEGER'), json = col('TEXT');

class Idx {
  constructor(name, unique) { this.name = name; this.unique = unique; this.cols = []; }
  on(...c) { this.cols = c; return this; }
  where() { return this; }
}
export const index = (n) => new Idx(n, false);
export const uniqueIndex = (n) => new Idx(n, true);

export function table(name, columns, extras) {
  const cols = Object.entries(columns).map(([key, c]) => { if (!c.name) c.name = key; c.key = key; return c; });
  const refs = Object.fromEntries(cols.map((c) => [c.key, { __col: true, name: c.name }]));
  const indexes = extras ? Object.values(extras(refs)) : [];
  const t = { __table: true, name, cols, indexes };
  t.deprecated = () => t;
  t.strict = () => t;
  return t;
}

/** CREATE TABLE / INDEX statements for a schema module, so tests run against the same definitions that get deployed. */
export function ddl(schemaModule) {
  const out = [];
  for (const t of Object.values(schemaModule).filter((x) => x?.__table)) {
    const cols = t.cols.map((c) => {
      let s = `"${c.name}" ${c.type}`;
      if (c.mods.pk) s += ' PRIMARY KEY' + (c.mods.auto ? ' AUTOINCREMENT' : '');
      if (c.mods.notNull) s += ' NOT NULL';
      if (c.mods.unique) s += ' UNIQUE';
      if (c.mods.default !== undefined) s += ` DEFAULT ${typeof c.mods.default === 'string' ? `'${c.mods.default.replace(/'/g, "''")}'` : c.mods.default}`;
      return s;
    });
    out.push(`CREATE TABLE IF NOT EXISTS "${t.name}" (${cols.join(', ')})`);
    for (const i of t.indexes) out.push(`CREATE ${i.unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS "${i.name}" ON "${t.name}" (${i.cols.map((c) => `"${c.name}"`).join(', ')})`);
  }
  return out;
}
export const eq = () => { throw new Error('query builder is not available in the local shim; use raw SQL'); };
