'use strict';
// World-space lighting and procedural materials; no downloaded assets.
const MansionShaders = {
  vertex: `
    attribute vec3 position, normal, color;
    attribute vec2 uv;
    attribute float material;
    uniform vec3 eye, forward, right, up, lightEye, lightForward, lightRight, lightUp;
    uniform float focal, aspect, shadowPass;
    varying vec3 vWorld, vNormal, vColor, vShadow;
    varying vec2 vUV;
    varying float vMaterial;
    void main(){
      vec3 d=position-eye, l=position-lightEye;
      float depth=dot(d,forward);
      vec3 lp=vec3(dot(l,lightRight)/9.0,dot(l,lightUp)/9.0,dot(l,lightForward)/20.0);
      vShadow=vec3(lp.xy*.5+.5,lp.z);
      vWorld=position;vNormal=normal;vColor=color;vUV=uv;vMaterial=material;
      gl_Position=shadowPass>.5?vec4(lp.xy,lp.z*2.0-1.0,1.0):vec4(dot(d,right)*focal/aspect,dot(d,up)*focal,1.002*depth-.2002,depth);
    }`,
  fragment: `
    precision highp float;
    varying vec3 vWorld,vNormal,vColor,vShadow;
    varying vec2 vUV;
    varying float vMaterial;
    uniform sampler2D shadowMap;
    uniform vec3 eye,lightEye,lightColor,torch,torchDirection;
    uniform float shadowPass,time,muzzle,power,shadowEnabled;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
    vec4 packDepth(float d){vec4 r=fract(d*vec4(1.,255.,65025.,16581375.));return r-r.yzww*vec4(1./255.,1./255.,1./255.,0.);}
    float unpackDepth(vec4 d){return dot(d,vec4(1.,1./255.,1./65025.,1./16581375.));}
    float shadow(vec3 n){
      if(shadowEnabled<.5||vShadow.x<0.||vShadow.x>1.||vShadow.y<0.||vShadow.y>1.)return 1.;
      float sum=0.;float bias=.0016+.002*(1.-max(0.,dot(n,normalize(lightEye-vWorld))));
      for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
        float dep=unpackDepth(texture2D(shadowMap,vShadow.xy+vec2(float(x),float(y))/1024.));
        sum+=vShadow.z-bias>dep?.22:1.;
      }return sum/9.;
    }
    void main(){
      if(shadowPass>.5){gl_FragColor=packDepth(gl_FragCoord.z);return;}
      vec3 n=normalize(vNormal),base=vColor;float mat=vMaterial;
      vec2 p=vUV;float grain=noise(p*85.);
      if(mat>.5&&mat<1.5){ // worn oak, with grain following each face
        float rings=sin(p.x*90.+noise(p*vec2(6.,30.))*7.);
        base*=.78+.16*rings+.15*grain;
      }else if(mat<2.5&&mat>1.5){ // veined stone
        float vein=pow(abs(sin((p.x+p.y)*9.+noise(p*5.)*7.)),18.);
        base*=.88+.18*noise(p*22.)-.28*vein;
      }else if(mat>2.5&&mat<3.5){base*=.82+.22*grain;} // brushed metal
      else if(mat>3.5&&mat<4.5){ // wallpaper and damp plaster
        float floral=sin(p.x*33.)*sin(p.y*18.);
        base*=.75+.17*step(.55,floral)+.22*noise(p*14.);
        base*=.76+.24*smoothstep(0.,1.2,vWorld.z);
      }else if(mat>4.5&&mat<5.5){ // carpet and fabric weave
        base*=.78+.14*step(.5,fract(p.x*130.))+.12*step(.5,fract(p.y*130.));
      }
      if(mat>5.5){gl_FragColor=vec4(base*1.35,1.);return;}
      vec3 l=lightEye-vWorld;float ld=length(l);l/=max(ld,.01);
      float flicker=.95+.035*sin(time*9.)+.015*sin(time*23.);
      float shade=shadow(n);
      vec3 lit=vec3(.24,.29,.33)+lightColor*max(dot(n,l),0.)*shade*flicker*2.7/(1.+ld*ld*.025);
      vec3 lampA=vec3(3.5,.5,2.75)-vWorld,lampB=vec3(10.8,.5,2.75)-vWorld;
      lit+=vec3(1.,.57,.23)*flicker*(max(dot(n,normalize(lampA)),0.)/(1.+dot(lampA,lampA)*1.4)+max(dot(n,normalize(lampB)),0.)/(1.+dot(lampB,lampB)*1.4))*.85;
      lit+=vec3(.09,.12,.08)*power;
      vec3 moon=vec3(.1,7.5,3.)-vWorld;
      lit+=vec3(.25,.44,.64)*max(0.,dot(n,normalize(moon)))*1.7/(1.+dot(moon,moon)*.18);
      // Window panes cast a cool broken pool across the floor.
      float paneY=vWorld.y+vWorld.x*.32;
      float pool=smoothstep(6.1,6.35,paneY)*(1.-smoothstep(8.45,8.7,paneY))*(1.-smoothstep(4.,5.8,vWorld.x));
      float bars=smoothstep(.035,.07,abs(fract((paneY-6.3)/.72)-.5));
      lit+=vec3(.16,.27,.38)*pool*bars*max(n.z,0.)*smoothstep(.05,.5,vWorld.x);
      vec3 t=vWorld-torch;float td=length(t);
      float cone=smoothstep(.86,.98,dot(normalize(t),normalize(torchDirection)));
      lit+=vec3(.95,.88,.68)*cone*max(0.,dot(n,-normalize(t)))*2.8/(1.+td*td*.2);
      lit+=vec3(1.,.64,.25)*muzzle*3.5/(1.+td*td*1.5);
      vec3 view=normalize(eye-vWorld);float spec=pow(max(0.,dot(n,normalize(l+view))),mat>2.5&&mat<3.5?48.:22.);
      vec3 result=base*lit+lightColor*spec*(mat>2.5&&mat<3.5?.45:mat>1.5&&mat<2.5?.16:.035)*shade;
      float fog=1.-exp(-length(eye-vWorld)*.008);
      result=mix(result,vec3(.035,.055,.06),fog);
      result=pow(max(result,0.),vec3(.88));
      float dither=(mod(gl_FragCoord.x,2.)+mod(gl_FragCoord.y,2.)*2.-1.5)/160.;
      gl_FragColor=vec4(floor(clamp(result+dither,0.,1.)*63.)/63.,1.);
    }`
};
