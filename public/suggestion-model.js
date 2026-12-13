// O mesmo vocabulário é usado no chat, na triagem e na validação do servidor.
export const categories = {
  epic: 'Novo épico',
  work: 'Política ou trabalho',
  task: 'Tarefa',
  stakeholder: 'Interessado',
  material: 'Leitura ou vídeo',
  adjustment: 'Ajuste',
  other: 'Outra sugestão',
};

export function acceptsParent(kind, item) {
  if (!item || kind === 'epic') return false;
  if (kind === 'work') return item.kind === 'epic' || item.plan === true;
  if (kind === 'task') return item.kind === 'work';
  return true;
}

export function clean(input, catalog) {
  const {kind, themes} = input ?? {};
  if (!Object.hasOwn(categories, kind) || typeof kind !== 'string' || !Array.isArray(themes)
    || themes.length > catalog.themes.length || !themes.every(id => catalog.themes.some(theme => theme.id === id))) return;
  const record = {kind, themes:[...new Set(themes)]};
  for (const [field,max] of Object.entries({title:160,summary:2400,parent:200,person:160,actor:160,link:2048,text:1600})) {
    const value = input[field] ?? '';
    if (typeof value !== 'string' || value.length > max) return;
    record[field] = value.trim();
  }
  if (!record.title || !record.summary || (kind === 'stakeholder' && !record.person)) return;
  if (kind !== 'stakeholder') record.person = '';
  if (record.parent) {
    const parent = catalog.items.find(item=>item.id === record.parent);
    if (!acceptsParent(kind,parent)) return;
    if (!record.themes.length) record.themes = parent.themes;
    if (!record.themes.some(id=>parent.themes.includes(id))) return;
  }
  if (record.link) {
    if (!URL.canParse(record.link)) return;
    const link = new URL(record.link);
    if (!['https:','http:'].includes(link.protocol) || link.username || link.password) return;
    record.link = link.href;
  }
  return record;
}
