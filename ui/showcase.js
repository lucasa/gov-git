import {gsap} from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import {roles,describe} from '../public/people.js';
import {buildStories,shuffled} from '../public/selection.js';
gsap.registerPlugin(ScrollTrigger);
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const symbols={
  previous:'<path d="M14.5 5 7.5 12l7 7"/>',next:'<path d="m9 5 7 7-7 7"/>',
  play:'<path d="M7 4 20 12 7 20Z" fill="currentColor"/>',
  pause:'<path stroke-width="4" d="M8 5v14M16 5v14"/>',
  sparkle:'<path d="M11 3C10 9 9 10 3 11c6 1 7 2 8 9 1-7 2-8 8-9-6-1-7-2-8-8Z" fill="currentColor"/><path d="M19 2v5M16.5 4.5h5"/>',
};
const icon=name=>`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${symbols[name]}</svg>`;
const control=(action,name,label)=>`<button type="button" data-story="${action}" aria-label="${label}" title="${label}">${icon(name)}</button>`;
const path=i=>'#/pauta/'+i.id;
let savedPause;
export function showcase(el,catalog,participants,h,author) {
  const stories=buildStories(catalog,participants);
  if(!stories.length) {el.hidden=true;return ()=>{};}
  const deck=shuffled(stories);
  const topics=new Map(catalog.themes.map(t=>[t.id,t.label]));
  const lifetime=new AbortController(),{signal}=lifetime;
  let at=0,paused=savedPause??motion.matches,inside=false,visible=false;
  let progress,flip,entry,artZoom,elapsed=0,stamp=0,frame;
  const duration=18000;
  el.innerHTML=`<div class="story-top"><h2>${icon('sparkle')} Épico em destaque</h2>
    <div class="story-controls" role="group" aria-label="Navegar pelos destaques">
      <span class="story-position"></span>
      ${control('prev','previous','Épico anterior')}${control('pause','pause','Pausar destaques')}${control('next','next','Próximo épico')}
    </div></div>
    <div class="story-scene" aria-live="off"></div>
    <div class="story-track" aria-hidden="true"><span></span></div>`;
  const scene=el.querySelector('.story-scene'),position=el.querySelector('.story-position');
  const play=el.querySelector('[data-story=pause]');
  progress=el.querySelector('.story-track span');
  if(deck.length===1)el.querySelector('.story-controls').hidden=true;
  function paint(direction=1){
    const {epic,work,tasks,linked,people}=deck[at];
    const theme=epic.coverTheme||epic.themes[0];
    const partyNames=people.slice(0,2);
    const portrait=p=>{
      const id=catalog.actors[p.name]?.portraits?.[0] ?? ({'ONDAS':'ondas','SATED-PR':'sated'}[p.name] || (p.name.startsWith('MTST ·')?'mtst':null));
      return id ? `<span aria-hidden="true" class="author-avatar avatar-${h(id)}"></span>` :
        `<span class="story-initial" aria-hidden="true">${h(p.name[0])}</span>`;
    };
    const policyDetail=work.context || '“'+work.source.quote+'”';
    position.textContent=String(at+1).padStart(2,'0')+' / '+deck.length;
    el.dataset.theme=theme;
    entry?.kill(); artZoom?.scrollTrigger?.kill();artZoom?.kill();
    scene.innerHTML=`<article class="story-epic">
        <div class="story-landscape" aria-hidden="true">
          <svg viewBox="0 0 320 150" fill="none" class="story-orbit">
            <path class="story-route" d="M1 116C68 40 137 155 225 55S316 82 274 73" stroke="currentColor" stroke-width="1.7" stroke-dasharray="4 6"/>
            <circle class="story-comet" cx="1" cy="116" r="4.4" stroke="#fff9d8" stroke-width="2" fill="currentColor" opacity="0"/>
            <g fill="currentColor"><path d="m82 53 3 9 9 3-9 3-3 9-3-9-9-3 9-3Z"/><path d="m246 91 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/></g>
          </svg><div class="story-sun"></div><div class="story-art"><span class="spot"></span></div>
        </div>
        <a class="story-theme" href="#/temas/${theme}">${h(topics.get(theme))}</a>
        <h3><a href="${path(epic)}">${h(epic.goal||epic.title)}</a></h3>
        ${author(epic,true)}
        <a class="story-deep" href="${path(epic)}">Explorar épico</a>
      </article>
      <div class="story-stack">
        <article class="story-sheet">
          <div class="story-info"><strong>${work.plan?'Plano federal':'Política em foco'}</strong><span>${h(describe(work))}</span></div>
          <h3><a href="${path(work)}">${h(work.title)}</a></h3>
          <p class="story-extract">${h(policyDetail)}</p>
          <a class="story-reference" href="${h(work.source.url)}" target="_blank" rel="noopener noreferrer">${h(work.source.label)}</a>
          <div class="story-details">
            <section><h4>Tarefas</h4>
            ${tasks.slice(0,2).map(task=>`<a class="story-task" href="${path(task)}"><i></i>
              <span>${h(task.title)}<small>${h(describe(task))}</small></span></a>`).join('')}
            ${tasks.length>2?`<a class="story-all" href="${path(work)}${work.plan?'/tarefas':''}">Ver as ${tasks.length} tarefas</a>`:''}</section>
            <section><h4>${linked?'Quem participa':'No épico'}</h4>
            ${partyNames.map(p=>`<a class="story-person" href="${path(linked?work:epic)}/participantes">${portrait(p)}
              <span>${h(p.name)}<small>${h(roles[p.dimension])}</small></span></a>`).join('')||`<span>${h(work.actor)}</span>`}
            ${people.length>2?`<a class="story-all" href="${path(linked?work:epic)}/participantes">Ver todos os envolvidos</a>`:''}</section>
          </div>
        </article>
      </div>`;
    gsap.set(scene,{clearProps:'opacity,transform'});
    if(motion.matches)return;
    const nodes=q=>scene.querySelectorAll(q);
    entry=gsap.timeline({defaults:{ease:'power3.out'}});
    entry.from(nodes('.story-sun'),{scale:.54,opacity:0,duration:.65},0)
      .from(nodes('.story-orbit'),{opacity:0,rotation:-9,x:-18,duration:.8},.06)
      .from(nodes('.spot'),{y:19,opacity:0,rotation:-3,duration:.8,ease:'back.out(1.5)'},.08)
      .from(nodes('.story-theme,.story-epic h3,.card-author,.story-deep'),{y:12,opacity:0,stagger:.075,duration:.48},.02)
      .from(nodes('.story-stack'),{x:22*direction,y:18,rotation:1.4*direction,opacity:0,duration:.52},.05)
      .from(nodes('.story-task,.story-person'),{opacity:0,y:9,stagger:.055,duration:.38},.25);
    const trail=scene.querySelector('.story-route');
    if(trail.getPointAtLength) {
      const dot=scene.querySelector('.story-comet'),flight={t:0},distance=trail.getTotalLength();
      entry.to(flight,{t:1,duration:1.55,ease:'sine.inOut',onUpdate(){
        const point=trail.getPointAtLength(flight.t*distance);
        dot.setAttribute('cx',point.x);dot.setAttribute('cy',point.y);
        dot.setAttribute('opacity',Math.sin(flight.t*Math.PI)**.5);
      }},.15);
    }
    artZoom=gsap.fromTo(nodes('.story-art'),{scale:.82},{scale:1,ease:'none',
      scrollTrigger:{trigger:el,start:'top 95%',end:'center 60%',scrub:.35}});
  }
  function change(step){
    flip?.kill();elapsed=0;stamp=0;progress.style.transform='scaleX(0)';
    at=(at+step+deck.length)%deck.length;
    if(motion.matches)paint(step);
    else flip=gsap.to(scene,{x:-8*step,opacity:0,duration:.16,ease:'power1.in',onComplete:()=>paint(step)});
  }
  function tick(time){
    if(stamp)elapsed+=time-stamp;
    stamp=time;progress.style.transform='scaleX('+Math.min(elapsed/duration,1)+')';
    if(elapsed>=duration)change(1);
    frame=requestAnimationFrame(tick);
  }
  function schedule(){
    cancelAnimationFrame(frame); stamp=0;
    const label=paused?'Iniciar destaques':'Pausar destaques';
    play.setAttribute('aria-label',label);play.title=label;play.innerHTML=icon(paused?'play':'pause');
    scene.setAttribute('aria-live',paused?'polite':'off');
    if(!paused && !inside && visible && !document.hidden && deck.length>1)frame=requestAnimationFrame(tick);
  }
  function pause(value){savedPause=paused=value;schedule();}
  el.addEventListener('click',event=>{
    const button=event.target.closest('[data-story]');
    if(!button)return;
    if(button===play){pause(!paused);return;}
    pause(true);change(button.dataset.story==='prev'?-1:1);
  },{signal});
  el.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();pause(true);
    const dir=e.key==='ArrowLeft'?-1:1;
    el.querySelector(dir<0?'[data-story=prev]':'[data-story=next]').focus({preventScroll:true});change(dir);
  },{signal});
  let finger;
  el.addEventListener('touchstart',e=>{
    finger=e.touches.length===1 && !e.target.closest('button') ? e.touches[0] : null;
  },{passive:true,signal});
  el.addEventListener('touchend',e=>{
    if(!finger)return;
    const dx=e.changedTouches[0].clientX-finger.clientX,dy=e.changedTouches[0].clientY-finger.clientY;
    finger=null;
    if(Math.abs(dx)>55 && Math.abs(dx)>Math.abs(dy)*1.7){pause(true);change(dx<0?1:-1);}
  },{passive:true,signal});
  el.addEventListener('touchcancel',()=>{finger=null;},{signal});
  el.addEventListener('focusin',e=>{if(e.target!==play)pause(true);},{signal});
  el.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){inside=true;schedule();}},{signal});
  el.addEventListener('pointerleave',()=>{inside=false;schedule();},{signal});
  document.addEventListener('visibilitychange',schedule,{signal});
  motion.addEventListener('change',()=>{if(motion.matches){pause(true);flip?.kill();}paint();},{signal});
  const observer=new IntersectionObserver(([v])=>{visible=v.isIntersecting&&v.intersectionRatio>=.35;schedule();},{threshold:[0,.35]});
  observer.observe(el);
  paint();schedule();
  return ()=>{lifetime.abort();cancelAnimationFrame(frame);observer.disconnect();flip?.kill();entry?.kill();artZoom?.scrollTrigger?.kill();artZoom?.kill();};
}
