# Changelog

What changed, newest first. The number that matters is the desktop app's:
`desktop/package.json` carries it, and a `v<version>` tag has to match it or the
build stops before it packages anything.

The release notes on GitHub are read from the section for the tag — the
`release` job in [`.github/workflows/build.yml`](.github/workflows/build.yml)
extracts it with `awk` — so the release page and this file cannot drift apart.
A tag with no section here fails the build instead of publishing an empty
release page; that is deliberate.

## 1.8.0 — Motion anchors and print tools (2026-12-27)

- **Choose where the pattern sits.** In **Motion**, keep the grid on
  **Screen** or use **Transform** to match a known pan or rotation. Enter
  speeds and a pivot for one rigid 2D motion across the entire frame.
  Ordered and Stochastic presses support both anchors on clips and webcams.
  There is no automatic tracking or mesh UV data. Motion continues through cuts.
- **Compare anchors and noise.** Follow the pink dots on a moving tile,
  then compare Frozen and Shimmer on a fixed grid. Temporal dither stays
  independent of the anchor. The defaults remain Screen and Shimmer.
- **Scrub a clip.** Seek by frame in files with a known duration, edit
  a paused frame and save it as a PNG. JSON recipes retain your motion
  settings. See the [Motion guide](https://github.com/thijnperd/dither-studio/blob/v1.8.0/GUIDE.md#6-video-mode).
- **Prepare a plate with Ink Trap.** Spread or choke one ink along a
  neighbouring ink, inspect the changes and save a full-size positive PNG.
- **Compare nine proofs with Contact Sheet.** Choose three algorithms and
  three brightness, contrast or gamma settings for a labelled PNG. Both
  print tools are available from **File ▸ Plugin Manager…**.
- **Switch plugins.** Use **File ▸ Switch Plugin…** (Ctrl+Shift+P or
  Cmd+Shift+P) to search enabled plugins by name, purpose or category.
  The manager can also filter, disable and re-enable installed packages.

**MP4 export with source audio** still requires a separate installation of
FFmpeg with libx264 and AAC support. Put both `ffmpeg` and `ffprobe` on your
PATH and restart the app. Silent WebM recording works without them.
[Desktop setup guide](https://github.com/thijnperd/dither-studio/blob/v1.8.0/desktop/GUIDE.md#8-clips-webcams-and-recording).

## 1.7.0 — MP4 export with source audio (2026-12-26)

- **Export a clip with sound.** Choose **File ▸ Open Clip…**, set the frame
  rate and temporal dither in **Motion**, then choose **Export MP4…**.
  The desktop app renders the full clip as H.264 at the working size.
  It copies the first audio track if it is AAC and converts other audio to
  AAC. Silent clips stay silent.
- **Follow the export.** Progress shows how much of the clip has been
  rendered. Cancel without replacing an existing file. The app also
  protects the source clip from being overwritten.
- **Set up MP4 export.** Install FFmpeg with libx264 and AAC support, put
  both `ffmpeg` and `ffprobe` on your PATH and restart Dither Studio.
  These tools are separate from the app. See the [desktop setup guide](https://github.com/thijnperd/dither-studio/blob/v1.7.0/desktop/GUIDE.md#8-clips-webcams-and-recording).
- **WebM recording** still captures silent playback without FFmpeg in the
  browser, launcher and desktop app.

## 1.6.0 — The Workspace Update (2026-12-22)

- **A clearer workspace.** All twelve desktop panel shortcuts fit in the
  dock. The first lesson leaves the proof visible. Both themes use clearer
  labels, larger ink swatches and slider values grouped with their units.
- **Press and Effects.** Algorithm, Palette and Seed have permanent labels.
  An empty Effects stack explains how to add the first effect.
- **Batch exports.** Follow the current file and progress, stop a running
  batch, then use **Show exports** to find the saved PNGs.
- **Web demo.** On phones, the scale, **Export PNG** button and export
  confirmation stay in view. With a keyboard, hold Space or Enter on
  **Compare** and use the arrow keys to switch update modes.

## 1.5.0 — Rendering and Performance (2026-12-22)

- **Background rendering.** The desktop editor and supported web browsers
  render still-image recipes in a Web Worker. Fast edits replace pending work
  and old results cannot paint over a newer choice. Recent results are cached.
- **Batch processing.** Choose **File ▸ Batch Process Folder…** to apply one
  recipe to a folder. Select a destination and scale, follow progress and
  stop at any time. Each run writes to a new folder. Unreadable images are
  listed at the end.
- **Engine improvements.** Gamma uses a 256-entry lookup table. The colour
  counter uses a 2 MiB bitset and skips the full scan for binary output.
- **Export consistency.** Desktop PNG export and clipboard copy draw from the
  finished proof, even while the source comparison or mask overlay is visible.

## 1.4.0 — The Workflow Update (2026-12-22)

- **Editable projects.** Save a still as a `.dither` file with its working
  image, masks, layers, palettes, Type settings, timeline and export scale.
  Use Ctrl+Shift+S for a project and Ctrl+S for a PNG.
- **Layer history.** Undo and redo mask strokes, fills, object detection,
  layer deletion, order and visibility alongside recipe edits.
- **Recipe Gallery.** Browse thumbnails generated from your image. Compare
  two recipes side by side and apply either in one step.
- **Mobile export.** The demo and browser launcher keep the PNG button
  and export scale in view on narrow screens.

## 1.3.0 — Plugins are filed by what they do (2026-12-03)

**Every package now carries a category, the studio menu groups the installed
ones under it, and the Plugin Manager labels and sorts rows by it — so a print
tool is under Print & paper instead of somewhere in one long list.**

- **Six categories, one list.** **Color & ink**, **Light & screen**,
  **Print & paper**, **Type & glyphs**, **Recipes** and **Workflow & output**
  live in `core.js` (`PLUGIN_CATEGORIES`), so the menu and the manager cannot
  disagree. All 34 packages and the catalogue carry one.
- **The menu groups them.** The **Plugins** route in the studio menu paints one
  heading per category, in that order, with a count of packages; a category with
  nothing in it is not painted.
- **The manager labels and sorts them.** Each row names its category beside the
  kind and version, rows are sorted by category and then by name, and the
  category is searchable: typing *print* keeps the print packages.
- **A category is optional.** Unknown values are dropped, and a package without
  one still installs and is filed by its kind: a preset pack under **Recipes**,
  a palette pack under **Color & ink**, a tool under **More tools**.
- **Also tagged here.** 1.2.1's Reel caption fix, which names the size of the
  GIF it saves.

## 1.2.1 — The Reel caption names the GIF's own size (2026-12-02)

**The Reel window said 1011×1462 while the GIF it saves is half width; the
caption now names the exported size.**

- The caption is built from the same width and height the encoder writes, so
  half- and third-width reels state the size of the file they produce.
- The eight-window smoke reads the Reel caption and fails if it stops naming
  that size.

## 1.2.0 — Eight tools, and recipes that carry Type mode (2026-12-02)

**Eight new plugin tools, all declarative packages that switch on app-owned
code: plates, print pages, palette rations, accessibility checks, a seal, a GIF,
a recipe shelf and a Type layout setting.**

- **Plate Separator.** One positive per ink, black where the proof uses that
  ink and white elsewhere, with each plate's coverage of the page. Save the
  labelled plate sheet as one PNG, or every positive as its own file for
  burning screens.
- **Proof Kit.** Places the proof on a print page: one, two side by side or four
  up, with an adjustable margin and gutter, crop and registration marks, fold
  marks and a slug line naming the press. Saved as a page PNG.
- **Ink Ration.** Reduces any palette to a chosen ink count by farthest-point
  colour, keeping the darkest and lightest inks, and reports the share of the
  proof each reduced ink carries. The result can be installed as a palette from
  the window.
- **Ink Check.** Every ink pair's WCAG contrast ratio, lowest first, with pairs
  under 1.5:1 flagged, plus protan, deutan and tritan previews of the proof and
  a plain-text report.
- **Chop.** An artist's seal in a square, circle or oval cut, up to three
  initials, inked from the palette or a custom colour, placed in a corner or the
  centre, stamped onto the full-resolution proof.
- **Reel.** A looping GIF of the seed drift, or of the animation timeline's
  tracks, encoded in the app: 8–48 frames at 4–24 fps, half or third size, one
  global palette taken from the first frame.
- **Recipe Shelf.** Named recipes saved on this machine, carrying the Type
  setting as well as the press settings; apply, rename-in-place by saving under
  a new name, delete with a second click, and export or import the whole shelf
  as one bundle.
- **Foundry Setting.** Margin, alignment, leading and tracking for the Type
  block, part of the recipe and identity at the defaults. Layout only: it adds
  no character sets, so it does not overlap Glyph Foundry.
- **Under the hood.** The pure parts live in `core.js` — `separatePlates`,
  `reducePalette`, `auditPalette`, `simulateCvd`, `impositionSlots` and a
  dependency-free `encodeGif` with its own LZW writer. The eight windows share
  one modal shell (`tool-dialog.js`), so each tool is its own file and no new
  markup sits in `index.html`. Node tests cover the plate maths, the ratio
  audit, the imposition geometry and a full GIF decode round trip.

### Recipes that carry Type mode, and the rune look restored

**A preset can hold the Type setting beside the dither settings, and the recipe
the light/letters split changed gets a one-click way back.**

- **Preset schema 2: the Type setting travels with the recipe.** *Presets →
  Export JSON* now writes `{ app, version: 2, settings, text }`, and a preset
  pack's recipes may carry the same `text` block: on, category, set,
  distribution, cell size, offset, injection, font, palette ink, transparent
  paper and the ink and paper colours. Import applies the block before the
  settings, so one file reproduces the characters as well as the press. A
  version 1 file is untouched: it still loads its settings and leaves Type mode
  exactly where it was, which is what every recipe written before this release
  is. Unknown keys, and values of the wrong type, are dropped at the plugin
  boundary and again when a file is read.
- **Noctua · Eclipse Scripture (Foundry).** A built-in recipe that puts the old
  rune look back in one pick: the same Sierra dither, black-and-white inks and
  vellum-amber **Neo Glow** bloom as *Noctua · Eclipse Scripture*, with Type
  mode's illuminated **Glyph Foundry** set over it in amber ink. The pack
  recipe keeps its light-only rendering, so nothing changes twice; the Foundry
  twin ships in the box rather than in a pack, so a manually installed pack
  from an older release cannot hide it. Without the Glyph Foundry plugin the
  set is not offered, and the app names the plugin instead of quietly printing
  ASCII in its place.
- **One-click restore in What's New.** The release-notes page grows a *Restore
  the rune look* row when the notes describe the light/letters split. It applies
  the Foundry recipe and reports whether the character set still needs its
  plugin. That is the page an updating user already lands on, so nobody has to
  find the recipe picker to get their **runes** back.
- **Tests and docs.** The engine suite is unchanged; the desktop core suite
  covers a preset's type block (kept, and stripped to plain values); the smoke
  run covers the built-in recipe, the restore, a version 1 file loading
  unchanged and a version 2 file round-tripping through the exporter; and the
  Help smoke checks the restore row on the What's New page. The guides describe
  the type block beside the export row, and the tour copy follows the
  twenty-sixth built-in recipe.

## 1.1.1 — Chapbook Press, Glyph Foundry, Ink Atlas and Glyphwright (2026-12-02)

**Four new plugin-backed tools for the press: relief printing, character type,
a spatial palette map and a shape library, each with its own installable
package and its own place in the window.**

- **Chapbook Press (plugin).** Five relief-print algorithms in a new
  **Chapbook** group — **Crosscut**, **Burin lines**, **Contour rules**,
  **Stipple grain** and **Relief block**. Each cuts a seeded burin screen from
  the picture's own iso-luma bands; the Press panel adds scale, luminance
  threshold, line spacing, line weight, roughness, curved outline and line
  angle. Install *Chapbook Press* from the Plugin Manager to add the five to
  the picker; the engine itself carries all 52 algorithms.
- **Glyph Foundry (plugin).** Type mode gains three distributions (Classic,
  Dither, Contour), a **Foundry** character category with rune and illuminated
  sets, injection and offset fields, four font styles, palette-inked glyphs,
  transparent or coloured paper, and cell sizes from 4–40 px. The Foundry
  category and its two sets appear when the plugin is installed. Type proofs
  export as `.txt` or as a PNG.
- **A clean split between light and letters.** **Neo Glow** keeps its four
  recipe-compatible mode ids (`ascii`, `matrix`, `cyber`, `medieval`) but now
  renders only highlight bloom and phosphor halo — no glyphs. **Glyph Foundry**
  is the sole renderer of runes, illuminated characters and Type proofs. Old
  recipes, including *Noctua · Eclipse Scripture*, load and run unchanged. The
  Neo Glow and Medieval Palettes copy no longer credits Studio AAA with the
  name **Glyph Foundry**.
- **Ink Atlas (Color Scheme Maker plugin).** The scheme maker now includes a 2D
  hue/lightness map with a connected node per ink. Drag a node, or focus it and
  use the arrow keys with Shift for a coarser step, and the palette and swatch
  strip follow. It works with generated harmonies, Lospec imports, seeded photo
  palettes and packs.
- **Glyphwright (plugin).** The shape tool now offers a 24-entry glyph shelf,
  start/end size and width, scatter with four patterns, start tone, cell and
  shape size, size scaling and jitter, plus shape-pack import/export. The six
  classic sets remain the `auto` default, so old recipes are unchanged.
- **Plugin catalogue.** Two new installable tools join the bundled catalogue
  (**Chapbook Press** and **Glyph Foundry**), the shape tool is now
  **Glyphwright**, the Color Scheme Maker summary names **Ink Atlas**, and Neo
  Glow is described as a light-only effect. The
  catalogue holds **26 packages** — 13 tools, five palette packs and eight
  preset packs. The desktop build hides plugin-owned algorithms, character
  sets, effects and dialogs until their package is installed; the web builds
  have no plugin manager and show the whole engine.
- **Warm Studio theme.** *View ▸ Warm Studio Theme* re-inks the desktop window
  in parchment, charcoal and terracotta from the same design tokens, and the
  choice is remembered per machine.
- **Tests and docs.** The engine suite covers all five Chapbook presses,
  seeded reproducibility, every Glyphwright parameter and all four legacy Neo
  Glow modes; the plugin, tour and integrity suites cover the two new packages;
  the guides, README, sources and demo metadata use the new names and the
  light/letters split.

## 1.0.2 — Verified updates, a link allowlist and one engine source (2026-11-21)

**The updater installs only a download that matches the release's published
SHA-256, external links pass an allowlist, and the three copies of the engine
are generated from one place.**

- **Updates are verified before anything runs.** The updater now fetches
  `SHA256SUMS.txt` from the same release as the asset, computes the SHA-256 of
  the downloaded file while it writes it, and compares. A mismatch, a release
  with no sums file, or a sums file with no entry for the chosen asset refuses
  the install with a message that names which of the three it was - before the
  Windows helper is spawned, before `ditto` unpacks a zip and before a disk
  image is opened. Nothing that fails the check is executed or unpacked.
- **A signing path that works when the secrets exist.** `mac.identity` is no
  longer pinned to `null`, so electron-builder signs the macOS bundle when a
  Developer ID is present, with the hardened runtime and the JIT entitlements
  Electron needs (`desktop/build/entitlements.mac.plist`); the build job turns
  on `mac.notarize` when Apple credentials are in the repository secrets. The
  Windows job signs both exes when a certificate secret is present. With no
  secrets the builds are unsigned exactly as before, and the release notes say
  which case a downloader is in.
- **External links go through an allowlist.** `window.open` no longer forwards
  any `http(s)` URL the renderer asks for. The project's own GitHub pages, its
  web build, its publicity site and Lospec open directly; anything else asks
  first; and a link that is not `http(s)` - `file:`, `javascript:`, `data:`,
  credentials in the authority - is refused outright. The same gate covers the
  renderer's `openExternal` IPC.
- **One engine source.** `launcher/dither.js` (with `video.js` and
  `samples.js`) is the only place the engine exists.
  `desktop/tools/sync-renderer.js` writes the desktop and demo copies from it,
  `npm run sync` does it on demand, `npm run build` does it before packaging,
  and `--check` verifies both targets in CI. All 47 algorithms are unchanged
  and the three copies are byte-identical.
- **A first impression with a picture.** The README now opens “What it does”
  with a proof the app made (`examples/council-yliluoma-ega.png`) and one
  sentence saying what the program is, above the algorithm list.
- **The publicity page pays 448 KB for its first scroll, not 8.4 MB.** The
  opening eight seconds of the film now have their own encodes
  (`film-intro-scrub.mp4` at 448 KB, `film-phone-intro-scrub.mp4` at 321 KB,
  both keyed every 12 frames). The full forty-second encode is requested only
  when the playhead reaches seven seconds and takes over once it can draw, on
  the same clock, so the handover is invisible. Poster-first paint, the skip
  link and the reduce-motion path are unchanged, and a skip now guarantees the
  full film is never requested.

## 1.0.1 — Mask fill tools & full-image post-mask effects (2026-11-20)

**Faster mask refinement and full-image effects stacked after all object masks.**

- **Fill masks.** Added an interactive **Fill mask** bucket tool (`bucket-droplet` icon) to the Layers tool grid — click inside any painted outline or unmasked region to flood-fill it solid (`Alt+Click` erases a contiguous region) — plus one-click **Fill holes**, **Fill all**, and **Clear mask** actions on the active object layer.
- **Full-image effects after all masks.** Added a dedicated **Full image (after masks)** (`Post`) layer at the top of the Layers stack (plus a **Full-image FX** shortcut in Layers and a **Full image** switcher banner in the Effects panel). Any effects or glow added there run across the entire composited proof *after* all object masks have been blended, while individual object layers remain cached and independently editable.

## 1.0.0 — Layers, object detection, no-dither passthrough & Studio AAA inspired collection (2026-11-20)

**The 1.0.0 public release: per-object multi-algorithm Layers & Object Detection, a No dither original-image passthrough, three new effect plugins, five inspired palette packs, and three new artist-inspired preset packs.**

- **Layers & Object Detection mode.** A new **Layers** station (`Ctrl+L`, plus a stack button in the tool rail) brings offline object segmentation and per-object compositing into the workbench. Click **Detect objects** to segment foreground subjects automatically, use **Pick object** (click on the proof; `Shift` adds, `Alt` subtracts) for smart colour-region selection, or refine masks with **Paint mask** and **Erase mask**. Every layer owns its own independent algorithm, palette, tone, detail, effects stack, glow, opacity, feathering and mask inversion — so you can dither only a single subject over an untouched original background or combine completely different algorithms across separate objects. Exports (`Export PNG` / `Copy PNG`) always composite cleanly without the interactive mask overlay.
- **New algorithm: No dither (original image).** Added `none` to the core engine (47 algorithms total) so continuous source images can pass straight through the pipeline without quantization while keeping tone grading, pixel chunking, effects, glow and Layers compositing live.
- **Three new effect plugins (25 effects total).**
  - **Modulation Lines** (`modulation-lines`) — brightness-driven CRT oscilloscope & Rutt-Etra scanline deflection in `Waves`, `Vertical`, `Contour` and `Orb` modes.
  - **Neo Glow** (`neo-glow`) — high-contrast luminous ASCII, Matrix, Cyber and Medieval glyph overlays with phosphor bloom (reworked into a light-only bloom in 1.1.1).
  - **Paper Distress** (`paper-distress`) — organic printer-trash & photocopy degradation in `Photocopy`, `Parchment` and `Halftone tear` modes.
- **Five Studio AAA–inspired palette packs (25 new palettes).** Bundled as declarative `palette-pack` plugins in the Plugin Manager, each clearly marked as inspired by Studio AAA's free Dither Boy downloads: **Inspired: Paradise Palettes**, **Inspired: Spooky Halloween**, **Inspired: Moody Matrix**, **Inspired: Autumn Palettes**, and **Inspired: Medieval Palettes** (5 curated palettes per pack).
- **Three new artist-inspired preset packs (24 bundled packages total).** Added **Inspired: Retro Noctua**, **Inspired: Dread.jpg Punk**, and **Inspired: Allan Parker Marathon** alongside the existing five packs, plus seventeen official Tabler outline icons across the Layers tools, new plugins and packs.
- **Adaptive Crepuscular Rays (v1.2.0).** Upgraded Crepuscular Rays with highlight-aware adaptive thresholding and full-reach volumetric marches so shafts stay crisp and dramatic across both sparse dark-ground silhouettes and bright full-frame artwork.

## 0.7.1 — Rebuilt Crepuscular Rays, Epsilon Glow & plugin upgrades (2026-11-20)

**Volumetric outward light shafts, Dither Boy–inspired Epsilon Glow, canvas origin picking, and sharper effect plugins.**

- **Crepuscular Rays rebuilt from the ground up.** Fixed the radial march direction so bright pixels and thin 1-bit dither lines now cast true outward volumetric shafts away from the light origin while empty pockets stay velvety black (with Interleaved Gradient Noise jitter to prevent radial banding). Added four lighting modes — **Euphoria** (blazing icy-white core, orchid-violet inner halo, rose-magenta shafts, cool indigo chromatic rim, and a vertical anamorphic flare with a 4-point star glint), **Prismatic** (RGB chromatic radial dispersion), **Source light** (artwork-coloured zoom rays), and **Solar** (warm golden god rays).
- **New plugin: Epsilon Glow.** Inspired by Studio AAA's Dither Boy glow workflow, `epsilon-glow` adds a thresholded, dither-preserving two-octave bloom and chromatic halation pass in four modes (**Euphoric aura**, **Classic bloom**, **Film halation**, and **CRT phosphor**) so 1-bit and retro dither dots radiate atmospheric light without washing out dark grounds.
- **New preset pack: Euphoria & Light.** Three original recipes (`Euphoria · Radiant Aura`, `Euphoria · Prismatic Drift`, and `Euphoria · 35mm Halation`) pairing Crepuscular Rays and Epsilon Glow for instant dramatic proofs.
- **Upgrades and fixes across every effect plugin.** Fixed a bug in **Shape Press** where `Cross stitch` ignored cell luminance, and added **Diamond** and **Rings** shape modes (six modes total). Upgraded **Phosphor Mask** with luminance compensation, bright-pixel phosphor halation, and an arcade **Slot mask** mode. Upgraded **Riso Misprint** to subtractive ink overprint with **Teal & amber** and **Crimson & ink** plates. Expanded **Guilloche Plate** with **Banknote waves** and **Orbital** engraving modes.
- **Better plugin UX and canvas origin picking.** Added a crosshair **Pick** button beside `Origin X/Y` on Crepuscular Rays and Guilloche Plate so you can click or drag directly on the proof to place the light or rosette centre (plus double-click on origin sliders to reset). Fixed clicking effect plugins in the Studio Menu so they immediately join the stack and open the Effects panel, added a one-click **Use** button on installed packages in the Plugin Manager, and preserved tool `modes` lists during plugin validation.

## 0.7.0 — Accessible workbench and UI polish (2026-11-20)

**A sharper instrument panel: full keyboard navigation, higher contrast, and faster everyday controls.**

- **Higher contrast and clearer focus.** Muted labels, hints, and control borders now clear WCAG AA contrast across every dark surface, with `@media (prefers-contrast: more)` and Windows High Contrast (`forced-colors`) support so focus rings, separators, mask icons, and palette swatches remain legible in every display mode. Every interactive control uses a real `:focus-visible` outline and meets the 24×24 px minimum target size.
- **Full keyboard and screen-reader architecture.** Added a `<main>` workspace landmark and skip link, WAI-ARIA roving tabindex on the menu bar (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End`, including submenu navigation and `Escape` focus return), roving tabindex on the vertical tool rail and update-mode radiogroup, accessible names on every icon-only stepper and row action, and keyboard-operable Compare and saved-file receipt buttons.
- **Unified modal containment.** All seven modal windows now share one modal layer (`modal.js`) that marks the background workspace `inert` while open, traps Tab focus, prevents bare keys (`R`, `C`, `+`, `−`, `0`) and accelerators from leaking behind dialogs, requires both press and release on the backdrop to dismiss, and places a consistent close (`×`) button in every dialog header.
- **Faster everyday controls.** Added Undo and Redo buttons to the options bar, double-click to reset any slider (with modified values highlighted in accent blue and per-station Reset buttons for Tone, Detail, Glow, and Effects), live percentage readouts in the effects stack, click-to-copy hex chips on palette swatches, `Ctrl+Wheel` zoom and click-to-toggle `Fit`/`1×` zoom, and `Source`/`Proof` edge badges during split compare.
- **Better dock ergonomics and typography.** The panel dock is now resizable (280–460 px, drag or arrow keys, double-click to reset), its tab strip scrolls horizontally with the mouse wheel and fades cleanly at overflowing edges, active stations show an accent dot on their tab and header, and multi-line guidance in the tour card and panel hints uses the UI sans-serif font for easier reading. The Learn lesson list is height-bounded so Source and Press stay in view on boot, and the Command Palette shows palette swatches and shortcut keycaps alongside match counts.
- **Smaller fixes.** Fixed the tutorial coach mark's trailing scroll throttle so the spotlight settles cleanly after smooth rail scrolls, silenced live-region spam during continuous video and animation playback, and enabled `willReadFrequently` on the canvas contexts to eliminate Chromium readback warnings.

## 0.6.1 — Rays, riso, phosphor and guilloche (2026-11-13)

**Four new effect plugins, and a light origin you can place.**

- **Crepuscular Rays.** A new stack effect gathers the proof's bright areas
  outward from a movable origin into seeded light shafts, with a white-violet
  core. Its two Origin sliders place the source anywhere from a figure's chest
  to a point outside the frame; the value is stored as a percentage so it
  survives every export scale and appears in presets and JSON.
- **Riso Misprint.** Two rotated halftone plates, a deliberate registration
  slip and a warm paper stock, with Duotone and Black ink modes.
- **Phosphor Mask.** Cosine scanlines, an RGB triad and a little chroma bleed,
  with Aperture grille and Shadow mask variants.
- **Guilloche Plate.** Five outer and four counter-rotating inner banknote
  rosettes, engraved in light or dark ink around its own movable origin. The
  deliberately niche one.
- **The effects stack counts twenty-one.** The new effects join Shape Press as
  plugin-gated tools in the bundled catalogue, which now carries eleven
  packages: seven tools and four preset packs. Their package icons are the
  official Tabler outline marks (`sun`, `copy`, `device-tv`, `rosette`).
- **Provenance and checks.** The ray gather follows GPU Gems 3 ch.13, the riso
  screen the PostScript halftone model, the phosphor formulas Lottes' fast CRT
  shader, and the guilloche the hypotrochoid family; the longer notes are in
  `docs/effects-research.md`. The engine, desktop core, tour and plugin smoke
  suites cover the effects, their modes and the origin control.

## 0.6.0 — The studio menu and the guide (2026-11-13)

**One menu for the studio's surfaces, and one Help window that holds the manual.**

- **The Studio menu.** The rail's new first tool (also *View ▸ Studio Menu…*,
  `Ctrl+Shift+M`) opens four shelves: Plugins, Effects, Presets and Color
  Schemes. Each plate counts what is there before you open it. Effect switches
  change the live stack, recipes and saved schemes apply in one pick, and
  plugin rows start their tool instead of opening the manager: Ink Extractor
  and Color Scheme Maker open their dialogs, Shape Press joins the effects
  stack, and packs open the shelf they feed.
- **The menu looks like the rest of the press.** Flat panels, the app's
  monospace type and uppercase titles replace the gradient cards and the
  web-style copy. Hover and selection no longer move or scale the plates.
- **Help is the manual now.** *Help ▸ Dither Studio Guide* (F1) reads the
  shipped guide inside the Help window, parsed into searchable sections, instead
  of handing it to an external editor. The keyboard page is editable: press
  **Change** and then the combination; `Ctrl+?` (`Cmd+?` on a Mac) opens it.
  *Check for Updates* opens the About page with the check, progress and release
  notes in view, and *Help ▸ Learn Panel* is a single tick that hides or shows
  the Learn station.
- **The supplied icon set reaches the whole window.** The rail, steppers,
  effect controls, find fields and Help now use the Tabler-style masks that ship
  in `src/assets/icons/`, with their license beside the app.
- **The tour has eleven lessons.** A Studio menu lesson joins the first proof,
  the press and the rest; animation is covered too. A seed track on a fixed
  ordered or formula screen now drifts the screen itself, and a diffusion press
  says the track has nothing to move instead of pretending.
- **Animation exports are seekable.** WebM takes now carry their real duration,
  so players can scrub and report the length rather than treating the file as
  broken.
- **Smaller repairs.** The dock's spyglass opens the command palette again; the
  Studio menu footer no longer carries the "all changes stay on this machine"
  line or its green dot; and the "studio index" name is gone from the tour and
  the documentation.

## 0.5.1 — Schemes you can keep (2026-11-13)

**A manager for saved color schemes, and recipe pickers grouped by origin.**

- **Manage saved color schemes.** *File ▸ Manage Color Schemes…* lists every
  palette saved from the Color Scheme Maker or imported from a file. Rename one
  in place, reopen it in the maker (Save changes keeps the same palette, even
  after a rename), or delete it with a second confirmation. Built-in and
  plugin-owned palettes are not listed; deleting the selected scheme falls back
  to black and white.
- **Recipes grouped by origin.** The Presets picker now leads with **Built-in
  recipes** and puts each installed preset pack under its own alphabetised
  heading. Installing or removing a pack rebuilds the picker without duplicating
  options.

## 0.5.0 — Schemes that travel (2026-11-13)

**Lospec import, image-seeded schemes, a safety meter and shareable palette
packs.**

- **Lospec in one field.** The Color Scheme Maker now takes a Lospec palette
  link or slug (or its `.json`), fetches it through the main process, and loads
  the inks. Paste palette JSON or a plain hex list instead and the same field
  reads it. The fetch accepts only `lospec.com/palette-list/…` and is bounded;
  no downloaded code is involved.
- **A scheme from the open image.** *Seed from image* asks the installed Ink
  Extractor for the open photo's inks and fills the draft with them, leaving the
  locks and the rest of the drafting table alone.
- **A safety meter under the swatches.** It reports the smallest tone step, the
  widest contrast and whether the inks run dark to light, and marks a too-tight
  or duplicated pair **Muddy** before it lands in the palette menu.
- **Palette packs you can share.** *Export pack…* writes the draft as a
  declarative `palette-pack` plugin. The Plugin Manager can install one from a
  local JSON file; removing the pack removes its inks and falls back to the
  built-in palette if it was selected. Still JSON, never JavaScript.
- **Schemes now hold up to 32 inks**, so the larger Lospec lists fit without
  being cut to twelve. The manager also labels palette packs alongside preset
  packs and functionality tools.

## 0.4.0 — The press moves (2026-11-13)

**A timeline for stills, data-only plugins, and more inks and recipes.**

- **Animate a still.** *Effects ▸ Animate the Still* opens a timeline under the
  proof: 1–12 seconds at 6–30 fps, tracks for eleven settings (strength, seed
  drift, screen shift, threshold, pixel size, brightness, contrast, saturation,
  hue, glow radius, glow intensity), four eases and independent track slices.
  Scrub the playhead, loop playback, and export the take as a WebM. Closing the
  timeline returns the still at the frame you stopped on.
- **Plugins are declarative packages.** *File ▸ Plugin Manager…* fetches a JSON
  catalogue over HTTPS from this repository, falling back to the copy bundled
  with the app when GitHub is unreachable. Installing a package stores it on
  this machine; removing it takes it away. There is no `eval`, no `Function`, no
  `import()` and no downloaded JavaScript at all.
- **The first three plugins.** *Ink Extractor* pulls a palette from the open
  image with CINS, median-cut, octree or polarity clustering. *Shape Press* adds
  a barcode, cross-stitch, halftone or bitmap effect and stays hidden from the
  picker until its package is installed. Preset packs add whole recipes;
  the catalogue ships with Niko's Glitch Universe, Caroline's Undead Dithering,
  2_s0ur's Broken Signal and **Dreamy Cyberpunk**, adapted from Studio AAA's
  Dither Boy download.
- **Thirty ink sets.** The Cyberpunk palette download adds Breach (6 inks),
  Acid (12) and Holo (12), quoted from the pack and recorded in `SOURCES.md`.
  Breach is the set the two Dreamy Cyberpunk recipes use.
- **The demo says what it is.** On a desktop the web demo is a shop window: six
  recipes, no plugin manager and no custom palette import, with a route to the
  download. On a phone or tablet it unlocks all 27 recipes (the 25 built-ins
  plus the two Dreamy Cyberpunk recipes) and every palette, because the desktop
  app does not run there. The demo also keeps plugin-owned effects out of its
  stack, since it cannot install them.
- **Smoke checks are selectable.** `npm run smoke` is now a fast boot check;
  `npm run smoke:plugins`, `npm run smoke:animation` and `npm run smoke:quick`
  test one area, and `npm run smoke:all` is the full in-page set. The CI and
  release jobs run the full suite, and the focused suites skip the splash.
- The desktop guide covers the Plugin Manager, the Ink Extractor, Shape Press
  and the animation timeline; the README and palettes guide carry the new
  counts and the demo's rules.

## 0.3.2 — Your own inks (2026-11-12)

**Import a palette, undo a recipe change, and split the proof against its source.**

- **Custom palettes.** File ▸ Import Color Palette… opens a paste-first import
  window. It reads a JSON array of hex colours, a `{ "name", "colors" }`
  object (including Lospec-style exports), RGB triples, or a plain hex list —
  `#rrggbb`, `#rgb`, separated by commas, spaces or lines. Choose a `.json`,
  `.hex` or `.txt` file instead of pasting if you prefer. The ink strip previews
  the result before it is committed.
- **Imported palettes stay put.** Two to 64 distinct colours, named and saved in
  the app's local settings. They join the palette picker, the Press menu and
  Find, and are selected when they arrive. Re-importing the same name updates
  that palette in place rather than adding a duplicate. The engine's palette
  lookup and mixing-plan caches are rebuilt when an import replaces one.
- **Undo and redo the recipe.** `Ctrl+Z` / `Ctrl+Shift+Z` walk an 80-step
  history of algorithm, palette, every slider, the effect stack and the text
  settings. A slider drag is one step; loading a new image starts a fresh
  timeline. The Edit menu, Find and the Help reference carry the same verbs.
- **Split compare.** View ▸ Split Compare keeps the source and the proof on
  screen together with a draggable divider. Arrow keys and Home/End move it
  from the keyboard. It is a view only, so exports still contain the proof
  alone, and it is disabled while a clip is playing.
- **A clearer reading line.** The smallest labels and hints are 12px now, and a
  dimmed line is 0.88 rather than 0.72 opacity, so station notes and the quality
  hint hold their contrast on the dark panel. The dock hint is shortened to fit
  at that size.
- The desktop guide covers the importer, the history and the split view.

## 0.3.1 — A clearer reference (2026-11-12)

**Help is a proper window now, and the station arrows turn on their own centres.**

- **One Help window, in the press's own language.** Help ▸ Keyboard Shortcuts,
  What's New and About now open pages in a single searchable Dither Studio
  window. A grouped page list, a search field over every row, Escape, a Tab trap
  and focus restoration replace the native message boxes. The page behind it
  holds still while the window is up.
- **What's New reads the shipped changelog.** Release notes are laid out as
  paragraphs and bullets, and after an update the same page opens once by
  itself. Markdown emphasis and links no longer leave stray asterisks behind.
- **The effect catalogue is alphabetical.** The effect picker, the Effects menu
  and the command palette all read A–Z. The active stack keeps its own order,
  because the stack order is part of the render. Palettes, recipes, character
  ramps and tone maps are sorted too; None stays first for tone maps.
- **The title-bar magnifier opens Find.** It opens the `Ctrl+K` command palette
  rather than the File menu, with its title and accessibility shortcut matching.
- **The GitHub mark is on the press.** The web demo's footer and the Help
  window's footer open the author's GitHub profile, so the build, the site and
  the source are one click apart.
- **The station arrows rotate around their centres.** Each header caret is now
  a 10×10 SVG chevron centred inside its viewBox. Folding a station no longer
  swings the arrow around an off-centre point in the font's glyph box.

## 0.3.0 — Keep the press current (2026-11-12)

**The app can update itself now, and the press has more to try.**

- **Updates come from this repository's GitHub releases.** Help ▸ Check for
  Updates asks GitHub for the latest release, compares it with the version on
  disk, and downloads the asset built for this machine. On Windows the setup
  runs silently after the app closes and starts the new version; on macOS the
  zip replaces the app and reopens it. A failed check is silent on launch, so
  an offline press is still an offline press.
- **What's New is part of the app.** Help ▸ What's New, and a one-time dialog
  after an update, read the matching section of this changelog. The app remembers
  which version it last opened, so the notes appear when a release lands and
  not on every start.
- **The overlapping-save race is fixed.** Two saves that asked for the same
  path could truncate each other, which is what made the Windows Ctrl+S smoke
  check see a zero-byte proof. Every save now lands in a sibling temporary file
  and is renamed into place, so the last finished proof is the whole proof.
- **The tutorial can be hidden completely.** Learn ▸ Hide (or Help ▸ Hide the
  Tour Completely) removes the Learn station and its jump chip and stops the
  intro. The choice is stored with the lesson progress; Help ▸ Show the Learn
  Panel brings it back. Reset still starts from a clean slate.
- **More palettes:** Sweetie 16, Endesga 16 and Nord, bringing the catalogue to
  **27 palettes**. Sources are recorded in `SOURCES.md`.
- **More effects:** Tape tracking (horizontal bands slip and tear) and Channel
  roll (red, green and blue rotate through each other), bringing the stack to
  **15 effects**.
- **More tone filters:** Selenium and Oxide. There are now **13 tone-map
  entries**: eleven ready grades, None and Custom.
- **More recipes:** Sweetie Postcard, Nordic Fog, Tape Deck and Channel Drift,
  four new presets that use the new palettes and effects. The desktop app and
  the web demo now offer **25 recipes**; the frozen launcher keeps its 21.
- **The macOS release also builds a zip** beside the two disk images. The zip is
  what the built-in updater replaces the `.app` with; the disk images remain the
  normal first-install download.
- **Docs and publicity follow the build:** README, GUIDE, the desktop guide,
  source credits, the project site and its catalogue counts now describe the
  updater, the hidden tutorial and the larger catalogue.

Neither executable is signed. Windows SmartScreen may warn on a first run
(More info ▸ Run anyway); macOS Gatekeeper may require right-click ▸ Open, or
allowing the app in System Settings ▸ Privacy & Security.

### Also in the repository

**A folder of examples you can rebuild.** [`examples/`](examples/) holds twelve
proofs of the app's own output — a zine's single ink, the Commodore 64's palette,
a pixel-sorted proof, the whole effects stack, type mode set in characters —
each drawn from the three paintings that ship inside the app and each captioned
with the recipe behind it. They come from the built-in sources rather than from
`inbox/`, so `node tools/make-examples.js` regenerates every one of them from a
clone and lands on the same bytes; the recipes carry no seed, and a rerun here
produced identical files.

[`examples/index.html`](examples/index.html) shows the set as a contact sheet —
one self-contained page, no server and no network, each proof opening at full
size. The generator writes the page, the manifest and the README's table from one
list, checks every recipe against the app's own catalogues before it draws, and
refuses to draw a setting the app does not have;
[`tools/check-examples.js`](tools/check-examples.js) then checks the four against
each other in Node, which is what `test.yml` runs.


## 0.2.5 — 2026-11-04

**The window is navigable now.** Eleven panels used to wrap onto three rows of
tabs and push the proof down the stage; they are one row that scrolls, with a
filter beside it, and a station's header stays pinned while its body moves.
`Ctrl+K` opens a palette over everything the console can do — algorithms,
palettes, recipes, panels, exports — so a setting can be reached by typing its
name instead of hunting for the knob.

**The source row has a picker of its own.** The one button that stepped to the
next built-in painting is now a preview strip with previous and next, which is
what the three paintings always needed.

Also in this version: tooltips on every rail control, and two geometry faults
fixed — a dock column that would not shrink its last track, and `overflow: clip`
letting the panel list scroll the whole stage. The launch film is in the
repository ([`publicity/`](publicity/)) but not in the package: every frame of it
is either the real window, captured through the app's own harness, or the
engine's own output.

## 0.2.4 — 2026-10-13

**The release job attaches the installers again.** The job that fills a tag's
release page reads its notes out of this file, and it ran with no checkout: for
`v0.2.3` both platform builds succeeded — the Windows setup, the portable exe
and both disk images were built — and the step that would have attached them
stopped with `awk: cannot open CHANGELOG.md`. It checks the tree out now, and
this version is the download that carries what `v0.2.3` built.

Nothing in the app changed since `v0.2.3` — the same console, the same engine,
the same three built-in sources. The only file touched is the workflow, which is
not part of the package; the version stamp and the file names are the
difference.

## 0.2.3 — 2026-10-13

**The generated demo scene is gone.** Every build used to cycle three paintings
and then a picture drawn in code — ridges against a dusk sky, three clouds, a
sun and its reflection broken across water. That image is deleted: `drawDemo()`
and its helpers are out of the shells, and the built-in sources are now the three
paintings in `samples.js` and nothing else. Stepping past the last one comes
round to the first. The Source panel's own control, `Ctrl+D` and *File ▸
Built-in Source* all still walk the table. If `samples.js` were ever left out of
a build, the status line says there are no built-in sources rather than drawing
something the app no longer has.

**The tool rail wears a real icon set.** The eight buttons down the left edge are
[Lucide](https://lucide.dev) glyphs instead of hand-drawn paths: a folder for
*Open image…*, an image for the built-in sources, an eye for *Compare*, a shuffle
for a fresh recipe, and webcam, video, record and preset marks after them. They
are inlined rather than fetched, so the window still needs no network, and they
are drawn at a 1.6 stroke so an 18 px render keeps the 1.2 px weight the rest of
the chrome is drawn at. The licence is ISC; its notice ships as
[`desktop/LICENSE-LUCIDE.txt`](desktop/LICENSE-LUCIDE.txt) and is recorded in
[`SOURCES.md`](SOURCES.md).

**Releases carry their installers again.** `v0.2.2` was tagged while
`desktop/package.json` still said `0.2.1`, so both build jobs stopped at the
tag/version guard and the release page went out with no files attached. The
version and the tag agree now, the tag guard is joined by one that refuses to
ship a version this file has no section for, and the notes below are what the
release page shows.

## 0.2.2 — 2026-10-13

**Every build opens on a painting.** The first thing on the stage used to be the
generated scene; now the built-in sources come first and the generated scene is
the last stop of the cycle. Three public-domain paintings travel inside each
build as data URIs — Gustave Moreau's *Oedipus and the Sphinx*, Mårten Eskil
Winge's *Tor's Fight with the Giants* and the Villa Farnesina's *Council of the
Gods* — because a console opened from `file://` may not read pixels back out of a
local file: drawing one into a canvas taints it and `getImageData` throws. One
table serves all three builds, written by `desktop/tools/sync-renderer.js` for
the desktop and carried inside `demo/` for the Pages site.

**The Source panel's control was renamed** from *Demo scene* to *Built-in
source*, in the panel, the tool rail, the menu and the tooltip, so the name says
what it does.

**This release page shipped with no installers, and has since been withdrawn** —
the absent files were the whole page. 0.2.3 is the download to take.

## 0.2.1 — 2026-10-13

**macOS disk images.** The build workflow now packages macOS beside Windows:
`Dither-Studio-<version>-arm64.dmg` for Apple silicon and `-x64.dmg` for Intel,
both unsigned.

**The tutorial can be skipped.** A learner who did not ask for the tour gets a
*Skip* on the card, which exits and folds the Learn station away; **Take the
Tour** brings the station back and starts the first unfinished lesson.

**The installer is built here.** `npm run build` runs the checks and then
packages, and an upgrade clears the previous build out of the install directory.

## 0.2.0 — 2026-10-13

**The guided tutorial.** Ten lessons, one per station, with a coach mark that
points at the control a step names and waits while it is used. **Show me**
performs the step, a step the app already satisfies is ticked off by itself, and
progress is remembered across launches.

**The launcher has a home of its own** in `launcher/`, so the shared engine, its
tests, the sample table and the three no-install app-mode launchers live
together.

## 0.1.4 — 2026-10-10

**Leaner insides.** The desktop shell stopped keeping copies of its own helpers:
`src/renderer/core.js` and `src/renderer/app.js` are the desktop's own core and
shell, and each repeated idea — the alpha-behind class, a slider's fill, the
*is this window still alive?* guard, the open and save routes, both Help dialogs
— has one home instead of several. Nothing about the picture changed.

## 0.1.3 — 2026-10-09

**The app icon is the app's own mark again**, the 512 px proof generated by the
app's own press, so the taskbar, the window and the installer share the mark the
web builds use. **The caption bar's system mark is a search eyeglass**, drawn as
strokes. The web demo got the splash screen in the same pass.

## 0.1.2 — 2026-10-09

**Submenus are usable with the mouse again.** Every menu row closed *all*
submenus the moment the pointer entered it, including the rows inside a submenu,
so a submenu vanished exactly as you moved onto one of its items. Closing is
relative now — a row closes the submenus deeper than the box it lives in, never
its own.

## 0.1.1 — 2026-10-08

**The startup screen is Michelangelo's own hands.** Adam's arm reaches in from
the left, God's from the right, and at the touch of their fingertips Adam is
dithered — his own pre-screened image revealed over the painted one — and starts
to glow while God stays painted. It plays now: every launch before this one froze
the splash on its first frame.

## 0.1.0 — 2026-10-06

**The first release.** Dither Studio as a desktop app: the same engine the web
builds run, in a window of its own — eight menus over the whole catalogue, the
Photoshop-shaped rail and dock, native open and save dialogs, and the startup
screen. Windows, 64-bit, installer and portable.
