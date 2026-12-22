# Dither Studio 1.6.0 • Paint, Ink, Pixels

The 20-second silent film is a HyperFrames composition. Change the cuts, masks,
type or camera positions in [launch.html](launch.html). The script stages it
with local GSAP and an editable set of captures in [trailer/](trailer/).
There are no hosted assets, external services or app build steps.

## Render

Use Node 24, FFmpeg with libx264 and the Liberation Serif and Liberation Mono
fonts. From the repository root (or the root of the project ZIP), run

```sh
npm install --prefix publicity --no-save --package-lock=false hyperframes@0.10.63 gsap@3.15.1
node publicity/render.js
```

HyperFrames can manage its own Chrome. To use a local Chromium executable,
set `HYPERFRAMES_BROWSER_PATH`. Pass `--prepare` to lint and print a temporary
project directory for HyperFrames Studio, or `--gif` to regenerate only the
posters and GIF from an existing master. The render writes the MP4 and poster
in `publicity/out` and the README assets in `docs`. The GIF skips the long
camera moves and keeps the same opening and closing picture for looping.

## Source plates

- **0–3 s** • Moreau's *Oedipus and the Sphinx* from the built-in sample.
  The original, two-colour Bayer screen and Sweetie 16 proof share a crop.
- **3–10.2 s** • Real 1600 × 1053 Electron captures. Each pair of enlargements
  comes from a single screenshot. Files a–d move from Bayer 8×8 to Atkinson,
  then through Game Boy and PICO-8. Files fx1–fx5 show chromatic aberration
  at 18, 36, 54, 72 and 90 percent. Replace both views by changing one file.
- **10.2–16 s** • v0–v63 are successive window grabs during playback of
  a camera move across *The Council of the Gods*, using the actual Motion
  controls, Sweetie 16 and Bayer 8×8. Frame holds follow the capture.
- **16–20 s** • The existing Dither Studio mark, a web demo invitation and
  a closing wipe in Sweetie 16 inks.

Both paintings are public domain. See the project's [image credits](https://github.com/thijnperd/dither-studio/blob/main/SOURCES.md).
