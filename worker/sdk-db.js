// Table DSL stubs (schema.js is only needed at build time to emit worker/schema.sql) + the `sql` tag.
export function sql(strings, ...values) {
  let text = ''; const params = [];
  strings.forEach((s, i) => {
    text += s;
    if (i < values.length) { const v = values[i]; if (v && v.__sql) { text += v.text; params.push(...v.params); } else { text += '?'; params.push(v === undefined ? null : v); } }
  });
  return { __sql: true, text, params };
}
sql.raw = (t) => ({ __sql: true, text: t, params: [] });
