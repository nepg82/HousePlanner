// Walls: f = 0 first floor, 1 second floor, 2 addition. Opening: a = start, w = width, s = sill, h = head.
function defaultWalls() {
  const o=(a,w,s=3,h=6.5)=>({a,w,s,h}), d=a=>o(a,3,0,7);
  const W=(f,x,at,a,b,open=[],ext)=>({f,x,at,a,b,o:open,ext});
  return [
    W(0,'x',0,0,34,[o(6,4),o(23,4)],1), W(0,'x',24,0,34,[o(6,4),o(23,4)],1), W(0,'z',0,0,24,[o(4,4),o(17,4)],1), W(0,'z',34,0,24,[o(4,4),o(17,4)],1),
    W(1,'x',0,0,34,[o(6,4),o(23,4)],1), W(1,'x',24,0,34,[o(6,4,1,2.8),o(23,4,1,2.8)],1), W(1,'z',0,0,24,[o(4,4)],1), W(1,'z',34,0,24,[o(15,4)],1),
    W(0,'z',17,0,24,[d(4),d(12.5)]), W(0,'x',12,0,34,[d(7),d(23)]), W(1,'z',17,0,24,[d(4),d(12.5)]), W(1,'x',12,0,17),
    W(2,'x','N',0,18,[o(6,6)],1), W(2,'x','S',0,18,[o(3,4,2.5,7),o(11,4,2.5,7),o(3,4,9.75,12.75),o(11,4,9.75,12.75)],1), W(2,'z','E',0,18,[o(3,12,2,7.5)],1)];
}
// Units are feet. x runs east, z runs south, y is up; first floor is y = 0.
const DEF = {proposed:true, extend:true, depth:18, sEave:12.75, nEave:12.75, sPitch:8, nPitch:8, balS:1, balW:10, walls:defaultWalls()};
let S = {...DEF};
try { Object.assign(S, JSON.parse(localStorage.getItem('houseplanner-layout'))); } catch {}

const renderer = new THREE.WebGLRenderer({antialias:true});
document.body.prepend(renderer.domElement);
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xbcd6e6);
const cam = new THREE.PerspectiveCamera(72, 1, .1, 800); cam.rotation.order = 'YXZ';
scene.add(new THREE.HemisphereLight(0xffffff, 0x777066, .75));
const sun = new THREE.DirectionalLight(0xfff2d8, .7); sun.position.set(50, 60, 70);
Object.assign(sun.shadow.camera, {left:-60, right:60, top:60, bottom:-60, far:250});
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.001; scene.add(sun);

const mat = c => new THREE.MeshLambertMaterial({color:c});
const M = {wall:mat(0xe8e4da), add:mat(0xcfe0d5), floor:mat(0xb08d66), roof:mat(0x56636d), base:mat(0x8d8d88), ground:mat(0x7d9664), trim:mat(0x6b4f3a)};
let house, solids, walk;

// The one building block: a box whose bottom and top can follow a slope along z.
function solid(x0,x1,z0,z1,bot,top,m,collide) {
  const f = v => typeof v === 'function' ? v : () => v, b = f(bot), t = f(top);
  if (x1-x0 < .01 || z1-z0 < .01) return;
  const g = new THREE.BoxGeometry(1,1,1), p = g.attributes.position;
  for (let i=0;i<p.count;i++) {
    const z = p.getZ(i)<0 ? z0 : z1;
    p.setXYZ(i, p.getX(i)<0 ? x0 : x1, p.getY(i)<0 ? b(z) : Math.max(b(z), t(z)), z);
  }
  g.computeVertexNormals();
  const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; house.add(o);
  const hi = Math.max(t(z0),t(z1)), lo = Math.min(b(z0),b(z1));
  if (collide && hi-lo > .05) solids.push([x0,x1,lo,hi,z0,z1]);
}
// axis 'x' runs east-west at z=at; 'z' runs north-south at x=at. holes: [from,to,sill,head]
function wall(axis,at,a,b,base,top,holes=[],m=M.wall,kinks=[]) {
  const t = typeof top === 'function' ? top : () => top;
  const cuts = [...new Set([a,b,...kinks,...holes.flatMap(h=>[h[0],h[1]])])].filter(v=>v>=a&&v<=b).sort((p,q)=>p-q);
  for (let i=0;i<cuts.length-1;i++) {
    const u=cuts[i], v=cuts[i+1], mid=(u+v)/2;
    const put = (lo,hi) => axis==='x' ? solid(u,v,at-.2,at+.2,lo,z=>Math.min(hi,t(z)),m,true)
                                     : solid(at-.2,at+.2,u,v,lo,z=>Math.min(hi,t(z)),m,true);
    let y = base;
    holes.filter(h=>h[0]<mid&&h[1]>mid).sort((p,q)=>p[2]-q[2]).forEach(h=>{ if(h[2]>y) put(y,h[2]); y=Math.max(y,h[3]); });
    put(y,1e3);
  }
}
function floor(x0,x1,z0,z1,y,thick=.7,m=M.floor) { solid(x0,x1,z0,z1,y-thick,y,m); walk.push([x0,x1,z0,z1,y]); }

function build() {
  if (house) { house.traverse(o=>o.geometry&&o.geometry.dispose()); scene.remove(house); }
  house = new THREE.Group(); scene.add(house); solids = []; walk = [];
  const P = S.proposed, TH = .75, p = 8/12, D = S.depth, AZ = 24-D;
  // Existing roof (underside). South eave is at the 3' knee wall.
  const south = z => 12 + (24-z)*p, exist = z => Math.min(south(z), 17 + z*p);
  const ridge = 12 - 5/(2*p);
  // Addition roof: its own planes, or the existing south plane carried east.
  const aS = z => S.extend ? south(z) : S.sEave + (24-z)*S.sPitch/12;
  const aN = z => S.nEave + (z-AZ)*S.nPitch/12;
  const aRoof = z => Math.min(aS(z), aN(z));
  const sp = S.extend ? p : S.sPitch/12, np = S.nPitch/12;
  const se = S.extend ? 12 : S.sEave;
  const aRidge = Math.max(AZ, Math.min(24, (se + 24*sp - S.nEave + AZ*np)/(sp+np || 1)));

  solid(-80,130,-80,110,-6,-5,M.ground);
  floor(0,34,0,24,0);
  // Second floor, with a stairwell from x 3 to 14
  floor(0,34,0,12.25,9,1); floor(0,34,15.5,24,9,1); floor(0,3,12.25,15.5,9,1); floor(14,34,12.25,15.5,9,1);
  solid(0,34,0,16.5,17,17.3,M.wall);
  // Roof slabs; the south one also forms the sloped ceiling upstairs.
  const over = P ? 34 : 35;
  solid(-1,over,-1,ridge,exist,z=>exist(z)+TH,M.roof);
  solid(-1,over,ridge,25,exist,z=>exist(z)+TH,M.roof);

  // Foundation and exterior walls
  [[ 'x',0,0,34],['x',24,0,34],['z',0,0,24],['z',34,0,24]].forEach(w=>wall(...w,-5,-.7,[],M.base));
  const holes = (w,off=0,y=0) => w.o.map(o=>[off+o.a, off+o.a+o.w, y+o.s, y+o.h]);
  const bS = 24-S.balS, bN = Math.max(AZ, bS-S.balW);
  for (const [x,at] of [['x',0],['x',24],['z',0],['z',34]]) {
    let h = S.walls.filter(w=>w.ext && w.f<2 && w.x===x && w.at===at).flatMap(w=>holes(w,0,w.f*9));
    if (P && at===34) h = h.filter(v=>v[1]<=AZ).concat([[18,21.5,0,7],[bN,bS,12,17]]);
    wall(x,at,0,x==='x'?34:24,-.7, x==='z'?exist : at?south:17, h, M.wall, x==='z'?[ridge,16.5]:[]);
  }
  for (const w of S.walls.filter(w=>!w.ext && w.f<2))
    wall(w.x,w.at,w.a,w.b,w.f*9, w.f ? z=>Math.min(17,south(z)) : 8, holes(w,0,w.f*9), M.wall, w.f?[16.5]:[]);
  // Stairs: 15 risers climbing west, 3' landings at both ends
  for (let i=1;i<15;i++) { const x1=14-(i-1)*11/14, x0=x1-11/14, y=i*.6;
    solid(x0,x1,12.25,15.5,y-.6,y,M.trim); walk.push([x0,x1,12.25,15.5,y]); }
  wall('x',15.6,3,14,9,12,[],M.trim); wall('z',14,12.25,15.6,9,12,[],M.trim);

  if (P) {
    const f = -1.75;
    floor(34,52,AZ,24,f);
    [['x',AZ,34,52],['x',24,34,52],['z',52,AZ,24]].forEach(w=>wall(...w,-5,f-.7,[],M.base));
    for (const w of S.walls.filter(w=>w.f===2)) {
      if (w.at==='E') wall('z',52,AZ,24,f-.7,aRoof,holes(w,AZ,f),M.add,[aRidge]);
      else { const z = w.at==='N'?AZ:24; wall('x',z,34,52,f-.7,aRoof(z),holes(w,34,f),M.add); }
    }
    // Close any gap between the existing roof and a taller addition roof
    for (let z=AZ; z<24; z+=.5) solid(34.2,34.5,z,Math.min(24,z+.5),v=>exist(v)+TH,aRoof,M.add);
    solid(34,53,AZ-1,aRidge,aRoof,z=>aRoof(z)+TH,M.roof);
    solid(34,53,aRidge,25,aRoof,z=>aRoof(z)+TH,M.roof);
    // Three 7" steps down from the first floor
    [[34,35,-.583],[35,36,-1.167]].forEach(([a,b,y])=>{ solid(a,b,18,21.5,f,y,M.trim); walk.push([a,b,18,21.5,y]); });
  }
  walk.push([-80,130,-80,110,-5]);
  roofs = (x,z) => x>=0&&x<=34&&z>=0&&z<=24 ? [z<16.5 && !(x<14&&z>12.25&&z<15.5)?8:null, z<16.5?17:south(z), exist(z)]
    : P&&x>34&&x<=52&&z>=AZ&&z<=24 ? [aRoof(z)] : [];
}
let roofs;

const me = {x:0,y:0,z:0,fly:false}, keys = {};
function go(where) {
  const [x,y,z,yaw] = {out:[68,-5,48,.85], living:[S.proposed?49:30, S.proposed?-1.75:0, 20, 1.57], master:[22,9,18,-1.57]}[where];
  Object.assign(me,{x,y,z,fly:false}); cam.rotation.set(0,yaw,0);
}
addEventListener('keydown', e => { keys[e.code]=true; if (e.code.startsWith('Arrow') && document.getElementById('plan').hidden) e.preventDefault(); if (e.code==='KeyF') me.fly=!me.fly; if (e.code==='Space' && document.pointerLockElement) e.preventDefault(); });
addEventListener('keyup', e => keys[e.code]=false);
addEventListener('blur', () => Object.keys(keys).forEach(k=>keys[k]=false));
renderer.domElement.onclick = () => renderer.domElement.requestPointerLock();
addEventListener('mousemove', e => { if (!document.pointerLockElement) return;
  cam.rotation.y -= e.movementX*.0022;
  cam.rotation.x = Math.max(-1.5, Math.min(1.5, cam.rotation.x - e.movementY*.0022)); });

const blocked = (x,z) => !me.fly && solids.some(([a,b,c,d,e,f]) => x>a-.5 && x<b+.5 && z>e-.5 && z<f+.5 && d>me.y+1.2 && c<me.y+5);
let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.min(.05,(now-last)/1000); last = now;
  const sp = (keys.ShiftLeft?18:8)*dt, fwd = (keys.KeyW?1:0)-(keys.KeyS?1:0), side = (keys.KeyD?1:0)-(keys.KeyA?1:0);
  if (document.getElementById('plan').hidden) {
    const turn = 1.8*dt;
    cam.rotation.y += ((keys.ArrowLeft?1:0)-(keys.ArrowRight?1:0))*turn;
    cam.rotation.x = Math.max(-1.5, Math.min(1.5, cam.rotation.x + ((keys.ArrowUp?1:0)-(keys.ArrowDown?1:0))*turn));
  }
  const s = Math.sin(cam.rotation.y), c = Math.cos(cam.rotation.y);
  const dx = (-s*fwd + c*side)*sp, dz = (-c*fwd - s*side)*sp;
  if (!blocked(me.x+dx, me.z)) me.x += dx;
  if (!blocked(me.x, me.z+dz)) me.z += dz;
  if (me.fly) me.y += ((keys.Space?1:0)-(keys.KeyC?1:0))*sp;
  else {
    const g = Math.max(-5, ...walk.filter(w => me.x>=w[0] && me.x<=w[1] && me.z>=w[2] && me.z<=w[3] && w[4]<=me.y+1.2).map(w=>w[4]));
    me.y = g < me.y ? Math.max(g, me.y-20*dt) : g;
  }
  let eye = 5.4;
  if (!me.fly) for (const h of roofs(me.x,me.z)) if (h!==null && h>me.y+1) eye = Math.min(eye, h-me.y-.4);
  cam.position.set(me.x, me.y+eye, me.z);
  renderer.render(scene, cam);
});
function resize() { const w = Math.max(200, innerWidth-250); renderer.setSize(w, innerHeight); cam.aspect = w/innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const FIELDS = [['proposed','Show the addition'],['extend','Extend existing south roof'],['depth','Addition depth (ft)',12,24,.5],
  ['sEave','South eave height, own roof (ft)',8,18,.25],['sPitch','South pitch, own roof (in 12)',2,14,.5],
  ['nEave','North eave height (ft)',7,18,.25],['nPitch','North pitch (in 12)',2,14,.5],
  ['balS','Balcony: gap from south wall (ft)',0,12,.5],['balW','Balcony: width going north (ft)',3,18,.5]];
const panel = document.getElementById('controls');
function ui() {
  panel.innerHTML = '';
  for (const [k,name,min,max,step] of FIELDS) {
    const l = document.createElement('label'), i = document.createElement('input'), t = document.createElement('span');
    const show = () => t.textContent = min===undefined ? ' '+name : `${name}: ${S[k]}`;
    if (min===undefined) { i.type='checkbox'; i.checked=S[k]; l.append(i,t); }
    else { Object.assign(i,{type:'range',min,max,step}); i.value=S[k]; l.append(t,i); }
    i.disabled = S.extend && (k==='sEave'||k==='sPitch');
    i.oninput = () => { S[k] = min===undefined ? i.checked : +i.value; show(); build(); save(); if (k==='extend') ui(); };
    show(); panel.append(l);
  }
}
const save = () => { try { localStorage.setItem('houseplanner-layout', JSON.stringify(S)); } catch {} };
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { go(b.dataset.go); b.blur(); });
document.getElementById('export').onclick = () => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S,null,2)]));
  a.download = 'houseplanner-layout.json'; a.click();
};
document.getElementById('import').onchange = async e => {
  try { const d = JSON.parse(await e.target.files[0].text());
    for (const k in DEF) if (k!=='walls' && typeof d[k]===typeof DEF[k]) S[k]=d[k];
    if (d.walls) { if (!d.walls.every(w=>Array.isArray(w.o) && Number.isFinite(w.a) && Number.isFinite(w.b))) throw 0; S.walls=d.walls; }
    ui(); build(); save(); dispatchEvent(new Event('layout'));
  } catch { alert('That file is not a HousePlanner layout.'); }
};
const btn = document.getElementById('build'); btn.textContent = self.BUILD;
btn.onclick = async () => {
  if (!navigator.onLine) return alert('You are offline. Reconnect, then refresh.');
  if ('serviceWorker' in navigator) for (const r of await navigator.serviceWorker.getRegistrations())
    if (r.scope === new URL('./',location).href) await r.unregister();
  if (self.caches) for (const k of await caches.keys()) if (k.startsWith('houseplanner-')) await caches.delete(k);
  location.reload();
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
ui(); build(); go('out');
