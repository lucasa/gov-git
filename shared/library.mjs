// Editorial identities are stable across releases. Community records are never rebuilt.
export function librarySeeds(catalog) {
  const books=new Map();
  function add(theme,title,url,format='Leitura',stance='contexto',explicit=false){
    const key=theme+'|'+url;
    if(explicit || !books.has(key)) books.set(key,{theme,title,url,format,stance});
  }
  for(const {id} of catalog.themes){
    const first=catalog.items.find(i=>i.themes.includes(id));
    if(first)add(id,first.title+' · '+first.source.label,first.source.url);
  }
  for(const item of catalog.items){
    if(item.kind!=='epic')continue;
    const key='epico-'+item.id;
    add(key,item.title+' · '+item.source.label,item.source.url,'Leitura','tese');
    for(const w of catalog.items)if(w.parent===item.id)add(key,w.title+' · '+w.source.label,w.source.url);
  }
  for(const m of catalog.themeMaterials)add(m.theme,m.title,m.url,m.format,'contexto',true);
  for(const m of catalog.epicMaterials)add('epico-'+m.epic,m.title,m.url,m.format,m.stance,true);
  return [...books.values()];
}
