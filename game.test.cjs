const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Exercise the shipped engine in an isolated DOM/Canvas host, without exposing
// debugging controls in the production game or modifying the user's saves.
function harness(search = '') {
  const elements = new Map(), store = new Map(), handlers = {};
  let draws = 0;
  // GPU calls are validated here; compilation and visual output require a browser.
  let currentBuffer=null;
  const buffers=new Map();
  const gl=new Proxy({FRAMEBUFFER_COMPLETE:36053,
    getShaderParameter:()=>true,getProgramParameter:()=>true,
    getAttribLocation:(_p,n)=>['position','normal','color','uv','material'].indexOf(n),
    getUniformLocation:(_p,n)=>n,checkFramebufferStatus:()=>36053,
    createBuffer:()=>({}),bindBuffer:(_t,b)=>{currentBuffer=b;},
    bufferData:(_t,data)=>{assert.ok(data.length%12===0);assert.ok(data.every(Number.isFinite),'non-finite geometry');buffers.set(currentBuffer,data.length/12);},
    drawArrays:(_t,_first,count)=>{assert.ok(Number.isInteger(count)&&count>=0);assert.ok(count<=buffers.get(currentBuffer),'vertex buffer overflow');draws++;},
    uniform3fv:(_n,v)=>assert.ok(v.every(Number.isFinite)),uniform1f:(_n,v)=>assert.ok(Number.isFinite(v)),
  },{get(t,k){if(k in t)return t[k];if(k===k.toUpperCase())return 1;return ()=>({});}});
  const context = new Proxy({}, { get(target, key) {
    if (key in target) return target[key];
    if (key === 'createRadialGradient') return () => ({ addColorStop() {} });
    return (...args) => { for (const a of args) if (typeof a === 'number') assert.ok(Number.isFinite(a), `${key}: non-finite coordinate`); draws++; };
  }, set(target, key, value) { target[key] = value; return true; } });
  function element(id) {
    if (elements.has(id)) return elements.get(id);
    const classes = new Set();
    const e = { id, hidden:false, textContent:'', style:{}, dataset:{}, value:'', checked:false,
      classList:{ add:k=>classes.add(k), remove:k=>classes.delete(k), toggle(k,on){on?classes.add(k):classes.delete(k);}, contains:k=>classes.has(k) },
      setAttribute(){},focus(){document.activeElement=e;}, addEventListener(){}, getContext:type=>type==='webgl'?gl:context,
      querySelector:s=>element(id+s), querySelectorAll:s=>document.querySelectorAll(s), matches:()=>false };
    let html = '';
    Object.defineProperty(e,'innerHTML',{get:()=>html,set(v){html=v;for(const m of v.matchAll(/id="([^"]+)"/g))element(m[1]);
      if(v.includes('data-symbol')) for(const symbol of ['rose','moon','raven'])element(symbol).dataset.symbol=symbol;
      if(v.includes('class="breaker"')) for(const v of [40,70,50]){element('breaker'+v).value=String(v);element('breaker'+v).checked=false;}
    }});
    elements.set(id,e);return e;
  }
  const document={activeElement:null,hidden:false,getElementById:element,createElement:()=>element('canvas'+elements.size),addEventListener:(type,f)=>handlers[type]=f,
    querySelectorAll(selector){if(selector==='[data-symbol]')return ['rose','moon','raven'].map(element);if(selector.startsWith('.breaker input'))return [40,70,50].map(n=>element('breaker'+n)).filter(e=>!selector.endsWith(':checked')||e.checked);return [];}};
  const sandbox={document,window:{innerWidth:1280,innerHeight:800,location:{search},addEventListener(){}},URLSearchParams,localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},console,requestAnimationFrame(){},setTimeout:f=>f(),Math,JSON,Set,Map};
  const source=fs.readFileSync(__dirname+'/game.js','utf8').replace(/\}\)\(\);\s*$/,`globalThis.testAPI={get animationTime(){return clock},openWingPuzzle,renderer,storyCharacters,talkToLeila,leilaChoices,get state(){return state},get mode(){return mode},get transition(){return transition},ROOMS,keys,start,tick,render,move,solidAt,interact,shoot,reload,heal,openPuzzle,closeModal,showMap,showJournal,pause,validSave,readSave};})();`);
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(__dirname+'/language.js','utf8'),sandbox);
  vm.runInContext(fs.readFileSync(__dirname+'/expansion.js','utf8'),sandbox);
  vm.runInContext(fs.readFileSync(__dirname+'/story.js','utf8'),sandbox);
  vm.runInContext(fs.readFileSync(__dirname+'/graphics.js','utf8'),sandbox);
  vm.runInContext(fs.readFileSync(__dirname+'/renderer3d.js','utf8'),sandbox);
  vm.runInContext(source,sandbox,{filename:'game.js'});
  return {a:sandbox.testAPI,element,handlers,store,draws:()=>draws};
}
function advance(a,seconds){for(let n=0;n<Math.ceil(seconds/.02);n++)a.tick(.02);}

test('English translates the HUD, story, notes and puzzle feedback without changing save IDs',()=>{
  const {a,element,store}=harness('?lang=en');
  a.start();
  assert.equal(store.get('last-resident-language'),'en');
  assert.equal(element('room-name').textContent,'Mansion Foyer');
  assert.equal(element('seal-count').textContent,'0 / 3');
  a.showJournal();
  assert.match(element('modal-content').innerHTML,/Arman Rad — Unfinished mission/);
  assert.match(element('modal-content').innerHTML,/don’t trust the footsteps/);
  a.closeModal();
  a.openPuzzle(0);
  assert.match(element('modal-content').innerHTML,/☾ Moon/);
  for(const symbol of ['rose','raven','moon'])element(symbol).onclick();
  assert.equal(element('sequence').textContent,'Wrong order. Try again.');
  for(const symbol of ['moon','raven','rose'])element(symbol).onclick();
  assert.equal(a.readSave().solved[0],true);
  assert.equal(a.readSave().notes[0],'caretaker');
});

test('reading a real note freezes held movement, enemies, damage, reload and animation',()=>{
  const {a,element,handlers}=harness();a.start();a.state.room='library';
  Object.assign(a.state.player,{x:5.3,y:5.9,moving:true,invulnerable:0});
  Object.assign(a.state.rooms.library.zombies[0],{x:5.4,y:5.9,moving:true});
  a.state.reload=1;a.keys.add('KeyW');a.interact();
  assert.equal(a.mode,'modal');assert.equal(element('modal').hidden,false);assert.equal(a.state.player.moving,false);
  const snapshot=JSON.stringify(a.state),clock=a.animationTime;
  for(const code of ['KeyW','Space','KeyE','KeyI','KeyJ','KeyM'])handlers.keydown({code,repeat:false,target:{matches:()=>false},preventDefault(){}});
  a.keys.add('KeyD');advance(a,5);
  assert.equal(JSON.stringify(a.state),snapshot);assert.equal(a.animationTime,clock);assert.equal(a.keys.size,0);assert.equal(a.mode,'modal');
  handlers.keydown({code:'Escape',repeat:false,target:{matches:()=>true},preventDefault(){}});
  assert.equal(a.mode,'playing');assert.equal(element('modal').hidden,true);assert.equal(a.keys.size,0);
});

test('new quarantine stages reject wrong answers and unlock the actual exit in order',()=>{
  const {a,element}=harness();a.start();a.state.solved=[true,true,true];
  Object.assign(a.state.player,{x:5.7,y:9});a.interact();assert.equal(a.transition,null);
  a.openWingPuzzle(0);element('valve-2').onclick();element('valve-7').onclick();element('wing-submit').onclick();assert.equal(a.state.wing.drain,false);
  element('valve-2').onclick();element('valve-3').onclick();element('wing-submit').onclick();assert.equal(a.state.wing.drain,true);element('wing-done').onclick();
  a.openWingPuzzle(1);element('archive-code').value='1234';element('wing-submit').onclick();assert.equal(a.state.wing.card,false);
  element('archive-code').value='۷۲۱۴';element('wing-submit').onclick();assert.equal(a.state.wing.card,true);element('wing-done').onclick();
  a.state.room='lab';Object.assign(a.state.player,{x:10.3,y:5});a.interact();assert.equal(a.transition,null);
  a.openWingPuzzle(2);assert.equal(a.mode,'playing');
  for(const z of a.state.rooms.lab.zombies)z.hp=0;
  a.interact();assert.ok(a.transition);advance(a,2.6);assert.equal(a.state.room,'tower');
  a.openWingPuzzle(2);element('radio-frequency').value='98';element('wing-submit').onclick();assert.equal(a.state.wing.signal,false);
  for(const c of '...---...')element(c==='.'?'radio-short':'radio-long').onclick();element('radio-frequency').value='104';element('wing-submit').onclick();assert.equal(a.state.wing.signal,true);
  assert.equal(a.readSave().wing.signal,true);element('wing-done').onclick();a.state.room='foyer';Object.assign(a.state.player,{x:5.7,y:9});a.interact();advance(a,2.6);assert.equal(a.mode,'modal');assert.ok(element('modal-content').innerHTML.includes('پایان:'));
});

test('five-room saves migrate without losing original progress',()=>{
  const {a,store}=harness();a.start();const old=JSON.parse(JSON.stringify(a.state));old.solved[0]=true;old.ammo=3;
  for(const room of ['garden','archive','lab','tower'])delete old.rooms[room];delete old.wing;
  store.set('last-resident-save-v1',JSON.stringify(old));a.start(true);
  assert.equal(a.state.ammo,3);assert.equal(a.state.solved[0],true);assert.equal(a.state.rooms.lab.zombies[0].hp,240);assert.equal(a.state.wing.signal,false);
});

test('fixed cameras stay inside every room and keep the player in frame',()=>{
  const {a}=harness(),r=a.renderer;
  for(const aspect of [16/9,4/3,9/16]){
    r.resize(aspect);
    for(const room of Object.keys(a.ROOMS)){
      for(let y=.5;y<=9.5;y+=.5)for(let x=.5;x<=11.5;x+=.5){
        r.setCamera(room,null,{x,y});
        assert.ok(r.eye[0]>0&&r.eye[0]<12&&r.eye[1]>0&&r.eye[1]<10&&r.eye[2]>0&&r.eye[2]<4.25);
        for(const z of [.05,1.8])assert.ok(r.project(x,y,z).visible,`${room} ${aspect} player ${x},${y},${z} outside camera ${r.cameraIndex}`);
        const eye=Array.from(r.eye),forward=Array.from(r.forward);
        r.setCamera(room,null,{x,y});assert.deepEqual(Array.from(r.eye),eye);assert.deepEqual(Array.from(r.forward),forward);
      }
    }
  }
});

test('every room renders at finite coordinates, including door animation',()=>{
  const h=harness(),a=h.a;a.start();
  for(const room of Object.keys(a.ROOMS)){a.state.room=room;a.render();}
  a.state.room='foyer';Object.assign(a.state.player,{x:.8,y:4.8});a.interact();advance(a,.8);a.render();
  assert.ok(h.draws()>100);assert.ok(a.transition);
});

test('all interactions and doors are reachable around solid furniture',()=>{
  const {a}=harness();a.start();
  for(const [id,room] of Object.entries(a.ROOMS)){
    a.state.room=id;const start=id==='foyer'?{x:6,y:7.4}:Object.values(a.ROOMS).flatMap(r=>r.doors).find(d=>d.to===id).spawn;
    assert.equal(a.solidAt(start.x,start.y),false,`${id}: spawn inside furniture`);
    const queue=[start],seen=new Set(),points=[];
    while(queue.length){const p=queue.shift(),key=`${Math.round(p.x*4)},${Math.round(p.y*4)}`;if(seen.has(key)||a.solidAt(p.x,p.y))continue;seen.add(key);points.push(p);for(const [dx,dy] of [[.25,0],[-.25,0],[0,.25],[0,-.25]])queue.push({x:p.x+dx,y:p.y+dy});}
    for(const o of [...room.doors,...room.interact,...room.pickups])assert.ok(points.some(p=>Math.hypot(p.x-o.x,p.y-o.y)<1.5),`${id}: ${o.id} is unreachable`);
  }
});

test('screen-relative movement, collisions, paused time and key clearing',()=>{
  const {a}=harness();a.start();const p=a.state.player;const oldX=p.x,oldY=p.y;a.keys.add('KeyD');advance(a,.5);assert.ok(p.x<oldX&&p.y>oldY);
  a.keys.clear();Object.assign(p,{x:.5,y:5});a.move(p,-1,0);assert.equal(p.x,.5);
  a.pause();const elapsed=a.state.elapsed;advance(a,2);assert.equal(a.state.elapsed,elapsed);assert.equal(a.keys.size,0);a.closeModal();assert.equal(a.mode,'playing');
});

test('ammo consumption, aiming, kill, reload and finite medicine',()=>{
  const {a}=harness();a.start();a.state.room='library';const p=a.state.player;Object.assign(p,{x:8,y:8,dx:-1,dy:0});
  const z=a.state.rooms.library.zombies[0];Object.assign(z,{x:6.5,y:8});a.state.rooms.library.zombies[1].hp=0;
  a.keys.add('ShiftLeft');a.shoot();assert.equal(z.hp,50);assert.equal(a.state.ammo,6);advance(a,.4);a.shoot();assert.equal(z.hp,0);assert.equal(a.state.kills,1);assert.equal(a.state.ammo,5);
  a.reload();advance(a,1.3);assert.equal(a.state.ammo,7);assert.equal(a.state.reserve,19);
  p.hp=40;a.heal();assert.equal(p.hp,85);assert.equal(a.state.medkits,1);a.heal();assert.equal(p.hp,100);assert.equal(a.state.medkits,0);a.heal();assert.equal(a.state.medkits,0);
});

test('pickups only award ammunition once and save correctly',()=>{
  const {a}=harness();a.start();a.state.room='library';Object.assign(a.state.player,{x:9.5,y:8});a.interact();assert.equal(a.state.reserve,35);a.interact();assert.equal(a.state.reserve,35);assert.equal(a.readSave().reserve,35);
});

test('complete puzzle chain unlocks study, power and the ending',()=>{
  const {a,element}=harness();a.start();Object.assign(a.state.player,{x:8.9,y:1.7});a.interact();assert.equal(a.transition,null,'study starts locked');
  a.openPuzzle(2);assert.equal(a.mode,'playing','power requires a fuse');
  a.state.room='library';a.openPuzzle(0);element('rose').onclick();element('raven').onclick();element('moon').onclick();assert.equal(a.state.solved[0],false,'wrong book order rejected');
  element('moon').onclick();element('raven').onclick();element('rose').onclick();assert.equal(a.state.solved[0],true);element('puzzle-done').onclick();
  a.state.room='foyer';Object.assign(a.state.player,{x:8.9,y:1.7});a.interact();assert.ok(a.transition);advance(a,2.6);assert.equal(a.state.room,'study');assert.equal(a.readSave().room,'study');
  a.openPuzzle(1);element('hour').value='3';element('minute').value='15';element('clock-submit').onclick();assert.equal(a.state.solved[1],false);
  element('hour').value='9';element('clock-submit').onclick();assert.equal(a.state.solved[1],true);element('puzzle-done').onclick();
  a.state.room='generator';a.openPuzzle(2);element('breaker70').checked=true;element('power-submit').onclick();assert.equal(a.state.solved[2],false);
  element('breaker70').checked=false;element('breaker40').checked=true;element('breaker50').checked=true;element('power-submit').onclick();assert.equal(a.state.solved[2],true);element('puzzle-done').onclick();
  a.state.wing={drain:true,card:true,signal:true};a.state.room='foyer';a.state.wing={drain:true,card:true,signal:true};Object.assign(a.state.player,{x:5.7,y:9});a.interact();advance(a,2.6);assert.equal(a.mode,'modal');assert.equal(element('modal-title').textContent,'تو آخرین ساکن نماندی.');
});

test('death restores a live checkpoint and corrupt saves are rejected',()=>{
  const {a,element,store}=harness();a.start();a.state.room='library';Object.assign(a.state.player,{x:8,y:8,hp:1,invulnerable:0});Object.assign(a.state.rooms.library.zombies[0],{x:8.2,y:8});advance(a,.1);assert.equal(a.state.player.hp,0);assert.equal(a.mode,'modal');element('retry').onclick();assert.equal(a.state.player.hp,100);assert.equal(a.state.room,'foyer');
  store.set('last-resident-save-v1','{bad json');assert.equal(a.readSave(),null);a.start(true);assert.equal(a.state.player.hp,100);
});

test('Leila dialogue pauses play, supplies are one-time, and treatment persists',()=>{
  const {a,element}=harness();a.start();
  Object.assign(a.state.player,{x:3.4,y:6.5});a.interact();
  assert.equal(a.mode,'modal');assert.equal(a.state.story.met,true);
  const elapsed=a.state.elapsed;advance(a,2);assert.equal(a.state.elapsed,elapsed);
  for(let i=0;i<4;i++)element('dialogue-next').onclick();
  const reserve=a.state.reserve;element('leila-ammo').onclick();assert.equal(a.state.reserve,reserve+7);
  element('leila-ammo').onclick();assert.equal(a.state.reserve,reserve+7);
  const meds=a.state.medkits;element('help-leila').onclick();assert.equal(a.state.medkits,meds-1);assert.equal(a.state.story.helped,true);
  assert.equal(a.readSave().story.helped,true);a.start(true);assert.equal(a.state.story.helped,true);
  a.state.solved[2]=true;assert.equal(a.storyCharacters()[0].y,8.2);a.render();
});

test('story supports zero medicine, old saves, evidence and four ending outcomes',()=>{
  const {a,element,store}=harness();a.start();a.state.medkits=0;a.leilaChoices();
  assert.ok(element('modal-content').innerHTML.includes('disabled'));element('help-leila').onclick();assert.equal(a.state.story.helped,false);
  a.closeModal();a.state.room='study';Object.assign(a.state.player,{x:2.8,y:2.15});a.interact();
  assert.equal(a.state.story.evidence,true);assert.ok(a.state.story.entries.includes('evidence'));a.closeModal();
  for(const helped of [false,true])for(const evidence of [false,true]){
    a.start();a.state.story.helped=helped;a.state.story.evidence=evidence;a.state.solved=[true,true,true];
    a.state.wing={drain:true,card:true,signal:true};Object.assign(a.state.player,{x:5.7,y:9});a.interact();advance(a,2.6);
    const html=element('modal-content').innerHTML;
    assert.ok(html.includes(helped?'لیلا نجات یافت':'لیلا جا ماند'));assert.ok(html.includes(evidence?'مدرک حفظ شد':'مدرک جا ماند'));
  }
  a.start();const old=JSON.parse(JSON.stringify(a.state));delete old.story;old.solved[0]=true;
  store.set('last-resident-save-v1',JSON.stringify(old));a.start(true);
  assert.ok(a.state.story.entries.includes('arrival'));assert.ok(a.state.story.entries.includes('books'));assert.equal(a.state.solved[0],true);
});
