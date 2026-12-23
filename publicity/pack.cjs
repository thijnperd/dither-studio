// Lossless conversion of captured images. Save only the changed rectangle
// during opacity adjustment so the unaltered artwork is stored just once.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {loadImage,createCanvas} = require('@napi-rs/canvas');
const root=path.join(__dirname,'trailer/ui');
fs.mkdirSync(root,{recursive:true});

module.exports=async function pack(dir) {
  const base=await loadImage(path.join(dir,'unmask-proof.png'));
  function pixels(img) {
    const c=createCanvas(img.width,img.height);
    c.getContext('2d').drawImage(img,0,0);
    return new Uint32Array(c.getContext('2d').getImageData(0,0,img.width,img.height).data.buffer);
  }
  const original=pixels(base);
  const offsets={};
  for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.png')).sort()) {
    const name=path.basename(file,'.png');
    const args=['-y','-loglevel','error','-i',path.join(dir,file)];
    if(/^opacity\d+-proof/.test(name)){
      const data=pixels(await loadImage(path.join(dir,file)));
      let l=base.width,r=0,t=base.height,b=0;
      for(let i=0;i<data.length;i++) if(data[i]!==original[i]) {
        const x=i%base.width,y=Math.floor(i/base.width);
        l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);
      }
      if(l>r){offsets[name]=null;continue;}
      offsets[name]=[l,t];
      args.push('-vf','crop='+(r-l+1)+':'+(b-t+1)+':'+l+':'+t);
    }
    execFileSync('ffmpeg',args.concat(['-lossless','1','-compression_level','3',path.join(root,name+'.webp')]));
  }
  fs.writeFileSync(path.join(root,'plates.json'),JSON.stringify({files:fs.readdirSync(root).filter(f=>f.endsWith('.webp')).sort(),offsets},null,2)+'\n');
};
if(require.main===module) module.exports(process.argv[2]);
