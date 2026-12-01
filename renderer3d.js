'use strict';
// Self-contained WebGL renderer. World axes: x/right, y/depth, z/up.
class Mansion3D {
  constructor() {
    this.canvas=document.createElement('canvas');this.canvas.width=480;this.canvas.height=300;
    const gl=this.gl=this.canvas.getContext('webgl',{antialias:false,alpha:false,preserveDrawingBuffer:true});
    if(!gl)throw new Error(GameLanguage.text("WebGL در این مرورگر فعال نیست. شتاب‌دهی گرافیکی را فعال کنید."));
    const shader=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;};
    this.program=gl.createProgram();
    gl.attachShader(this.program,shader(gl.VERTEX_SHADER,MansionShaders.vertex));
    gl.attachShader(this.program,shader(gl.FRAGMENT_SHADER,MansionShaders.fragment));
    gl.linkProgram(this.program);if(!gl.getProgramParameter(this.program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(this.program));
    gl.useProgram(this.program);this.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    this.attributes=[['position',3,0],['normal',3,12],['color',3,24],['uv',2,36],['material',1,44]].map(([name,size,offset])=>({location:gl.getAttribLocation(this.program,name),size,offset}));
    this.uniforms={};for(const name of ['eye','forward','right','up','lightEye','lightForward','lightRight','lightUp','focal','aspect','shadowPass','shadowMap','lightColor','torch','torchDirection','time','muzzle','power','shadowEnabled'])this.uniforms[name]=gl.getUniformLocation(this.program,name);
    this.cache=new Map();this.defaultMaterial=1;this.colorCache=new Map();this.data=[];
    this.shadowTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.shadowTexture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1024,1024,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.NEAREST);
    for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
    this.shadowFBO=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.shadowTexture,0);
    const depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,1024,1024);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    this.shadows=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.enable(gl.DEPTH_TEST);this.setCamera('foyer');
    this.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();this.lost=true;});
    this.canvas.addEventListener('webglcontextrestored',()=>{this.lost=true;});
    this.emptyTexture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,this.emptyTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  }
  setCamera(room,doorTime=null,player=null) {
    // Each shot is fixed to an interior corner; only cuts change the viewpoint.
    const height={foyer:3.45,library:3.55,study:3.4,infirmary:3.45,generator:3.35}[room]||3.45;
    const eyes=[[10.9,8.9,height],[1.1,8.9,height],[10.9,1.1,height],[1.1,1.1,height]];
    if(this.cameraRoom!==room){this.cameraRoom=room;this.cameraIndex=0;}
    if(doorTime===null&&player){
      const distance=i=>Math.hypot(eyes[i][0]-player.x,eyes[i][1]-player.y);
      const current=eyes[this.cameraIndex],vx=6-current[0],vy=5-current[1],px=player.x-current[0],py=player.y-current[1];
      const facing=(vx*px+vy*py)/(Math.hypot(vx,vy)*Math.max(.01,Math.hypot(px,py)));
      if(distance(this.cameraIndex)<4.2||facing<.78){
        let best=this.cameraIndex;for(let i=0;i<eyes.length;i++)if(distance(i)>distance(best))best=i;
        this.cameraIndex=best;
      }
    }
    this.eye=doorTime===null?eyes[this.cameraIndex]:[0,7-Math.max(0,doorTime-1)*2,2];
    const target=doorTime===null?[6,5,1.05]:[0,0,1.8];
    const norm=v=>{const l=Math.hypot(...v);return v.map(x=>x/l);};
    this.forward=norm(target.map((v,i)=>v-this.eye[i]));
    this.right=norm([this.forward[1],-this.forward[0],0]);
    const a=this.right,b=this.forward;this.up=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    this.f=(doorTime===null?1.12:1.6)*Math.min(1,(this.aspect||1.6)/1.6);
  }
  resize(aspect) {this.aspect=aspect;this.canvas.width=Math.round(540*aspect);this.canvas.height=540;this.gl.viewport(0,0,this.canvas.width,this.canvas.height);}
  clip(x,y,z) {const d=[x-this.eye[0],y-this.eye[1],z-this.eye[2]],dot=v=>d.reduce((s,n,i)=>s+n*v[i],0),depth=dot(this.forward);return [dot(this.right)*this.f/(this.aspect||1.6),dot(this.up)*this.f,1.002*depth-.2002,depth];}
  project(x,y,z=0) {const p=this.clip(x,y,z),halfWidth=Math.round(540*(this.aspect||1.6))/2,depth=Math.max(.1,p[3]);return {x:halfWidth+halfWidth*p[0]/depth,y:270-270*p[1]/depth,visible:p[3]>.1&&Math.abs(p[0])<p[3]&&Math.abs(p[1])<p[3]};}
  movement(x,y) {return {dx:this.right[0]*x-this.forward[0]*y,dy:this.right[1]*x-this.forward[1]*y};}
  rgb(color){if(typeof color!=='string')return color;if(!this.colorCache.has(color))this.colorCache.set(color,[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255));return this.colorCache.get(color);}
  face(points,color,material=this.defaultMaterial,uvScale=[1,1]){
    const a=points[0],b=points[1],c=points[2],u=b.map((n,i)=>n-a[i]),v=c.map((n,i)=>n-a[i]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],len=Math.hypot(...n)||1,normal=n.map(x=>x/len),rgb=this.rgb(color);
    const uv=[[0,0],[uvScale[0],0],[uvScale[0],uvScale[1]],[0,uvScale[1]]];
    for(const i of points.length===4?[0,1,2,0,2,3]:[0,1,2])this.data.push(...points[i],...normal,...rgb,...uv[i],material);
  }
  box(x,y,z,w,d,h,color,angle=0,material=this.defaultMaterial) {
    const cs=Math.cos(angle),sn=Math.sin(angle),vertices=[];
    for(const [a,b,k] of [[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]])vertices.push([x+a*w/2*cs-b*d/2*sn,y+a*w/2*sn+b*d/2*cs,z+k*h]);
    for(const f of [[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7],[4,5,6,7],[3,2,1,0]])this.face(f.map(i=>vertices[i]),color,material,[w,Math.max(d,h)]);
  }
  cylinder(a,b,r1,r2,color,segments=10,material=this.defaultMaterial){
    const delta=b.map((v,i)=>v-a[i]),len=Math.hypot(...delta),n=delta.map(v=>v/len),seed=Math.abs(n[2])>.9?[1,0,0]:[0,0,1];
    let u=[n[1]*seed[2]-n[2]*seed[1],n[2]*seed[0]-n[0]*seed[2],n[0]*seed[1]-n[1]*seed[0]],ul=Math.hypot(...u);u=u.map(v=>v/ul);
    const v=[n[1]*u[2]-n[2]*u[1],n[2]*u[0]-n[0]*u[2],n[0]*u[1]-n[1]*u[0]],ring=(p,r,t)=>p.map((q,i)=>q+r*(u[i]*Math.cos(t)+v[i]*Math.sin(t)));
    for(let i=0;i<segments;i++){const t=i*Math.PI*2/segments,T=(i+1)*Math.PI*2/segments,A=ring(a,r1,t),B=ring(a,r1,T),C=ring(b,r2,T),D=ring(b,r2,t);this.face([A,B,C,D],color,material,[r1*6/segments,len]);this.face([a,B,A],color,material);this.face([b,D,C],color,material);}
  }
  prop(o,time,powered) {
    const B=(x,y,z,w,d,h,c,a=0)=>this.box(x,y,z,w,d,h,c,a),{x,y,w,d,h,type}=o;
    if(type==='table'||type==='bed'||type==='chair'){
      const top=type==='bed'?.5:type==='chair'?.48:h-.16;
      for(const a of [-1,1])for(const b of [-1,1])B(x+a*w*.38,y+b*d*.38,0,.12,.12,top,'#504333');
      B(x,y,top,w,d,.16,type==='bed'?'#9aab9d':'#796247');
      if(type==='bed'){B(x,y-.7,.67,w*.8,.6,.17,'#c4c2a7');B(x,y+.3,.66,w,.8,.05,'#653f38');}
      if(type==='chair')B(x,y-d*.43,.5,w,.12,h-.5,'#64533c');
      if(type==='table'){B(x+.4,y, h,.45,.4,.02,'#d1c6a0');for(let i=0;i<5;i++)B(x+.4,y-.14+i*.06,h+.023,.3,.012,.002,'#6e6654');this.candle(x-.5,y,h);B(x,y-d*.5,top-.15,w,.08,.12,'#b0925a');}
    }else if(type==='shelf'){
      B(x,y,0,w,d,h,'#443728');
      for(let z=.2;z<h-.3;z+=.65){B(x,y+d*.35,z,w,.22,.09,'#94734b');for(let i=0;i<Math.floor(w/.19)-1;i++)B(x-w/2+.18+i*.19,y+d*.47,z+.1,.13,.19,.28+(i%3)*.07,['#8f5547','#64765b','#b49c63','#626f79'][i%4]);}
    }else if(type==='portrait'){
      B(x,y+.08,1.5,w,.14,1.7,'#ac8c50');B(x,y+.17,1.6,w-.18,.05,1.5,'#252c2a');B(x,y+.22,2.25,.43,.05,.5,'#797365');B(x,y+.22,1.7,.8,.05,.6,'#484d43');
    }else if(type==='column'){
      for(const [z,ww,hh] of [[0,.82,.13],[.13,.66,.16],[h-.32,.65,.13],[h-.19,.85,.19]])this.box(x,y,z,ww,ww,hh,'#aca58a',0,2);
      this.cylinder([x,y,.29],[x,y,h-.3],.25,.21,'#b0ad92',12,2);
      for(let i=0;i<12;i++){const a=i*Math.PI/6;this.cylinder([x+.245*Math.cos(a),y+.245*Math.sin(a),.35],[x+.205*Math.cos(a),y+.205*Math.sin(a),h-.35],.018,.018,'#797d69',5,2);}
    }else if(type==='barrel'){
      this.cylinder([x,y,0],[x,y,h],w*.5,w*.47,'#615c4d',14,3);for(const z of [.15,h-.2])this.cylinder([x,y,z],[x,y,z+.07],w*.52,w*.52,'#929888',14,3);
    }else if(type==='pipes'){
      for(const z of [1,1.6,2.2]){this.cylinder([x,y-d/2,z],[x,y+d/2,z],.07,.07,'#84958a',8,3);for(const yy of [y-d/2+.3,y+d/2-.3])this.cylinder([x,yy,z],[x,yy+.1,z],.11,.11,'#b5a78b',8,3);}
    }else if(type==='clock'){
      B(x,y,0,w,d,h,'#70563a');B(x,y+d/2+.01,2.15,.75,.06,.73,'#d4c49a');B(x,y+d/2+.06,2.47,.04,.04,.28,'#282921');B(x-.14,y+d/2+.06,2.47,.3,.04,.04,'#282921');B(x,y+d/2,.5,.35,.06,1.4,'#252f27');B(x+Math.sin(time)*.08,y+d/2+.04,.7,.14,.04,.14,'#d0ad60');
    }else if(type==='generator'){
      B(x,y,0,w,d,h,'#53685f');for(let i=0;i<3;i++){B(x-1+i,y+d/2,1,.55,.12,.8,'#23382e');B(x-1+i,y+d/2+.12,1.5,.3,.06,.13,powered?'#a9ee8d':'#e5a65d');}for(let i=0;i<5;i++)B(x,y+d/2,.2+i*.12,w*.85,.08,.04,'#293b34');
    }else if(type==='plant'||type==='vase'){
      const base=type==='vase'?.9:0;B(x,y,base,.38,.38,.45,'#949575');for(let i=0;i<5;i++)B(x+Math.sin(i*8)*.22,y+Math.cos(i*8)*.2,base+.4+i*.17,.3,.25,.26,'#647448',i);
    }else if(type==='books'){for(let i=0;i<3;i++)B(x,y,h-.25+i*.08,w,d,.07,['#98584b','#c3ae82','#5e7363'][i]);
    }else if(type==='rubble'){for(let i=0;i<5;i++)B(x+Math.sin(i*5)*w/2,y+Math.cos(i*4)*d/2,0,.27,.22,.08,'#766f60',i);
    }else {B(x,y,0,w,d,h,'#6c7156');if(type==='cabinet'||type==='crate')for(let z=.3;z<h;z+=.4){B(x,y+d/2,z,w*.95,.03,.035,'#303b2d');B(x,y+d/2+.03,z+.12,.17,.07,.05,'#bdac73');}}
  }
  candle(x,y,z){
    this.cylinder([x,y,z],[x,y,z+.05],.12,.12,'#b49a5a',10,3);
    this.cylinder([x,y,z+.05],[x,y,z+.32],.045,.035,'#e2cf9e',8,0);
    this.cylinder([x,y,z+.33],[x,y,z+.47],.042,.003,'#ffb85a',6,6);
  }
  architecture(room,id){
    const B=(...a)=>this.box(...a);
    const wood=id==='library'||id==='study'||id==='archive';
    for(let y=0;y<10;y++)for(let x=0;x<12;x++){
      if(wood){for(let i=0;i<3;i++)B(x+.5,y+(i+.5)/3,-.12,.985,.322,.12,['#6d5841','#7c6449','#67533d'][(x+y+i)%3],0,1);}
      else B(x+.5,y+.5,-.12,.985,.985,.12,(x+y)%2?'#929587':'#3b4b48',0,2);
    }
    B(6,5,-.25,12.15,10.15,.12,'#333b38',0,2);
    B(6,-.16,0,12.4,.32,4.25,room.wall,0,4);B(-.16,5,0,.32,10,4.25,room.wall,0,4);
    // Complete the room envelope: interior shots must never look into the void.
    B(12.16,5,0,.32,10.32,4.25,room.wall,0,4);B(6,10.16,0,12.4,.32,4.25,room.wall,0,4);
    B(6,5,4.25,12.4,10.4,.16,'#656859',0,4);
    for(const [z,h,w] of [[.05,.17,.15],[1.15,.12,.12],[3.92,.12,.2],[4.08,.12,.3]]){
      B(6,9.95,z,12,w,h,'#918973',0,1);B(11.95,5,z,w,10,h,'#918973',0,1);
    }
    for(const [z,h,w] of [[.05,.17,.15],[1.15,.12,.12],[1.3,.04,.08],[3.92,.12,.2],[4.08,.12,.3]]){B(6,.05,z,12,w,h,'#918973',0,1);B(.05,5,z,w,10,h,'#918973',0,1);}
    for(let x=.55;x<12;x+=1.1){B(x,.045,.23,.94,.06,.81,'#514c39');for(const xx of [-.43,.43])B(x+xx,.08,.26,.035,.04,.75,'#99815a');for(const z of [.26,.98])B(x,.08,z,.88,.04,.035,'#99815a');}
    for(let y=.55;y<10;y+=1.1){B(.045,y,.23,.06,.94,.81,'#514c39');for(const yy of [-.43,.43])B(.08,y+yy,.26,.04,.035,.75,'#99815a');for(const z of [.26,.98])B(.08,y,z,.04,.88,.035,'#99815a');}
    if(room.carpet){
      B(6,5.5,.008,3.5,6.8,.012,'#9c8657',0,5);B(6,5.5,.022,3.25,6.55,.012,'#552a2b',0,5);
      for(const x of [4.48,7.52])for(let y=2.4;y<8.8;y+=.28)B(x,y,.038,.12,.16,.004,'#bd9d63',Math.PI/4,5);
      for(let y=3;y<8.6;y+=1.1){B(6,y,.04,.52,.52,.004,'#ae8b54',Math.PI/4,5);B(6,y,.045,.31,.31,.004,'#453333',Math.PI/4,5);}
      for(let x=4.3;x<7.7;x+=.08)for(const y of [2.08,8.92])B(x,y,.02,.025,.13,.012,'#baa06e',0,5);
    }
    // Deep window recess, leaded panes, draped curtains, and moonlight on stone.
    B(.025,7.5,1.55,.1,2.3,2.1,'#192b38',0,0);
    for(const y of [6.42,7.14,7.86,8.58])B(.12,y,1.55,.13,.07,2.1,'#9eaa9a',0,3);
    for(const z of [1.55,2.25,2.95,3.6])B(.12,7.5,z,.13,2.3,.07,'#8a9688',0,3);
    B(.18,7.5,1.45,.45,2.65,.13,'#b4b19a',0,2);B(.1,7.5,3.7,.25,2.6,.16,'#a3a38b',0,2);
    for(const y of [6.1,8.9])for(let i=0;i<5;i++)this.cylinder([.22+i*.028,y+(i-2)*.1,1.2],[.22,y+(i-2)*.13,3.8],.1,.09,'#593c3a',6,5);
    // Recessed wall lamps, each with a brass mount and candle cluster.
    for(const x of [3.5,10.8]){
      B(x,.12,2.2,.2,.14,.65,'#8f7952',0,3);
      this.cylinder([x,.2,2.3],[x,.55,2.3],.035,.035,'#b49d64',8,3);
      for(const xx of [-.16,.16])this.candle(x+xx,.48,2.3);
    }
    if(id==='foyer'||id==='library'){
      this.cylinder([6,4.3,3.45],[6,4.3,4.22],.025,.025,'#8c8059',6,3);
      for(let i=0;i<6;i++){const a=i*Math.PI/3,x=6+Math.cos(a)*.68,y=4.3+Math.sin(a)*.68;this.cylinder([6,4.3,3.5],[x,y,3.37],.025,.025,'#baa167',6,3);this.candle(x,y,3.37);}
    }
    // Small environmental storytelling details remain outside collision paths.
    for(let i=0;i<12;i++){const x=.8+(i*3.73)%10.5,y=1+(i*2.83)%8;B(x,y,.016,.12+(i%3)*.13,.15,.009,i%3?'#39302c':'#a79b7f',i*.7,0);}
    if(id==='infirmary')for(const x of [3.5,7.2]){this.cylinder([x+.8,2.3,0],[x+.8,2.3,2.1],.025,.025,'#b7c0b4',8,3);B(x+.8,2.3,1.6,.22,.13,.35,'#a8bdac',0,0);}
    if(id==='generator'){B(6.4,3,.015,3,1,.02,'#343d37',0,3);for(let i=0;i<13;i++)B(5+i*.22,3,.04,.035,.95,.015,'#979b7b',0,3);}
    if(id==='garden'){
      for(let x=1;x<12;x+=2){B(x,.02,1.7,1.6,.09,2,'#527d75',0,3);B(x,.1,2.6,1.6,.05,.06,'#a5b6a0',0,3);B(x,.1,1.7,.06,.05,2,'#a5b6a0',0,3);}
      for(let y=2;y<9;y+=2)this.cylinder([1,y,.045],[10,y,.045],.035,.035,'#294738',8,0);
    }
    if(id==='lab'){
      for(const x of [4,8]){B(x,1.8,.8,1.45,.1,1.2,'#738d8c',0,3);B(x,1.91,1.3,.6,.02,.5,'#7ba79c',0,6);}
      B(6,.05,2.8,2.6,.05,.5,'#beaa65',0,3);for(let i=0;i<7;i++)B(5+i*.3,.09,2.85,.1,.02,.4,'#282d27',.1,0);
    }
    if(id==='tower'){
      this.cylinder([9,1,0],[9,1,4],.06,.04,'#b8c8bc',10,3);
      for(const z of [2.5,3.1,3.7])this.cylinder([8.4,1,z],[9.6,1,z],.025,.025,'#c2c7b2',8,3);
    }
  }
  door(d,solved,opening=0) {
    const angle=d.axis==='y'?Math.PI/2:0,cs=Math.cos(angle),sn=Math.sin(angle),locked=d.lock==='key'&&!solved[0]||d.lock==='power'&&!solved[2];
    for(const side of [-1,1])this.box(d.x+cs*side*.79,d.y+sn*side*.79,0,.14,.25,2.9,'#aaa184',angle);
    this.box(d.x,d.y,2.8,1.72,.25,.16,'#aaa184',angle);
    this.box(d.x,d.y,2.96,1.87,.31,.09,'#b7ac8e',angle,2);
    for(const side of [-1,1])this.box(d.x+cs*side*.89,d.y+sn*side*.89,.08,.045,.29,2.72,'#7d7257',angle,2);
    const hingeX=d.x-cs*.7,hingeY=d.y-sn*.7,a=angle+opening*1.45;
    const x=hingeX+Math.cos(a)*.7,y=hingeY+Math.sin(a)*.7;
    this.box(x,y,0,1.4,.16,2.8,'#65503a',a);
    for(const z of [.25,1.55])this.box(x-Math.sin(a)*.1,y+Math.cos(a)*.1,z,1.12,.04,.96,'#3d4030',a);
    const detail=(u,v,z,w,d,h,c,mat=1)=>this.box(x+Math.cos(a)*u-Math.sin(a)*v,y+Math.sin(a)*u+Math.cos(a)*v,z,w,d,h,c,a,mat);
    for(const z of [.25,1.55]){
      for(const u of [-.57,.57])detail(u,.135,z,.045,.035,.98,'#a28a5c');
      for(const h of [z,z+.94])detail(0,.135,h,1.18,.035,.045,'#a28a5c');
      detail(0,.13,z+.11,.9,.04,.72,'#59503a');
    }
    detail(.5,.17,1.16,.16,.04,.27,'#bca16a',3);
    detail(.43,.22,1.3,.25,.055,.055,'#d6ba77',3);
    for(const z of [.45,2.35])detail(-.67,.12,z,.07,.08,.17,'#a59267',3);
    this.box(x+Math.cos(a)*.5-Math.sin(a)*.15,y+Math.sin(a)*.5+Math.cos(a)*.15,1.25,.1,.1,.1,'#e0ba6c');
    this.box(d.x,d.y,3.08,.14,.14,.08,locked?'#d69759':'#b0d6a1',0,6);
  }
  actor(a,player,time,target) {
    const survivor=a.kind==='survivor';
    if(a.hp<=0){this.box(a.x,a.y,.035,.53,.75,.22,'#4f5341',.2,5);this.cylinder([a.x-.15,a.y+.3,.15],[a.x-.25,a.y+.85,.09],.12,.08,'#353a35',8,5);this.cylinder([a.x+.15,a.y+.3,.15],[a.x+.28,a.y+.9,.09],.12,.08,'#353a35',8,5);this.cylinder([a.x,a.y-.35,.16],[a.x,a.y-.65,.16],.16,.14,'#8b9372',10,0);this.box(a.x,a.y-.4,.015,.85,.85,.008,'#492723',.2,0);return;}
    const angle=Math.atan2(player?a.dy:target.y-a.y,player?a.dx:target.x-a.x)-Math.PI/2;
    const phase=time*(player?10:4.7)+(a.phase||0),step=a.moving?Math.sin(phase)*.24:0,bob=a.moving?Math.abs(Math.cos(phase))*.025:Math.sin(time*2)*.008;
    const scale=a.boss?1.28:1;
    const P=(x,y,z)=>[a.x+(x*Math.cos(angle)-y*Math.sin(angle))*scale,a.y+(x*Math.sin(angle)+y*Math.cos(angle))*scale,z*scale+bob];
    const part=(x,y,z,w,d,h,c,mat=5)=>{const q=P(x,y,z);this.box(...q,w*scale,d*scale,h*scale,c,angle,mat);};
    const limb=(a,b,r,R,c,mat=5)=>this.cylinder(P(...a),P(...b),r*scale,R*scale,c,10,mat);
    const skin=survivor?'#c6a186':a.hit>0?'#b55742':player?'#c5a586':'#98a386',shirt=survivor?'#c6cdbb':player?'#607e8a':['#777360','#717a70','#847467'][Math.abs(a.id||0)%3];
    for(const side of [-1,1]){
      const foot=step*side,knee=Math.max(0,-step*side)*.3;
      limb([side*.14,0,.83],[side*.15,foot*.5,.46+knee],.135,.105,'#38464a');
      limb([side*.15,foot*.5,.46+knee],[side*.15,foot,.15],.1,.08,'#364347');
      part(side*.15,foot+.06,.03,.2,.36,.17,'#282e2b',3);part(side*.15,foot+.08,.03,.21,.38,.035,'#171e1b',0);
    }
    limb([0,0,.78],[0,0,1.23],.23,.29,shirt);
    part(0,0,.79,.49,.36,.07,'#252e2a',3);part(0,.19,.8,.09,.03,.06,'#b1a582',3);
    if(player){part(0,-.02,.98,.46,.37,.29,'#3f514b');for(const x of [-.17,.17]){part(x,.205,1.02,.13,.07,.17,'#718072');part(x,.22,1.17,.12,.025,.025,'#a4ad94',3);}part(.27,0,.64,.12,.24,.23,'#354038');part(-.28,-.02,1.23,.07,.22,.1,'#c0b18b');}
    else if(survivor){
      part(0,0,.62,.5,.37,.33,shirt);part(0,.205,.74,.035,.025,.5,'#697970');part(-.15,.22,1.12,.09,.025,.1,'#b8433c',0);
      part(.15,.22,.96,.13,.035,.14,'#e0e1d0');part(.15,.245,1.07,.11,.015,.02,'#677f79',0);
      part(-.15,.04,.3,.22,.25,.17,a.helped?'#ded9be':'#8d5145');
      part(0,-.13,1.43,.26,.12,.3,'#46362e',0);
    }else{part(-.08,.215,1.04,.14,.025,.22,'#62382d');part(.13,.205,.95,.13,.025,.12,'#4e342e');}
    limb([0,0,1.23],[0,player?0:.09,1.43],.09,.095,skin,0);
    limb([0,player?0:.09,1.4],[0,player?0:.11,1.7],.16,.175,skin,0);
    part(0,player?-.03:.06,1.67,.32,.28,.09,player?'#3b342b':'#4c5345',0);
    part(0,player?.166:.27,1.49,.22,.025,.055,'#6d6252',0);
    part(0,player?.18:.28,1.54,.055,.065,.08,skin,0);
    for(const x of [-.08,.08])part(x,player?.158:.26,1.61,.045,.025,.025,player||survivor?'#26302c':'#d8c491',player||survivor?0:6);
    for(const side of [-1,1]){
      const reach=survivor?.09:player?.37:.5+Math.sin(phase+side)*.035;
      limb([side*.27,0,1.22],[side*.3,.19,1.02],.105,.08,shirt);
      limb([side*.3,.19,1.02],[player?.2:side*.28,reach,survivor?.82:1.15],.075,.055,skin,0);
      part(player?.2:side*.28,reach,survivor?.78:1.11,.12,.15,.12,skin,0);
    }
    if(player){
      const recoil=a.muzzle>0?-.06:0;part(.2,.52+recoil,1.2,.1,.39,.1,'#a9b4af',3);part(.2,.48+recoil,1.06,.1,.12,.17,'#293432',3);part(.2,.69+recoil,1.22,.08,.04,.065,'#111b19',3);
      part(.2,.5,1.29,.025,.025,.025,'#e3ded0',3);
      if(a.muzzle>0){limb([.2,.75,1.24],[.2,1.05,1.24],.12,.005,'#ffe6b3',6);limb([.05,.81,1.24],[.35,.81,1.24],.04,.01,'#ffc36b',6);}
    }
  }
  render(state,rooms,time,transition,characters=[]) {
    if(this.lost)return this.canvas;
    this.setCamera(state.room,transition?transition.time:null,state.player);this.data=[];
    const gl=this.gl,room=rooms[state.room];
    let staticMesh=null;
    if(transition){this.door({x:0,y:0,axis:'x'},state.solved,Math.max(0,Math.min(1,(transition.time-.5)/1.2)));}
    else {
      if(!this.cache.has(state.room)){
        this.architecture(room,state.room);
        for(const o of room.props)if(o.type!=='clock'&&o.type!=='generator')this.prop(o,0,false);
        const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(this.data),gl.STATIC_DRAW);
        this.cache.set(state.room,{buffer,count:this.data.length/12});this.data=[];
      }
      staticMesh=this.cache.get(state.room);
      for(const o of room.props)if(o.type==='clock'||o.type==='generator')this.prop(o,time,state.solved[2]);
      for(const d of room.doors)this.door(d,state.solved);
      for(const p of room.pickups)if(!state.rooms[state.room].pickups.includes(p.id)){this.box(p.x,p.y,.04,.35,.3,.2,p.type==='ammo'?'#b5a56a':'#d0d7ba',0,3);this.box(p.x,p.y,.32+Math.sin(time*3)*.06,.045,.045,.1,'#f8db8b',0,6);if(p.type==='med'){this.box(p.x,p.y,.25,.2,.05,.01,'#a6473c',0,0);this.box(p.x,p.y,.251,.05,.2,.01,'#a6473c',0,0);}}
      for(const z of state.rooms[state.room].zombies)this.actor(z,false,time,state.player);
      for(const npc of characters)if(npc.room===state.room)this.actor(npc,false,time,state.player);
      if(state.room==='study'){
        this.box(2.8,2.1,.02,.5,.36,.09,'#493e30',.12,1);
        this.box(2.8,2.1,.115,.43,.3,.012,'#d3c6a2',.12,0);
        this.box(2.8,2.1,.13,.25,.04,.003,'#873f34',.12,0);
      }
      this.actor(state.player,true,time);
    }
    gl.useProgram(this.program);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(this.data),gl.DYNAMIC_DRAW);
    const U=this.uniforms,vec=(name,value)=>gl.uniform3fv(U[name],value),scalar=(name,value)=>gl.uniform1f(U[name],value);
    vec('eye',this.eye);vec('forward',this.forward);vec('right',this.right);vec('up',this.up);scalar('aspect',this.aspect||1.6);scalar('focal',this.f);
    const lightEye=transition?[1,4,5]:[5,3.5,3.95],target=transition?[0,0,1]:[6,5,0];
    const normalize=v=>{const len=Math.hypot(...v);return v.map(n=>n/len);},lf=normalize(target.map((n,i)=>n-lightEye[i])),lr=normalize([lf[1],-lf[0],0]),lu=[lr[1]*lf[2]-lr[2]*lf[1],lr[2]*lf[0]-lr[0]*lf[2],lr[0]*lf[1]-lr[1]*lf[0]];
    vec('lightEye',lightEye);vec('lightForward',lf);vec('lightRight',lr);vec('lightUp',lu);vec('lightColor',this.rgb(room.light));
    vec('torch',[state.player.x,state.player.y,1.2]);vec('torchDirection',[state.player.dx,state.player.dy,-.23]);scalar('time',time);scalar('muzzle',state.player.muzzle>0?1:0);scalar('power',state.solved[2]?1:0);scalar('shadowEnabled',this.shadows?1:0);gl.uniform1i(U.shadowMap,0);
    const draw=(buffer,count)=>{gl.bindBuffer(gl.ARRAY_BUFFER,buffer);for(const a of this.attributes){if(a.location<0)continue;gl.enableVertexAttribArray(a.location);gl.vertexAttribPointer(a.location,a.size,gl.FLOAT,false,48,a.offset);}gl.drawArrays(gl.TRIANGLES,0,count);};
    const drawScene=()=>{if(staticMesh)draw(staticMesh.buffer,staticMesh.count);draw(this.buffer,this.data.length/12);};
    gl.activeTexture(gl.TEXTURE0);
    if(this.shadows){
      gl.bindTexture(gl.TEXTURE_2D,this.emptyTexture);gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadowFBO);gl.viewport(0,0,1024,1024);scalar('shadowPass',1);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);drawScene();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,this.canvas.width,this.canvas.height);gl.bindTexture(gl.TEXTURE_2D,this.shadowTexture);scalar('shadowPass',0);gl.clearColor(.016,.025,.03,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);drawScene();
    return this.canvas;
  }
}
