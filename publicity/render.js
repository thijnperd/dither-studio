// Offline after installing the two production tools. See TRAILER.md.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {execFileSync} = require('node:child_process');

const out = path.join(__dirname, 'out');
const docs = path.join(__dirname, '..', 'docs');
const master = path.join(out, 'dither-studio-launch.mp4');
const run = (cmd, args) => execFileSync(cmd, args, {stdio: 'inherit'});
const ffmpeg = (...args) => run('ffmpeg', ['-loglevel','error','-y',...args]);
const preview = process.argv.includes('--prepare');
fs.mkdirSync(out, {recursive:true});
fs.mkdirSync(docs, {recursive:true});

if (!process.argv.includes('--gif')) {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'dither-trailer-'));
  try {
    fs.copyFileSync(path.join(__dirname,'launch.html'),path.join(project,'index.html'));
    fs.cpSync(path.join(__dirname,'trailer'),path.join(project,'trailer'),{recursive:true});
    fs.copyFileSync(require.resolve('gsap/dist/gsap.min.js'),path.join(project,'gsap.min.js'));
    const cli = path.join(path.dirname(require.resolve('hyperframes/package.json')), 'bin/hyperframes.mjs');
    run(process.execPath, [cli,'lint',project]);
    if (preview) console.log('Preview project',project);
    else run(process.execPath,[cli,'render',project,'-o',master,'-w','1','-f','24','--quality','high','--crf','16']);
  } finally {
    if (!preview) fs.rmSync(project,{recursive:true,force:true});
  }
}
if (!preview) {
  // Cut past the fastest camera moves. Their changing pixels dominate a GIF.
  const select = "select='lt(t,3)+between(t,4,10.1)+between(t,10.6,11.5)+between(t,12.5,13.5)+gte(t,14.5)'";
  const filter = 'fps=10,' + select + ',setpts=N/(10*TB),scale=640:-1:flags=lanczos,split[a][b];' +
    '[a]palettegen=max_colors=160:stats_mode=diff[p];' +
    '[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle';
  ffmpeg('-i',master,'-filter_complex',filter,'-loop','0',path.join(docs,'dither-studio-launch.gif'));
  for (const [file,width] of [[path.join(out,'poster.png'),1280],[path.join(docs,'launch-poster.png'),960]]) {
    ffmpeg('-ss','2.58','-i',master,'-frames:v','1','-vf','scale='+width+':-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=single[p];[b][p]paletteuse=dither=none',file);
  }
}
