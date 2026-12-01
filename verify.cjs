// Deterministic gameplay checks, without altering the shipped game's API.
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const elements=new Map(),symbols=['moon','raven','rose'].map(symbol=>({dataset:{symbol}})),breakers=[40,70,50].map(value=>({value:String(value),checked:false}));
function element(id){if(!elements.has(id))elements.set(id,{hidden:false,style:{},classList:{add(){},remove(){},toggle(){}},textContent:'',innerHTML:'',value:'',addEventListener(){},focus(){},querySelector(){return element(id+'-child');},getContext(){return {};}});return elements.get(id);}
const sandbox={console,Math,JSON,Number,String,Array,Object,Set,Map,Infinity,document:{getElementById:element,addEventListener(){},querySelectorAll(s){return s==='[data-symbol]'?symbols:s==='.breaker input'?breakers:s==='.breaker input:checked'?breakers.filter(b=>b.checked):[];}},window:{innerWidth:1280,innerHeight:800,addEventListener(){}},localStorage:{getItem(){return null;},setItem(){}},requestAnimationFrame(){},setTimeout(){},Mansion3D:class{resize(){}project(x,y,z){return{x,y};}movement(x,y){return {dx:x,dy:y};}}};
let source=fs.readFileSync('game.js','utf8').replace('  updateHUD();requestAnimationFrame(frame);','  globalThis.test={showInventory,start,tick,interact,shoot,reload,heal,openPuzzle,closeModal,solidAt,getNearest,keys,get state(){return state},get transition(){return transition},get modalType(){return modalType},rooms:ROOMS};');
sandbox.URLSearchParams=URLSearchParams;
vm.createContext(sandbox);vm.runInContext(fs.readFileSync('language.js','utf8'),sandbox);vm.runInContext(fs.readFileSync('expansion.js','utf8'),sandbox);vm.runInContext(fs.readFileSync('story.js','utf8'),sandbox);vm.runInContext(source,sandbox);const g=sandbox.test;g.start();
g.showInventory();assert.equal(g.modalType,'inventory');assert.equal(element('status-screen').hidden,false);const elapsed=g.state.elapsed;g.tick(1);assert.equal(g.state.elapsed,elapsed);g.state.player.hp=50;g.heal();assert.equal(g.state.player.hp,95);g.showInventory();assert.equal(element('status-screen').hidden,true);assert.equal(g.modalType,null);
assert(g.solidAt(-1,5));assert(g.solidAt(6,3.8));
g.keys.add('KeyD');g.tick(.1);g.keys.clear();assert(g.state.player.x>6);
Object.assign(g.state.player,{x:8.9,y:1.9});g.interact();assert.equal(g.transition,null,'study must remain locked');
Object.assign(g.state.player,{x:1.6,y:4.8});g.interact();assert(g.transition);g.tick(1.7);g.tick(.9);assert.equal(g.state.room,'library');
Object.assign(g.state.player,{x:8,y:8,dx:-1,dy:0});g.state.rooms.library.zombies=[{id:0,x:6,y:8,hp:100,attack:0,phase:0,hit:0}];g.keys.add('ShiftLeft');g.shoot();g.tick(.4);g.shoot();g.keys.clear();assert.equal(g.state.kills,1);assert.equal(g.state.ammo,5);
g.reload();g.tick(1.3);assert.equal(g.state.ammo,7);assert.equal(g.state.reserve,19);
g.state.player.hp=30;g.heal();assert.equal(g.state.player.hp,75);
g.openPuzzle(0);symbols[2].onclick();symbols[0].onclick();symbols[1].onclick();assert.equal(g.state.solved[0],false);symbols[0].onclick();symbols[1].onclick();symbols[2].onclick();assert.equal(g.state.solved[0],true);g.closeModal();
g.openPuzzle(1);element('hour').value='9';element('minute').value='15';element('clock-submit').onclick();assert.equal(g.state.solved[1],true);g.closeModal();
g.openPuzzle(2);breakers[1].checked=true;element('power-submit').onclick();assert.equal(g.state.solved[2],false);breakers[1].checked=false;breakers[0].checked=breakers[2].checked=true;element('power-submit').onclick();assert.equal(g.state.solved[2],true);g.closeModal();
g.state.wing={drain:true,card:true,signal:true};g.state.room='foyer';Object.assign(g.state.player,{x:5.7,y:8.8});g.interact();g.tick(2.6);assert.equal(g.modalType,'ending');
console.log('PASS: movement, collisions, locked door, room transition, combat, reload, healing, all three puzzle solutions and wrong answers, escape ending.');
