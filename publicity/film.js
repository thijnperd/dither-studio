// Same seekable timeline in the browser editor and the offline Skia renderer.
// Time in seconds, pointer positions in unscaled Dither Studio CSS pixels.
function studioFilm(canvas, gsap, plates, cut) {
  const cuts={
    readme:{grain:2.6,screen:2.25,inks:2.5,effects:3.9,split:2.5,export:3.25,end:3},
    feature:{intro:4.5,grain:4,screen:4.5,inks:4.5,effects:8,recipes:8.5,layers:8.5,motion:5.333333,export:7.166667,end:5},
    vertical:{grain:3.5,screen:3,inks:3.5,effects:5,split:3,recipes:6,layers:5.5,motion:4.5,export:4.5,end:3.5}
  };
  const tall=cut==='vertical', short=cut==='readme';
  const W=canvas.width=tall?1080:1920, H=canvas.height=tall?1920:1080;
  const c=canvas.getContext('2d'), ink='#0e1016', paper='#efece4', blue='#99b5ee';
  const swatches=['#29366f','#3b5dc9','#73eff7','#ffcd75','#ef7d57','#b13e53','#5d275d','#1a1c2c'];
  const ease=gsap.parseEase('power2.inOut'), out=gsap.parseEase('power3.out');
  const clamp=x=>Math.max(0,Math.min(1,x));
  const step=(t,a,b)=>clamp((t-a)/(b-a));
  const blend=(a,b,f)=>a+(b-a)*f;
  function keys(t,list,curve=ease){
    for(let i=1;i<list.length;i++)if(t<list[i][0]){
      const [a,x]=list[i-1], [b,y]=list[i];
      return blend(x,y,curve(step(t,a,b)));
    }
    return list.at(-1)[1];
  }
  const local=fn=>{c.save();fn();c.restore()};
  function clip(x,y,w,h,fn){
    local(()=>{c.beginPath();c.rect(x,y,w,h);c.clip();fn()});
  }
  function rect(x,y,w,h,col){c.fillStyle=col;c.fillRect(x,y,w,h)}
  function type(str,x,y,size,col=paper,mono=false,align='left'){
    c.font=(mono?'':'bold ')+size+'px "'+(mono?'Liberation Mono':'Liberation Serif')+'"';
    c.fillStyle=col;c.textAlign=align;c.textBaseline='alphabetic';c.fillText(str,x,y);
  }
  function crop(name,sx,sy,sw,sh,x,y,w,h=sh*w/sw){
    c.drawImage(plates[name],sx,sy,sw,sh,x,y,w,h);
  }
  function pic(name,x,y,w){const a=plates[name];c.drawImage(a,x,y,w,w*a.height/a.width)}
  function pointer(x,y,delta,size=1){
    // Screen recordings omit the OS cursor. Restore its path over the real controls.
    local(()=>{
      c.translate(x,y);c.scale(size,size);
      if(delta>=0&&delta<.38){
        local(()=>{const r=out(delta/.38);c.globalAlpha=1-delta/.38;
          c.strokeStyle='#ffcd75';c.lineWidth=5;c.beginPath();c.arc(0,0,12+46*r,0,Math.PI*2);c.stroke()});
      }
      const k=1-.24*Math.max(0,1-Math.abs(delta-.045)/.1);
      c.scale(k,k);c.lineJoin='round';c.strokeStyle='#090b10';c.lineWidth=4;c.fillStyle='#fffaf0';
      c.beginPath();c.moveTo(0,0);for(const [a,b] of [[5,52],[17,39],[27,61],[38,56],[27,34],[46,33]])c.lineTo(a,b);
      c.closePath();c.fill();c.stroke();
    });
  }
  const timings=[];
  let duration=0;
  for(const [scene,len] of Object.entries(cuts[cut])){
    timings.push({scene,start:duration,len});duration+=len;
  }
  duration=Math.round(duration);
  const board=tall?{x:58,y:933,w:850}:{x:969,y:246,w:901};
  const preview=tall?[0,0,1080,728]:[0,0,924,1080];
  function proof(key,zoom=1,focus=.626){
    const [x,y,w,h]=preview, k=Math.max(w/1200,h/800)*zoom;
    const ox=Math.max(w-1200*k,Math.min(0,w/2-1200*k*focus));
    const oy=(h-800*k)*.46;
    clip(x,y,w,h,()=>{
      c.imageSmoothingEnabled=false;
      pic(key+'-proof',ox,oy,1200*k);
    });
  }
  function heading(title,t,first=false){
    const x=board.x,y=tall?830:151;
    const f=first?1:out(clamp(t/.36));
    clip(x-3,y-115,W,143,()=>type(title,x,y+120*(1-f),tall?85:91));
    if(!tall){
      rect(x,184,board.w,2,'#343b4c');
      rect(x,184,board.w*.16*f,3,blue);
    }
  }
  // Lift the exact control row from the capture, including its live value.
  function dock(key,top,height,active,amount,point,scroll=0){
    const {x,w}=board;
    // Keep the active row above social captions, even at peak magnification.
    const y=board.y+top-(tall?70:24);
    const k=w/335;
    const source=plates[key];
    const h=Math.min(source.height/2-scroll,height);
    const paint=(a,b)=>crop(key,0,(a+scroll)*2,670,(b-a)*2,x,y+k*a,w,k*(b-a));
    paint(0,h);
    if(active&&amount>0){
      const [a,b]=active;
      rect(x,y,w,h*k,'rgba(6,8,13,'+(.36*amount)+')');
      local(()=>{
        const cy=y+(a+b)*k/2;
        c.translate(x+w/2,cy);c.scale(1+.054*amount,1+.054*amount);c.translate(-x-w/2,-cy);
        paint(a,b);
        rect(x,y+a*k,4,(b-a)*k,blue);
      });
    }
    if(point){
      const [px,py,delta]=point;
      const lift=active?amount*.054:0;
      const cy=active?(active[0]+active[1])/2:0;
      pointer(x+k*(px+(px-167.5)*lift),y+k*(py+(py-cy)*lift),delta);
    }
  }
  const timeSince=(t,clicks,len)=>{let d=1;for(const at of clicks)if(t>=at)d=(t-at)*len;return d};
  function press(scene,u,len){
    let key,point,active,title;
    if(scene==='grain'){
      title='Set the grain';
      const n=Math.round(keys(u,[[0,-1],[.09,-1],[.44,6],[.56,6],[.91,14],[1,14]],gsap.parseEase('sine.inOut')));
      const v=[3,4,5,6,7,8,9,10,9,8,7,6,5,4,3,2][n+1];
      key=n===-1?'start':'grain'+n;
      active=[208,259];
      point=[18+(v-1)*299/15,246+22*(1-out(step(u,0,.09))),(u-.09)*len];
    }else{
      const algo=scene==='screen', clicks=[.16,.39,.62,.85], i=clicks.filter(at=>at<=u).length-1;
      title=algo?'Pick an algorithm':'Switch inks';
      key=i<0?(algo?'grain14':'screen3'):(algo?'screen':'inks')+i;
      active=algo?[33,96]:[96,i===0?188:210];
      const f=ease(step(u,0,.16));
      point=algo?[blend(38,310,f),blend(246,78,f),timeSince(u,clicks,len)]:
        [blend(310,278,f)+32*ease(step(u,.70,.85)),blend(78,137,f),timeSince(u,clicks,len)];
    }
    proof(key);
    if(scene==='grain'){
      const f=out(step(u,.73,.94));
      const h=tall?0:84;
      if(h)clip(0,0,507*(1-f),h,()=>{
        rect(0,0,507,h,ink);
        type('Dither ',28,58,52);
        type('Studio',188,58,52,blue);
        type('1.6.0',365,55,31,paper,true);
      });
    }
    heading(title,u*len,scene==='grain'&&(short||tall));
    dock(key,0,scene==='inks'&&key==='inks0'?283:307,active,
      (scene==='grain'?1:out(step(u,0,.15)))*(1-ease(step(u,.88,1))),point);
  }
  function effects(u,len){
    const ticks=[.13,.30,.885], values=[50,44,38,32,26,20,14,8,3,9,15,21,27,33,39,45,51,57,63,69,75,81,87,93,99,84,66,48,30,16];
    const index=Math.round(29*step(u,.39,.77));
    const key=u<ticks[0]?'empty':u<ticks[1]?'single':u>=ticks[2]?'ordered':index?'effect'+(index-1):'stack';
    proof(key);heading('Stack effects',u*len);
    const sliderX=31+2.29*values[index];
    const a=ease(step(u,.3,.39)), b=ease(step(u,.77,.885));
    const x=blend(blend(305,sliderX,a),266,b), y=blend(blend(76,149,a),191,b);
    const cursor=[x,y,timeSince(u,ticks,len)];
    const lift=out(step(u,.32,.40))*(1-ease(step(u,.76,.84)));
    const h=key==='empty'?94:key==='single'?177:242;
    dock(key,0,h,lift?[98,175]:null,lift,cursor);
    if(u>=.885){
      const k=board.w/335, f=ease(step(u,.885,.946));
      local(()=>{
        const {x,w}=board,y=board.y-(tall?70:24);
        rect(x,y+95*k,w,147*k,'#13161d');
        for(let j=0;j<2;j++){
          const row=100+j*72;
          crop('ordered',0,row*2,670,140,x,y+k*(row+(1-f)*(j?-72:72)),w,70*k);
        }
        pointer(x+266*k,y+191*k,(u-.885)*len);
      });
    }
  }
  function layers(u,len){
    const times=[.105,.274], q=ease(step(u,.335,.505));
    const vals=[100,90,80,70,60,50,40,30,20,10,0,15,30,45,60,75,90,100];
    const n=Math.round(keys(u,[[0,0],[.55,0],[.735,10],[.78,10],[.94,17],[1,17]],gsap.parseEase('sine.inOut')));
    const key=u<.105?'detect':u<.274?'mask':n?'opacity'+(n-1):'unmask';
    proof(key,1,.68);heading('Isolate a subject',u*len);
    const trim=tall?50:0, top=q*(352+trim);
    const pointerX=keys(u,[[0,233],[.105,160],[.19,160],[.274,128],[.34,128],[.55,297]]);
    const pos=[u>=.55?27+2.70*vals[n]:pointerX,keys(u,[[0,124],[.105,88],[.19,88],[.274,53],[.34,53],[.55,292-trim]]),timeSince(u,times,len)];
    dock(key,0,306-trim*q,q===1?[250-trim,306-trim]:null,out(step(u,.52,.6)),pos,top);
  }
  function split(u,len,opening){
    if(tall){
      // Vertical puts the toolbar underneath a 1:1 split detail. Keep
      // the moving grip and both subjects out of the caption area.
      const on=u>.135&&u<.9;
      const gx=keys(u,[[0,655],[.24,655],[.45,1010],[.5,1010],[.78,433],[1,433]]);
      const scale=1.17, dx=-301,dy=-305;
      clip(0,0,W,869,()=>{
        local(()=>{
          c.translate(dx,dy);c.scale(scale,scale);
          pic(on?'stacked-left':'stacked',0,0,1600);
          if(on){
            clip(0,0,gx,1053,()=>pic('stacked-right',0,0,1600));
            crop('stacked-middle',653,189,4,780,gx-2,189,4);
            c.beginPath();c.arc(gx,579,11.2,0,Math.PI*2);c.clip();
            crop('stacked-middle',643,567,24,24,gx-12,567,24);
          }
        });
      });
      type('Check the split',60,1024,88);
      crop(on?'stacked-middle':'stacked',729,62,209,38,60,1121,842);
      const f=ease(step(u,.135,.235))*(1-ease(step(u,.78,.90)));
      pointer(blend(483,gx*scale+dx,f),blend(1210,579*scale+dy,f),timeSince(u,[.135,.90],len));
      return;
    }
    const stem=opening?'split':'stacked',base=opening?'workspace':'stacked';
    const on=opening ? .135 : .085, off=.83;
    const full=1080/1053, close=opening?2.15:1.67;
    const k=keys(u,[[0,close],[.13,close],[.38,1.47],[.66,1.47],[.88,full],[1,full]]);
    const cx=keys(u,[[0,731],[.13,731],[.4,680],[.65,680],[.88,800]]);
    const cy=keys(u,[[0,260],[.13,260],[.38,517],[.65,517],[.88,526.5]]);
    const x=W/2-cx*k,y=Math.min(0,H/2-cy*k);
    const gx=keys(u,[[0,655],[.2,655],[.39,1020],[.46,1020],[.685,289],[.75,289],[.83,316]]);
    const px=keys(u,[[0,770],[on,835],[.205,655],[.39,1020],[.46,1020],[.685,289],[.71,289],[off,835],[1,951]]);
    const py=keys(u,[[0,126],[on,81],[.23,579],[.71,579],[off,81],[1,129]]);
    local(()=>{
      c.translate(x,y);c.scale(k,k);
      if(u<on||u>=off) pic(base,0,0,1600);
      else {
        // The source is the left portion of the rightmost handle position.
        pic(stem+'-left',0,0,1600);
        clip(0,0,gx,1053,()=>pic(stem+'-right',0,0,1600));
        crop(stem+'-middle',653,189,4,780,gx-2,189,4);
        clip(gx-12,567,24,24,()=>{
          c.beginPath();c.arc(gx,579,11.3,0,Math.PI*2);c.clip();
          crop(stem+'-middle',643,567,24,24,gx-12,567,24);
        });
      }
    });
    pointer(x+px*k,y+py*k,timeSince(u,[on,off],len),.88);
  }
  function recipes(u,len){
    if(u<.14){
      proof('ordered');heading('Compare recipes',u*len);
      dock('presets',0,174,[88,138],.65,[blend(268,202,out(u/.1)),113,(u-.105)*len]);
      return;
    }
    if(u>.922&&!tall){
      pic('applied',(1920-1080*1600/1053)/2,0,1080*1600/1053);return;
    }
    const clicks=[.285,.425,.57,.72,.895];
    const i=Math.min(4,clicks.filter(v=>v<=u).length), key='gallery'+i;
    const x=keys(u,[[.14,150],[.285,268],[.33,268],[.425,442],[.49,442],[.57,604],[.63,604],[.72,772],[.79,772],[.895,992]]);
    const y=keys(u,[[.14,664],[.285,563],[.33,563],[.425,688],[.49,688],[.57,556],[.79,556],[.895,413]]);
    const tick=timeSince(u,clicks,len);
    if(tall){
      // Portrait reads down: the selected B preview, then the real picker.
      crop(key,530,55,505,342,0,0,1080,718);
      heading('Compare recipes',u*len);
      crop(key,8,438,1034,321,42,914,874);
      crop(key,530,396,505,42,42,1240,874);
      const posX=blend(42+(x-8)*874/1034,842,ease(step(u,.79,.895)));
      const posY=blend(914+(y-438)*874/1034,1278,ease(step(u,.79,.895)));
      pointer(posX,posY,tick);
    }else{
      // Keep both comparisons at their native aspect and magnify together.
      const k=1.42+.034*out(step(u,.14,.23)),ox=(W-k*1050)/2,oy=-2;
      pic(key,ox,oy,k*1050);
      pointer(ox+k*x,oy+k*y,tick);
    }
  }
  function motion(u,len){
    const key='v'+Math.min(63,Math.floor(u*64));
    const w=tall?1080:924,h=tall?728:1080;
    const visible=648*w/h,srcW=Math.min(1160,visible);
    const srcH=srcW*h/w;
    crop(key,70+(1170-srcW)*.53,253+(648-srcH)/2,srcW,srcH,0,0,w,h);
    heading('Dither video',u*len);
    const {x,w:dw}=board,y=board.y-(tall?75:24);
    crop(key,1265,459,335,222,x,y,dw);
    const f=out(step(u,0,.15));
    clip(x,y+dw*.69,dw*f,145,()=>crop(key,1056,995,207,32,x,y+dw*.70,dw*.82));
  }
  function exportPNG(u,len){
    const saved=u>.62, down=u>=.567&&!saved;
    const key=saved?(short?'short-saved':'saved'):down?'down':u<.23?'scale1':short?'scale2':u<.328?'scale2':u<.425?'scale4':'scale2';
    const from=short?'stacked':'ready';
    const [px,py,pw,ph]=preview;
    // The saved state and the preview are from the same export.
    const z=1+.34*out(step(u,.62,.86)), sw=780*pw/ph/z;
    const w=Math.min(1170,sw),h=w*ph/pw;
    crop(from,70+(.64*(1170-w)),188+(.42*(780-h)),w,h,px,py,pw,ph);
    const x=board.x,bw=board.w;
    const k=bw/304;
    const y=tall?967:343;
    heading('Export PNG',u*len);
    crop(key,544,122,608,78,x,y,bw);
    if(!saved){
      const cx=keys(u,[[0,321],[.22,447],[.43,447],[.56,521]]);
      pointer(x+(cx-272)*k,y+23*k,timeSince(u,short?[.23,.567]:[.23,.328,.425,.567],len));
    }else{
      const r=out(step(u,.62,.708));
      clip(x,y+153,bw*r,100,()=>crop('receipt',292,0,380,54,x,y+154,bw*.78));
      clip(x,y+286,bw,116,()=>type('2400 × 1600 px',x,y+371+119*(1-out(step(u,.67,.77))),tall?71:83,blue,true));
      if(!tall)clip(x,y+426,bw*out(step(u,.68,.82)),85,()=>crop(key,26,0,834,65,x,y+426,bw));
    }
  }
  function closing(t,len){
    const cx=tall?495:960, top=tall?747:529;
    const f=out(step(t,0,.42));
    const mark=tall?211:188;
    pic('mark',cx-mark/2,top-400+38*(1-f),mark);
    const scale=tall?139:185;
    c.font='bold '+scale+'px "Liberation Serif"';
    const a=c.measureText('Dither ').width,b=c.measureText('Studio').width;
    const x=cx-(a+b)/2;
    clip(0,top-167,W,212,()=>{
      type('Dither ',x,top+200*(1-f),scale);
      type('Studio',x+a,top+200*(1-out(step(t,.10,.53))),scale,blue);
    });
    const ty=top+(tall?178:150);
    clip(0,ty-74,W,92,()=>type('Try the web demo',cx,ty+105*(1-out(step(t,.28,.67))),tall?59:64,paper,true,'center'));
    clip(0,ty+26,W,80,()=>type('thijnperd.github.io/dither-studio/',cx,ty+85+100*(1-out(step(t,.42,.85))),tall?37:42,blue,true,'center'));
    for(let i=0;i<8;i++){
      const d=out(step(t,.03*i,.38+.03*i));
      rect(i*W/8,0,W/8+1,56*d,swatches[i]);
      rect(i*W/8,H-56*d,W/8+1,56*d,swatches[i]);
    }
  }
  function paint(scene,u,len){
    rect(0,0,W,H,ink);
    switch(scene){
      case 'intro':case 'split':split(u,len,scene==='intro');break;
      case 'grain':case 'screen':case 'inks':press(scene,u,len);break;
      case 'effects':effects(u,len);break;
      case 'layers':layers(u,len);break;
      case 'recipes':recipes(u,len);break;
      case 'motion':motion(u,len);break;
      case 'export':exportPNG(u,len);break;
      case 'end':closing(u*len,len);break;
    }
  }
  function shutters(t){
    swatches.forEach((col,i)=>{
      const d=t-i*.017;
      const y=H*(1-ease(step(d,0,.26))-ease(step(d,.39,.65)));
      rect(i*W/8,y,W/8+1,H,col);
    });
  }
  function render(t){
    const {scene,start,len}=timings.filter(v=>v.start<=t).at(-1);
    paint(scene,(t-start)/len,len);
    const end=timings.at(-1).start;
    if(t>end-.385&&t<end+.39)shutters(t-end+.385);
    if(short&&t>duration-.82){
      if(t>=duration-.435)paint('grain',0,timings[0].len);
      shutters(t-duration+.82);
    }
  }
  return {render,duration,timings};
}
if(typeof module!=='undefined') module.exports=studioFilm;
