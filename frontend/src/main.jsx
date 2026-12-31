import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { request, uid, today, addDays, template, csvTasks, parseCSV } from './api';
import Graph from './Graph';
import Account from './Account';
import './base.css';
import './ui.css';

const icons = {
  dashboard: 'M3 10L12 3l9 7v10H3z',
  projects: 'M3 7h7l2 3h9v10H3z',
  tasks: 'M4 6h16M4 12h16M4 18h16',
  notifications: 'M6 17h12l-2-3V9a4 4 0 0 0-8 0v5zM10 20h4',
  guide: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 9a2 2 0 1 1 3 2l-1 2m0 3h.01',
};
function Icon({ name }) {
  return <svg className="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name] || icons.guide} /></svg>;
}
function Logo() {
  return <svg className="logo" viewBox="0 0 40 40" fill="none" aria-hidden="true"><rect width="40" height="40" rx="12" fill="#245cf5" /><circle cx="20" cy="20" r="13" stroke="white" opacity=".5" /><circle cx="20" cy="20" r="8" stroke="white" /><path d="M20 20l10-10M20 20l-10 7" stroke="white" strokeWidth="1.7" /><circle cx="20" cy="20" r="3" fill="white" /><circle cx="30" cy="10" r="2.5" fill="white" /><circle cx="10" cy="27" r="2.5" fill="white" /></svg>;
}
function readRoute() {
  return (location.hash.slice(1) || 'home').split('/').map(decodeURIComponent);
}
function navigate(...parts) { location.hash = parts.map(encodeURIComponent).join('/'); }
let resetToken = null;
function consumeResetLink() {
  const hash = location.hash.slice(1);
  if (!hash.startsWith('reset-password?')) return;
  resetToken = new URLSearchParams(hash.split('?')[1]).get('token');
  history.replaceState(null, '', location.pathname + '#reset-password');
}
consumeResetLink();
function localValue(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function remember(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Storage may be unavailable. */ }
}
function effectiveStatus(task, project) {
  if (task.status === 'Pending' && task.predecessors.some(id => project.tasks.find(t => t.id === id)?.status !== 'Completed')) return 'Blocked';
  return task.status;
}
function progress(p) {
  return p.tasks.length ? Math.round(100 * p.tasks.filter(t => t.status === 'Completed').length / p.tasks.length) : 0;
}
function healthLabel(score) { return score >= 80 ? 'Healthy' : score >= 55 ? 'Needs attention' : 'At risk'; }
function timeLabel(value) {
  if (!value) return 'Earlier';
  const ms = Date.parse(value.endsWith('Z') || value.includes('+') ? value : value + 'Z');
  const mins = Math.max(0, Math.floor((Date.now() - ms) / 60000));
  return mins < 1 ? 'Just now' : mins < 60 ? mins + ' min ago' : mins < 1440 ? Math.floor(mins / 60) + ' hr ago' : new Date(ms).toLocaleDateString();
}
function Modal({ title, children, onClose }) {
  useEffect(() => {
    const close = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [onClose]);
  return <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="card modal" role="dialog" aria-modal="true" aria-label={title}>
      <div className="sectionhead"><h3>{title}</h3><button className="ghost small" onClick={onClose} aria-label="Close">✕</button></div>
      {children}
    </section>
  </div>;
}
function Field({ label, children }) { return <label className="field"><span>{label}</span>{children}</label>; }
function Stat({ label, value }) { return <div className="card stat"><span>{label}</span><strong>{value}</strong></div>; }
function Progress({ value }) { return <div className="progress"><i style={{ width: value + '%' }} /></div>; }

function Home({ onEnter, onGuide }) {
  return <>
    <section className="hero">
      <div><span className="tag"><i className="dot" /> Project intelligence</span>
        <h1>See the impact<br />before delays spread.</h1>
        <p>Map task dependencies, identify critical paths and explore schedule risks in one clear workspace.</p>
        <div className="actions"><button className="primary" onClick={onEnter}>Open workspace →</button><button className="ghost" onClick={onGuide}>How it works</button></div>
      </div>
      <div className="heroArt"><svg viewBox="0 0 420 320" role="img" aria-label="Connected task radar illustration">
        <defs><radialGradient id="glow"><stop stopColor="#468aff" stopOpacity=".5" /><stop offset="1" stopColor="#468aff" stopOpacity="0" /></radialGradient></defs>
        <circle cx="210" cy="160" r="150" fill="url(#glow)" />
        <g fill="none" stroke="#8bb0ff" opacity=".4">{[34, 64, 94, 124, 145].map(r => <circle key={r} cx="210" cy="160" r={r} />)}<path d="M65 160h290M210 15v290M108 58l204 204M108 262L312 58" /></g>
        <path d="M210 160V15a145 145 0 0 1 135 92z" fill="#568aff" opacity=".2" />
        <path d="M94 202l116-42 74-68 41 98-115-30-40 93 155-63" fill="none" stroke="#94b9ff" strokeWidth="2" />
        {[[94,202],[210,160],[284,92],[325,190],[170,253]].map(([x,y]) => <g key={x}><circle cx={x} cy={y} r="11" fill="#3975ff" opacity=".4" /><circle cx={x} cy={y} r="5" fill="#e9f2ff" stroke="#5894ff" strokeWidth="2" /></g>)}
        <rect x="227" y="144" width="88" height="25" rx="7" fill="#203d70" stroke="#527bb8" /><text x="238" y="160" fontSize="11" fill="#dce9ff">Critical task</text>
      </svg></div>
    </section>
    <section className="section"><div className="eyebrow">Core capabilities</div><h2>From dependencies to decisions</h2>
      <div className="cards section">{[['projects','Dependency mapping','Explore how tasks connect in an interactive graph.'],['guide','Critical path analysis','Identify the work that controls your earliest finish.'],['tasks','Delay simulation','Test a change and see its downstream impact.']].map(([icon,title,description]) =>
        <div className="card" key={title}><div className="featureIcon"><Icon name={icon} /></div><h3>{title}</h3><p className="muted">{description}</p></div>)}</div>
    </section>
  </>;
}
function Dashboard({ projects, onGuide, onHealth, onOpen, mode, onCreate }) {
  const active = projects.filter(p => mode === 'archived' ? p.archived : !p.archived);
  const [chosen, setChosen] = useState('');
  const p = active.find(x => x.id === chosen) || active[0];
  const all = active.flatMap(x => x.tasks.map(t => effectiveStatus(t, x)));
  const [detail, setDetail] = useState(null);
  return <>
    <div className="sectionhead"><div><div className="eyebrow">Workspace</div><h2>{mode === 'dashboard' ? 'Project Overview' : mode === 'archived' ? 'Archived projects' : 'Projects'}</h2>
      <p className="muted">Track progress, dependencies and schedule risk.</p></div>
      <div className="actions"><button onClick={onGuide}><Icon name="guide" /> Guide</button><button className="primary" onClick={onCreate}>+ Create Project</button></div>
    </div>
    <div className="stats"><Stat label="Total Projects" value={active.length} /><Stat label="Active Tasks" value={all.filter(x => x === 'In progress').length} />
      <Stat label="Blocked Tasks" value={all.filter(x => x === 'Blocked').length} /><Stat label="At Risk" value={active.filter(x => x.health.score < 55).length} /></div>
    {mode === 'dashboard' && p && <>
      <div className="sectionhead"><Field label="Viewing project"><select value={p.id} onChange={e => setChosen(e.target.value)}>{active.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field></div>
      <div className="layout"><div className="card"><div className="sectionhead"><div><div className="eyebrow">Dependency map</div><h3>{p.name}</h3></div><button className="small" onClick={() => onOpen(p.id)}>Open project →</button></div>
        <Graph key={p.id} project={p} onTask={setDetail} /></div>
        <div className="stack"><div className="card"><div className="eyebrow">Project health</div><h3>{p.health.score}/100 · {healthLabel(p.health.score)}</h3>
          <Progress value={p.health.score} /><button className="small" onClick={() => onHealth(p)}>How is this calculated?</button></div>
          <div className="card"><div className="eyebrow">Schedule forecast</div><h3>{p.schedule.duration} days</h3>
            <p className="muted">Finish boundary · {addDays(p.start, p.schedule.duration)}</p><Progress value={progress(p)} /><span className="muted">{progress(p)}% complete</span></div>
          <div className="card"><h3>Risk signals</h3><p className="muted">{p.health.blocked} blocked tasks need review.</p></div></div>
      </div>
    </>}
    <section className="section"><div className="sectionhead"><h3>Your projects</h3>
      <button className="small" onClick={() => navigate(mode === 'archived' ? 'projects' : 'archived')}>{mode === 'archived' ? 'Active projects' : 'Archived'}</button></div>
      <div className="cards projectcards">{active.map(x => <div className="card" key={x.id}>
        <div className="row"><span className="pill">{x.category}</span><span className={'pill ' + (x.health.score < 55 ? 'red' : 'green')}>{healthLabel(x.health.score)}</span></div>
        <h3 className="card-title">{x.name}</h3><p className="muted">{x.description}</p><Progress value={progress(x)} />
        <div className="row muted"><small>{progress(x)}% complete</small><small>{x.tasks.length} tasks</small></div>
        <div className="row section"><small className="muted">Due {x.deadline}</small><button className="small" onClick={() => onOpen(x.id)}>Open →</button></div>
      </div>)}</div>
      {!active.length && <div className="card empty-state"><div className="empty-icon"><Icon name="projects" /></div><h3>{mode === 'archived' ? 'No archived projects' : 'Your workspace is ready'}</h3>
        <p className="muted">{mode === 'archived' ? 'Archived projects will appear here.' : 'Create a project or start with a template.'}</p>
        <button className="primary" onClick={mode === 'archived' ? () => navigate('projects') : onCreate}>{mode === 'archived' ? 'View projects' : 'Create project'}</button></div>}
    </section>
    {detail && p && <Modal title={detail.name} onClose={() => setDetail(null)}><TaskDetails task={detail} project={p} />
      <button className="primary full" onClick={() => { setDetail(null); onOpen(p.id); }}>Open project</button></Modal>}
  </>;
}
function TaskDetails({ task, project }) {
  const timing = project.schedule.timings[task.id];
  return <div className="detail-list"><div><span>Duration</span><strong>{task.duration} days</strong></div>
    <div><span>Owner</span><strong>{task.owner || 'Unassigned'}</strong></div>
    <div><span>Status</span><strong>{effectiveStatus(task, project)}</strong></div>
    <div><span>Float</span><strong>{timing?.slack ?? 0} days</strong></div>
    <div><span>Prerequisites</span><strong>{task.predecessors.map(id => project.tasks.find(t => t.id === id)?.name).join(', ') || 'None'}</strong></div></div>;
}
function ProjectForm({ project, onSave, onCancel, onDelete }) {
  const [form, setForm] = useState(project ? { ...project } : { name: '', description: '', start: today(), deadline: addDays(today(), 14), priority: 'Medium', category: 'Software', archived: false });
  const [kind, setKind] = useState('blank'), [file, setFile] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const change = key => e => setForm(f => ({ ...f, [key]: e.target.value }));
  async function submit(e) {
    e.preventDefault(); setError('');
    if (form.deadline < form.start) { setError('Deadline must follow the start date.'); return; }
    setBusy(true);
    try {
      const tasks = project ? undefined : kind === 'csv' ? csvTasks(await file?.text() || '') : kind === 'blank' ? [] : template(kind);
      await onSave({ name: form.name, description: form.description, start: form.start, deadline: form.deadline, priority: form.priority, category: form.category, ...(project ? { archived: form.archived } : { tasks }) });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <form className="card formcard" onSubmit={submit}><div className="eyebrow">Project workspace</div><h2>{project ? 'Edit project' : 'Create a project'}</h2>
    {!project && <Field label="Starting point"><select value={kind} onChange={e => setKind(e.target.value)}><option value="blank">Blank project</option><option value="shop">E-commerce template</option><option value="mobile">Mobile app template</option><option value="csv">Import CSV</option></select></Field>}
    {kind === 'csv' && <Field label="CSV file · name, duration, depends_on"><input type="file" accept=".csv,text/csv" required onChange={e => setFile(e.target.files[0])} /></Field>}
    <Field label="Project name"><input required maxLength="200" value={form.name} onChange={change('name')} /></Field>
    <Field label="Description"><textarea value={form.description} onChange={change('description')} /></Field>
    <div className="formgrid"><Field label="Start date"><input required type="date" value={form.start} onChange={change('start')} /></Field>
      <Field label="Deadline"><input required type="date" value={form.deadline} onChange={change('deadline')} /></Field></div>
    <div className="formgrid"><Field label="Priority"><select value={form.priority} onChange={change('priority')}>{['Low','Medium','High'].map(x => <option key={x}>{x}</option>)}</select></Field>
      <Field label="Category"><select value={form.category} onChange={change('category')}>{['Software','Marketing','Operations','Research','Other'].map(x => <option key={x}>{x}</option>)}</select></Field></div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="row"><button type="button" onClick={onCancel}>Cancel</button><div className="actions">
      {project && <button type="button" onClick={onDelete}>Delete</button>}<button className="primary" disabled={busy}>{project ? 'Save changes' : 'Create project →'}</button></div></div>
  </form>;
}
function TaskForm({ task, project, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(task ? { ...task } : { id: uid(), name: '', duration: 2, predecessors: [], status: 'Pending', owner: '' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [deleting, setDeleting] = useState(false);
  const change = key => e => setForm(f => ({ ...f, [key]: e.target.value }));
  return <Modal title={task ? 'Edit task' : 'Add a task'} onClose={onClose}><form onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError('');
    try { await onSave({ ...form, duration: Number(form.duration) }); onClose(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }}>
    <Field label="Task name"><input required value={form.name} onChange={change('name')} /></Field>
    <div className="formgrid"><Field label="Duration in days"><input required type="number" min="0" max="3650" value={form.duration} onChange={change('duration')} /></Field>
      <Field label="Owner"><input value={form.owner} onChange={change('owner')} /></Field></div>
    <Field label="Status"><select value={form.status} onChange={change('status')}>{['Pending','In progress','Blocked','Completed'].map(x => <option key={x}>{x}</option>)}</select></Field>
    <Field label="Prerequisites · select one or more"><select multiple size="4" value={form.predecessors} onChange={e => setForm(f => ({ ...f, predecessors: Array.from(e.target.selectedOptions, o => o.value) }))}>
      {project.tasks.filter(t => t.id !== form.id).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
    {error && <p className="error" role="alert">{error}</p>}<button className="primary full" disabled={busy}>Save task</button>
    {task && (deleting ? <div className="notice"><p>Delete this task permanently?</p><div className="actions section">
      <button type="button" onClick={() => setDeleting(false)}>Cancel</button><button type="button" onClick={async () => {
        try { await onDelete(task.id); onClose(); } catch (err) { setError(err.message); }
      }}>Confirm delete</button></div></div> : <button type="button" className="full section" onClick={() => setDeleting(true)}>Delete task</button>)}
  </form></Modal>;
}
function Filters({ value, onChange }) {
  const change = key => e => onChange({ ...value, [key]: e.target.value });
  return <div className="filter-bar"><Field label="Search tasks"><input placeholder="Task name" value={value.query} onChange={change('query')} /></Field>
    <Field label="Status"><select value={value.status} onChange={change('status')}>{['All','Pending','In progress','Blocked','Completed'].map(x => <option key={x}>{x}</option>)}</select></Field>
    <Field label="Owner"><input placeholder="Owner name" value={value.owner} onChange={change('owner')} /></Field>
    <button className="small" onClick={() => onChange({ query: '', status: 'All', owner: '' })}>Clear</button></div>;
}
const emptyFilters = { query: '', status: 'All', owner: '' };
function matches(t, p, f) {
  return t.name.toLowerCase().includes(f.query.toLowerCase()) && (t.owner || '').toLowerCase().includes(f.owner.toLowerCase()) && (f.status === 'All' || effectiveStatus(t, p) === f.status);
}
function TaskViews({ project, onEdit }) {
  const [view, setView] = useState('Table'), [filters, setFilters] = useState(emptyFilters);
  const tasks = project.tasks.filter(t => matches(t, project, filters));
  return <>
    <div className="tabs">{['Table','Kanban'].map(v => <button key={v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>{v}</button>)}</div>
    <Filters value={filters} onChange={setFilters} />
    {view === 'Table' ? <div className="tablewrap"><table><thead><tr><th>Task</th><th>Duration</th><th>Status</th><th>Owner</th><th>Float</th><th /></tr></thead><tbody>
      {tasks.map(t => <tr key={t.id}><td>{t.name} {project.schedule.timings[t.id].critical && <span className="pill red">Critical</span>}</td><td>{t.duration} days</td>
        <td><span className="pill">{effectiveStatus(t, project)}</span></td><td>{t.owner || '—'}</td><td>{project.schedule.timings[t.id].slack} days</td><td><button className="small" onClick={() => onEdit(t)}>Edit</button></td></tr>)}
      {!tasks.length && <tr><td colSpan="6">No matching tasks.</td></tr>}</tbody></table></div>
      : <div className="kanban">{['Pending','In progress','Blocked','Completed'].map(s => <div className="kan" key={s}><strong>{s}</strong>
        {tasks.filter(t => effectiveStatus(t, project) === s).map(t => <div className="card" key={t.id}><button className="ghost small" onClick={() => onEdit(t)}>{t.name}</button><p className="muted">{t.duration} days · {t.owner || 'Unassigned'}</p></div>)}</div>)}</div>}
  </>;
}
function Simulation({ project, onApply, onBack }) {
  const [taskId, setTaskId] = useState(project.tasks[0]?.id || '');
  const [extra, setExtra] = useState(2), [result, setResult] = useState(null), [error, setError] = useState('');
  function changeTask(id) { setResult(null); setError(''); setTaskId(id); }
  function changeExtra(days) { setResult(null); setError(''); setExtra(days); }
  useEffect(() => {
    let cancelled = false;
    if (!taskId) return;
    const timer = setTimeout(() => {
      request('/projects/' + project.id + '/simulate', { method: 'POST', body: { task_id: taskId, extra_days: extra } })
        .then(r => { if (!cancelled) { setResult(r); setError(''); } })
        .catch(e => { if (!cancelled) setError(e.message); });
    }, 120);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [project.id, taskId, extra]);
  if (!project.tasks.length) return <div className="card empty">Add a task before simulating a delay. <button onClick={onBack}>Back to project</button></div>;
  const task = project.tasks.find(t => t.id === taskId);
  return <>
    <div className="sectionhead"><div><div className="eyebrow">Scenario planning</div><h2>Delay simulator</h2><p className="muted">{project.name}</p></div><button onClick={onBack}>Back to project</button></div>
    <div className="layout"><div className="card"><h3>Scenario controls</h3><div className="section">
      <Field label="Task"><select value={taskId} onChange={e => changeTask(e.target.value)}>{project.tasks.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      <Field label="Additional days"><input type="range" min="0" max="20" value={Math.min(20, extra)} onChange={e => changeExtra(Number(e.target.value))} /></Field>
      <Field label="Extra days"><input type="number" min="0" max="3650" value={extra} onChange={e => changeExtra(Math.min(3650, Math.max(0, Math.floor(Number(e.target.value) || 0))))} /></Field>
      <button onClick={() => changeExtra(0)}>Reset scenario</button></div></div>
      <div className="card"><div className="eyebrow">Impact forecast</div><h3>Schedule comparison</h3>
        {error && <p className="error">{error}</p>}
        {result ? <><div className="split section"><div><span className="muted">Original</span><h2>{result.baseline_duration} days</h2><small>{addDays(project.start, result.baseline_duration)}</small></div>
          <div><span className="muted">Scenario</span><h2>{result.scenario_duration} days</h2><small>{addDays(project.start, result.scenario_duration)}</small></div></div>
          <div className="notice">{result.project_delay} days of project delay</div><strong>Tasks starting later</strong>
          {result.affected_tasks.length ? result.affected_tasks.map(id => <div className="listitem" key={id}>{project.tasks.find(t => t.id === id)?.name}</div>) : <p className="muted">No downstream start dates change.</p>}</> : <p className="muted">Calculating…</p>}
      </div></div>
    <div className="section row"><span className="muted">The saved project stays unchanged until you apply the scenario.</span>
      <button className="primary" disabled={!extra || !task || !result} onClick={() => onApply({ ...task, duration: task.duration + extra })}>Apply duration change</button></div>
  </>;
}
function BulkForm({ onClose, onImport }) {
  const [text, setText] = useState(''), [error, setError] = useState('');
  return <Modal title="Bulk add tasks" onClose={onClose}><form onSubmit={async e => {
    e.preventDefault();
    try {
      const rows = parseCSV(text);
      if (!rows.length || rows.some(r => !r[0] || !Number.isInteger(Number(r[1])) || Number(r[1]) < 0)) throw new Error('Each row needs a name and a whole duration.');
      await onImport(rows.map(r => ({ id: uid(), name: r[0], duration: Number(r[1]), predecessors: [], status: 'Pending', owner: '' })));
      onClose();
    } catch (err) { setError(err.message); }
  }}><p className="muted">Enter one task per line with a comma between its name and duration.</p>
    <Field label="Tasks"><textarea required value={text} onChange={e => setText(e.target.value)} placeholder={'Design,2\nDevelopment,4'} /></Field>
    {error && <p className="error">{error}</p>}<button className="primary full">Add tasks</button></form></Modal>;
}
function CsvForm({ onClose, onImport }) {
  const [file, setFile] = useState(null), [error, setError] = useState('');
  return <Modal title="Import tasks from CSV" onClose={onClose}><form onSubmit={async e => {
    e.preventDefault();
    try { await onImport(csvTasks(await file.text())); onClose(); } catch (err) { setError(err.message); }
  }}><p className="muted">Use name, duration and depends_on columns. Separate prerequisite names with |.</p>
    <Field label="CSV file"><input required type="file" accept=".csv,text/csv" onChange={e => setFile(e.target.files[0])} /></Field>
    {error && <p className="error">{error}</p>}<button className="primary full">Import tasks</button></form></Modal>;
}
function ProjectPage({ project, onSaveTask, onDeleteTask, onEditProject, onSim, onImport, onArchive }) {
  const [modal, setModal] = useState(null);
  const saveTask = task => onSaveTask(project.id, task);
  return <>
    <div className="crumb"><button className="linkbtn" onClick={() => navigate('projects')}>Projects</button> / {project.name}</div>
    <div className="sectionhead"><div><div className="eyebrow">Project workspace</div><h2>{project.name}</h2><p className="muted">{project.description}</p></div>
      <div className="actions"><button onClick={onEditProject}>Edit</button><button onClick={onArchive}>{project.archived ? 'Restore' : 'Archive'}</button>
        <button className="primary" onClick={() => setModal({ type: 'task' })}>+ Add task</button></div></div>
    <div className="stats"><Stat label="Progress" value={progress(project) + '%'} /><Stat label="Earliest duration" value={project.schedule.duration + ' days'} />
      <Stat label="Critical tasks" value={Object.values(project.schedule.timings).filter(t => t.critical).length} /><Stat label="Health" value={project.health.score + '/100'} /></div>
    <section className="card"><div className="eyebrow">Dependency map</div><h3>Task relationships</h3>
      <Graph key={project.id} project={project} onTask={t => setModal({ type: 'task', task: t })} /></section>
    <section className="section card"><div className="sectionhead"><h3>Project tasks</h3><div className="actions">
      <button className="small" onClick={() => setModal({ type: 'bulk' })}>Bulk add</button><button className="small" onClick={() => setModal({ type: 'csv' })}>Import CSV</button>
      <button className="small" onClick={onSim}>Simulate delay →</button></div></div>
      <TaskViews project={project} onEdit={t => setModal({ type: 'task', task: t })} /></section>
    <section className="section card"><h3>Planning suggestions</h3><p className="muted">
      {project.tasks.some(t => effectiveStatus(t, project) === 'Blocked') ? 'Review incomplete prerequisites before starting blocked tasks. Prioritize critical work when assigning available capacity.' : 'No blocked tasks. Review critical tasks before changing the schedule.'}</p></section>
    {modal?.type === 'task' && <TaskForm task={modal.task} project={project} onSave={saveTask} onDelete={onDeleteTask} onClose={() => setModal(null)} />}
    {modal?.type === 'bulk' && <BulkForm onImport={onImport} onClose={() => setModal(null)} />}
    {modal?.type === 'csv' && <CsvForm onImport={onImport} onClose={() => setModal(null)} />}
  </>;
}
function AllTasks({ projects }) {
  const [filters, setFilters] = useState(emptyFilters);
  const tasks = projects.filter(p => !p.archived).flatMap(p => p.tasks.filter(t => matches(t, p, filters)).map(t => ({ p, t })));
  return <><div className="eyebrow">Workspace</div><h2>All tasks</h2><div className="card section">
    <Filters value={filters} onChange={setFilters} /><div className="tablewrap"><table><thead><tr><th>Task</th><th>Project</th><th>Status</th><th /></tr></thead><tbody>
      {tasks.map(({p,t}) => <tr key={t.id}><td>{t.name}</td><td>{p.name}</td><td>{effectiveStatus(t, p)}</td><td><button className="small" onClick={() => navigate('project', p.id)}>Open project</button></td></tr>)}
      {!tasks.length && <tr><td colSpan="4">No matching tasks.</td></tr>}</tbody></table></div></div></>;
}
function Guide({ onClose }) {
  return <Modal title="Getting started" onClose={onClose}><p className="muted">Follow these steps to explore DependencyRadar.</p>
    {[['Create a project','Choose a template, import CSV or start blank.'],['Add tasks','Set durations, owners and statuses.'],['Map dependencies','Select prerequisites when editing each task.'],['Explore the graph','Select a task to highlight related work.'],['Simulate a delay','Compare the original schedule with a proposed change.']].map(([t,d], i) =>
      <div className="listitem" key={t}><strong>{i + 1}. {t}</strong><p className="muted">{d}</p></div>)}
    <button className="primary full section" onClick={() => { onClose(); navigate('create'); }}>Create a project</button></Modal>;
}
function Health({ project, onClose }) {
  const h = project.health;
  return <Modal title="Project health score" onClose={onClose}><h2>{h.score}/100 · {healthLabel(h.score)}</h2>
    <p className="muted">A rule-based score starting at 100.</p><div className="listitem">Blocked tasks · {h.blocked} × 8 points, capped at 40</div>
    <div className="listitem">Schedule pressure · −{h.schedule_penalty}</div><p className="muted">The schedule deducts 30 points if it exceeds the available days, or 15 if it uses more than 85% of them. Healthy starts at 80 and Needs attention starts at 55.</p></Modal>;
}

function App() {
  const [route, setRoute] = useState(readRoute), [theme, setTheme] = useState(() => localValue('dr-theme', 'light'));
  const [profile, setProfile] = useState(null), [checkingAccount, setCheckingAccount] = useState(true);
  const [projects, setProjects] = useState([]), [alerts, setAlerts] = useState([]);
  const [error, setError] = useState(''), [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(() => route[0] === 'project' && route[2] === 'task'
    ? { type: 'notificationTask', projectId: route[1], taskId: route[3] } : null), [message, setMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [page, id] = route;
  const project = projects.find(p => p.id === id);
  useEffect(() => {
    const onHash = () => {
      consumeResetLink();
      const next = readRoute();
      if (next[0] !== 'reset-password') resetToken = null;
      setRoute(next);
      setModal(next[0] === 'project' && next[2] === 'task' ? { type: 'notificationTask', projectId: next[1], taskId: next[3] } : null);
      setConfirmDelete(false); window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = theme; remember('dr-theme', theme); }, [theme]);
  useEffect(() => { if (!message) return; const t = setTimeout(() => setMessage(''), 3000); return () => clearTimeout(t); }, [message]);
  async function refresh() {
    try {
      const [p, n] = await Promise.all([request('/projects'), request('/notifications')]);
      setProjects(p); setAlerts(n); setError('');
    } catch (e) {
      if (e.status === 401) {
        setProfile(null); setProjects([]); setAlerts([]); navigate('login');
      } else setError('Could not reach the workspace API. ' + e.message);
    }
    finally { setLoading(false); }
  }
  useEffect(() => {
    request('/auth/me').then(setProfile).catch(() => {}).finally(() => setCheckingAccount(false));
  }, []);
  useEffect(() => {
    if (!profile) return;
    setLoading(true); refresh();
    const timer = setInterval(refresh, 15000);
    return () => clearInterval(timer);
  }, [profile]);
  function requireProfile(destination) {
    if (!profile) { remember('dr-next', destination); navigate('login'); }
    else navigate(destination);
  }
  function authenticated(user) {
    setProfile(user); setError('');
    const next = localValue('dr-next', 'dashboard');
    remember('dr-next', null);
    location.hash = next || 'dashboard';
  }
  async function logout() {
    try {
      await request('/auth/logout', { method: 'POST' });
      setProfile(null); setProjects([]); setAlerts([]); setModal(null);
      remember('dr-next', null); navigate('home');
    } catch (e) { setMessage(e.message); }
  }
  async function mutate(path, method, body) {
    const result = await request(path, { method, body });
    await refresh(); return result;
  }
  async function saveProject(data) {
    const result = await mutate('/projects' + (page === 'edit' ? '/' + id : ''), page === 'edit' ? 'PUT' : 'POST', data);
    setMessage('Project saved.'); navigate('project', result.id);
  }
  async function saveTask(projectId, task) {
    await mutate('/projects/' + projectId + '/tasks/' + task.id, 'PUT', task);
    setMessage('Task saved.');
  }
  async function deleteTask(taskId) {
    await mutate('/projects/' + id + '/tasks/' + taskId, 'DELETE');
    setMessage('Task deleted.');
  }
  function closeNotificationTask() {
    history.replaceState(null, '', '#project/' + encodeURIComponent(id));
    setRoute(['project', id]); setModal(null);
  }
  async function importTasks(tasks) {
    await mutate('/projects/' + id + '/tasks/bulk', 'POST', tasks); setMessage('Tasks imported.');
  }
  async function archive() {
    const { name, description, start, deadline, priority, category, archived } = project;
    try {
      await mutate('/projects/' + id, 'PUT', { name, description, start, deadline, priority, category, archived: !archived });
      setMessage(archived ? 'Project restored.' : 'Project archived.'); navigate(archived ? 'projects' : 'archived');
    } catch (e) { setMessage(e.message); }
  }
  async function deleteProject() {
    try { await mutate('/projects/' + id, 'DELETE'); setConfirmDelete(false); setMessage('Project deleted.'); navigate('projects'); }
    catch (e) { setMessage(e.message); }
  }
  async function openAlert(a) {
    try {
      await mutate('/notifications/' + a.id + '/read', 'POST');
      if (a.task_id) navigate('project', a.project_id, 'task', a.task_id);
      else navigate('project', a.project_id);
    } catch (e) { setMessage(e.message); }
  }
  async function loadDemo() {
    try {
      const result = await mutate('/projects', 'POST', { name: 'E-commerce Platform', description: 'Build and launch a modern online shopping platform.',
        start: today(), deadline: addDays(today(), 18), priority: 'High', category: 'Software', tasks: template() });
      navigate('project', result.id); setMessage('Sample project created.');
    } catch (e) { setMessage(e.message); }
  }
  const navItems = [['dashboard','Dashboard','dashboard'],['projects','Projects','projects'],['tasks','Tasks','tasks'],['notifications','Notifications','notifications']];
  const accountPages = ['login', 'signup', 'forgot', 'reset-password'];
  const protectedPage = !['home', ...accountPages].includes(page);
  useEffect(() => {
    if (!checkingAccount && !profile && protectedPage) {
      remember('dr-next', location.hash.slice(1) || 'dashboard');
      navigate('login');
    }
  }, [checkingAccount, profile, page]);
  let content;
  if (checkingAccount) content = <div className="card empty">Checking your session…</div>;
  else if (protectedPage && !profile) content = <div className="card empty">Opening sign in…</div>;
  else if (page === 'home') content = <Home onEnter={() => requireProfile('dashboard')} onGuide={() => setModal({ type: 'guide' })} />;
  else if (accountPages.includes(page)) content = <Account key={page} mode={page} token={resetToken} onNavigate={navigate} onAuthenticated={authenticated} />;
  else if (loading) content = <div className="card empty">Loading workspace…</div>;
  else if (page === 'dashboard' || page === 'projects' || page === 'archived') content = <Dashboard projects={projects} mode={page} onGuide={() => setModal({ type: 'guide' })}
    onHealth={p => setModal({ type: 'health', project: p })} onOpen={p => navigate('project', p)} onCreate={() => navigate('create')} />;
  else if (page === 'create' || page === 'edit' && project) content = <ProjectForm key={page + (id || '')} project={page === 'edit' ? project : null} onSave={saveProject}
    onCancel={() => navigate(page === 'edit' ? 'project' : 'dashboard', ...(page === 'edit' ? [id] : []))} onDelete={() => setConfirmDelete(true)} />;
  else if (page === 'project' && project) content = <ProjectPage key={id} project={project} onSaveTask={saveTask} onEditProject={() => navigate('edit', id)}
    onDeleteTask={deleteTask} onSim={() => navigate('sim', id)} onImport={importTasks} onArchive={archive} />;
  else if (page === 'sim' && project) content = <Simulation key={id} project={project} onBack={() => navigate('project', id)}
    onApply={async task => { try { await saveTask(id, task); navigate('project', id); } catch (e) { setMessage(e.message); } }} />;
  else if (page === 'tasks') content = <AllTasks projects={projects} />;
  else if (page === 'notifications') content = <><div className="sectionhead"><div><div className="eyebrow">Workspace</div><h2>Notifications</h2></div>
    <button onClick={async () => { try { await Promise.all(alerts.filter(a => !a.read).map(a => request('/notifications/' + a.id + '/read', { method: 'POST' }))); await refresh(); } catch (e) { setMessage(e.message); } }}>Mark all read</button></div>
    <div className="card notification-list">{alerts.map(a => <button key={a.id} className={'notification-item ' + (!a.read ? 'unread' : '')} onClick={() => openAlert(a)}>
      <span className="notification-icon">↗</span><span className="notification-copy"><strong>{a.message}</strong><small>{projects.find(p => p.id === a.project_id)?.name || 'Project'} · {timeLabel(a.created_at)}</small></span>→</button>)}
      {!alerts.length && <div className="empty">Project updates will appear here.</div>}</div></>;
  else content = <div className="card empty"><h3>Page not found</h3><button onClick={() => navigate('dashboard')}>Open dashboard</button></div>;
  const alertProject = modal?.type === 'notificationTask' ? projects.find(p => p.id === modal.projectId) : null;
  const alertTask = alertProject?.tasks.find(t => t.id === modal?.taskId);
  return <>
    <header><div className="nav"><button className="brand ghost" onClick={() => navigate(profile ? 'dashboard' : 'home')}><Logo />DependencyRadar</button>
      {profile && <nav className="navlinks">{navItems.map(([key, label, icon]) => <button key={key} className={page === key ? 'active' : ''} onClick={() => navigate(key)}>
        <Icon name={icon} />{label}{key === 'notifications' && alerts.some(a => !a.read) ? ' · ' + alerts.filter(a => !a.read).length : ''}</button>)}</nav>}
      <div className="actions"><button className="theme" aria-label="Switch color theme" onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀' : '☾'}</button>
        {profile ? <button onClick={() => setModal({ type: 'profile' })}>{profile.name.split(' ')[0]} ▾</button>
          : <><button className="ghost" onClick={() => navigate('login')}>Sign in</button><button className="primary" onClick={() => navigate('signup')}>Sign up</button></>}</div></div></header>
    <main className="wrap">
      {error && <div className="notice row" role="alert"><span>{error}</span><button onClick={refresh}>Retry</button></div>}
      {content}
      {page === 'dashboard' && !loading && !projects.length && !error && <div className="section"><button onClick={loadDemo}>Create sample project</button></div>}
    </main>
    <footer>DependencyRadar · Project dependency intelligence</footer>
    {message && <div className="toast" role="status">{message}</div>}
    {modal?.type === 'guide' && <Guide onClose={() => setModal(null)} />}
    {modal?.type === 'health' && <Health project={modal.project} onClose={() => setModal(null)} />}
    {modal?.type === 'notificationTask' && alertTask && <Modal title={alertTask.name} onClose={closeNotificationTask}>
      <TaskDetails task={alertTask} project={alertProject} /><button className="primary full" onClick={closeNotificationTask}>Close</button></Modal>}
    {modal?.type === 'profile' && profile && <Modal title="Your profile" onClose={() => setModal(null)}>
      <div className="profile-cover"><div className="profile-avatar">{profile.name.split(' ').slice(0,2).map(x => x[0]).join('').toUpperCase()}</div><span className="profile-badge">Private workspace</span></div>
      <div className="profile-info"><div className="eyebrow">Account</div><h2>{profile.name}</h2><p className="muted">{profile.email}</p></div>
      <button className="full" onClick={logout}>Sign out</button></Modal>}
    {confirmDelete && <Modal title="Delete project?" onClose={() => setConfirmDelete(false)}><p>This permanently removes the project and its tasks.</p>
      <div className="actions section"><button onClick={() => setConfirmDelete(false)}>Cancel</button><button className="primary" onClick={deleteProject}>Delete project</button></div></Modal>}
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
