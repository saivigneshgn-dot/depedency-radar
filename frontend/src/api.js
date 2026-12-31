export async function request(path, options = {}) {
  const response = await fetch('/api' + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    const detail = result.detail;
    const error = new Error(typeof detail === 'string' ? detail : 'Check the entered values and try again.');
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

export const uid = () => crypto.randomUUID();
export const today = () => new Date().toISOString().slice(0, 10);
export function addDays(date, days) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function template(kind = 'shop') {
  const names = kind === 'mobile'
    ? ['Product design', 'App foundation', 'Home screen', 'Account screen', 'Device testing', 'Release', 'Help content']
    : ['Database design', 'Backend API', 'Dashboard UI', 'Checkout UI', 'Integration tests', 'Launch', 'Help content'];
  const ids = names.map(() => uid());
  const deps = [[], [0], [1], [1], [2, 3], [4], [0]];
  return names.map((name, i) => ({
    id: ids[i], name, duration: [2, 4, 3, 3, 2, 1, 2][i],
    predecessors: deps[i].map(n => ids[n]), status: i === 0 ? 'Completed' : i === 1 ? 'In progress' : 'Pending',
    owner: ['Alex', 'Sam', 'Maya', 'Jordan', 'Taylor', 'Alex', 'Maya'][i],
  }));
}

// CSV supports quoted fields, escaped quotes and pipe-separated prerequisite names.
export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
      row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw new Error('A CSV quote is not closed.');
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return rows;
}
export function csvTasks(text) {
  const rows = parseCSV(text);
  const headings = (rows.shift() || []).map(s => s.replace(/^\uFEFF/, '').toLowerCase());
  const n = headings.indexOf('name'), d = headings.indexOf('duration'), p = headings.indexOf('depends_on');
  if (n < 0 || d < 0) throw new Error('CSV needs name and duration columns.');
  const tasks = rows.map(row => ({
    id: uid(), name: row[n], duration: Number(row[d]), predecessors: [], status: 'Pending', owner: '',
  }));
  const ids = new Map(tasks.map(t => [t.name, t.id]));
  if (ids.size !== tasks.length || tasks.some(t => !t.name || !Number.isInteger(t.duration) || t.duration < 0))
    throw new Error('Use unique names and nonnegative whole durations.');
  rows.forEach((row, i) => {
    tasks[i].predecessors = (row[p] || '').split('|').filter(Boolean).map(name => {
      if (!ids.has(name.trim())) throw new Error('Unknown prerequisite: ' + name);
      return ids.get(name.trim());
    });
  });
  return tasks;
}
