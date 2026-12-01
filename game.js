'use strict';
(() => {
  GameLanguage.applyPage();
  const $ = id => document.getElementById(id);
  const canvas = $('game'), ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingEnabled = false;
  let W = 640, H = 400;
  const SAVE_KEY = 'last-resident-save-v1';
  const fa = GameLanguage.number;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let renderer;
  try { renderer = new Mansion3D(); } catch(error) { $('intro').innerHTML='<p style="padding:40px">'+error.message+'</p>'; return; }
  const project = (x,y,z=0) => renderer.project(x,y,z);
  function resizeView() {
    const aspect=window.innerWidth/window.innerHeight;
    H=540;W=Math.round(H*aspect);canvas.width=W;canvas.height=H;
    ctx.imageSmoothingEnabled=false;
    renderer.resize(aspect);
  }
  window.addEventListener('resize',resizeView);
  resizeView();
  const keys = new Set();
  let state, mode = 'intro', previousTime = 0, clock = 0, toastTimer = 0, hudTimer = 0;
  let transition = null, modalType = null, nearest = null, shake = 0, flash = 0;
  let shots = [], particles = [], audioContext, masterGain, muted = false, ambienceStarted = false;

  const notes = {
    caretaker: { title: GameLanguage.text("دفتر نگهبان"), text: GameLanguage.text("اگر این را می‌خوانی، به صدای قدم‌ها اعتماد نکن. بیماران دوباره راه می‌روند، ولی اسم خودشان را نمی‌دانند. دکتر لیلا در سرسرا پناه گرفته. قفل خروج برقی است؛ کلید اتاق مطالعه را در کتابخانه پنهان کرده‌اند.") },
    books: { title: GameLanguage.text("شعر حاشیهٔ کتاب"), text: GameLanguage.text("«ماه بر عمارت تابید؛ کلاغ از خواب برخاست؛ و گل سرخ، آخرین چیزی بود که پژمرد.» سه کتاب نشان‌دار را به ترتیب همین روایت فشار بده.") },
    clock: { title: GameLanguage.text("آخرین نوشتهٔ دکتر"), text: GameLanguage.text("«نه ضربهٔ ساعت را شنیدم. پانزده دقیقه بعد همه‌چیز خاموش شد. عقربه‌ها را به همان لحظه برگردان؛ چیزی که دنبالش هستی در قلب ساعت است.»") },
    power: { title: GameLanguage.text("دستورالعمل ژنراتور"), text: GameLanguage.text("فیوز یدک در ساعت اتاق مطالعه است. پس از نصب فیوز، فقط مدارهایی را روشن کن که مجموع آن‌ها ۹۰ ولت شود. مدارها: A برابر ۴۰، B برابر ۷۰ و C برابر ۵۰ ولت. ولتاژ بیشتر، مدار را قطع می‌کند.") }
  };
  const prop = (type, x, y, w, d, h, extra = {}) => ({ type, x, y, w, d, h, ...extra });
  const door = (id, x, y, to, spawn, label, axis = 'x', lock = null) => ({ id, type: 'door', x, y, to, spawn, label, axis, lock });
  const ROOMS = {
    foyer: {
      name: GameLanguage.text("سرسرای عمارت"), english: 'FOYER', cam: '01', wall: '#343c35', floor: '#424c43', light: '#c8bd85',
      props: [prop('table',6,3.8,2.4,1.1,.9),prop('vase',6,3.8,.25,.25,1.6,{solid:false}),prop('cabinet',2,1,2,.65,1.3),prop('portrait',6,.12,1.7,.1,2.5,{solid:false}),prop('column',.4,.65,.5,.5,3.7),prop('column',11.5,.6,.5,.5,3.7),prop('rubble',9,7,1,.8,.2,{solid:false})],
      doors: [door('to-library',.65,4.8,'library',{x:10.3,y:5.5},GameLanguage.text("کتابخانه"),'y'),door('to-study',8.9,.65,'study',{x:6,y:8.5},GameLanguage.text("اتاق مطالعه"),'x','key'),door('to-infirmary',11.35,6.1,'infirmary',{x:1.6,y:5.7},GameLanguage.text("درمانگاه"),'y'),door('exit',5.7,9.35,null,null,GameLanguage.text("درِ خروجی"),'x','power')],
      interact: [{id:'caretaker',type:'note',x:2,y:1.7,label:GameLanguage.text("دفتر نگهبان"),note:'caretaker'}], zombies: [], pickups: [], carpet:true
    },
    library: {
      name:GameLanguage.text("کتابخانه"),english:'LIBRARY',cam:'02',wall:'#3c352d',floor:'#4b4436',light:'#d8b071',
      props:[prop('shelf',2.7,.65,3.2,.7,3.1),prop('shelf',7.5,.65,3.2,.7,3.1),prop('shelf',.65,2.6,.7,2.1,2.7),prop('table',5.3,5,2.2,1.25,1),prop('chair',5.4,6,.6,.6,1.2),prop('books',5,5,.7,.6,1.2,{solid:false}),prop('rubble',2,7.5,1.3,.7,.2,{solid:false})],
      doors:[door('back-foyer',11.35,5.5,'foyer',{x:1.8,y:4.8},GameLanguage.text("سرسرای عمارت"),'y')],
      interact:[{id:'books-puzzle',type:'puzzle',puzzle:0,x:7.5,y:1.5,label:GameLanguage.text("سه کتاب نشان‌دار")},{id:'books-note',type:'note',x:5.3,y:5.9,label:GameLanguage.text("شعر حاشیهٔ کتاب"),note:'books'}],
      zombies:[{x:3.7,y:3.2},{x:3,y:8}],pickups:[{id:'lib-ammo',type:'ammo',x:9.5,y:8,amount:14}],carpet:true
    },
    study: {
      name:GameLanguage.text("اتاق مطالعه"),english:'STUDY',cam:'03',wall:'#343e37',floor:'#3d4739',light:'#d9bc70',
      props:[prop('clock',8.7,.8,1,.7,3.1),prop('table',4.5,4,2.6,1.4,1),prop('chair',4.5,2.8,.7,.7,1.4),prop('cabinet',2,.7,2,.6,1.5),prop('portrait',5,.1,1.6,.1,2.4,{solid:false}),prop('rubble',9.5,6,1.2,1,.2,{solid:false}),prop('plant',1,7,.6,.6,1.8)],
      doors:[door('study-foyer',6,9.35,'foyer',{x:8.9,y:1.9},GameLanguage.text("سرسرای عمارت"))],
      interact:[{id:'clock-puzzle',type:'puzzle',puzzle:1,x:8.7,y:1.65,label:GameLanguage.text("ساعتِ متوقف‌شده")},{id:'clock-note',type:'note',x:4.5,y:4.9,label:GameLanguage.text("آخرین نوشتهٔ دکتر"),note:'clock'}],
      zombies:[{x:8,y:5}],pickups:[{id:'study-med',type:'med',x:2,y:1.7,amount:1}],carpet:true
    },
    infirmary: {
      name:GameLanguage.text("درمانگاه"),english:'INFIRMARY',cam:'04',wall:'#374546',floor:'#46514b',light:'#a4c6b3',
      props:[prop('bed',3.5,3,1.3,2.5,.7),prop('bed',7.2,2.7,1.3,2.5,.7),prop('cabinet',10,.8,1.7,.7,2.2),prop('table',7.6,7,1.7,.8,1),prop('rubble',4.5,7.5,1,.8,.2,{solid:false})],
      doors:[door('inf-foyer',.65,5.7,'foyer',{x:10.2,y:6.1},GameLanguage.text("سرسرای عمارت"),'y'),door('to-generator',10.4,9.2,'generator',{x:2,y:2},GameLanguage.text("زیرزمین"))],
      interact:[{id:'power-note',type:'note',x:7.6,y:7.8,label:GameLanguage.text("دستورالعمل ژنراتور"),note:'power'}],
      zombies:[{x:8,y:5.3},{x:5.3,y:1.5}],pickups:[{id:'inf-ammo',type:'ammo',x:10,y:1.7,amount:14},{id:'inf-med',type:'med',x:3.5,y:4.6,amount:1}],carpet:false
    },
    generator: {
      name:GameLanguage.text("زیرزمین"),english:'GENERATOR',cam:'05',wall:'#303936',floor:'#3d443b',light:'#d59354',
      props:[prop('generator',7.4,1.2,3,1.2,2.2),prop('crate',3.3,5,1.5,1.2,1.1),prop('crate',3.5,6.3,1.2,1,1.5),prop('barrel',9,6.5,.8,.8,1.3),prop('barrel',10,7.3,.8,.8,1.3),prop('pipes',.4,5,.3,5,2.4,{solid:false}),prop('rubble',6,8.2,1.8,.8,.2,{solid:false})],
      doors:[door('gen-inf',1.8,.7,'infirmary',{x:10.4,y:8},GameLanguage.text("درمانگاه"))],
      interact:[{id:'power-puzzle',type:'puzzle',puzzle:2,x:7.4,y:2.5,label:GameLanguage.text("تابلوی برق ژنراتور")}],
      zombies:[{x:7,y:5},{x:9.5,y:8.5}],pickups:[{id:'gen-ammo',type:'ammo',x:2,y:8.4,amount:7}],carpet:false
    }
  };

  QuarantineWing.install(ROOMS,prop,door);
  Object.assign(notes,QuarantineWing.notes);
  function freshState() {
    const rooms = {};
    for (const [id, room] of Object.entries(ROOMS)) rooms[id] = { zombies:room.zombies.map((z,i)=>({id:i,hp:100,attack:0,phase:i*2,hit:0,...z})), pickups:[] };
    return {version:1,room:'foyer',player:{x:6,y:7.4,hp:100,dx:0,dy:-1,invulnerable:0},ammo:7,reserve:21,medkits:2,solved:[false,false,false],notes:['caretaker'],rooms,visited:['foyer'],elapsed:0,kills:0,shots:0,reload:0};
  }
  state = freshState();
  function ensureStory(s) {
    if(!s.story||typeof s.story!=='object'||Array.isArray(s.story))s.story={};
    const t=s.story;for(const k of ['met','helped','supplies','evidence'])t[k]=t[k]===true;
    t.entries=Array.isArray(t.entries)?[...new Set(t.entries.filter(id=>Object.hasOwn(MansionStory.entries,id)))]:[];
    if(!t.entries.includes('arrival'))t.entries.unshift('arrival');
    ['books','clock','power'].forEach((id,i)=>{if(s.solved[i]&&!t.entries.includes(id))t.entries.push(id);});
    return t;
  }
  ensureStory(state);
  function recordStory(id) {const t=ensureStory(state);if(!t.entries.includes(id))t.entries.push(id);}
  function storyCharacters() {
    const t=ensureStory(state),atExit=t.helped&&state.solved[2];
    return [{id:'leila',type:'npc',kind:'survivor',room:'foyer',x:atExit?7.7:3.4,y:atExit?8.2:6.4,hp:100,helped:t.helped,label:GameLanguage.text("گفت‌وگو با دکتر لیلا مهر")}];
  }
  function validSave(s) {
    return s && s.version===1 && ROOMS[s.room] && s.player && Number.isFinite(s.player.x) && Number.isFinite(s.player.y) && s.player.hp>0 && s.player.hp<=100 && Array.isArray(s.solved) && s.solved.length===3 && ['ammo','reserve','medkits','elapsed','kills','shots'].every(k=>Number.isFinite(s[k])&&s[k]>=0) && Array.isArray(s.notes) && Array.isArray(s.visited) && s.rooms && Object.keys(ROOMS).every(k=>s.rooms[k] && Array.isArray(s.rooms[k].zombies) && Array.isArray(s.rooms[k].pickups) && s.rooms[k].zombies.every(z=>Number.isFinite(z.x)&&Number.isFinite(z.y)&&Number.isFinite(z.hp)));
  }
  function ensureWing(s) {
    if(!s.wing||typeof s.wing!=='object')s.wing={};
    for(const k of ['drain','card','signal'])s.wing[k]=s.wing[k]===true;
    return s.wing;
  }
  function readSave() { try {
    const s=JSON.parse(localStorage.getItem(SAVE_KEY));
    if(s&&s.version===1&&s.rooms){const fresh=freshState();for(const id of ['garden','archive','lab','tower'])if(!s.rooms[id])s.rooms[id]=fresh.rooms[id];ensureWing(s);}
    return validSave(s)?s:null;
  } catch { return null; } }
  function save() { try { localStorage.setItem(SAVE_KEY,JSON.stringify(state)); $('save-status').innerHTML='<i></i> '+GameLanguage.text("پیشرفت ذخیره شد"); } catch { $('save-status').textContent=GameLanguage.text("ذخیره در این مرورگر در دسترس نیست"); } }
  $('continue-button').hidden = !readSave();

  function line(g,a,b,color,width=1) {g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();}
  function render() {
    const room=ROOMS[state.room];ctx.save();if(shake>0)ctx.translate(Math.round((Math.random()-.5)*shake),Math.round((Math.random()-.5)*shake));
    ctx.drawImage(renderer.render(state,ROOMS,clock,transition,storyCharacters()),0,0,W,H);
    if(transition){ctx.restore();return;}
    // Lighting is calculated on the actual 3D surfaces by the GPU.
    if(mode!=='intro'){
      if(keys.has('ShiftLeft')||keys.has('ShiftRight')){const target=findTarget(true);if(target){const q=project(target.x,target.y,1);ctx.strokeStyle='#d4c193';ctx.lineWidth=1;ctx.strokeRect(q.x-10,q.y-10,20,20);ctx.fillStyle='#d4c193';ctx.fillRect(q.x-1,q.y-1,2,2);}}
    }
    for(const s of shots){ctx.globalAlpha=s.life/.12;line(ctx,s.a,s.b,'#ecdda0',1);ctx.globalAlpha=1;}
    for(const p of particles){ctx.globalAlpha=Math.min(1,p.life*2);ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,p.size,p.size);}ctx.globalAlpha=1;
    if(nearest&&mode==='playing'){const p=project(nearest.x,nearest.y,nearest.type==='door'?3.4:.7);ctx.strokeStyle='#d8d5a8';ctx.strokeRect(Math.round(p.x)-3,Math.round(p.y)-3,6,6);}
    // Small light halos and suspended world-space dust preserve the retro atmosphere.
    ctx.save();ctx.globalCompositeOperation='screen';
    const glow=(x,y,z,r,color)=>{const p=project(x,y,z);if(p.visible===false)return;const g=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,r);g.addColorStop(0,color);g.addColorStop(.25,'#b9772820');g.addColorStop(1,'#a56c2300');ctx.fillStyle=g;ctx.fillRect(p.x-r,p.y-r,r*2,r*2);};
    for(const x of [3.5,10.8])glow(x,.48,2.75,19+Math.sin(clock*9+x)*2,'#ffd69c65');
    for(const o of room.props)if(o.type==='table')glow(o.x-.5,o.y,o.h+.44,14,'#ffe6b06b');
    if(state.room==='foyer'||state.room==='library')for(let i=0;i<6;i++)glow(6+Math.cos(i*Math.PI/3)*.68,4.3+Math.sin(i*Math.PI/3)*.68,3.81,12,'#ffd69c45');
    ctx.restore();
    ctx.fillStyle='#d1d7bd';for(let i=0;i<42;i++){const p=project(.6+(i*3.71)%10.8+Math.sin(clock*.12+i)*.16,.7+(i*2.79)%8.6,.4+((i*.37+clock*.035)%2.9));if(p.visible===false)continue;ctx.globalAlpha=.08+(i%5)*.035;ctx.fillRect(p.x,p.y,1+(i%2)*.5,1);}ctx.globalAlpha=1;
    let vignette=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.3,W/2,H/2,Math.hypot(W,H)*.52);vignette.addColorStop(0,'#00000000');vignette.addColorStop(1,'#02080bc9');ctx.fillStyle=vignette;ctx.fillRect(0,0,W,H);
    if(state.player.hp<35 && mode!=='intro'){ctx.fillStyle=`rgba(106,22,15,${.09+Math.sin(clock*3)*.035})`;ctx.fillRect(0,0,W,H);}
    if(flash>0){ctx.fillStyle=`rgba(132,33,23,${flash*.45})`;ctx.fillRect(0,0,W,H);}
    ctx.restore();

  }
  function initAudio() {
    if(!audioContext){const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;audioContext=new Audio();masterGain=audioContext.createGain();masterGain.gain.value=muted?0:.32;masterGain.connect(audioContext.destination);}
    if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});
    if(!ambienceStarted){ambienceStarted=true;for(const frequency of [46,69.3]){const o=audioContext.createOscillator(),g=audioContext.createGain();o.type='sine';o.frequency.value=frequency;g.gain.value=.035;o.connect(g);g.connect(masterGain);o.start();}}
  }
  function tone(freq,duration=.15,type='sine',volume=.1,end=0) {
    if(!audioContext)return;const t=audioContext.currentTime,o=audioContext.createOscillator(),g=audioContext.createGain();o.type=type;o.frequency.setValueAtTime(freq,t);if(end)o.frequency.exponentialRampToValueAtTime(end,t+duration);g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.001,t+duration);o.connect(g);g.connect(masterGain);o.start();o.stop(t+duration);
  }
  function noise(duration=.15,volume=.2,filter=1600) {
    if(!audioContext)return;const buffer=audioContext.createBuffer(1,Math.floor(audioContext.sampleRate*duration),audioContext.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=(Math.random()*2-1)*(1-i/data.length);const source=audioContext.createBufferSource(),low=audioContext.createBiquadFilter(),gain=audioContext.createGain();source.buffer=buffer;low.type='lowpass';low.frequency.value=filter;gain.gain.value=volume;source.connect(low);low.connect(gain);gain.connect(masterGain);source.start();
  }
  function sound(type) {
    if(type==='shot'){noise(.22,.85,2300);tone(95,.18,'triangle',.5,28);}
    if(type==='door'){noise(1.15,.28,400);tone(100,.9,'sawtooth',.07,45);}
    if(type==='hit'){noise(.16,.25,500);tone(70,.2,'sine',.15,30);}
    if(type==='step')noise(.07,.07,450);
    if(type==='reload'){noise(.12,.25,2800);tone(310,.05,'square',.05);}
    if(type==='click')tone(370,.06,'triangle',.1);
    if(type==='success'){tone(330,.6,'sine',.15);setTimeout(()=>tone(440,.6,'sine',.13),120);setTimeout(()=>tone(660,1,'sine',.1),240);}
    if(type==='empty')tone(110,.06,'square',.1);
  }
  function toast(text,duration=3.5) { $('toast').textContent=text;$('toast').classList.add('visible');toastTimer=duration; }
  function updateHUD() {
    const wing=ensureWing(state);$('wing-progress').textContent=QuarantineWing.stages.map((name,i)=>(wing[['drain','card','signal'][i]]?'✓ ':'◇ ')+name).join(' · ');
    const p=state.player;$('health-value').textContent=Math.ceil(p.hp);$('health-fill').style.width=p.hp+'%';$('health-fill').style.background=p.hp<35?'#b65c4c':p.hp<65?'#c1ae6e':'#a6b68c';$('health-status').textContent=p.hp<35?GameLanguage.text("بحرانی"):p.hp<65?GameLanguage.text("زخمی"):GameLanguage.text("پایدار");
    $('ammo').textContent=state.reload>0?'··':String(state.ammo).padStart(2,'0');$('reserve').textContent=String(state.reserve).padStart(2,'0');$('medkits').textContent=fa(state.medkits);$('room-name').textContent=ROOMS[state.room].name;$('camera-label').textContent=`CAM ${ROOMS[state.room].cam} / ${ROOMS[state.room].english}`;
    const done=state.solved.filter(Boolean).length;$('seal-count').textContent=fa(done)+' / '+fa(3);
    state.solved.forEach((v,i)=>{$('seal-'+i).classList.toggle('done',v);const li=$('objective-'+i);li.classList.toggle('completed',v);li.classList.toggle('active',!v&&(i===0||state.solved[i-1]));li.querySelector('.check').textContent=v?'✓':!v&&(i===0||state.solved[i-1])?'↗':'◇';});
    $('key-slot').classList.toggle('has-item',state.solved[0]);$('key-slot').innerHTML=state.solved[0]?`<span>⚿</span><small>${GameLanguage.text("کلید برنجی")}</small>`:`<span>·</span><small>${GameLanguage.text("خالی")}</small>`;
    $('fuse-slot').classList.toggle('has-item',state.solved[1]);$('fuse-slot').innerHTML=state.solved[1]?`<span>▥</span><small>${state.solved[2]?GameLanguage.text("نصب‌شده"):GameLanguage.text("فیوز")}</small>`:`<span>·</span><small>${GameLanguage.text("خالی")}</small>`;
  }
  function solidAt(x,y,r=.23) {
    if(x<.45||x>11.55||y<.45||y>9.55)return true;
    return ROOMS[state.room].props.some(o=>o.solid!==false&&x>o.x-o.w/2-r&&x<o.x+o.w/2+r&&y>o.y-o.d/2-r&&y<o.y+o.d/2+r);
  }
  function move(a,dx,dy,r=.23) {const oldX=a.x,oldY=a.y;if(!solidAt(a.x+dx,a.y,r))a.x+=dx;if(!solidAt(a.x,a.y+dy,r))a.y+=dy;return Math.hypot(a.x-oldX,a.y-oldY);}
  function clearLine(a,b) {const d=dist(a,b);for(let t=.3;t<d-.3;t+=.2){if(solidAt(a.x+(b.x-a.x)*t/d,a.y+(b.y-a.y)*t/d,.04))return false;}return true;}
  function findTarget(aim=false) {
    const p=state.player;let best=null,score=Infinity;
    for(const z of state.rooms[state.room].zombies){if(z.hp<=0)continue;const d=dist(p,z);if(d>8||!clearLine(p,z))continue;const dot=((z.x-p.x)*p.dx+(z.y-p.y)*p.dy)/Math.max(.01,d);if(!aim&&dot<.35&&d>1.4)continue;const s=d+(1-dot)*(aim?.6:3);if(s<score){best=z;score=s;}}
    return best;
  }
  function shoot() {
    if(mode!=='playing'||transition||state.reload>0||state.player.cooldown>0)return;
    if(state.ammo<=0){state.player.cooldown=.4;sound('empty');toast(state.reserve?GameLanguage.text("خشاب خالی است — R را بزن."):GameLanguage.text("مهمات تمام شد؛ جعبه‌های مهمات را پیدا کن."));return;}
    const p=state.player,aim=keys.has('ShiftLeft')||keys.has('ShiftRight'),target=findTarget(aim);state.ammo--;state.shots++;p.cooldown=.34;p.muzzle=.09;shake=3;sound('shot');
    if(target){const d=dist(p,target);p.dx=(target.x-p.x)/d;p.dy=(target.y-p.y)/d;target.hp-=aim?50:36;target.hit=.2;
      const q=project(target.x,target.y,1);for(let i=0;i<9;i++)particles.push({x:q.x,y:q.y,vx:(Math.random()-.5)*70,vy:(Math.random()-.8)*65,life:.5+Math.random()*.3,color:i%3?'#864638':'#b57a5c',size:1+Math.random()*2});
      if(target.hp<=0){state.kills++;sound('hit');}shots.push({a:project(p.x,p.y,.8),b:project(target.x,target.y,1),life:.12});
    }else shots.push({a:project(p.x,p.y,.8),b:project(p.x+p.dx*7,p.y+p.dy*7,.8),life:.12});
    updateHUD();
  }
  function reload() {
    if(mode!=='playing'||transition||state.reload>0)return;
    if(state.ammo===7){toast(GameLanguage.text("خشاب پر است."));return;}if(state.reserve<=0){toast(GameLanguage.text("فشنگ ذخیره نداری."));return;}state.reload=1.25;sound('reload');toast(GameLanguage.text("تعویض خشاب…"),1.2);updateHUD();
  }
  function heal() {
    if((mode!=='playing'&&modalType!=='inventory')||transition)return;if(state.player.hp>=100){toast(GameLanguage.text("وضعیت حیاتی پایدار است."));return;}if(!state.medkits){toast(GameLanguage.text("دارویی باقی نمانده است."));return;}state.medkits--;state.player.hp=Math.min(100,state.player.hp+45);sound('success');toast(GameLanguage.text("درمان انجام شد؛ ۴۵ واحد سلامتی."));updateHUD();save();
  }
  function getNearest() {
    const room=ROOMS[state.room];const options=[...room.doors,...room.interact,...storyCharacters().filter(n=>n.room===state.room),...(state.room==='study'?[{id:'evidence',type:'evidence',x:2.8,y:2.1,label:GameLanguage.text("گزارش محرمانهٔ سپیده")}]:[]),...room.pickups.filter(p=>!state.rooms[state.room].pickups.includes(p.id))];let result=null,d=1.65;
    for(const o of options){const dd=dist(state.player,o);if(dd<d){d=dd;result=o;}}return result;
  }
  function interact() {
    if(mode!=='playing'||transition)return;const o=getNearest();if(!o){toast(GameLanguage.text("به یک در یا شیء نزدیک‌تر شو."));return;}
    sound('click');
    if(o.type==='npc'){talkToLeila();return;}
    if(o.type==='wing'){openWingPuzzle(o.stage);return;}
    if(o.type==='evidence'){
      ensureStory(state).evidence=true;recordStory('evidence');
      openModal(GameLanguage.text("گزارش محرمانهٔ سپیده"),`<p class="clue">${MansionStory.entries.evidence.text}</p><p>${GameLanguage.text("مدرک در پروندهٔ داستانی ذخیره شد. کلید J برای خواندن دوباره.")}</p>`,'note');save();return;
    }
    if(o.type==='door'){
      if(o.lock==='key'&&!state.solved[0]){toast(GameLanguage.text("قفل برنجی است. کلید در کتابخانه پنهان شده."));return;}
      if(o.lock==='power'&&!state.solved[2]){toast(GameLanguage.text("قفل برقی کار نمی‌کند. ژنراتور زیرزمین را روشن کن."));return;}
      const wing=ensureWing(state);
      if(o.lock==='drain'&&!wing.drain){toast(GameLanguage.text("بایگانی زیر آب است؛ شیرهای گلخانه را تنظیم کن."));return;}
      if(o.lock==='card'&&!wing.card){toast(GameLanguage.text("کارت آزمایشگاه در صندوق بایگانی است."));return;}
      if(o.lock==='clear'&&state.rooms.lab.zombies.some(z=>z.hp>0)){toast(GameLanguage.text("قفل ایمنی برج: ابتدا آزمایشگاه را از زامبی‌ها پاک‌سازی کن."));return;}
      if(o.id==='exit'&&!wing.signal){toast(GameLanguage.text("قرنطینه هنوز فعال است. از درِ شرقی ژنراتور به گلخانه برو و پیام نجات بفرست."),6);return;}
      transition={time:0,door:o,label:o.to?ROOMS[o.to].name:GameLanguage.text("هوای آزاد…"),switched:false};keys.clear();nearest=null;$('interaction').hidden=true;sound('door');return;
    }
    if(o.type==='note'){if(!state.notes.includes(o.note))state.notes.push(o.note);$('sidebar-note').textContent=notes[o.note].text;openModal(notes[o.note].title,`<p class="clue">${notes[o.note].text}</p><p>${GameLanguage.text("این نوشته به یادداشت‌های تو اضافه شد. با کلید J دوباره آن را بخوان.")}</p>`,'note');save();}
    if(o.type==='puzzle')openPuzzle(o.puzzle);
    if(o.type==='ammo'||o.type==='med'){state.rooms[state.room].pickups.push(o.id);if(o.type==='ammo'){state.reserve+=o.amount;toast(fa(o.amount)+GameLanguage.text(" فشنگ پیدا کردی."));}else{state.medkits+=o.amount;toast(GameLanguage.text("یک بسته دارو پیدا کردی — H برای درمان."));}sound('success');updateHUD();save();}
  }
  function openModal(title,html,type='info') {
    $('status-screen').hidden=true;
    $('modal-eyebrow').textContent=GameLanguage.text("بازی متوقف است");
    if(mode==='intro'||transition)return;mode='modal';modalType=type;keys.clear();state.player.moving=false;for(const z of state.rooms[state.room].zombies)z.moving=false;shots=[];particles=[];$('modal-title').textContent=title;$('modal-content').innerHTML=html;$('modal').hidden=false;$('interaction').hidden=true;$('close-modal').hidden=type==='death'||type==='ending';$('close-modal').focus();
  }
  function closeModal() {if(modalType==='death'||modalType==='ending')return;$('modal').hidden=true;$('status-screen').hidden=true;mode='playing';modalType=null;keys.clear();canvas.focus();}
  function showInventory() {
    if(mode==='intro'||transition||modalType==='death'||modalType==='ending')return;
    if(modalType==='inventory'){closeModal();return;}
    mode='modal';modalType='inventory';keys.clear();$('modal').hidden=true;$('interaction').hidden=true;
    updateHUD();$('status-screen').hidden=false;$('close-inventory').focus();
  }
  function solve(index) {
    recordStory(['books','clock','power'][index]);
    state.solved[index]=true;sound('success');updateHUD();save();
    const messages=[[GameLanguage.text("راز کتابخانه حل شد"),GameLanguage.text("پشت کتاب‌ها یک کلید برنجی پیدا کردی. حالا درِ اتاق مطالعه در شمال سرسرا باز می‌شود.")],[GameLanguage.text("زمان دوباره حرکت کرد"),GameLanguage.text("محفظهٔ ساعت باز شد. فیوز یدک را برداشتی. از درمانگاه به زیرزمین برو.")],[GameLanguage.text("برق برگشت"),GameLanguage.text("بال شرقی باز شد؛ از درِ شرقی ژنراتور وارد گلخانه شو. برای رفع قرنطینه باید از برج مخابرات پیام نجات بفرستی.")]];
    $('modal-title').textContent=messages[index][0];$('modal-content').innerHTML=`<p class="clue">${messages[index][1]}</p><button class="primary" id="puzzle-done">${GameLanguage.text("ادامهٔ جست‌وجو ←")}</button>`;$('puzzle-done').onclick=closeModal;$('sidebar-note').textContent=messages[index][1];
  }
  function openPuzzle(index) {
    if(state.solved[index]){toast(GameLanguage.text("این معما را قبلاً حل کرده‌ای."));return;}
    if(index===0){
      openModal(GameLanguage.text("سه کتاب، یک راز"),`<p>${GameLanguage.text("روی عطف سه کتاب، سه نشان حک شده. ترتیب درست، قفل مخفی را آزاد می‌کند.")}</p><p class="clue">${GameLanguage.text("«ماه بر عمارت تابید؛ کلاغ از خواب برخاست؛ و گل سرخ، آخرین چیزی بود که پژمرد.»")}</p><div class="puzzle-buttons"><button data-symbol="rose">${GameLanguage.text("❋ گل سرخ")}</button><button data-symbol="moon">${GameLanguage.text("☾ ماه")}</button><button data-symbol="raven">${GameLanguage.text("♜ کلاغ")}</button></div><div class="puzzle-sequence" id="sequence">— — —</div><button class="subtle-button" id="reset-sequence">${GameLanguage.text("از اول")}</button>`,'puzzle');
      let sequence=[];const names={moon:GameLanguage.text("ماه"),raven:GameLanguage.text("کلاغ"),rose:GameLanguage.text("گل سرخ")};document.querySelectorAll('[data-symbol]').forEach(button=>button.onclick=()=>{if(sequence.length>=3)return;sound('click');sequence.push(button.dataset.symbol);$('sequence').textContent=sequence.map(s=>names[s]).join(GameLanguage.isEnglish?' → ':' ← ');if(sequence.length===3){if(sequence.join(',')==='moon,raven,rose')solve(0);else{$('sequence').textContent=GameLanguage.text("ترتیب اشتباه بود؛ دوباره امتحان کن.");sequence=[];sound('empty');}}});$('reset-sequence').onclick=()=>{sequence=[];$('sequence').textContent='— — —';};
    }else if(index===1){
      openModal(GameLanguage.text("ساعتِ متوقف‌شده"),`<p>${GameLanguage.text("محفظهٔ ساعت با تنظیم زمان باز می‌شود.")}</p><p class="clue">${GameLanguage.text("«نه ضربهٔ ساعت را شنیدم. پانزده دقیقه بعد همه‌چیز خاموش شد.»")}</p><div class="clock-face"><span class="twelve">XII</span><span class="three">III</span><span class="six">VI</span><span class="nine">IX</span><i class="hand hour" id="hour-hand"></i><i class="hand" id="minute-hand"></i></div><div class="clock-controls"><label>${GameLanguage.text("ساعت")}<select id="hour" aria-label="${GameLanguage.text("ساعت")}">${Array.from({length:12},(_,i)=>`<option value="${i+1}">${String(i+1).padStart(2,'0')}</option>`).join('')}</select></label><span>:</span><label>${GameLanguage.text("دقیقه")}<select id="minute" aria-label="${GameLanguage.text("دقیقه")}">${Array.from({length:12},(_,i)=>`<option value="${i*5}">${String(i*5).padStart(2,'0')}</option>`).join('')}</select></label></div><button class="primary" id="clock-submit">${GameLanguage.text("تنظیم ساعت")}</button><p id="puzzle-feedback" role="status"></p>`,'puzzle');
      const hands=()=>{$('hour-hand').style.transform=`rotate(${Number($('hour').value)*30+Number($('minute').value)*.5}deg)`;$('minute-hand').style.transform=`rotate(${Number($('minute').value)*6}deg)`;};$('hour').onchange=hands;$('minute').onchange=hands;hands();$('clock-submit').onclick=()=>{if($('hour').value==='9'&&$('minute').value==='15')solve(1);else{$('puzzle-feedback').textContent=GameLanguage.text("صدای تیک کوتاهی آمد… هنوز زمان درست نیست.");sound('empty');}};
    }else{
      if(!state.solved[1]){toast(GameLanguage.text("فیوز سوخته است. فیوز یدک در ساعت اتاق مطالعه پنهان شده."));return;}
      openModal(GameLanguage.text("آخرین روشنایی"),`<p>${GameLanguage.text("فیوز یدک را جا زدی. برای راه‌اندازی، مجموع ولتاژ باید دقیقاً ۹۰ ولت باشد.")}</p><div class="voltage"><span id="voltage">0</span> <small>/ 90 V</small></div>${[40,70,50].map((v,i)=>`<label class="breaker"><span>CIRCUIT ${'ABC'[i]} · ${v} V</span><input type="checkbox" value="${v}" aria-label="${GameLanguage.format("مدار {0}، {1} ولت",'ABC'[i],fa(v))}"></label>`).join('')}<button class="primary" id="power-submit">${GameLanguage.text("راه‌اندازی ژنراتور")}</button><p id="puzzle-feedback" role="status"></p>`,'puzzle');
      const total=()=>[...document.querySelectorAll('.breaker input:checked')].reduce((n,input)=>n+Number(input.value),0);document.querySelectorAll('.breaker input').forEach(input=>input.onchange=()=>{$('voltage').textContent=total();sound('click');});$('power-submit').onclick=()=>{if(total()===90)solve(2);else{$('puzzle-feedback').textContent=total()>90?GameLanguage.text("اضافه‌بار! یکی از مدارها را خاموش کن."):GameLanguage.text("ولتاژ کافی نیست. مدارها را دوباره بررسی کن.");sound('empty');}};
    }
  }
  function openWingPuzzle(stage) {
    const wing=ensureWing(state),flag=['drain','card','signal'][stage];
    if(wing[flag]){toast(GameLanguage.text("این مرحله کامل شده است."));return;}
    const finish=()=>{
      if(wing[flag])return;
      wing[flag]=true;save();updateHUD();sound('success');
      const messages=[GameLanguage.text("آب تخلیه شد؛ درِ شرقی گلخانه به بایگانی باز است."),GameLanguage.text("کارت دسترسی را برداشتی؛ وارد آزمایشگاه شو."),GameLanguage.text("پاسخ امداد: موقعیت تأیید شد. قرنطینه آزاد است؛ به سرسرا و در خروج برگرد.")];
      openModal(GameLanguage.text("مرحله کامل شد"),`<p class="clue">${messages[stage]}</p><button class="primary" id="wing-done">${GameLanguage.text("ادامهٔ بازی")}</button>`,'puzzle');$('wing-done').onclick=closeModal;
    };
    if(stage===0){
      if(!state.solved[2]){toast(GameLanguage.text("ابتدا برق ژنراتور را وصل کن."));return;}
      openModal(GameLanguage.text("فشار شیرهای گلخانه"),`<p>${GameLanguage.text("فشار هدف: ۱۰. دفتر باغبان روی میز سرنخ را دارد.")}</p><div class="puzzle-buttons">${[2,3,5,7].map(n=>`<button id="valve-${n}" aria-pressed="false">${fa(n)} ${GameLanguage.text("— بسته")}</button>`).join('')}</div><p id="wing-feedback" role="status">${GameLanguage.text("دو شیر انتخاب کن.")}</p><button id="wing-submit" class="primary">${GameLanguage.text("تخلیهٔ آب")}</button>`,'puzzle');
      const selected=new Set();for(const n of [2,3,5,7])$('valve-'+n).onclick=()=>{selected.has(n)?selected.delete(n):selected.add(n);$('valve-'+n).textContent=fa(n)+(selected.has(n)?GameLanguage.text(" — باز"):GameLanguage.text(" — بسته"));$('valve-'+n).setAttribute('aria-pressed',String(selected.has(n)));};
      $('wing-submit').onclick=()=>{if(selected.size===2&&!selected.has(5)&&[...selected].reduce((a,b)=>a+b,0)===10)finish();else $('wing-feedback').textContent=GameLanguage.text("فشار یا تعداد شیرها اشتباه است. شیر زنگ‌زده باید بسته بماند.");};
    }else if(stage===1){
      if(!wing.drain){toast(GameLanguage.text("ابتدا آب گلخانه را تخلیه کن."));return;}
      openModal(GameLanguage.text("صندوق کارت دسترسی"),`<p class="clue">${GameLanguage.text("روی کارت: گلخانه ← درمانگاه ← برج ← کتابخانه. ثبت ورود کارکنان روی میز، رمز را توضیح می‌دهد.")}</p><label>${GameLanguage.text("رمز چهاررقمی")} <input id="archive-code" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="${GameLanguage.text("رمز چهاررقمی")}"></label><button id="wing-submit" class="primary">${GameLanguage.text("باز کردن صندوق")}</button><p id="wing-feedback" role="status"></p>`,'puzzle');
      $('wing-submit').onclick=()=>{const code=$('archive-code').value.replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));if(code==='7214')finish();else $('wing-feedback').textContent=GameLanguage.text("رمز صحیح نیست؛ ترتیب بخش‌ها و تعداد پنجره‌ها را دوباره بخوان.");};
    }else{
      if(!wing.card||state.rooms.lab.zombies.some(z=>z.hp>0)){toast(GameLanguage.text("کارت لازم است و آزمایشگاه باید پاک‌سازی شده باشد."));return;}
      openModal(GameLanguage.text("رادیوی اضطراری"),`<label>${GameLanguage.text("فرکانس")} <select id="radio-frequency" aria-label="${GameLanguage.text("فرکانس")}"><option value="98">98 MHz</option><option value="104">104 MHz</option><option value="112">112 MHz</option></select></label><p>${GameLanguage.text("کد اضطراری را طبق دستور رادیو وارد کن.")}</p><div class="puzzle-buttons"><button id="radio-short">${GameLanguage.text("کوتاه ·")}</button><button id="radio-long">${GameLanguage.text("بلند −")}</button><button id="radio-reset">${GameLanguage.text("پاک کردن")}</button></div><p id="radio-sequence" dir="ltr">—</p><button id="wing-submit" class="primary">${GameLanguage.text("ارسال پیام")}</button><p id="wing-feedback" role="status"></p>`,'puzzle');
      let code='';const add=s=>{if(code.length<9)code+=s;$('radio-sequence').textContent=code;};$('radio-short').onclick=()=>add('.');$('radio-long').onclick=()=>add('-');$('radio-reset').onclick=()=>{code='';$('radio-sequence').textContent='—';};
      $('wing-submit').onclick=()=>{if($('radio-frequency').value==='104'&&code==='...---...')finish();else $('wing-feedback').textContent=GameLanguage.text("پاسخی نیامد. فرکانس و ترتیب سه کوتاه، سه بلند، سه کوتاه را بررسی کن.");};
    }
  }
  function showMap() {
    if(mode==='intro'||transition||modalType==='death'||modalType==='ending')return;if(modalType==='map'){closeModal();return;}
    const cell=(id,label)=>`<div class="map-room ${state.room===id?'current':''}"><span>${ROOMS[id].name}</span><small>${state.room===id?GameLanguage.text("● موقعیت تو"):label}</small></div>`;
    const wing=ensureWing(state);
    openModal(GameLanguage.text("نقشهٔ عمارت"),`<p>${GameLanguage.text("سرسرا به کتابخانه، مطالعه و درمانگاه وصل است. مسیر بال شرقی: درمانگاه ← ژنراتور ← گلخانه ← بایگانی ← آزمایشگاه ← برج.")}</p><div class="map-grid">${cell('foyer',GameLanguage.text("خروج جنوبی"))}${cell('library',GameLanguage.text("کتاب‌ها"))}${cell('study',GameLanguage.text("ساعت"))}${cell('infirmary',GameLanguage.text("راه زیرزمین"))}${cell('generator',GameLanguage.text("تأمین برق"))}${cell('garden',wing.drain?GameLanguage.text("آب تخلیه شده"):GameLanguage.text("تنظیم شیرها"))}${cell('archive',wing.card?GameLanguage.text("کارت دریافت شد"):GameLanguage.text("صندوق رمزدار"))}${cell('lab',state.rooms.lab.zombies.some(z=>z.hp>0)?GameLanguage.text("نگهبان آلوده"):GameLanguage.text("پاک‌سازی شده"))}${cell('tower',wing.signal?GameLanguage.text("پیام ارسال شد"):GameLanguage.text("رادیوی نجات"))}</div><p>${GameLanguage.text("خروج:")} ${wing.signal?GameLanguage.text("قرنطینه آزاد است؛ به سرسرا برگرد."):GameLanguage.text("برق و تأیید رادیویی لازم است.")}</p>`,'map');
  }
  function showJournal() {
    if(mode==='intro'||transition||modalType==='death'||modalType==='ending')return;if(modalType==='journal'){closeModal();return;}
    const story=ensureStory(state);
    openModal(GameLanguage.text("پروندهٔ آرمان راد"),`<p class="clue">${GameLanguage.text("لیلا:")} ${story.helped?GameLanguage.text("درمان شده؛ آمادهٔ نجات"):story.met?GameLanguage.text("زخمی؛ به یک بسته دارو نیاز دارد"):GameLanguage.text("هنوز ملاقات نشده")} ${GameLanguage.text("· گزارش سپیده:")} ${story.evidence?GameLanguage.text("همراه تو"):GameLanguage.text("پیدا نشده")}</p>`+story.entries.map(id=>`<article class="journal-entry"><h3>${MansionStory.entries[id].title}</h3><p>${MansionStory.entries[id].text}</p></article>`).join('')+`<h3>${GameLanguage.text("یادداشت‌های عمارت")}</h3>`+state.notes.map(id=>Object.hasOwn(notes,id)?`<article class="journal-entry"><h3>${notes[id].title}</h3><p>${notes[id].text}</p></article>`:'').join('')+`<p>${GameLanguage.text("با لیلا در سرسرا حرف بزن. گزارش پروژه را در اتاق مطالعه پیدا کن.")}</p>`,'journal');
  }
  function dialogue(lines,done) {
    let page=0;
    const show=()=>{
      const [speaker,text]=lines[page];
      openModal(speaker,`<div class="dialogue-portrait ${speaker===GameLanguage.text("آرمان راد")?'arman':'leila'}" aria-hidden="true"><span></span></div><span class="dialogue-counter">${fa(page+1)} / ${fa(lines.length)}</span><p class="dialogue-line">${text}</p><button class="primary" id="dialogue-next">${page===lines.length-1?GameLanguage.text("ادامه"):GameLanguage.text("گفت‌وگوی بعدی ←")}</button>`,'dialogue');
      $('dialogue-next').onclick=()=>{sound('click');if(++page<lines.length)show();else done();};
      $('dialogue-next').focus();
    };show();
  }
  function leilaChoices() {
    const story=ensureStory(state);
    openModal(GameLanguage.text("دکتر لیلا مهر"),`<p>${story.helped?GameLanguage.text("زخم لیلا بسته شده. پس از وصل شدن برق، کنار خروج منتظر تو می‌ماند."):GameLanguage.text("لیلا وزنش را روی پای سالم انداخته. برای بستن زخم او یک بسته دارو لازم است.")}</p><div class="story-choices">${!story.helped?`<button class="primary" id="help-leila" ${state.medkits<1?'disabled':''}>${GameLanguage.format("درمان لیلا — یک بسته دارو ({0} همراه تو)",fa(state.medkits))}</button>${state.medkits<1?`<p>${GameLanguage.text("در درمانگاه یا اتاق مطالعه دارو پیدا می‌شود. بعداً برگرد.")}</p>`:''}`:''}${!story.supplies?`<button class="primary" id="leila-ammo">${GameLanguage.text("گرفتن فشنگ‌های لیلا — ۷ گلوله")}</button>`:''}<button class="subtle-button" id="leave-leila">${GameLanguage.text("ادامهٔ جست‌وجو")}</button></div>`,'dialogue');
    if(!story.helped)$('help-leila').onclick=()=>{
      if(state.medkits<1||story.helped)return;
      state.medkits--;story.helped=true;recordStory('helped');updateHUD();save();
      dialogue(MansionStory.dialogue.helped,leilaChoices);
    };
    if(!story.supplies)$('leila-ammo').onclick=()=>{if(story.supplies)return;story.supplies=true;state.reserve+=7;updateHUD();save();leilaChoices();};
    $('leave-leila').onclick=closeModal;
  }
  function talkToLeila() {
    const story=ensureStory(state),stage=!story.met?'meeting':state.solved[2]?'power':state.solved[1]?'clock':state.solved[0]?'books':'meeting';
    story.met=true;recordStory('meeting');save();dialogue(MansionStory.dialogue[stage],leilaChoices);
  }
  function pause() {
    if(mode==='intro'||transition||modalType==='death'||modalType==='ending')return;if(mode==='modal'){closeModal();return;}
    openModal(GameLanguage.text("یک نفس عمیق…"),`<p>${GameLanguage.text("بازی متوقف است. حرکت با WASD یا کلیدهای جهت؛ Shift برای نشانه‌گیری خودکار، Space برای شلیک، E برای تعامل، R برای تعویض خشاب و H برای درمان.")}</p><p>${GameLanguage.text("هنگام نشانه‌گیری، حرکت آهسته‌تر و شلیک قوی‌تر می‌شود. مهمات را از روی زمین جمع کن. پیشرفت هنگام عبور از درها و حل معما ذخیره می‌شود.")}</p><button class="primary" id="resume">${GameLanguage.text("ادامهٔ بازی")}</button>`,'pause');$('resume').onclick=closeModal;
  }
  function start(load=false) {
    $('status-screen').hidden=true;
    state=load?(readSave()||freshState()):freshState();state.reload=0;state.player.cooldown=0;state.player.invulnerable=1.5;transition=null;modalType=null;keys.clear();shots=[];particles=[];mode='playing';$('intro').hidden=true;$('modal').hidden=true;initAudio();updateHUD();canvas.focus();toast(load?GameLanguage.text("به عمارت برگشتی."):GameLanguage.text("برای شروع به درِ غربی برو؛ کتابخانه آنجاست."),5);if(!load)save();
    ensureStory(state);toast(load?GameLanguage.text("آرمان، مأموریت هنوز تمام نشده. J: پروندهٔ داستان"):GameLanguage.text("آرمان راد — صدای کمک از سرسرا بود. کنار زن روپوش‌سفید E را بزن."),7);save();
  }
  function die() {
    state.player.hp=0;updateHUD();sound('hit');openModal(GameLanguage.text("تو هم ساکن عمارت شدی."),`<p>${GameLanguage.text("تاریکی یک نام دیگر را به خاطر سپرد.")}</p><div class="end-stats"><span>${fa(state.kills)} ${GameLanguage.text("زامبی از پا درآمد")}</span><span>${fa(state.solved.filter(Boolean).length)} ${GameLanguage.text("معما حل شد")}</span></div><button class="primary" id="retry">${GameLanguage.text("بازگشت به آخرین ذخیره")}</button><button class="subtle-button" id="restart">${GameLanguage.text("شروع دوباره")}</button>`,'death');$('modal-title').classList.add('death-title');$('retry').onclick=()=>{$('modal-title').classList.remove('death-title');start(true);};$('restart').onclick=()=>{$('modal-title').classList.remove('death-title');start(false);};
  }
  function win() {
    transition=null;const min=Math.floor(state.elapsed/60),sec=Math.floor(state.elapsed%60);
    const story=ensureStory(state),rescued=story.helped;
    const ending=rescued&&story.evidence?GameLanguage.text("سپیدهٔ واقعی"):rescued?GameLanguage.text("دو نفر تا سپیده‌دم"):story.evidence?GameLanguage.text("شاهد خاموش"):GameLanguage.text("آخرین ساکن");
    const text=rescued?GameLanguage.text("آرمان دست لیلا را گرفت و هر دو از در قرنطینه گذشتند. با اولین روشنایی، چراغ‌های خودروی امداد از میان درخت‌ها پیدا شد. لیلا گفت: «این بار، واقعاً برگشتیم.»"):GameLanguage.text("آرمان از در قرنطینه بیرون آمد. پشت سرش صدای بی‌سیم هنوز کمک می‌خواست. لیلا در عمارت جا مانده بود؛ راه خروج پیدا شد، اما مأموریت نجات کامل نشد.");
    const report=story.evidence?GameLanguage.text("گزارش سپیده به گروه امداد رسید. نام بیماران و دستور قرنطینه دیگر قابل پنهان کردن نبود."):GameLanguage.text("گزارش پروژه در اتاق مطالعه باقی ماند. بیرون از عمارت، هنوز کسی نمی‌دانست آن شب چه اتفاقی افتاده بود.");
    openModal(GameLanguage.text("تو آخرین ساکن نماندی."),`<span class="ending-name">${GameLanguage.text("پایان:")} ${ending}</span><p class="clue">${text}</p><p>${report}</p><div class="end-stats"><span>${fa(min)}:${fa(String(sec).padStart(2,'0'))} ${GameLanguage.text("زمان")}</span><span>${rescued?GameLanguage.text("لیلا نجات یافت"):GameLanguage.text("لیلا جا ماند")}</span><span>${story.evidence?GameLanguage.text("مدرک حفظ شد"):GameLanguage.text("مدرک جا ماند")}</span></div><button class="primary" id="play-again">${GameLanguage.text("یک شب دیگر — شروع دوباره")}</button>`,'ending');sound('success');$('play-again').onclick=()=>start(false);
  }
  function tick(dt) {
    // Pause the entire simulation and animation clock until the reading screen closes.
    if(mode==='modal'||!$('modal').hidden||!$('status-screen').hidden){keys.clear();return;}
    clock+=dt;toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('visible');shake=Math.max(0,shake-dt*20);flash=Math.max(0,flash-dt*2);shots=shots.filter(s=>(s.life-=dt)>0);particles=particles.filter(p=>{p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=80*dt;return p.life>0;});
    if(transition){transition.time+=dt;const d=transition.door;
      if(transition.time>1.65&&!transition.switched){transition.switched=true;if(d.to){state.room=d.to;Object.assign(state.player,d.spawn,{invulnerable:1.5,moving:false});if(!state.visited.includes(d.to))state.visited.push(d.to);shots=[];particles=[];state.reload=0;save();updateHUD();}}
      if(transition.time>=2.5){if(!d.to)win();else{transition=null;canvas.focus();toast(ROOMS[state.room].name,1.8);}}return;
    }
    if(mode!=='playing')return;
    state.elapsed+=dt;const p=state.player;p.cooldown=Math.max(0,(p.cooldown||0)-dt);p.muzzle=Math.max(0,(p.muzzle||0)-dt);p.invulnerable=Math.max(0,p.invulnerable-dt);
    if(state.reload>0){state.reload-=dt;if(state.reload<=0){const amount=Math.min(7-state.ammo,state.reserve);state.ammo+=amount;state.reserve-=amount;sound('reload');updateHUD();}}
    const screenX=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0),screenY=(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-(keys.has('KeyW')||keys.has('ArrowUp')?1:0);
    const aiming=keys.has('ShiftLeft')||keys.has('ShiftRight');p.moving=false;
    if(screenX||screenY){let {dx,dy}=renderer.movement(screenX,screenY);const l=Math.hypot(dx,dy);dx/=l;dy/=l;const speed=aiming?1.15:2.65;const moved=move(p,dx*dt*speed,dy*dt*speed);p.moving=moved>.0001;if(!aiming){p.dx=dx;p.dy=dy;}p.step=(p.step||0)+moved;if(p.step>.8){p.step=0;sound('step');}}
    if(aiming){const target=findTarget(true);if(target){const d=dist(p,target);p.dx=(target.x-p.x)/d;p.dy=(target.y-p.y)/d;}}
    if(keys.has('Space'))shoot();
    for(const z of state.rooms[state.room].zombies){if(z.hp<=0)continue;z.hit=Math.max(0,z.hit-dt);z.attack=Math.max(0,z.attack-dt);const d=dist(z,p);z.moving=false;
      if(d<9&&d>.67){const dx=(p.x-z.x)/d,dy=(p.y-z.y)/d;const speed=(z.speed||(state.room==='generator'?.82:.7))*(z.hit>0?.35:1);const moved=move(z,dx*dt*speed,dy*dt*speed,.2);if(moved<dt*speed*.3){const turn=z.id%2?1:-1;move(z,-dy*dt*speed*turn,dx*dt*speed*turn,.2);}z.moving=true;}
      if(d<.8&&z.attack<=0&&p.invulnerable<=0){z.attack=1.15;p.invulnerable=.8;p.hp=Math.max(0,p.hp-(z.damage||18));flash=1;shake=5;sound('hit');move(p,(p.x-z.x)/Math.max(d,.01)*.28,(p.y-z.y)/Math.max(d,.01)*.28);updateHUD();if(p.hp<=0){die();break;}}
    }
    nearest=getNearest();$('interaction').hidden=!nearest;if(nearest)$('interaction').querySelector('span').textContent=nearest.label||(nearest.type==='ammo'?GameLanguage.text("برداشتن مهمات"):GameLanguage.text("برداشتن دارو"));
    hudTimer+=dt;if(hudTimer>.3){hudTimer=0;updateHUD();}
  }
  function frame(t) {const dt=Math.min(.04,(t-previousTime)/1000||.016);previousTime=t;tick(dt);render();requestAnimationFrame(frame);}
  const gameCodes=new Set(['Enter','KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','KeyE','KeyR','KeyH','KeyM','KeyI','KeyJ','Escape']);
  document.addEventListener('keydown',e=>{
    if(!gameCodes.has(e.code))return;
    if(mode==='modal'&&modalType!=='inventory'){
      if(e.code==='Escape'&&!e.repeat){e.preventDefault();closeModal();}
      else if(!e.target.matches('select,input,button'))e.preventDefault();
      return;
    }
    const form=e.target.matches('select,input,button');if(form&&mode==='modal'&&e.code!=='Escape'&&!(modalType==='inventory'&&['KeyI','KeyH'].includes(e.code)))return;
    if(mode==='intro'){if(e.code==='Enter')start(false);return;}e.preventDefault();if(e.repeat){if(mode==='playing')keys.add(e.code);return;}
    if(e.code==='Escape'){pause();return;}if(e.code==='KeyM'){showMap();return;}if(e.code==='KeyI'){showInventory();return;}if(e.code==='KeyJ'){showJournal();return;}
    if(modalType==='inventory'&&e.code==='KeyH'){heal();return;}
    if(mode!=='playing')return;keys.add(e.code);if(e.code==='Space')shoot();if(e.code==='KeyE')interact();if(e.code==='KeyR')reload();if(e.code==='KeyH')heal();
  });
  document.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>{keys.clear();if(mode==='playing'&&!transition)pause();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();if(mode==='playing'&&!transition)pause();}});
  canvas.addEventListener('pointerdown',e=>{canvas.focus();if(e.pointerType==='mouse'&&e.button===0){keys.add('ShiftLeft');shoot();keys.delete('ShiftLeft');}});
  $('start-button').onclick=()=>start(false);$('continue-button').onclick=()=>start(true);$('close-modal').onclick=closeModal;$('map-button').onclick=showMap;$('journal-button').onclick=showJournal;$('pause-button').onclick=pause;$('heal-button').onclick=heal;
  $('inventory-button').onclick=showInventory;$('close-inventory').onclick=closeModal;
  $('status-screen').addEventListener('keydown',e=>{if(e.key!=='Tab')return;const first=$('close-inventory'),last=$('heal-button');if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
  $('sound-button').onclick=()=>{muted=!muted;initAudio();if(masterGain)masterGain.gain.setValueAtTime(muted?0:.32,audioContext.currentTime);$('sound-button').textContent=GameLanguage.text("صدا: ")+(muted?GameLanguage.text("خاموش"):GameLanguage.text("روشن"));};
  document.querySelectorAll('[data-key]').forEach(b=>{b.addEventListener('pointerdown',e=>{e.preventDefault();if(mode!=='playing')return;b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);if(b.dataset.key==='Space')keys.add('ShiftLeft');});const release=()=>{keys.delete(b.dataset.key);if(b.dataset.key==='Space')keys.delete('ShiftLeft');};b.addEventListener('pointerup',release);b.addEventListener('pointercancel',release);b.addEventListener('lostpointercapture',release);});
  const actions={heal,reload,interact};document.querySelectorAll('[data-action]').forEach(b=>b.onclick=actions[b.dataset.action]);
  $('modal').addEventListener('keydown',e=>{if(e.key!=='Tab')return;const all=[...$('modal').querySelectorAll('button,select,input')].filter(el=>!el.hidden&&!el.disabled);if(!all.length)return;const first=all[0],last=all[all.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}});
  updateHUD();requestAnimationFrame(frame);
})();
