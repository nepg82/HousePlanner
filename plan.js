(() => {
const cv = document.getElementById('plan'), g = cv.getContext('2d'), tools = document.getElementById('plan-tools'), mode = document.getElementById('mode');
let floorNo = 0, tool = 'move', sel = null, drag = null, sc = 20, undo = [];
const snap = v => Math.round(v*4)/4, clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const ftin = v => { const i = Math.round(v*12); return `${Math.floor(i/12)}′ ${i%12}″`; };
const size = () => floorNo===2 ? [18,S.depth] : [34,24];
// A wall as drawn: position across (at), start, end, and the origin its openings are measured from
function geo(w) {
  if (w.f<2) return {at:w.at, a:w.a, b:w.b};
  return w.at==='E' ? {at:18,a:0,b:S.depth} : {at:w.at==='N'?0:S.depth, a:0, b:18};
}
const pt = (w,u,at) => w.x==='x' ? [40+u*sc, 40+at*sc] : [40+at*sc, 40+u*sc];
function line(w,u,v,at,color,width) { g.beginPath(); g.moveTo(...pt(w,u,at)); g.lineTo(...pt(w,v,at)); g.strokeStyle=color; g.lineWidth=width; g.stroke(); }

function draw() {
  if (cv.hidden) return;
  cv.width = Math.max(200,innerWidth-250); cv.height = innerHeight;
  const [W,H] = size(); sc = Math.min((cv.width-80)/W,(cv.height-80)/H);
  g.strokeStyle = '#dde5e9'; g.lineWidth = 1;
  for (let i=0;i<=W;i++) { g.beginPath(); g.moveTo(40+i*sc,40); g.lineTo(40+i*sc,40+H*sc); g.stroke(); }
  for (let i=0;i<=H;i++) { g.beginPath(); g.moveTo(40,40+i*sc); g.lineTo(40+W*sc,40+i*sc); g.stroke(); }
  g.fillStyle = '#1f3a4d'; g.font = '13px system-ui';
  g.fillText(`North is up. ${ftin(W)} wide × ${ftin(H)} deep, 1′ grid`,40,24);
  if (floorNo<2) { g.strokeStyle='#999'; g.strokeRect(40+3*sc,40+12.25*sc,11*sc,3.25*sc); g.fillText('stairs',40+7*sc,40+14.2*sc); }
  if (floorNo===1) { g.setLineDash([6,4]); line({x:'x'},0,34,16.5,'#999',1); g.setLineDash([]); g.fillText('slope starts',40+25*sc,40+16.3*sc); }
  for (const w of S.walls.filter(w=>w.f===floorNo)) {
    const q = geo(w);
    line(w,q.a,q.b,q.at, sel?.w===w && !sel.o ? '#d9480f' : '#1f3a4d', 7);
    for (const o of w.o) line(w,o.a,o.a+o.w,q.at, sel?.o===o ? '#d9480f' : o.s ? '#4aa3df' : '#c9a36a', 7);
  }
  if (sel) { const q = geo(sel.w), u = sel.o ? sel.o.a : q.a, len = sel.o ? sel.o.w : q.b-q.a;
    const [x,y] = pt(sel.w,u+len/2,q.at); g.fillStyle='#d9480f'; g.fillText(ftin(len),x+8,y-8); }
}
function push() { undo.push(JSON.stringify(S.walls)); if (undo.length>50) undo.shift(); }
function changed() { build(); save(); draw(); panel2(); }
function button(text,fn,on) { const b=document.createElement('button'); b.textContent=text; if(on) b.className='on'; b.onclick=()=>{fn(); b.blur();}; tools.append(b); }
function field(text,obj,key,min,max) {
  const l=document.createElement('label'), i=document.createElement('input'); Object.assign(i,{type:'number',step:.25,value:obj[key]});
  i.onchange=()=>{ if (i.value==='') return; push(); obj[key]=clamp(+i.value,min,max); changed(); }; l.append(text,i); tools.append(l);
}
function panel2() {
  tools.innerHTML='';
  ['First floor','Second floor','Addition'].forEach((n,i)=>button(n,()=>{floorNo=i;sel=null;draw();panel2();},i===floorNo));
  tools.append(document.createElement('hr'));
  for (const [k,n] of [['move','Select and drag'],['wall','Add wall'],['door','Add door'],['win','Add window']])
    if (k!=='wall' || floorNo<2) button(n,()=>{tool=k;panel2();},tool===k);
  button('Undo',back);
  if (!sel) return;
  const {w,o} = sel, q = geo(w);
  if (o) { field('Start (ft)',o,'a',q.a,q.b-o.w); field('Width (ft)',o,'w',1,q.b-o.a); field('Sill height',o,'s',0,o.h-.5); field('Head height',o,'h',o.s+.5,16); }
  else if (!w.ext) { field(w.x==='x'?'From north (ft)':'From west (ft)',w,'at',0,w.x==='x'?24:34); field('Start (ft)',w,'a',0,w.b-1); field('End (ft)',w,'b',w.a+1,w.x==='x'?34:24); }
  if (o || !w.ext) button('Delete',remove);
}
function remove() {
  if (!sel || (!sel.o && sel.w.ext)) return; push();
  if (sel.o) sel.w.o.splice(sel.w.o.indexOf(sel.o),1); else S.walls.splice(S.walls.indexOf(sel.w),1);
  sel=null; changed();
}
function back() { if (!undo.length) return; S.walls=JSON.parse(undo.pop()); sel=null; changed(); }
const mouse = e => [(e.offsetX-40)/sc, (e.offsetY-40)/sc];
function hit(x,y) {
  let best=null, d=10/sc;
  for (const w of S.walls.filter(w=>w.f===floorNo)) {
    const q=geo(w), u=w.x==='x'?x:y, v=w.x==='x'?y:x, dist=Math.hypot(v-q.at, u-clamp(u,q.a,q.b));
    if (dist<d) { d=dist; best={w, u, o:w.o.find(o=>u>=o.a && u<=o.a+o.w)}; }
  }
  return best;
}
cv.onpointerdown = e => {
  const [x,y]=mouse(e), h=hit(x,y); cv.setPointerCapture(e.pointerId);
  if (tool==='wall') { const [W,H]=size(); push(); drag={start:[clamp(snap(x),0,W),clamp(snap(y),0,H)]};
    const w={f:floorNo,x:'x',at:drag.start[1],a:drag.start[0],b:drag.start[0],o:[]}; S.walls.push(w); sel={w}; return; }
  if (!h) { sel=null; draw(); panel2(); return; }
  const q=geo(h.w);
  if (tool==='door'||tool==='win') {
    push(); const width=Math.min(tool==='door'?3:4, q.b-q.a);
    const o={a:clamp(snap(h.u-width/2),q.a,q.b-width), w:width, s:tool==='door'?0:3, h:tool==='door'?7:6.5};
    h.w.o.push(o); sel={w:h.w,o}; tool='move'; changed(); return;
  }
  sel={w:h.w,o:h.o}; push();
  const end = !h.o && !h.w.ext && (Math.abs(h.u-q.a)<12/sc ? 'a' : Math.abs(h.u-q.b)<12/sc ? 'b' : null);
  drag={end, off:h.o ? h.u-h.o.a : 0}; draw(); panel2();
};
cv.onpointermove = e => {
  if (!drag || !sel) return;
  const [x,y]=mouse(e), {w,o}=sel, [W,H]=size(), u=w.x==='x'?x:y;
  if (drag.start) { const [sx,sy]=drag.start, across=Math.abs(x-sx)>=Math.abs(y-sy);
    w.x=across?'x':'z'; w.at=across?sy:sx; const s0=across?sx:sy, s1=clamp(snap(across?x:y),0,across?W:H);
    w.a=Math.min(s0,s1); w.b=Math.max(s0,s1); }
  else if (o) { const q=geo(w); o.a=clamp(snap(u-drag.off),q.a,q.b-o.w); }
  else if (drag.end==='a') w.a=clamp(snap(u),0,w.b-1);
  else if (drag.end==='b') w.b=clamp(snap(u),w.a+1,w.x==='x'?W:H);
  else if (!w.ext) w.at=clamp(snap(w.x==='x'?y:x),0,w.x==='x'?H:W);
  draw();
};
cv.onpointerup = () => { if (!drag) return; if (drag.start && sel.w.b-sel.w.a<1) { S.walls.pop(); sel=null; } if (drag.start) tool='move'; drag=null;
  if (undo.at(-1)===JSON.stringify(S.walls)) { undo.pop(); draw(); panel2(); } else changed(); };
mode.onclick = () => {
  cv.hidden = !cv.hidden; tools.hidden = cv.hidden; mode.textContent = cv.hidden ? 'Edit floor plan' : 'Back to 3D';
  mode.blur(); document.exitPointerLock(); draw(); panel2();
};
addEventListener('keydown', e => { if (cv.hidden || e.target.type==='number') return;
  if (e.key==='Delete'||e.key==='Backspace') remove();
  if ((e.ctrlKey||e.metaKey) && e.key==='z') back(); });
addEventListener('resize', draw);
document.getElementById('controls').addEventListener('input', () => draw());
addEventListener('layout', () => { sel=null; undo=[]; draw(); panel2(); });
})();
