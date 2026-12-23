# Dither Studio 1.6.0 in motion

| Cut | Format | Story |
| --- | --- | --- |
| [Quick tour](out/dither-studio-short.mp4) | 20 s · 1920 × 1080 | Drag pixel size, step through screens and inks, stack effects, check the split and export. The shutters return to the first frame for the [README loop](../docs/dither-studio-launch.gif). |
| [Full film](out/dither-studio-launch.mp4) | 60 s · 1920 × 1080 | The desktop workspace, A/B recipe previews, object detection, layer opacity, moving footage and the saved PNG. |
| [Vertical](out/dither-studio-vertical.mp4) | 42 s · 1080 × 1920 | The proof sits above the controls. The split toolbar, gallery picker and export group move into the lower reading area, with space for playback overlays. |

All three MP4s are silent H.264 at 24 fps. The looping GIF uses 608 × 342 pixels, 8 fps and a 128-colour palette.

## Edit and preview

The earlier HyperFrames project supplied the artwork, brand mark, video sequence and closing palette wipe. The new edition shares one GSAP-timed Canvas composition between the browser and the offline Skia renderer. No HyperFrames CLI or paid service is required.

Use Node 24 and FFmpeg with libx264. Install Liberation Serif and Liberation Mono for matching type. From the repository or source archive root, run

```sh
npm install --prefix publicity --no-save --package-lock=false @napi-rs/canvas@0.1.80 gsap@3.15.1
python3 -m http.server 8080 --bind 127.0.0.1 --directory publicity
```

Open [the preview](http://127.0.0.1:8080/launch.html), select a cut and scrub to a shot.
Edit the scene order and lengths in the `cuts` table at the top of [film.js](film.js).
The functions below it place the real captures and animate their focus, cursor and transitions. Each scene receives local progress from 0 to 1 so edits carry across formats. Reload the preview after editing.

```sh
node publicity/render.js --sheet
node publicity/render.js
```

The first command writes contact sheets in the current directory. The second encodes all three films into `publicity/out`. Pass `readme`, `feature` or `vertical` to render one. Rendering `readme` also writes both posters and the GIF. Use `--gif` to regenerate those assets from the existing short MP4.

## Source material

[The UI captures](trailer/ui/) pair controls from the actual desktop app with the matching canvas renders. The pointer and click rings are editorial overlays. The split animation reuses the real source, proof and grip at three positions. Each opacity change stores only the changed rectangle of the image. The 64 playback frames in `trailer/v*.webp` come from the app playing a pan across *The Council of the Gods*. The still is Gustave Moreau’s *Oedipus and the Sphinx*. Both paintings are public domain. See [image credits](../SOURCES.md).

The bundled images are sufficient to edit every cut. To refresh the still workflow from a complete Linux checkout, install the desktop dependencies with `npm ci --prefix desktop`, add `playwright` to the publicity dependencies above and run `node publicity/capture.cjs`. This launches Electron in a temporary profile, drives the controls, uses the app’s test save path for a real PNG export and runs [pack.cjs](pack.cjs) to store lossless WebP captures. Check the contact sheets if a future app version moves a control.
