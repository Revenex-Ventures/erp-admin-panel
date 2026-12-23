// Split PostgreSQL scripts without splitting quoted function bodies or comments.
export function statements(sql) {
  const out = []; let start = 0; let quote = null; let comment = 0;
  for (let i = 0; i < sql.length; i++) {
    if (comment === 1) { if (sql[i] === '\n') comment = 0; continue; }
    if (comment === 2) { if (sql.slice(i, i + 2) === '*/') { comment = 0; i++; } continue; }
    if (quote) {
      if (sql.slice(i, i + quote.length) === quote) {
        if (quote.length === 1 && sql[i + 1] === quote) i++;
        else { i += quote.length - 1; quote = null; }
      }
      continue;
    }
    if (sql.slice(i, i + 2) === '--') { comment = 1; i++; continue; }
    if (sql.slice(i, i + 2) === '/*') { comment = 2; i++; continue; }
    if (sql[i] === "'" || sql[i] === '"') { quote = sql[i]; continue; }
    const dollar = sql[i] === '$' && sql.slice(i).match(/^\$(?:[a-zA-Z_][\w]*)?\$/);
    if (dollar) { quote = dollar[0]; i += quote.length - 1; continue; }
    if (sql[i] === ';') { out.push(sql.slice(start, i + 1)); start = i + 1; }
  }
  if (sql.slice(start).trim()) out.push(sql.slice(start));
  return out.map(s => s.trim()).filter(Boolean);
}

export const commandText = s => s.replace(/^(?:\s|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, '').trim();
