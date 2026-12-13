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

function groups(rows) {
  const result=[];
  for(let start=0;start<rows.length;start+=40)result.push(JSON.stringify(rows.slice(start,start+40)));
  return result;
}

// The active marker, editorial data, and source links change in a single D1 transaction.
// catalog_editions is history, not a skip list: a rollback must reapply an older edition.
export function importBatch(db,catalog,edition,fromGithub=false){
  // A first GitHub import can win the race between checking and seeding the DB.
  // In that case an in-flight request must leave the remote data intact.
  const allowed=fromGithub?'1':'NOT EXISTS (SELECT 1 FROM github_catalog)';
  const {items,...metadata}=catalog;
  const timestamp=new Date().toISOString();
  return [
    ...groups(items.map((item,position)=>({item,position}))).map(chunk=>db.prepare(`
      INSERT INTO catalog_items(id,kind,title,parent,position,data,edition)
      SELECT json_extract(value,'$.item.id'), json_extract(value,'$.item.kind'),
        json_extract(value,'$.item.title'), json_extract(value,'$.item.parent'),
        json_extract(value,'$.position'), json_extract(value,'$.item'), ?
      FROM json_each(?) WHERE ${allowed}
      ON CONFLICT(id) DO UPDATE SET kind=excluded.kind, title=excluded.title,
        parent=excluded.parent, position=excluded.position, data=excluded.data, edition=excluded.edition
    `).bind(edition,chunk)),
    ...groups(librarySeeds(catalog)).map(chunk=>db.prepare(`
      INSERT INTO materials(theme,title,url,format,stance,catalog_edition)
      SELECT json_extract(value,'$.theme'),json_extract(value,'$.title'),json_extract(value,'$.url'),
        json_extract(value,'$.format'),json_extract(value,'$.stance'),?
      FROM json_each(?) WHERE ${allowed}
      ON CONFLICT(theme,url) DO UPDATE SET title=excluded.title,format=excluded.format,
        stance=excluded.stance,catalog_edition=excluded.catalog_edition
      WHERE materials.catalog_edition IS NOT NULL OR NOT EXISTS (SELECT 1 FROM catalog_active)
    `).bind(edition,chunk)),
    db.prepare('INSERT OR IGNORE INTO settings VALUES (1,60,1)'),
    db.prepare(`INSERT OR IGNORE INTO catalog_editions SELECT ?,? WHERE ${allowed}`).bind(edition,timestamp),
    db.prepare(`INSERT INTO catalog_active(id,edition,metadata,activated_at) SELECT 1,?,?,? WHERE ${allowed}
      ON CONFLICT(id) DO UPDATE SET edition=excluded.edition,metadata=excluded.metadata,
      activated_at=excluded.activated_at`).bind(edition,JSON.stringify(metadata),timestamp),
  ];
}

export async function catalogAccess(db,catalog,edition,read=false){
  const queries=[db.prepare(`SELECT ${read?'metadata':'1'} FROM catalog_active WHERE id=1 AND edition=?`).bind(edition)];
  if(read)queries.push(db.prepare('SELECT data FROM catalog_items WHERE edition=? ORDER BY position').bind(edition));
  let results=await db.batch(queries);
  if(!results[0].results.length){
    const batch=importBatch(db,catalog,edition);
    results=(await db.batch([...batch,...queries])).slice(batch.length);
  }
  if(!read)return;
  if(!results[0].results.length)return null;
  return {...JSON.parse(results[0].results[0].metadata),items:results[1].results.map(row=>JSON.parse(row.data))};
}
