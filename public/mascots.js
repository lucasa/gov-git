export const mascots = [
  {id:'capivara',name:'Capivara',image:'panorama',alt:'Capivara de óculos estuda um mapa com o Congresso ao fundo.'},
  {id:'anta',name:'Anta',image:'anta',alt:'Anta de chapéu observa uma borboleta com uma lupa no Pantanal.'},
  {id:'mico',name:'Mico-leão-dourado',image:'mico',alt:'Mico-leão-dourado segura uma jaboticaba no galho de uma jaboticabeira carregada de frutos.'},
  {id:'arara',name:'Arara-azul',image:'arara',alt:'Arara-azul abre uma asa entre as flores de um ipê-amarelo, com uma cachoeira ao fundo.'},
];

export const portrait = id => `<span class="mascot mascot-${id}" aria-hidden="true"></span>`;

let current = 0;
let paused;
const motion = matchMedia('(prefers-reduced-motion: reduce)');

export function carouselArt() {
  const slides = mascots.map((m,i)=>`<img class="hero-image" src="./assets/${m.image}.webp"
    width="2172" height="724" alt="${m.alt}" aria-hidden="${i!==current}" fetchpriority="${i===current?'high':'low'}" draggable="false">`);
  const selectors = mascots.map((m,i)=>`<button type="button" data-slide="${i}" aria-label="Mostrar ${m.name}"
    aria-pressed="${i===current}" title="${m.name}">${portrait(m.id)}</button>`);
  return `${slides.join('')}
    <div class="mascot-controls" role="group" aria-label="Mascotes do Gov.git" aria-roledescription="carrossel">
      <button type="button" data-play></button>
      <span class="mascot-name" aria-hidden="true">${mascots[current].name}</span>
      ${selectors.join('')}
    </div>`;
}

export function startCarousel(hero) {
  const controls=hero.querySelector('.mascot-controls');
  const play=controls.querySelector('[data-play]');
  const buttons=[...controls.querySelectorAll('[data-slide]')];
  const images=hero.querySelectorAll('.hero-image');
  const lifetime=new AbortController();
  const {signal}=lifetime;
  let timer, start;
  if (paused===undefined) paused=motion.matches;

  function schedule() {
    clearTimeout(timer);
    const label=paused?'Iniciar rotação dos mascotes':'Pausar rotação dos mascotes';
    play.setAttribute('aria-label',label);
    play.title=label;
    play.innerHTML=`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paused?'<path fill="currentColor" d="M7 4l12 8-12 8Z"/>':'<path stroke-width="4" d="M8 5v14M16 5v14"/>'}</svg>`;
    if (!paused && !document.hidden) timer=setTimeout(()=>select(current+1,false),8000);
  }
  function select(index,manual=true) {
    current=(index+buttons.length)%buttons.length;
    if (manual) paused=true;
    images.forEach((image,i)=>image.setAttribute('aria-hidden',i!==current));
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',i===current));
    controls.querySelector('.mascot-name').textContent=mascots[current].name;
    schedule();
  }
  play.onclick=()=>{paused=!paused;schedule();};
  buttons.forEach((button,i)=>button.onclick=()=>select(i));
  controls.onkeydown=event=>{
    if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    select(current+(event.key==='ArrowLeft'?-1:1));
    buttons[current].focus({preventScroll:true});
  };
  hero.addEventListener('focusin',event=>{
    if (event.target.matches(':focus-visible')) {paused=true;schedule();}
  },{signal});
  hero.addEventListener('touchstart',event=>{
    start=event.touches.length===1 && !event.target.closest('input,button,label')?event.touches[0]:null;
  },{passive:true,signal});
  hero.addEventListener('touchend',event=>{
    if (!start) return;
    const dx=event.changedTouches[0].clientX-start.clientX;
    const dy=event.changedTouches[0].clientY-start.clientY;
    start=null;
    if (Math.abs(dx)>45 && Math.abs(dx)>Math.abs(dy)*1.5) select(current+(dx<0?1:-1));
  },{passive:true,signal});
  document.addEventListener('visibilitychange',schedule,{signal});
  motion.addEventListener('change',()=>{if (motion.matches) {paused=true;schedule();}},{signal});
  schedule();
  return ()=>{clearTimeout(timer);lifetime.abort();};
}
