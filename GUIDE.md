# Dither Studio — the guide

Dither Studio is a print shop for pixels that lives in a folder. You load an
image or a video, choose a press and an ink set, grade and stack a few effects,
and pull a proof — as pixels, as characters, as a PNG, or as a WebM recording.
Fifty-two algorithms (including No dither passthrough), thirty built-in
palettes, twenty-six built-in presets, twenty-five effects. No install, no
build step, no uploads; the press works offline.

The five-minute path: **open the web demo** at
<https://thijnperd.github.io/dither-studio/>, or **double-click the launcher for
your system** (or open `launcher/index.html`). Drag a photo onto the stage, open
the **Presets** station and try *Matrix Rain*, *Ice Dot Field* and *Riso
Duotone*. If you landed on a structure-aware screen, push **Smoothness**,
**Flow** and **Streak**. Then hit **Export** with `2×` or `4×` selected.

The [README](README.md) is the front door and the feature list. This file is the
tour: running it as an app, the console station by station, the catalogue, video,
exports, keys, performance and troubleshooting.

![The console](docs/screenshot-console.png)

---

## Contents

Every section, in order:

- [1. Make it an app](#1-make-it-an-app) — the launchers, and keeping it portable
  - [What the launchers actually do](#what-the-launchers-actually-do)
  - [Installed from the browser instead](#installed-from-the-browser-instead)
  - [Keeping it portable](#keeping-it-portable)
- [2. The console, station by station](#2-the-console-station-by-station) — the rail, panel by panel
- [3. The catalogue](#3-the-catalogue) — 52 algorithms, 30 palettes, 13 tone maps, 25 effects, 8 text ramps
  - [Algorithms (52)](#algorithms-52)
  - [Palettes (30)](#palettes-30)
  - [Tone maps (13)](#tone-maps-13)
  - [Effects (25)](#effects-25)
  - [Text ramps (8)](#text-ramps-8)
- [4. How a proof is made](#4-how-a-proof-is-made) — the pipeline, in order
- [5. The three structure-aware looks](#5-the-three-structure-aware-looks) — Matrix Rain, Ice Dot Field, Smooth Diffusion
- [6. Video mode](#6-video-mode) — a clip or the webcam through the press, and WebM recording
- [7. Exports and printing](#7-exports-and-printing) — PNG at 1×–8×, the clipboard, the text grid, recipes
- [8. Keys and mouse](#8-keys-and-mouse) — every shortcut, and touch
  - [On a phone or a tablet](#on-a-phone-or-a-tablet)
- [9. Performance, and how to stay fast](#9-performance-and-how-to-stay-fast) — the caps that keep it light on a laptop
- [10. Troubleshooting](#10-troubleshooting) — when something looks wrong
- [11. Verifying it (for contributors)](#11-verifying-it-for-contributors) — the checks behind each claim
- [12. Where to go next](#12-where-to-go-next) — the other documents

---

## 1. Make it an app

The app *is* the `launcher/` folder: `index.html` plus five files beside it. There is nothing
to compile and nothing to install, so "running it as an app" means opening that
page in a window that has no tabs, no address bar and its own session.

| Your system | Double-click | What it opens |
|---|---|---|
| Windows | **`Dither Studio.cmd`** | Chrome, Edge or Brave in app mode |
| macOS | **`Dither Studio.command`** | Chrome, Edge, Brave or Chromium in app mode |
| Linux | **`dither-studio.sh`** (`chmod +x` once) | the first of `google-chrome`, `chromium`, `brave-browser`, `microsoft-edge` that is on your `PATH` |
| Anything else | **`launcher/index.html`** | your default browser, in a tab |

### What the launchers actually do

They look for a Chromium-family browser, then start it as

```
chrome --app=file:///…/dither-studio/launcher/index.html \
       --user-data-dir=<a profile of the app's own> --no-first-run --no-default-browser-check
```

The dedicated profile is the point of the whole arrangement. Because the app
gets its own profile, it keeps its own window, its own permissions (the webcam
prompt is asked once, for the app), its own remembered station state, and its own
icon in the taskbar or dock — and it never disturbs the browsing session you
already have open. The profile is kept outside this folder:

| System | Profile |
|---|---|
| Windows | `%LOCALAPPDATA%\Dither Studio\profile` |
| macOS | `~/Library/Application Support/Dither Studio/profile` |
| Linux | `${XDG_DATA_HOME:-~/.local/share}/dither-studio/profile` |

Delete that folder to reset the app completely (window size, webcam permission
and remembered settings all live there). Nothing is written inside the project
folder, and nothing is added to the Start menu, the dock or the registry.

- **Nothing installed?** If no Chromium-family browser is found, the launcher says
  so and opens `index.html` in your default browser instead. Everything still
  works except the app-window chrome.
- **Want to see the command?** Set `DITHER_DRY_RUN=1` before launching
  (`set DITHER_DRY_RUN=1` in `cmd`, `export DITHER_DRY_RUN=1` in a shell) and the
  launcher prints what it would run and exits. That is also how the launchers are
  tested.
- **Linux and snap/AppImage browsers** sometimes refuse to start without a
  sandbox: run `DITHER_NO_SANDBOX=1 ./launcher/dither-studio.sh`. That trades a sandbox
  for a window; prefer installing a normal package if you can.

### Installed from the browser instead

`manifest.webmanifest` makes the page installable. Open `launcher/index.html` and use the
browser's **Install** / **Create shortcut…** command (*Install Dither Studio* in
Chrome's address bar, *Apps → Install this site as an app* in Edge). You get a
real app window and a launcher in your applications list, without the dedicated
profile — handy if you would rather not keep a second browser profile around.

### Keeping it portable

Copy the `launcher/` folder anywhere — a USB stick, a network share, a
different drive. The launchers resolve `index.html` relative to themselves, so
a copied folder works with no changes. Keep its files together: the app is all
of them, and there is nothing outside the folder it needs. Settings (which stations are open, and the
last recipe) are remembered per browser profile, not per folder.

---

## 2. The console, station by station

The left column is the rail. It is a stack of **stations**, and every station
collapses. A closed station still reports what is set on its own header — `Press ·
Bayer 8×8 · C64 · 16c`, `Tone · ct 1.20`, `Effects · 3 in stack` — so you can read
the whole recipe without opening anything. The strip of chips above the rail
jumps to a station and opens it, and the chip for whatever is at the top of the
rail lights up as you scroll, so the strip doubles as a position readout.

In the web demo and desktop app, **Source → Try a recipe** shows three small
prints of your still image. Choose a print to replace the current settings,
then open Press to adjust its pattern or colours. **Effects → Preview an effect**
lets you change the amount on a miniature before adding it. The preview uses
the full source before masks and type. **Add to stack** keeps your chosen amount.

| Station | What is in it |
|---|---|
| **Source** | **Open image…**, the sample button — **Built-in source** in the launcher and desktop app, **Try a sample** in the web demo — which steps through the three built-in paintings and comes round again, and the drop/paste hint. Drag a file onto the stage, or press `Ctrl+V` to paste an image from anywhere. |
| **Press** | **Algorithm** (52 in the web builds, in seven groups; on desktop the five Chapbook presses arrive with their plugin) and **Palette** (30) with ◀ ▶ steppers to walk each list; the **swatch strip** showing the actual inks; **Pixel size** 1–16; **Threshold** (mono only, 0–255); **Strength** 0–200 %; **Serpentine sweep**; **Seed** with a dice button. |
| **Tone** | Black point, white point, gamma, brightness, contrast, saturation and hue — applied before dithering, in linear light where it matters. The header note shows the current gamma (`ct 1.20`). |
| **Ink** | Eleven **tone maps** that re-ink the finished dither (Halftone noir, Amber CRT, Thermal, Matrix green, Ice …), a **custom** entry that takes your own ink and paper colours, and the **Alpha** rule: flatten onto paper, dither the matte to hard edges, or keep a real PNG alpha channel. |
| **Detail** | **Blur** (0–4), **Sharpen** (unsharp mask, 0–2) and a 3×3 **median denoise** toggle. |
| **Effects** | **Add to the stack** — sixteen standard effects plus nine optional desktop plugin effects, added one at a time, each row with its amount, its mode where it has one, and ↑ ↓ ✕ to reorder or remove. Crepuscular rays and Guilloche plate also give you an Origin X/Y row and a crosshair Pick button to place the origin directly on the proof. Effects run top to bottom, after the dither. Neo Glow is light-only: its four modes bloom and tint highlights but draw no characters — runes and illuminated glyphs come from Type mode's Glyph Foundry sets. |
| **Glow** | A blurred screen-blend pass after the effects: **Radius** 0–8 and **Intensity** 0–100, added in linear light. |
| **Motion** | Video mode: **Webcam** / **Open video…**, then frame rate, pattern anchor, temporal rule and **Record WebM**. The transport (Play/Pause and the frame readout) sits under the viewport. |
| **Type** | **Print with characters**, then **Distribution** (Classic, Dither or Contour), **Character category** and **set** (classic ASCII, shades, blocks, runes, illuminated script, symbols, hex, binary), **Inject characters**, **Character offset**, **Font style** (mono, serif, sans, typewriter), **Use palette**, **Transparent background**, **Ink** and **Background** colours, the **cell** size in pixels (4–40), **Export .txt** and **Export PNG**. |
| **Presets** | Twenty-six built-in recipes in the desktop app. The web studio offers 48 on both desktop and touch devices, with **Export JSON** / **Import JSON** for the current settings — the recipe file carries the Type setting beside the press, so the Foundry rune recipe survives a round trip. |

Above the canvas:

- **Status bar** — file, working **Size**, **Algorithm**, **Palette**, **Colors** (how
  many inks the dither stage actually produced), **Render** time in milliseconds,
  and **Status** (which also reports `Scaled to 1600px` when a big image was
  reduced on load).
- **Toolbar** — `−` **Fit** `+` with a zoom readout, **Hold to compare**
  (**Compare** in the web demo; press and hold to see the original), **Random**
  (roll a whole fresh recipe), **Copy PNG**, and **Export** with a
  `1× / 2× / 4× / 8×` scale picker.

Under the canvas, the **update mode** decides how much work a slider drag does:

| Mode | What it does | Use it when |
|---|---|---|
| **Full** | Re-renders at working resolution on every move | A small image, or you want to see exactly what you will export |
| **Live** (default) | Renders a half-resolution frame while you drag, then the full pass when you let go | Everything, most of the time |
| **Still** | Renders nothing until you release the control | Slow machines, heavy recipes, structure-aware screens, video |

---

## 3. The catalogue

### Algorithms (52)

| Group | Screens |
|---|---|
| **Basic** | Threshold (no dither — pure tone slicing) |
| **Ordered** (18) | Bayer 2×2, 4×4, 8×8, 16×16 · Clustered-dot 4×4, 8×8 · Halftone 4×4, 8×8, 16×16 · Void-and-cluster 8×8 · Blue-noise 16×16 · Line (horizontal, vertical, diagonal) · Diagonal · Checks · Spiral |
| **Stochastic** (7) | Random noise · Blue-noise mask · Clustered noise · IGN · R2 low-discrepancy · Crosshatch |
| **Structure-aware** (3) | Smooth diffusion · Rain streaks · Dot field |
| **Mixing** (3) | Yliluoma mixing: 2 colours · quick · deep |
| **Error diffusion** (14) | Floyd–Steinberg · Atkinson · Sierra · Sierra-lite · Sierra two-row · Jarvis–Judice–Ninke · Stucki · Burkes · Nakano · Fan · Shiau–Fan · Stevenson–Arce · Riemersma · Ostromoukhov |
| **Chapbook** (5) *(plugin)* | Crosscut · Burin lines · Contour rules · Stipple grain · Relief block |

The classic coefficient tables are used, and the press is honest about where they
come from: Floyd–Steinberg 1976, Atkinson, Jarvis–Judice–Ninke, Stucki, Burkes,
Sierra, Fan, Shiau–Fan, Nakano, Stevenson–Arce, and Ostromoukhov's 2001
variable-coefficient table. Riemersma travels a serpentine path carrying sixteen
errors; void-and-cluster is generated at load with Ulichney's algorithm rather
than copied from a table. See [SOURCES.md](SOURCES.md).

**Reading the groups.** Ordered screens are the crisp, printable ones — halftone
for newsprint, clustered-dot for laser printers, Bayer for clean pixel art, void-
and-cluster and blue noise for a smooth, film-like grain. Stochastic screens are
the film-grain family. Error diffusion is the classic photographic dither, and
serpentine sweeping removes its worming artifact. Mixing is the only colour family
that can dither *between* inks instead of choosing one. Structure-aware screens
are the ones that read the picture — next section. Chapbook presses *(plugin)*
are the printmaker's family: a seeded burin stroke is cut along the picture's own
iso-luma contours, so hatching bends with a cheek or a hillside instead of
sitting on top of it. They have their own **Chapbook** controls in the Press
station — style, scale, threshold, spacing, weight, roughness, curvature and
line angle — and a recipe reproduces exactly because every stroke is seeded.

### Palettes (30)

| Palette | Inks | Notes |
|---|---|---|
| B&W (1-bit) | 2 | Selects the mono path: ordered/stochastic screens compare luma against a mask, diffusion scatters error to 0/255. The **Threshold** control only exists here. |
| Game Boy · Game Boy Pocket | 4 · 4 | The two greens of the DMG and the Pocket's greys |
| CGA Mode 4 · Teletext | 4 · 8 | Four loud CGA colours; eight Teletext bars |
| ZX Spectrum | 15 | The eight brights, their dark counterparts |
| Commodore 64 · NES · Macintosh II · PICO-8 · Gruvbox · Sweetie 16 · Endesga 16 · Nord · EGA | 16 each | Hardware, product and artist palettes. Sweetie 16 (GrafxKid), Endesga 16 (ENDESGA) and Nord are sourced in [SOURCES.md](SOURCES.md) |
| Cyberpunk Breach · Cyberpunk Acid · Cyberpunk Holo | 6 · 12 · 12 | Studio AAA's Dither Boy Cyberpunk palette pack, three sets quoted from the download; Breach is the set the Dreamy Cyberpunk recipes use |
| Apple II | 6 | Low-res colour set |
| MSX | 15 | |
| Virtual Boy | 4 | Red on black |
| Grey ramps | 4 · 8 · 16 | 2-bit, 3-bit, 4-bit — the right home for the mixing algorithms |
| Single-ink sets | 2 each | **Amber** (CRT), **Sepia** (print), **Cyan** (blueprint), **Blueprint**, **Matrix green**, **Ice** — pair these with the structure-aware screens for the poster looks |

Every colour output is snapped to the nearest palette ink by squared RGB
distance, and every pixel of the result is exactly one of the palette's inks.

### Tone maps (13)

The **Ink** station re-inks the finished dither, so a 1-bit dither stays exactly
two inks even after an effect stack has run over it. Thirteen entries: eleven
ready grades, **None**, and a **custom** entry that reads your own ink and paper
pickers. This is where the Matrix-green and Ice-ink posters come from.

### Effects (25)

| Effect | What it does |
|---|---|
| Chromatic aberration | Slides the red and blue channels apart (up to 8 px) |
| JPEG blocks | Shifts or crushes seeded 8×8 blocks |
| Scanlines | Darkens every second row |
| Grain | Seeded noise, mono or per-channel |
| Pixel sort | Sorts bright runs by luminance, by rows or columns |
| Wave | Displaces rows or columns by a sine |
| Tape tracking | Slips seeded horizontal bands sideways; torn bands get a bright seam |
| Channel roll | Rotates red, green and blue through each other |
| Drip | Smears pixels downward |
| Kaleidoscope | Mirrors a quadrant back over the frame (2/4/8-fold) |
| Dead pixels | Scatters stuck-on and stuck-off pixels |
| Vignette | Darkens or blooms the corners |
| CRT bloom | Channel-scaled bloom with a mask offset |
| Ripple | Concentric displacement from a seeded centre (rings, swirl or turbulence) |
| Starfield | Seeded stars with optional streaks and glow |
| Temporal variation | Frame-aware wave, drift or pulse for animations and video |
| Glyphwright *(plugin)* | Re-draws every cell as one of 24 shapes — squares, circles, diamonds, triangles, crosses, arrows, hearts, stars and abstract glyphs — with start/end size, start/end width, tone, scatter and scatter pattern, cell and shape size, scaling and jitter. Shape packs import and export as JSON. The six classic sets remain as the `auto` default. |
| Crepuscular rays *(plugin)* | Outward volumetric radial light shafts from bright pixels and thin lines (Euphoria, Prismatic, Source light, Solar) with a placeable origin |
| Epsilon glow *(plugin)* | Thresholded two-octave retro bloom and chromatic halation (Euphoric aura, Classic bloom, Film halation, CRT phosphor) |
| Riso misprint *(plugin)* | Subtractive rotated halftone overprints with registration slip (Duotone, Black ink, Teal & amber, Crimson & ink) |
| Phosphor mask *(plugin)* | Scanlines, luminance-compensated RGB phosphor triad and highlight halation (Aperture grille, Shadow mask, Slot mask) |
| Guilloche plate *(plugin)* | Security engraving rosettes, banknote wave ribbons or orbital rings around a placeable origin |

### Text ramps (8)

Classic ASCII (` .:-=+*#%@`), Dense shades (` .·:;+=xX$@`), Blocks (` ░▒▓█`),
two Glyph Foundry sets *(plugin)* (runes and illuminated), Symbols (` ·+×✦✧◈◆◉●`), Hex
(`0123456789ABCDEF`) and Binary (` .01`), grouped as Classic, Block, Script,
Symbol and Data. Text mode prints the *proof*, not the photo: switch on a
structure-aware screen or a halftone first, and the characters inherit that
structure. **Distribution** then decides how the set is applied — Classic picks
one glyph by tone, Dither mixes glyphs through an ordered screen, and Contour
packs dense glyphs onto edges.

---

## 4. How a proof is made

![Proof pipeline: prepare the source, press it through a dither and tone map, then finish with effects, glow, alpha and an upscale](docs/proof-pipeline.png)

*The pipeline, from source to proof.*

A few consequences worth knowing, because they explain most of the "why does it
look like that" moments:

- **The pixel size is an average, not a crop.** Chunks are box-averaged before
  dithering, so a 4 px proof keeps the *tone* of a 4×4 block. Detail is what
  disappears, not exposure.
- **Masks are fixed per seed.** Ordered screens, blue noise and void-and-cluster
  are generated once and cached. Only the seeded stages (noise screens, the
  effects stack) move when you roll a new seed — so a look stays put while you
  tune it.
- **Strength de-scales the screen.** 0 % collapses any screen to a plain
  threshold, 100 % is the published screen bit-for-bit, and beyond that pushes it.
  If a photo looks mushy, that knob is usually the fix.
- **Everything is deterministic.** The same recipe always produces the same
  proof, and the same frame index always produces the same video frame — which is
  what makes a recording reproducible.

---

## 5. The three structure-aware looks

These three screens do not tile a pattern over the image; they read it. A
two-octave noise field is stretched along the picture's own iso-luma contours (a
short line-integral convolution along the gradient's tangent) and then biased
towards edges. The effect: the screen follows shading instead of fighting it, so
mid-tones come out as flowing lines, vertical rain, or dots on clean paper.

| Preset | Screen | Character | Palette in the preset |
|---|---|---|---|
| **Matrix Rain** | Rain streaks | The screen stretches vertically, so midtones print as dot strings running down the frame | Matrix green ink |
| **Ice Dot Field** | Dot field | Flats collapse towards a plain threshold while edges open up, so a subject prints as dots on clean paper | Ice ink |
| *Smooth Diffusion* | Smooth diffusion | A calm, wavy screen — the busiest of the three over a photo, and the best all-rounder | B&W |

![Matrix Rain](docs/screenshot-matrix-rain.png)
![Ice Dot Field](docs/screenshot-ice-dot-field.png)
![Smooth Diffusion](docs/screenshot-smooth-diffusion.png)

Three sliders appear in the Press station for these screens:

| Slider | What it changes | Try |
|---|---|---|
| **Smoothness** | The screen's feature size | 3–5 for poster-scale waves, 8–10 for a fine, fabric-like weave |
| **Flow** | How far the screen stretches along the contours | High flow (70–100) makes the "liquid" look; low flow keeps it grainy |
| **Streak** | How far it runs vertically | 60–100 gives the rain; 0 keeps it isotropic |

Practical notes:

- They are the heaviest screens in the app — a few hundred milliseconds at
  960×640 — so **Live** or **Still** update mode is the comfortable way to tune
  them, and video mode drops frames rather than stalling.
- Their sampling is bounded by a **sample budget** (six million neighbour samples
  per screen, reached by shrinking both reaches together), so a 1600 px working
  image cannot make the screen loop unbounded, and the look keeps its proportions
  when you change resolution.
- They shine on a mid-tone subject with a clear silhouette. On a flat, low-
  contrast photo, lower **Smoothness** and raise **Flow** so the screen has an
  edge to follow.
- Pair them with a single-ink tone map (Matrix green, Ice, Amber) and **Glow**
  at radius 3–5 / intensity 30–60 for the poster look.

---

## 6. Video mode

Everything in the press runs over live frames: any algorithm, any ink, any tone
map, the whole effects stack.

| Control | What it does |
|---|---|
| **Webcam** | Uses the camera as the frame source (needs permission, asked once) |
| **Open video…** | Plays a video file. Loading a still image stops video mode |
| **Play / Pause** | Starts and stops the frame clock (transport sits under the viewport, with the frame readout) |
| **Frame rate** | 1–30 fps. Slider drags still work while playing |
| **Frame** | Scrub a file with a known duration. Moving this slider pauses playback |
| **Pattern anchor** | **Screen** (default) holds the grid in the frame. **Transform** moves it at the rates you enter |
| **Temporal dither** | Controls how the seed or grid phase changes over time |
| **● Record WebM** | Records the dithered canvas without sound through `MediaRecorder` (VP9/VP8). Stops after 60 seconds |

To keep source audio, use [MP4 export in the desktop app](desktop/GUIDE.md#8-clips-webcams-and-recording) with FFmpeg and ffprobe.

| Temporal rule | What a frame does | Good for |
|---|---|---|
| **Frozen** | Same seed and phase throughout | Compare the two anchors without extra noise changes |
| **Shimmer** | A fresh seed every frame, so stochastic screens boil in place while the overall tone holds | Grain, noise and clustered screens; the default |
| **Crawl** | Ordered tile screens slide one pixel per frame — the classic walking screen | Halftone and Bayer looks with a mechanical, film-projector feel |

### Match a moving pattern

Open **Motion → Compare anchors and noise** even before loading a file.
Play or scrub the tile. The pink dots mark three grid locations. The left grid
stays in place and the right grid travels with the tile. Switch to **Noise**
to see two screen grids with different temporal rules. This example leaves your
proof and exports untouched.

1. Choose **Press → Bayer 4×4** or **Random Noise**, then open a clip.
2. Select **Frozen** and scrub the shot with **Screen**.
3. Choose **Transform**. For a sprite moving 24 working pixels to the right
   and turning a quarter turn clockwise each second, set **Right** to 24,
   **Down** to 0 and **Clockwise** to 90. Negative rates reverse direction.
   Set **Pivot X/Y** to the sprite centre at frame zero, measured in percent
   from the top left. The default 50/50 is the frame centre.
4. Scrub back and switch anchors to compare. Zero rates produce the same grid.
   Export JSON to save the anchor, rates, pivot, frame rate and temporal rule.

**Scope.** All Ordered and Stochastic algorithms support both anchors with
mono and colour palettes. Other algorithms ignore the anchor. Shimmer changes
seeded noise and effects, while Bayer and formula screens ignore the seed.
Crawl shifts ordered, formula, blue-noise and clustered masks in their chosen
coordinates. Random Noise keeps its seed under Crawl. Effects, stills, masks
and desktop still-animation tracks receive no spatial transform.

Use the displayed working dimensions (longest side at most 720 px), before
**Pixel size**. The renderer looks up the original grid cell for each sample.
Rotation can repeat or skip cells. The transform describes one constant rigid
motion for the whole frame, including the background. It continues across
occlusions and cuts without tracking, UVs or scene detection. Use separate
shots when motion changes. A file uses clip time at the chosen frame rate and
restarts on loop. A webcam uses the local draw count and cannot seek.

Structure-aware screens are *rebuilt* rather than shifted under **Crawl**, and
they are the expensive case, so a 12 fps playthrough of a structure screen is a
slideshow by design — the status readout tells you the frame rate and the number
of dropped frames.

**Cost control, in one sentence:** a frame that overruns its slot is dropped, not
queued, so playback never builds a backlog and never pegs a CPU core. The working
frame is capped at 720 px on its longest side.

Measured here at 720×404, warm, headless Chromium:

| Recipe | Per frame |
|---|---|
| B&W Floyd–Steinberg | ≈ 28 ms |
| Bayer 8×8 | ≈ 31 ms |
| Yliluoma mixing (Game Boy) | ≈ 45 ms |
| The whole effect stack | heavier than the classic dithers |
| Structure-aware (screen rebuilt per frame) | ≈ 240 ms |

So 12 fps runs comfortably for the classic algorithms and visibly drops frames on
the heaviest combinations — which is the honest behaviour for a browser app with
no shader pipeline.

---

## 7. Exports and printing

| What | How | Notes |
|---|---|---|
| **PNG** | pick `1× / 2× / 4× / 8×`, then **Export** | Nearest-neighbour scaling, so the pixel grid stays crisp; 8× of a 1600 px working image is 12800 px — big, but it is your disk |
| **Clipboard** | **Copy PNG** | Pastes straight into a document or chat |
| **Text** | **Type → Print with characters**, then **Export .txt** | The character grid as displayed |
| **WebM** | **Motion → ● Record WebM** | Silent video only, VP9 where the browser supports it, 60 s cap |
| **Recipe** | **Presets → Export JSON** / **Import JSON** | A settings file you can share or keep; import merges it over the defaults, and a version 2 file also carries Type mode |

Practical notes:

- **Screen work: 1× or 2×.** The working resolution is already what you see; a
  bigger export only makes the pixels bigger.
- **Pixel art: match the pixel size.** A pixel size of 8 exported at `1×` is
  8× the artistic pixel — export at `1×` when you want exact chunk counts, or at
  `4×` when you want a file that survives a chat app's recompression.
- **Print: think in dots, not pixels.** For a 300 dpi desktop printer, a halftone
  screen at pixel size 2 exported at `4×` lands near a printable halftone
  frequency; clustered-dot 8×8 is the classic choice for laser printers, and
  Floyd–Steinberg with a colour palette is the choice for inkjet photo work.
- **1-bit files stay 1-bit** only if you avoid `Alpha → Keep as PNG alpha` and
  skip the glow pass — that is what the tone maps are for.
- **Video recordings are real-time.** Recording captures frames as they are
  dithered, so the frame drops you see are the frame drops you get. Raise the
  pixel size or pick a lighter screen if you want a denser recording.

---

## 8. Keys and mouse

| Input | Action |
|---|---|
| Hold `C` | Compare against the original (or hold the **Hold to compare** button) |
| `+` / `−` | Zoom in / out — Fit, 1×, 2×, 3×, 4×, 6×, 8× |
| `0` | Fit to the stage |
| `R` | Roll a random recipe (a fresh seed plus a random algorithm, palette and effect set) |
| Drag the canvas | Pan while zoomed in |
| `Ctrl+V` | Paste an image from the clipboard |
| Drag a file onto the stage | Load it |

Keys never fire while a control has focus, so typing a seed or a number never
accidentally rerolls the recipe — click the canvas first if a key seems dead.

### Mobile web studio

The web edition now adds installation, offline startup, local projects, a
painted mask and file sharing to the existing touch console. The engine,
built-in paintings, pinch zoom and ten stations work in a regular browser too.

1. Open [Dither Studio](https://thijnperd.github.io/dither-studio/) directly.
   On iPhone and iPad open Safari's **Share** menu and choose **Add to Home
   Screen**. Leave **Open as Web App** on when offered. Elsewhere, use
   **Install** or the browser's installation menu if available.
2. Launch from the icon while online. Under **Help** (or **Install** in
   a browser tab), wait for **Ready offline**. If files are missing, reconnect
   and tap **Refresh offline files**. Close all studio tabs and windows to
   finish a pending update. If the device removed the site, reconnect and
   reopen the original URL.
3. Choose **Open image** for Photos or Files. The browser handles formats.
   Images up to 32 MiB are accepted and the longest working edge is 1600 px.
   Keep the original separately. You can also start with **Try a sample**.
4. Choose **Try a recipe** or **Edit → Presets**. Tap **Mask**, choose a
   second recipe and paint with a finger, pencil or mouse. **Erase** switches
   the brush, **Undo** reverses the last stroke or clear, and **Done** returns
   to base edits. Pinch to zoom. Pan after tapping **Done**.
5. Choose a scale and **Export PNG** for a download. **Share** prepares
   the file, then **Share PNG** opens the system sheet where supported.
   Download remains available if sharing fails. Reduce the scale if the
   output exceeds the touch device limit of 12 × 1024² pixels.

**Projects** automatically recovers the latest still-image draft on launch.
**Save a copy** keeps a separate snapshot. Tap a thumbnail to reopen it.
Use **Delete** or **Clear local projects** to forget stored work. The next
edit starts autosave again. The local allowance is eight copies totalling
48 MiB plus one draft up to 16 MiB. A private window, a full device or
suspension can prevent saving. The OS can evict local data, and Home Screen
and browser storage can be separate.

Use **Export .dither** to keep a backup in Files. **Open .dither** reads
the desktop DST1 format up to 16 MiB. It supports the working source, inks,
settings, common Type controls and one visible, unfeathered object mask.
Use desktop for extra layers, feathering, post effects, advanced type layout
and animation tracks. Some recipes need a desktop plugin enabled there.
**Export JSON** saves just the base recipe and Type settings, without source
pixels or a mask. Imported custom inks travel with the project. Video and
camera sessions are temporary. Save a recording before switching apps.

### On a phone or a tablet

Nothing to learn twice — it is the same console, contracted. The web demo has
its own shell, so two labels differ: it calls the sample button **Try a sample**
and the toolbar's **Hold to compare** simply **Compare**.

| Screen | What it does |
|---|---|
| Any touch device | Grows every control to a finger (38px targets, an 18px slider thumb, thicker tracks), drops the keyboard hint line, and hands the proof its own gestures: **one finger pans, two pinch to zoom**. |
| iPad, both ways up | Widens the rail to 272px so touch labels have room, and gives the bars more padding. The status bar stays one line and scrolls sideways instead of stacking. |
| Phone | In the web demo, **Open image…** and **Try a recipe** are available immediately. **Edit** opens all ten panel shortcuts in two rows. Tap **Close** or press Escape to return to the larger proof. The launcher retains its Console button. |
| Phone, sideways (web demo) | Keeps a narrow side rail instead of stacking: width is the plentiful axis, so the proof gets the full height. The launcher and desktop app still stack their console bar. |

A collapsed console remembers whether you left it open, and the safe-area insets
are honoured where the app is installed to a home screen. In the web demo,
Escape closes the open sheet and the proof refits after the panel moves. Pinch
runs its own, finer zoom ladder than the toolbar buttons, so the readout still
reads like a value a button could have produced.

---

## 9. Performance, and how to stay fast

The design rule for this project is that it must stay comfortable on an ordinary
laptop, which means capping work and caching instead of recomputing.

| Cap | Value | Why |
|---|---|---|
| Working image | 1600 px on the longest side | Larger images are scaled down on load; the status bar says `Scaled to 1600px` |
| Video frame | 720 px on the longest side | Keeps a live press at interactive rates |
| Pixel size | 1–16 | Also the cheapest way to make everything faster |
| Frame rate | 1–30 fps | The app's own ceiling |
| Text mode | 30 000 cells | Above that, text mode is off rather than slow |
| Structure screens | 6 000 000 neighbour samples | Reaches shrink together instead of blowing up |

Still images render in a background worker where available. During a drag
the next preview uses the newest slider position. Releasing the control
requests a full proof. The editor reuses recent renders, palette lookup
tables, screens and mixing plans. Opening a new image clears the proof cache.
Browsers that block local workers use the same engine on the main thread.

Measured on the development machine (Node, 1024×1024 at pixel size 1 — the worst
case, printed by `node launcher/test.js`):

| Recipe | Time |
|---|---|
| B&W Floyd–Steinberg | ≈ 145 ms |
| 16-colour palette Floyd–Steinberg | ≈ 170 ms |
| Ordered dithering plus effects | ≈ 190 ms |
| Structure screen with flow and streak at 100 | ≈ 360 ms |
| The polished mixing plan | ≈ 615 ms |
| All sixteen non-plugin effects | ≈ 1.0 s |

The default view (960×640 at pixel size 2) renders in roughly 40–90 ms.

**If it feels slow:**

1. Switch **Update** to **Live** (half-resolution while dragging) or **Still**
   (render on release only).
2. Raise the **pixel size** — 2 costs a quarter of the pixels, 4 costs a
   sixteenth.
3. Leave the structure-aware screens for the final pass; tune with a Bayer or
   Floyd–Steinberg screen, then switch.
4. Prefer one or two effects over five, and use **Glow** sparingly (radius above
   5 costs real time).
5. Keep an eye on **Render** in the status bar: anything under ~100 ms feels
   instant while dragging.

---

## 10. Troubleshooting

**The launcher says a browser was not found.** No Chrome, Edge, Brave or Chromium
on this machine. Install one, or just open `launcher/index.html` — everything except the
app window works the same.

**A launcher window does not appear, or opens a tab in my normal browser.** Check
that a Chromium-family browser exists and run with `DITHER_DRY_RUN=1` to see the
command being run. On Linux, a snap or AppImage browser sometimes needs
`DITHER_NO_SANDBOX=1`. If the app window opens but you also see a tab, you
probably opened `launcher/index.html` directly as well.

**macOS refuses the `.command` file** ("cannot be opened because it is from an
unidentified developer"). Right-click it → **Open** → **Open** once; after that it
double-clicks normally. (You can also clear the quarantine flag with
`xattr -d com.apple.quarantine "Dither Studio.command"`.)

**The webcam never starts, or the prompt is denied.** The app asks the browser
for the camera; on `file://` pages some browsers refuse outright. The launcher's
own profile remembers a granted permission, so approving it once is usually
enough. If a browser still blocks it, serve the folder over localhost for that
session:

```bash
cd dither-studio && python3 -m http.server 8000   # then open http://localhost:8000/
```

Video **files** never need the camera and work on `file://` in every browser.

**`Record WebM` stays empty, or the file will not play.** Recording needs
`canvas.captureStream` and `MediaRecorder` (Chrome, Edge, Brave, recent Firefox;
Safari support varies). Record with a lighter recipe if the file is mostly
dropped frames, and remember the 60-second cap.

**The image looks soft, or the status bar says `Scaled to 1600px`.** Your image
was bigger than the working cap. Export at `2×` or `4×` instead of resizing it
up front, or crop it before loading.

**The proof is mushy / too dark / too noisy.** In order of usefulness:
**Strength** (0 % is a plain threshold), the **Palette** (a two-ink set is much
calmer than 16 colours), **Threshold** (mono only — exposure), then **Tone**
(gamma is the big one), and finally the screen itself: an ordered screen with a
high pixel size reads as a printed newspaper, error diffusion as a photograph.

**Settings or open stations were forgotten.** Station state lives in the browser
profile's `localStorage`, keyed to the page. Private windows and some `file://`
policies refuse storage — the app then simply starts with defaults. The launcher's
profile keeps settings; a different browser does not.

**Something is broken and the console shows errors.** Open the developer tools
(`F12` on Windows/Linux, `⌥⌘I` on macOS) — but note that the app is designed to
open from `file://` with no server, so "failed to fetch" style errors mean
something else is editing or blocking the folder.

---

## 11. Verifying it (for contributors)

Two layers of checks ship with the app.

**The core, in Node** — no dependencies:

```bash
node launcher/test.js
```

It pins the project's invariants (determinism, palette membership, endpoint-safe
masks, tone reproduction, the effect rules, the caps) and prints the performance
timings. CI runs it on Node 20 and 22.

**The page, in a real browser** — an optional harness in `tools/`, driven by a
global Playwright (never a dependency of the app):

```bash
bash tools/check.sh launcher/index.html --expect canvas --wait 1200 \
  --screenshot /tmp/dither.png --eval "JSON.stringify(window.__dither.stats())"
```

**Builds and releases go through GitHub Actions.** Do not package a release on
a workstation. Push the commit and, when it is time to release, push a
`v<version>` tag; `.github/workflows/build.yml` runs the tests and full smoke
set, builds Windows and macOS artifacts, and attaches them to the release. A
local `npm run build` is only a diagnostic and its output is never published.

The page exposes `window.__dither` so a check can drive the app without clicking:
`stats()`, `applyPreset(id)`, `setSetting(path, value)`, `randomize()`,
`setText(on, ramp, size)`, `textGrid()`, `alphaStats()`, `canvasColors()`,
`canvasSample(n)`, `canvasHash()`, `loadDataURL(url, name)`, the console hooks
`groups()`, `setGroup(id, open)`, `quality()`, `setQuality(mode)`,
`activeEffects()`, `addEffect(id)`, `removeEffect(id)`, `moveEffect(i, delta)`,
`swatches()`, `stepAlgorithm(delta)`, `stepPalette(delta)`, and the video hooks
`videoSynthetic(w, h)`, `videoTick(count, atFrame)`, `videoPlay()`,
`videoPause()`, `videoTemporal(mode)`, `videoSettings(frame)`, `videoStats()`,
`videoRecord(ms)`, `videoStop()`. The harness and its options are in the
verification section of [DEVELOPMENT.md](DEVELOPMENT.md).

---

## 12. Where to go next

- [README.md](README.md) — the front door: what the app does, and how to get it.
- [DEVELOPMENT.md](DEVELOPMENT.md) — the project layout, packaging, and every check.
- [SOURCES.md](SOURCES.md) — every algorithm, table and palette, and where it
  comes from.
- `tools/make-icons.js` — the app's mark is generated by its own press; run it to
  see the dither that makes an icon.

---

[↑ Back to the contents](#contents)

