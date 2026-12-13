// A policy may be nested in a national plan. Only direct tasks belong to that policy.
export function buildStories(catalog, people) {
  const children=new Map();
  for (const item of catalog.items) {
    if(!children.has(item.parent)) children.set(item.parent,[]);
    children.get(item.parent).push(item);
  }
  return catalog.items.filter(item=>item.kind==='epic').map(epic=>{
    const policies=[], pending=[epic];
    for(const parent of pending) {
      for (const work of children.get(parent.id)??[]) {
        if(work.kind!=='work') continue;
        if(work.plan)pending.push(work);
        const tasks=(children.get(work.id)??[]).filter(item=>item.kind==='task');
        if(tasks.length) {
          const direct=people.get(work.id)??[];
          const named=direct.length?direct:people.get(epic.id)??[];
          policies.push({work,tasks,linked:direct.length>0,people:[...new Map(named.map(p=>[p.name,p])).values()]});
        }
      }
    }
    return {epic,policies};
  }).filter(s=>s.policies.length);
}
export function shuffled(stories,random=Math.random) {
  const cards=stories.map(({epic,policies})=>({epic,...policies[Math.floor(random()*policies.length)]}));
  for (let n=cards.length-1;n>0;n--){
    const i=Math.floor(random()*(n+1));
    [cards[n],cards[i]]=[cards[i],cards[n]];
  }
  return cards;
}
