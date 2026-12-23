// Offline render of the same GSAP-timed Canvas composition as launch.html.
const fs = require('node:fs');
const path = require('node:path');
const {spawn,execFileSync} = require('node:child_process');
const {once}=require('node:events');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const {gsap}=require('gsap');
const film=require('./film');
const manifest=require('./trailer/ui/plates.json');
const out=path.join(__dirname,'out'),docs=path.resolve(__dirname,'../docs');
const dest={feature:'launch',readme:'short',vertical:'vertical'};
const cli=process.argv.slice(2);
const movie=cut=>path.join(out,'dither-studio-'+dest[cut]+'.mp4');
const ffmpeg=(...args)=>execFileSync('ffmpeg',['-loglevel','error','-y',...args],{stdio:'inherit'});
fs.mkdirSync(out,{recursive:true});fs.mkdirSync(docs,{recursive:true});
async function sources(){
  const images={};
  for(const file of manifest.files){
    const name=path.basename(file,'.webp');
    images[name]=await loadImage(path.join(__dirname,'trailer/ui',file));
  }
  for(const [name,offset] of Object.entries(manifest.offsets)){
    const img=createCanvas(1200,800),ctx=img.getContext('2d');
    ctx.drawImage(images['unmask-proof'],0,0);
    if(offset)ctx.drawImage(images[name],...offset);
    images[name]=img;
  }
  for(const n of ['mark',...Array.from({length:64},(_,i)=>'v'+i)]){
    images[n]=await loadImage(path.join(__dirname,'trailer',n+'.webp'));
  }
  return images;
}
function gif(){
  const filter='fps=8,scale=608:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle';
  ffmpeg('-i',movie('readme'),'-filter_complex',filter,'-loop','0',path.join(docs,'dither-studio-launch.gif'));
  for(const [file,width] of [[path.join(out,'poster.png'),1280],[path.join(docs,'launch-poster.png'),960]]){
    ffmpeg('-ss','1.92','-i',movie('readme'),'-frames:v','1','-vf','scale='+width+':-1:flags=lanczos',file);
  }
}
async function build(cut,images){
  const canvas=createCanvas(1,1);
  const {render,duration,timings}=film(canvas,gsap,images,cut);
  const {width,height}=canvas;
  const fps=24;
  console.log(cut,width,height,duration);
  if(cli.includes('--sheet')){
    const cols=cut==='vertical'?6:3, w=cut==='vertical'?234:480,h=w*height/width;
    const sheet=createCanvas(w*cols,Math.ceil(timings.length*3/cols)*h),ctx=sheet.getContext('2d');
    let i=0;
    for(const {start,len} of timings)for(const u of [.19,.53,.91]){
      render(start+len*u);ctx.drawImage(canvas,i%cols*w,Math.floor(i/cols)*h,w,h);i++;
    }
    fs.writeFileSync(path.resolve('review-'+cut+'.png'),sheet.toBuffer('image/png'));return;
  }
  const dest=movie(cut),work=dest+'.part.mp4';
  const encoder=spawn('ffmpeg',['-y','-hide_banner','-loglevel','error','-f','rawvideo','-pixel_format','rgba',
    '-s',width+'x'+height,'-r',String(fps),'-i','pipe:0','-an','-c:v','libx264','-preset','veryfast',
    '-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',work],{stdio:['pipe','inherit','inherit']});
  const done=once(encoder,'close');
  for(let i=0;i<duration*fps;i++){
    render(i/fps);
    await new Promise((resolve,reject)=>encoder.stdin.write(canvas.data(),e=>e?reject(e):resolve()));
    if(i%120===0)console.log(cut,i/fps+'s');
  }
  encoder.stdin.end();
  if((await done)[0]!==0)throw Error('Encoder failed');
  fs.renameSync(work,dest);
  if(cut==='readme')gif();
}
(async()=>{
  if(cli.includes('--gif'))return gif();
  const images=await sources();
  for(const cut of ['readme','feature','vertical'])if(!cli.some(k=>k in dest)||cli.includes(cut))await build(cut,images);
})().catch(e=>{console.error(e);process.exitCode=1});
