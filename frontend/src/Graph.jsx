import React, { useMemo, useState } from 'react';

export default function Graph({ project, onTask }) {
  const [selected, setSelected] = useState(null);
  const [zoom, setZoom] = useState(1);
  const graph = useMemo(() => {
    const tasks = new Map(project.tasks.map(t => [t.id, t]));
    const levels = new Map(), groups = [];
    for (const id of project.schedule.order) {
      const task = tasks.get(id);
      const level = task.predecessors.length ? 1 + Math.max(...task.predecessors.map(p => levels.get(p))) : 0;
      levels.set(id, level);
      (groups[level] ??= []).push(id);
    }
    const height = Math.max(180, ...groups.map(g => g.length * 74 + 24));
    const width = Math.max(560, groups.length * 158 + 20);
    const positions = new Map();
    groups.forEach((g, i) => g.forEach((id, j) => positions.set(id, [14 + i * 158, (height - g.length * 74) / 2 + j * 74 + 12])));
    return { tasks, positions, width, height };
  }, [project]);
  const related = new Set(selected ? [selected] : []);
  if (selected && graph.tasks.has(selected)) {
    const walk = (start, adjacent) => {
      const seen = new Set(), queue = [start];
      while (queue.length) {
        const id = queue.pop();
        if (seen.has(id)) continue;
        seen.add(id); related.add(id); queue.push(...adjacent(id));
      }
    };
    walk(selected, id => graph.tasks.get(id)?.predecessors || []);
    walk(selected, id => project.tasks.filter(t => t.predecessors.includes(id)).map(t => t.id));
  }
  if (!project.tasks.length) return <div className="empty">Add tasks to build the dependency map.</div>;
  return <>
    <div className="graph-toolbar">
      <span className="muted">Select a task to highlight its connections</span>
      <div className="actions">
        {selected && <button className="small" onClick={() => setSelected(null)}>Clear</button>}
        <button className="small" onClick={() => setZoom(z => Math.max(.6, z - .2))}>−</button>
        <button className="small" onClick={() => setZoom(1)}>Fit</button>
        <button className="small" onClick={() => setZoom(z => Math.min(2, z + .2))}>+</button>
      </div>
    </div>
    <div className="graphbox">
      <svg viewBox={'0 0 ' + graph.width + ' ' + graph.height} style={{ width: zoom * 100 + '%', minWidth: graph.width * zoom }}>
        <defs><marker id="graph-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#91a9cf" /></marker></defs>
        {project.tasks.flatMap(t => t.predecessors.map(p => {
          const [x, y] = graph.positions.get(p), [u, v] = graph.positions.get(t.id);
          return <path key={p + t.id} d={'M' + (x + 132) + ' ' + (y + 25) + ' C' + (x + 148) + ' ' + (y + 25) + ',' + (u - 16) + ' ' + (v + 25) + ',' + u + ' ' + (v + 25)}
            fill="none" stroke="#91a9cf" strokeWidth="2" opacity={!selected || related.has(p) && related.has(t.id) ? 1 : .18} markerEnd="url(#graph-arrow)" />;
        }))}
        {project.tasks.map(t => {
          const [x, y] = graph.positions.get(t.id);
          const critical = project.schedule.timings[t.id]?.critical;
          const color = critical ? '#d84958' : t.status === 'Completed' ? '#159875' : '#3972ff';
          return <g key={t.id} className="node" role="button" tabIndex="0" aria-label={'Select ' + t.name}
            opacity={!selected || related.has(t.id) ? 1 : .28}
            onClick={() => setSelected(t.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(t.id); } }}>
            <rect x={x} y={y} width="132" height="50" rx="10" fill="var(--card)" stroke={color} strokeWidth={selected === t.id ? 4 : 2} />
            <text x={x + 9} y={y + 20} fill="var(--ink)" fontSize="12" fontWeight="650">{t.name.length > 18 ? t.name.slice(0, 17) + '…' : t.name}</text>
            <text x={x + 9} y={y + 38} fill="var(--muted)" fontSize="10">{t.duration} days{critical ? ' · Critical' : ''}</text>
          </g>;
        })}
      </svg>
    </div>
    <div className="legend"><span style={{color:'#d84958'}}>● Critical</span><span style={{color:'#3972ff'}}>● Normal</span><span style={{color:'#159875'}}>● Completed</span></div>
    {selected && graph.tasks.has(selected) && <div className="notice row">
      <span><strong>{graph.tasks.get(selected).name}</strong> · {project.schedule.timings[selected].slack} days float</span>
      <button className="small" onClick={() => onTask(graph.tasks.get(selected))}>Task details →</button>
    </div>}
  </>;
}
