# Dither Studio

Dither Studio is an offline dithering workbench for images and video.
Pick a screen and an ink set, grade the picture, then stack effects or give
each subject its own recipe. Save a PNG, copy the proof, print a grid of
characters, export a clip or keep the recipe as JSON.

**[Desktop releases and checksums on GitHub](https://github.com/thijnperd/dither-studio/releases/latest)** ·
**[Dither Studio on itch.io (v1.6.0)](https://thijnperd.itch.io/ditherstudio)** ·
[Try the web demo](https://thijnperd.github.io/dither-studio/)

The desktop app runs on Windows, macOS and Linux. The web demo opens without
an install or account. Your pictures and clips stay on your machine.
On iPhone or iPad, open the web edition in Safari, tap **Share → Add to
Home Screen**, then launch it online once. Check **Help** for **Ready
offline**. [Install, edit and move a project](GUIDE.md#mobile-web-studio).

**New in desktop v1.8.0** — [Motion anchors](#video), [Ink Trap, Contact
Sheet and searchable plugin switching](desktop/GUIDE.md#switching-plugins).

[MP4 export with source audio](#video-export) requires a separate installation
of FFmpeg and ffprobe. The browser and the v1.6.0 downloads on itch.io
record silent WebM.

**Read the guides** — [GUIDE.md](GUIDE.md) walks the console, [desktop/GUIDE.md](desktop/GUIDE.md) the app window, and [CHANGELOG.md](CHANGELOG.md) records every release.

![Dither Studio showing Oedipus and the Sphinx in the Sweetie 16 palette, with the twelve panel shortcuts and Press controls on the right](docs/desktop-app.png)

## Dither Studio in action

[![Adjusting pixel size, changing the algorithm and palette, stacking effects, comparing the original and exporting a 2× PNG in Dither Studio.](docs/dither-studio-launch.gif)](publicity/out/dither-studio-launch.mp4)

[Full trailer · 60s](publicity/out/dither-studio-launch.mp4) · [Quick tour · 20s](publicity/out/dither-studio-short.mp4) · [Vertical · 42s](publicity/out/dither-studio-vertical.mp4) · [Edit the films](publicity/TRAILER.md)

The full tour also shows how to compare recipes, isolate a subject and preview video.
The [press kit](https://thijnperd.github.io/dither-studio-press-kit/)
includes screenshots, icons, the proof shelf and the
[original scroll film](https://thijnperd.github.io/dither-studio-press-kit/film.html).

## Motion anchors and print tools · 1.8.0

Open **Motion → Compare anchors and noise** to follow the pink dots on a
turning tile. With an Ordered or Stochastic press, choose **Screen** for a
fixed grid or **Transform** to match a known 2D movement across the frame.

On desktop, **Ink Trap** adjusts a shared edge between inks and saves one
black-on-white positive. **Contact Sheet** compares three screens at three
tone settings on a labelled PNG. Open **File ▸ Plugin Manager…** to install
either tool, then **File ▸ Switch Plugin…** (`Ctrl+Shift+P`) to find it.
[Read the tool guide](desktop/GUIDE.md#switching-plugins).

## The Workspace Update · 1.6.0

All twelve desktop panel shortcuts fit in the dock, and the opening lesson
keeps the proof in view. Press labels the algorithm, palette and seed.
After a batch finishes, **Show exports** takes you to the saved files.
On phones, the web demo keeps the export confirmation beside the file details.

## Rendering and Performance · 1.5.0

Still images render in a background worker on desktop and in supported
browsers. Rapid slider edits share one waiting slot, and revisiting a
recent recipe can reuse its finished pixels.

On desktop, **File ▸ Batch Process Folder…** applies one recipe to a folder
of images and saves numbered PNGs in a new directory.
[Read the batch guide](desktop/GUIDE.md#process-a-folder).

## Workflow Update · desktop 1.4.0

Save an editable still with **File ▸ Save Project As…** and reopen the
`.dither` file with its working image, masks, layers, inks and timeline intact.
Use **Press ▸ Recipe Gallery…** to compare two looks on your own image.
Undo a brush stroke, a layer change or a recipe with **Ctrl+Z**.
[Read the workflow guide](desktop/GUIDE.md#compare-recipes).

## What it does

The [shared engine](launcher/dither.js) defines the screens, palettes and
effects. The [v1.8.0 desktop catalogue](https://github.com/thijnperd/dither-studio/blob/v1.8.0/desktop/src/plugins/catalogue.json) lists
the optional tools and packs. The counts below refer to v1.8.0.

![The Council of the Gods, rebuilt in the EGA sixteen inks by Yliluoma polished ordering at a pixel size of 2](examples/council-yliluoma-ega.png)

*A proof the app made, not a mock-up: `Yliluoma polished` into the `EGA`
sixteen inks at a pixel size of 2. Every file in [`examples/`](examples/) is
saved from the engine this way and carries its own recipe.*

- **47 standard algorithm choices**, including **No dither**. Choose from
  classic ordered screens (Bayer 2–16, clustered-dot,
  halftone, line and diagonal screens, checks), void-and-cluster, blue noise,
  IGN, R2, crosshatch, stochastic dithers, three Yliluoma colour-mixing plans,
  fourteen error-diffusion kernels, and three structure-aware screens that read
  the image's own contours instead of tiling over it. The desktop **Chapbook
  Press** plugin brings the total to **52**. Its five presses — crosscut, burin
  lines, contour rules, stipple grain and relief block — build a seeded burin
  screen from the picture's own iso-luma bands, with line angle,
  spacing, weight, roughness and curvature under your control.
- **Layers & Object Detection (desktop).** Open the **Layers** station
  (`Ctrl+L`, or the stack button in the tool rail) to run offline automatic
  object detection, click objects directly on the proof with **Pick object**
  (Shift adds, Alt subtracts), flood-fill regions with **Fill mask** (plus
  one-click **Fill holes**, **Fill all**, and **Clear mask**), or refine masks
  with **Paint mask** and **Erase mask**. Each detected object layer and the
  background layer keep their own independent algorithm (including **No dither**
  to leave the background untouched), palette, tone, detail, effects stack,
  glow, opacity, feathering and mask inversion — plus a **Full image (after
  masks)** post layer so you can stack effects and glow over the entire
  composited image after all masks are blended, with clean mask-free PNG
  exports.
- **30 built-in ink sets.** 1-bit black and white, Game Boy, Game Boy Pocket, C64, NES,
  ZX Spectrum, CGA, EGA, Apple II, MSX, Macintosh II, Teletext, Virtual Boy,
  PICO-8, Gruvbox, Sweetie 16, Endesga 16, Nord, three Cyberpunk sets (Breach,
  Acid and Holo), three grey ramps, and six single-ink sets (amber, sepia, cyan,
  blueprint, matrix green, ice), plus 25 optional palettes in five desktop packs inspired by
  Studio AAA's free downloads (**Paradise**, **Spooky Halloween**, **Moody
  Matrix**, **Autumn**, and **Medieval**). Tone maps and effects can change the colours after dithering.
- **Tone, detail, ink.** Black and white point, gamma, brightness, contrast,
  saturation and hue; blur, unsharp mask and median denoise; and **12 tone
  maps** (plus None) that re-ink a finished dither — so a 1-bit proof stays exactly two
  inks — including your own ink and paper.
- **16 standard effects and nine desktop plugin effects.** Chromatic aberration, JPEG blocks, scanlines,
  grain, pixel sort, wave, drip, kaleidoscope, dead pixels, vignette, CRT
  bloom, ripple, starfield, tape tracking, channel roll, temporal variation,
  Glyphwright, crepuscular rays, Epsilon glow, riso misprint, phosphor mask,
  guilloche plate, modulation lines, neo glow and paper distress (the last nine
  with their plugins), added one at a time, reorderable, each with its own
  amount and mode — plus a blurred **glow** pass that adds in linear light.
  Crepuscular rays and guilloche plate also take a movable origin you can slide
  or click directly onto the proof.
- **Chunky pixels.** A pixel size of 1–16 box-averages the picture before
  dithering and upscales it without smoothing, for pixel-art output.
- **Text mode with optional Glyph Foundry sets.** Print the proof as classic ASCII, dense
  shades, blocks, runes, illuminated script, symbols, hex or binary, and choose
  how the glyphs are distributed: **Classic** (one ramp by tone), **Dither**
  (ordered glyph mixing) or **Contour** (dense at the edges). Inject your own
  characters, shift the character offset, pick a mono/serif/sans/typewriter
  face, ink the glyphs from the current palette, keep the paper transparent or
  set its colour, and export the grid as `.txt` or the proof as a PNG. This is
  the only station that renders characters — Neo Glow is a light treatment.
- **Video.** A clip or the webcam through the whole press at 1–30 fps, with
  two pattern anchors for supported screens, three temporal dither rules
  and silent WebM recording. Playback drops late frames.
- **Animation for stills.** *Effects ▸ Animate the Still* opens a timeline over
  the proof: 1–12 seconds at 6–30 fps, tracks for eleven settings, four eases,
  loop and scrub, and a WebM export of the take. The file carries its duration,
  so players can seek it instead of reporting a broken recording.
- **Plugins, as data.** File ▸ Plugin Manager installs declarative JSON packages
  from this repository's GitHub (with a bundled fallback when offline), grouped
  into **Functionality** and **Presets & color schemes** with each package's
  size written on its row and the installed total below the list. A package
  switches on a capability or adds recipes; installed packages stay on the
  machine, and a declarative palette pack can also be installed from a file.
  The bundled catalogue has **36 packages** — 23 tools, five
  inspired palette packs, and eight preset packs. **Ink Extractor** pulls a
  palette out of the open photo; **Chapbook Press** adds five relief-print
  presses to the algorithm picker; **Glyph Foundry** adds the Foundry category
  and its rune and illuminated sets to Type mode; **Glyphwright** redraws every cell as one of
  24 glyphs — squares, circles, diamonds, triangles, crosses, arrows, hearts,
  stars and abstract marks — with start/end size, width, tone, scatter and a
  pack import/export for sharing shape sets; **Color
  Scheme Maker** drafts lockable palettes from harmony rules (or a Lospec
  palette, the open image, or pasted hex) and exports them as shareable packs;
  **Crepuscular Rays** casts outward volumetric light shafts from bright pixels
  and thin 1-bit lines in Euphoria, Prismatic, Source light and Solar modes with
  adaptive highlight thresholding and a canvas origin picker; **Epsilon Glow**
  adds dither-preserving two-octave retro bloom and chromatic halation (Euphoric
  aura, Classic bloom, Film halation and CRT phosphor); **Riso Misprint**,
  **Phosphor Mask** and **Guilloche Plate** add subtractive two-plate riso
  overprints, luminance-compensated CRT phosphor triads (Aperture grille,
  Shadow mask and Slot mask) and security engraving plates; and **Modulation
  Lines**, **Neo Glow** and **Paper Distress** add luminance-deflected CRT wave
  lines, a light-only highlight bloom and phosphor halo, and photocopier/parchment
  paper distress. Neo Glow draws no characters; Glyph Foundry in Type mode owns
  every rune and illuminated glyph. Five palette packs inspired by Studio AAA's free downloads
  (**Inspired: Paradise**, **Spooky Halloween**, **Moody Matrix**, **Autumn**,
  and **Medieval**) add 25 curated palettes, and eight preset packs — including
  **Euphoria & Light**, **Dreamy Cyberpunk**, **Niko's Glitch Universe**,
  **Caroline's Undead Dithering**, **2_s0ur's Broken Signal**, **Inspired: Retro
  Noctua**, **Inspired: Dread.jpg Punk** and **Inspired: Allan Parker Marathon**
  — add whole recipes. **Ink Trap** adjusts one ink at a shared edge.
  **Contact Sheet** exports a nine-proof comparison. **Plate
  Separator** cuts the proof into one positive per ink with each plate's
  coverage; **Proof Kit** lays one, two or four proofs on a print page with
  crop, registration and fold marks and a slug line; **Ink Ration** reduces a
  palette to a chosen ink count; **Ink Check** lists every ink-pair contrast
  ratio and previews the proof for protan, deutan and tritan readers; **Chop**
  stamps an artist's seal; **Reel** encodes a looping GIF of the seed drift or
  the animation tracks; **Recipe Shelf** keeps named recipes, with or without
  their Type setting, and exports them as a bundle; and **Foundry Setting** sets
  the Type margin, alignment, leading and tracking — layout only, so it never
  replaces a character set. Installed tools can be launched directly with **Use**
  from the Plugin Manager or the Studio menu. Saved schemes can be renamed,
  reopened in the maker or deleted from *File ▸ Manage Color Schemes…*, and the
  Presets picker gives each installed pack its own heading after the built-in
  recipes. No downloaded JavaScript is ever executed.
- **Ink Atlas, a palette map** *(Color Scheme Maker plugin)*. The **Color Scheme Maker** has a 2D
  hue/lightness plot beside its swatches: every ink is a draggable node on the
  map, moved with the pointer or the arrow keys, and each move re-inks the
  palette in place. Sample from the open photo, generate a harmony, lock the
  swatches you like, then save the scheme or export it as a pack.
- **A warm Studio skin.** *View ▸ Warm Studio Theme* re-inks the whole window
  in parchment, charcoal and terracotta — panels, menus, dialogs, sliders and
  the checkerboard follow the same tokens — and remembers the choice per
  machine.
- **26 built-in desktop recipes.** Whole setups — algorithm, palette, grading, effects
  and glow — applied in one pick, from Newsprint and Halftone Noir to VHS Decay,
  Sweetie Postcard, Tape Deck and the three structure-aware looks.
  *Noctua · Eclipse Scripture (Foundry)* also carries Type mode, so the rune
  look an old Neo Glow proof had comes back in one pick. The bundled
  preset packs add more, including the two Dreamy Cyberpunk recipes adapted from
  Studio AAA's Dither Boy download. (The frozen launcher keeps its 21.)
- **Any screen.** The console contracts for a phone or tablet instead of being
  redesigned: finger-sized controls, pinch-to-zoom on the proof, a station strip
  that reads at a glance, and a phone console that opens as a capped sheet so
  the proof stays in view. In the web demo, a phone held sideways keeps a side
  rail.
- **Mobile web studio.** Use 48 recipes, 55 palettes and the engine's full
  effect list in a browser tab or from the Home Screen. Paint a second recipe
  over a still, share a PNG and save an editable `.dither` file. Projects
  holds local copies and a recovery draft. Export important work to Files
  because the browser can remove local storage.
- **In-app updates on Windows and macOS.** *Help ▸ Check for Updates…* opens the About page with
  the update row in view, reads the public GitHub release and installs the
  build for this machine when you agree; after an update, *What's New* shows
  the matching changelog section once. The same Help window holds the guide and
  an editable keyboard page; `Ctrl+?` (`Cmd+?` on a Mac) opens the keys.

## Made with Dither Studio

Every picture below came out of the app's own engine, and each caption names the
recipe that made it.

![Gustave Moreau's Oedipus and the Sphinx, dithered and re-inked in cyanotype blue](docs/showcase-void-bloom.png)

*Gustave Moreau, **Oedipus and the Sphinx** (1864), through the **Void Bloom**
recipe: a void-and-cluster screen at pixel size 1, the eight-grey ink set, a
cyanotype re-ink, a 3 px glow.*

![Mårten Eskil Winge's Thor's Fight with the Giants, dithered onto the ZX Spectrum's inks](docs/showcase-spectrum-thor.png)

*Mårten Eskil Winge, **Thor's Fight with the Giants** (1872), through
**Spectrum Loading**: Sierra error diffusion at pixel size 2 onto the ZX
Spectrum's fifteen inks.*

## Examples

A set of proofs built to be *rebuilt*: [`examples/`](examples/) holds twenty-five
pictures, each one drawn by the app from the paintings that ship inside it, with
the recipe recorded beside it. They come from the built-in sources that come pre-installed, so anyone who clones this repository can regenerate every one of
them with

```bash
node tools/make-examples.js
```

and land on the same files, byte for byte. [`examples/index.html`](examples/index.html)
shows the set as a contact sheet you can open straight from a clone, no server needed, and [`examples/README.md`](examples/README.md) lists it as a table
with every setting behind it.

![Winge's Thor's Fight with the Giants, diffused into a single ink](examples/thor-zine-1bit.png)

*Winge, **Thor's Fight with the Giants** (1872), through the **Zine** preset:
Floyd–Steinberg diffusion into one bit.*

![The Council of the Gods, drawn on the Commodore 64's own inks](examples/council-c64-poster.png)

*Raphael's workshop, **The Council of the Gods** (1517–18), through **C64**: a
Bayer 8 screen on the Commodore 64's sixteen-colour palette.*

![Oedipus and the Sphinx re-inked as gold leaf](examples/oedipus-gold-leaf.png)

*Moreau, **Oedipus and the Sphinx** (1864), four greys under a blue-noise screen,
re-inked as gold leaf and lit from behind.*

The 0.3.0 set adds **Sweetie 16**, **Endesga 16** and **Nord** to the shelf, the
**Oxide** and **Selenium** tone maps, and proofs for **tape tracking**, **channel
roll**, **kaleidoscope**, **starfield** and **ripple**. The new pictures are
cropped to the paintings' faces, hands and wings instead of showing the whole
canvas; [`examples/README.md`](examples/README.md) records the crop and every
other setting. A few of them: [Sweetie 16 on the
Council](examples/council-sweetie-16.png), [Nord on the
wing](examples/oedipus-nord-wing.png), [the kaleidoscope
Thor](examples/thor-kaleido-mask.png), [channel
roll](examples/oedipus-channel-roll.png) and [the Council in a
swirl](examples/council-ripple-swirl.png).

![The Council of the Gods in Sweetie 16, a pastel postcard](examples/council-sweetie-16.png)

*Raphael's workshop, **The Council of the Gods** (1517–18), on **Sweetie 16**:
an ordered screen at pixel size 2, cropped to the central court.*

## Structure-aware screens

Three of the algorithms build their screen *from the picture*: a noise field is
sampled along the image's own iso-luma contours and biased towards edges, so the
texture follows the shading instead of fighting it. One photograph, one crop,
three of the shipped recipes:

![The same photograph cropped to the same 320x320 region three times: Matrix Rain in matrix green, Ice Dot Field in ice blue, and Smooth Diffusion in black and white](docs/structure-aware-comparison.png)

**Smoothness** (feature size), **Flow** (how far the screen stretches along
contours) and **Streak** (how far it runs vertically) push the screens around,
and each one's sample budget is bounded, so a large working image cannot make
the screen loop. The recipes are **Matrix Rain**, **Ice Dot Field** and **Wired
Portrait**; [GUIDE.md §5](GUIDE.md#5-the-three-structure-aware-looks) describes
what each does to a photograph.

## Video

![Dither Studio playing a clip of The Creation of Adam in the Nord palette at 12 fps, with the Motion panel open and playback controls below the proof](docs/screenshot-video.png)

Open **Motion → Compare anchors and noise** to try a rotating tile without
loading a clip. Watch the pink dots, then switch to noise to see what the
seed changes.

With a clip or webcam open, **Pattern anchor** controls where Ordered and
Stochastic patterns land. **Screen** keeps the grid in the frame.
**Transform** lets you match a known pan or rotation across the entire picture.
It uses manual 2D motion and has no access to mesh UVs or automatic tracking.
**Temporal dither** separately controls seed changes and scrolling. Try
**Frozen** with either anchor to isolate movement. The defaults remain
**Screen** and **Shimmer**. [Controls and worked example](GUIDE.md#6-video-mode).

### Video export

On **desktop (v1.7.0 and later)**, open a file with **File ▸ Open Clip…**,
choose the frame rate and temporal dither in **Motion**, then select **Export
MP4…**. The app renders the whole clip from the beginning at the working size
and keeps the first audio track. AAC is copied directly. Other audio is
converted to AAC. A silent clip stays silent.

For MP4, install a [build of FFmpeg](https://ffmpeg.org/download.html) with
libx264 and AAC support. Put both `ffmpeg` and `ffprobe` on your PATH and
restart Dither Studio. [Setup by platform, limits and cancellation](desktop/GUIDE.md#8-clips-webcams-and-recording).

The web demo, launcher, webcams and still animations use **WebM** for video
recording. WebM captures the live canvas without sound.

## Three builds, one engine

| Build | State | What it is for |
|---|---|---|
| [**Web demo**](https://thijnperd.github.io/dither-studio/) | **maintained** | Nothing to install: a static page published from [`demo/`](demo/) by GitHub Pages. It has its own shell, tuned for desktop, tablet and phone. |
| [**Launcher**](launcher/) | frozen | The same console in a Chromium app window with a profile of its own, started by a script in the folder — no install, no registry entry. |
| [**Desktop app**](desktop/) | **active** | The real application: native menus and dialogs, a built-in tutorial, video and webcam, and proofs saved as files. Windows, macOS and Linux. |

All three share one engine, [`dither.js`](launcher/dither.js): DOM-free, with
one canonical source and generated copies. `desktop/tools/sync-renderer.js`
writes `desktop/src/renderer/` and `demo/` from `launcher/` byte for byte, and
`--check` fails if either copy has drifted. The built-in sources,
[`samples.js`](launcher/samples.js), and the video clock,
[`video.js`](launcher/video.js), travel the same way, so every build opens on
the same three paintings. Change the engine once, run
`node desktop/tools/sync-renderer.js`, and never edit a copy.

![Build map: one shared engine and sample table feeding the web demo, launcher and desktop app](docs/build-map.png)

*The shared engine and sample table, and the three shells that use them.*

The launcher is frozen: it is what people install from, and its shell does not
change. The demo is maintained beside the desktop app: the engine and samples
are shared, but `demo/` has its own shell, palette and responsive layout. The
desktop app is still the full application, with native menus, dialogs and the
tutorial.

## Quick start

**In a browser.** Open <https://thijnperd.github.io/dither-studio/>. It opens on
a built-in sample, so there is something on the stage before you load anything:
three public-domain paintings travel with the app — Gustave Moreau's *Oedipus
and the Sphinx*, Mårten Eskil Winge's *Tor's Fight with the Giants* and *The
Council of the Gods* from the Villa Farnesina — and the source button —
**Try a sample** in the web demo, **Built-in source** in the launcher and
desktop app — steps through them and comes round again. Drop a picture
onto the proof, paste one, or use **Open image…** to bring your own.

![The console in a browser, running the Riso Duotone recipe on Gustave Moreau's Oedipus and the Sphinx](docs/screenshot-console-recipe.png)

**Desktop app.** From [the latest release](https://github.com/thijnperd/dither-studio/releases/latest):

| Platform | Files |
|---|---|
| Windows x64 | `Dither-Studio-Setup-<version>.exe` installs it (per user, choose the folder, Start menu entry); `Dither-Studio-<version>-portable.exe` runs from anywhere without installing |
| macOS | `Dither-Studio-<version>-arm64.dmg` on Apple silicon, `-x64.dmg` on Intel: open the disk image and drag the app to Applications. The matching `.zip` is the asset the built-in updater uses; you do not need it for a first install |
| Linux x86_64 | Download the full Electron app as `Dither-Studio-<version>-x86_64.AppImage` and its matching `.AppImage.sha256` file. No system-wide installation is required. |

**Linux.** In the download folder, verify the checksum before running the app.
Replace `1.8.0` with the version you downloaded.

```bash
sha256sum -c Dither-Studio-1.8.0-x86_64.AppImage.sha256 &&
  chmod +x Dither-Studio-1.8.0-x86_64.AppImage &&
  ./Dither-Studio-1.8.0-x86_64.AppImage
```

If FUSE is unavailable, add `--appimage-extract-and-run` to the last command.
An AppImage integration tool can register the launcher and icon. Use the
app’s native Open dialog or drag a file onto the preview. A file
manager’s **Open With** command launches the app without loading the file.
To update on Linux, download and verify the new AppImage, then replace the old one.

**Windows and macOS.** The unsigned builds may trigger a warning. Windows SmartScreen
wants *More info ▸ Run anyway*, and macOS Gatekeeper wants a right-click ▸
*Open* the first time. A newer setup removes any older Dither Studio it finds;
presets, panel layout and tutorial progress in `%APPDATA%\Dither Studio` are
kept. A fresh install is met by the **tour**: the Learn panel comes forward with
the first lesson on screen, and **Skip**, **Exit** or `Escape` ends it for good —
*Help ▸ Take the Tour* brings it back whenever you want it. **Hide Learn** in
the panel, or unticking *Help ▸ Learn Panel*, removes the station and its jump
chip for good; the same menu item ticks it back.

**From this folder.** The launchers open the console in a Chromium app window
with a profile of its own, under `%LOCALAPPDATA%\Dither Studio`,
`~/Library/Application Support/Dither Studio` or
`~/.local/share/dither-studio` — never inside the repository. Nothing is
installed or registered, and deleting that profile resets the app.

| | |
|---|---|
| Windows | double-click [`launcher/Dither Studio.cmd`](launcher/Dither%20Studio.cmd) |
| macOS | double-click [`launcher/Dither Studio.command`](launcher/Dither%20Studio.command) (right-click ▸ *Open* the first time) |
| Linux | [`./launcher/dither-studio.sh`](launcher/dither-studio.sh), made executable once |
| Any browser | open [`launcher/index.html`](launcher/index.html) |
| Desktop, from source | `cd desktop && npm install && npm start` — Node 22.12 or newer, plus FFmpeg and ffprobe for MP4 |

Keep `launcher/` together: the launchers look for `index.html` beside
themselves.

**Keys** (desktop app):

| | |
|---|---|
| `Ctrl+O` / `Ctrl+Shift+O` | open an image / a clip |
| `Ctrl+S` / `Ctrl+Shift+C` | save the proof as a PNG / copy it to the clipboard |
| `Ctrl+D` | the next built-in source: the three paintings, in turn |
| `Ctrl+R` / `Ctrl+Shift+R` | a fresh recipe / a new seed |
| `Ctrl+↑` `Ctrl+↓` | previous / next algorithm |
| `Ctrl+←` `Ctrl+→` | previous / next palette |
| `Ctrl+T` | print with characters |
| `Ctrl+=` `Ctrl+-` `Ctrl+0` | zoom in / out / fit |
| `F1` `F5` `F11` | the guide, reload, full screen |
| `C` (hold) · `+/−/0` · `R` | compare with the source, zoom and fit, a fresh recipe |

A file dropped on the proof loads it, and `Ctrl+V` pastes an image.
[desktop/GUIDE.md](desktop/GUIDE.md) covers the window, the menus, the tutorial
and troubleshooting; [GUIDE.md](GUIDE.md) covers every control, the catalogue
and the video rules.

## Exports and privacy

| What | How |
|---|---|
| PNG | **Export** at 1×, 2×, 4× or 8× the working resolution, nearest-neighbour, so the pixel grid stays crisp |
| Clipboard | **Copy PNG** puts the current proof on the system clipboard |
| Text | **Text mode** on, then **Export .txt** — the character grid itself |
| WebM | **Record** captures silent playback in real time, capped at 60 s |
| MP4 (desktop v1.7.0 and later) | **Motion ▸ Export MP4…** renders a clip with local FFmpeg (H.264 and the first audio track as AAC) |
| Recipe | **Presets → Export JSON** writes the current settings, and Type mode beside them; importing merges them over the defaults and applies the type block when the file has one |
| Palette pack | **Color Scheme Maker → Export pack…** writes a declarative plugin package that installs through **Plugin Manager → Install from file…** |

Media processing is local. The desktop app can contact GitHub for updates
and plugin packages, and Lospec when you request a palette. No account is
required. The press works offline.

## Checks

```bash
node launcher/test.js                                        # engine tests
bash tools/check.sh launcher/index.html --expect canvas       # a page in a real browser
node tools/check-examples.js                                 # examples/ against its own manifest
node desktop/tools/sync-renderer.js --check                   # every engine copy matches launcher/
cd desktop && npm test && npm run smoke:all                   # core, tour, updater, integrity and link checks, then the full window run
```

The smoke run boots the real desktop app on a profile of its own, runs the
full in-page check set and screenshots both windows.
[DEVELOPMENT.md](DEVELOPMENT.md) has the
rest: the repository layout file by file, how the desktop shell and the startup
screen are built, how the generated [examples](examples/) set is rebuilt and
checked, the installer and the release workflow, and what every harness option
and environment variable does.

## Credits

Inspired by **Dither Boy** (Studio AAA, commercial) and by
[**dither-guy**](https://github.com/manoelpiovesan/dither-guy), an open-source
Python alternative whose pipeline shape — adjust, downscale, dither,
post-process — informed this one. The structure-aware screens follow the idea of
structure-aware halftoning and Cabral & Leedom's line-integral convolution; the
temporal rules are the classic temporal-dither choices made explicit. The
algorithms are the published classics, the palettes are hardware facts, and this
implementation is original JavaScript: no code was copied from any of them.
[SOURCES.md](SOURCES.md) records where every feature, table and palette came
from. Not affiliated with any project named here.

Dither Studio is © 2026 Thijn Köhne, under the [BSD 3-Clause licence](LICENSE).

More tools at [thijnperd.github.io](https://thijnperd.github.io/).
