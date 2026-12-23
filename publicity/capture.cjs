// Optional capture refresh, against a built desktop install (Linux headless).
// Real clicks, drags and renders. No changes to the renderer or to a user profile.
const { _electron } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const base = path.resolve(__dirname,'../desktop');
const home = fs.mkdtempSync(path.join(os.tmpdir(),'studio-capture-'));
const dir = path.join(home,'frames');
const file = name => path.join(dir,name+'.png');
fs.mkdirSync(dir,{recursive:true});

(async()=>{
  const app = await _electron.launch({
    executablePath:base+'/node_modules/electron/dist/electron', cwd:base,
    args:['--ozone-platform=headless','--disable-gpu','--no-sandbox','--force-device-scale-factor=2','.'],
    env:{...process.env,HOME:home,DITHER_SMOKE_SAVE:path.join(home,'Proof.png'),DITHER_NO_SPLASH:'1'}
  });
  try {
    const p = await app.firstWindow();
    p.setDefaultTimeout(15000);
    const wait = async (ms=90)=>{
      await p.evaluate(()=>window.__dither.whenRendered());
      await p.waitForTimeout(ms);
    };
    const shot = async (key,rect,scale='device')=>{
      const [x,y,width,height]=rect;
      await p.screenshot({path:file(key),clip:{x,y,width,height},scale});
    };
    const range = (selector,value)=>p.locator(selector).evaluate((n,v)=>{
      n.value=v;
      for(const e of ['input','change']) n.dispatchEvent(new Event(e,{bubbles:true}));
    },value);
    const press=[1265,262,335,322], fx=[1265,394,335,258], layers=[1265,168,335,675];
    const save = async (key,rect=press)=>{
      await wait();
      await shot(key,rect);
      // The preview in the film comes directly from the corresponding canvas.
      const proof = await p.evaluate(()=>document.querySelector('#canvas').toDataURL().split(',')[1]);
      fs.writeFileSync(file(key+'-proof'), Buffer.from(proof,'base64'));
      console.log(key,await p.evaluate(()=>['algorithm','palette','pixel-size','strength'].map(k=>document.getElementById(k).value).join(' ')));
    };
    const drag = async (selector,values,key,rect,thumb=12)=>{
      const el=p.locator(selector).first();
      const b=await el.boundingBox();
      const [min,max,initial]=await el.evaluate(n=>[+n.min,+n.max,+n.value]);
      const x=v=>b.x+thumb/2+(b.width-thumb)*(v-min)/(max-min);
      const move=v=>p.mouse.move(Math.round(x(v)),b.y+b.height/2);
      await move(initial);
      await p.mouse.down();
      for(let i=0;i<values.length;i++){
        await move(values[i]);
        await p.waitForTimeout(45);
        if (i===values.length-1) await p.mouse.up();
        await save(key+i,rect);
        console.log('slider',await el.inputValue());
      }
    };
    await p.waitForSelector('#tour-skip');
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1600,1053));
    await p.click('#tour-skip');
    await p.click('#g-source .group-head');
    await p.click('[data-target=press]');
    await p.click('button[data-value="full"]');
    await range('#contrast',1.19);
    await range('#brightness',1.12);
    await range('#pixel-size',3);
    await p.selectOption('#algorithm','bayer8');
    await p.selectOption('#palette','sweetie-16');
    await p.mouse.move(2,2);
    await wait(400);
    await save('start');
    await shot('workspace',[0,0,1600,1053],'css');

    // Preserve the exact split underlay and handle. Two extrema and the centre
    // are enough to replay a horizontal drag without repeating the still art.
    async function split(prefix){
      await p.click('#split');
      await p.mouse.move(655,579);
      await p.mouse.down();
      for(const [key,x] of [['left',221],['right',1070],['middle',655]]){
        await p.mouse.move(x,579,{steps:12});
        await wait(120);
        await shot(prefix+key,[0,0,1600,1053],'css');
      }
      await p.mouse.up();
      await p.click('#split');
    }
    await split('split-');
    await drag('#pixel-size',[4,5,6,7,8,9,10,9,8,7,6,5,4,3,2],'grain',press);
    for(let i=0;i<4;i++){
      await p.click('#algorithm-next');
      await save('screen'+i);
    }
    for(const [i,dir] of ['prev','prev','prev','next'].entries()){
      await p.click('#palette-'+dir);
      await save('inks'+i);
    }
    await p.click('#g-press .group-head');
    await p.click('[data-target=effects]');
    await save('empty',[1265,394,335,94]);
    await p.selectOption('#effect-add','aberration');
    await save('single',[1265,394,335,183]);
    await p.selectOption('#effect-add','scanlines');
    await save('stack',fx);
    await drag('#effect-list input',[44,38,32,26,20,14,8,3,9,15,21,27,33,39,45,51,57,63,69,75,81,87,93,99,84,66,48,30,16],'effect',fx);
    await p.locator('#effect-list button[title="Move earlier in the stack"]').last().click();
    await save('ordered',fx);
    await p.mouse.move(4,4);
    await wait(400);
    await shot('stacked',[0,0,1600,1053],'css');
    await split('stacked-');
    await p.selectOption('#export-scale','2');
    await p.click('#export');
    await p.waitForFunction(()=>document.body.innerText.includes('Exported PNG'));
    await shot('short-saved',[1024,0,576,100]);
    await p.selectOption('#export-scale','1');
    await p.click('#g-effects .group-head');
    await p.click('[data-target=preset]');
    await wait(400);
    await shot('presets',[1265,526,335,225]);
    await p.click('#gallery-open');
    const gallery=async i=>{
      await wait(370);
      await shot('gallery'+i,[275,117,1050,820],'css');
    };
    await gallery(0);
    for(const [i,j] of [1,8,3,4].entries()){
      await p.locator('.recipe-grid button').nth(j).click();
      await gallery(i+1);
    }
    await p.locator('.recipe-apply').last().click();
    await p.mouse.move(3,3);
    await wait(400);
    await shot('applied',[0,0,1600,1053],'css');

    await p.click('#g-preset .group-head');
    await p.click('[data-target=layers]');
    await wait(510);
    await save('detect',layers);
    await p.click('#layers-detect');
    await p.waitForSelector('#layers-opacity:visible');
    await wait(550);
    await save('mask',layers);
    await p.uncheck('#layers-show-mask');
    await save('unmask',layers);
    await drag('#layers-opacity',[90,80,70,60,50,40,30,20,10,0,15,30,45,60,75,90,100],'opacity',layers);
    await p.mouse.move(3,3);
    await wait(300);
    await shot('ready',[0,0,1600,1053],'css');
    for (const v of ['1','2','4','2']){
      await p.selectOption('#export-scale',v);
      await shot('scale'+v,[1024,0,576,100]);
    }
    await p.hover('#export');
    await p.mouse.down();
    await shot('down',[1024,0,576,100]);
    await p.mouse.up();
    await p.waitForFunction(()=>document.body.innerText.includes('Exported PNG'));
    await shot('saved',[1024,0,576,100]);
    await shot('receipt',[1264,1026,336,27]);
    console.log('Exported',home,fs.statSync(path.join(home,'Proof.png')).size);
  } finally { await app.close(); }
  await require('./pack.cjs')(dir);
})();
