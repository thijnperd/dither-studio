# Dither Studio — how it is built, packaged and checked

This is the engineering half of the documentation. The front door — what the app
does, what it looks like, how to get it — is [README.md](README.md); using the
console is [GUIDE.md](GUIDE.md), the desktop window is
[desktop/GUIDE.md](desktop/GUIDE.md), and where every algorithm, table and
palette came from is [SOURCES.md](SOURCES.md), and what changed in each desktop
version is [CHANGELOG.md](CHANGELOG.md). What follows is the repository
itself: the layout, the desktop shell, packaging, the startup screen, the
performance budget, and every check that ships with the app.

## Repository layout

| Path | What it is |
|---|---|
| [`launcher/`](launcher/) | the **launcher** build, self-contained: the page (`index.html`, `style.css`, `app.js`, `video.js`, `samples.js`), the engine master (`dither.js`) and its tests (`test.js`), the three launchers, `manifest.webmanifest` and `icons/` |
| [`launcher/dither.js`](launcher/dither.js) | the engine: screens and masks, standard and plugin screens (including `none` passthrough), palettes, mixing plans, adjustments, tone maps, alpha, 25 effects, glow, video temporal rules, `process()`. DOM-free, shared by all three builds |
| [`launcher/samples.js`](launcher/samples.js) | the built-in sources the Source panel steps through: three public-domain paintings inlined as data URIs, so no build has to fetch anything and a console opened from `file://` still gets real pixels. Shared by all three builds |
| [`launcher/test.js`](launcher/test.js) | the engine's Node tests |
| [`launcher/Dither Studio.cmd`](launcher/Dither%20Studio.cmd), [`launcher/Dither Studio.command`](launcher/Dither%20Studio.command), [`launcher/dither-studio.sh`](launcher/dither-studio.sh) | the app-mode launchers (Windows / macOS / Linux) |
| [`launcher/manifest.webmanifest`](launcher/manifest.webmanifest), [`launcher/icons/`](launcher/icons/) | installable-app metadata and the generated mark |
| [`tools/make-icons.js`](tools/make-icons.js) | regenerates `launcher/icons/` through the app's own core |
| [`tools/inbox.js`](tools/inbox.js) | lists what is waiting in `inbox/`, with each capture's format, bytes and pixel size |
| [`tools/make-examples.js`](tools/make-examples.js) | rebuilds [`examples/`](examples/) — the proofs, the contact sheet, the manifest and the README's table — by driving the launcher build in a real browser |
| [`tools/check-examples.js`](tools/check-examples.js) | checks that folder against its own manifest in Node; `test.yml` runs it |
| [`tools/`](tools/) | optional browser-check harness (`check.sh`, `browser-check.cjs`); Playwright is a global tool, never a dependency |
| [`demo/`](demo/) | the **maintained** web demo published to GitHub Pages: its own shell, palette, splash, favicon and icons |
| [`desktop/`](desktop/) | the **active** Electron build, in its own folder with its own dependencies |
| [`docs/`](docs/) | the screenshots in this file, the README and the guides |
| [`examples/`](examples/) | twenty-five generated proofs of the app's own output, with the contact sheet that shows them, the manifest that describes them and the README list that mirrors it |
| [`inbox/`](inbox/) | where a new capture waits to be developed into `docs/`; the folder ignores its own contents, so nothing dropped in it can reach a commit |
| [`.github/workflows/`](.github/workflows/) | `test.yml` runs the tests and the renderer-sync check; `build.yml` builds the Windows installer and the macOS disk images and publishes releases; `pages.yml` publishes `demo/` |
| [`README.md`](README.md) | the front door for the whole repository |
| [`DEVELOPMENT.md`](DEVELOPMENT.md) | this file |
| [`GUIDE.md`](GUIDE.md) | the tour: the console, the catalogue, video, exports, troubleshooting |
| [`desktop/GUIDE.md`](desktop/GUIDE.md) | the tour of the desktop window |
| [`SOURCES.md`](SOURCES.md) | where every feature, table and palette came from |
| [`CHANGELOG.md`](CHANGELOG.md) | what changed in each desktop version; `build.yml` reads the release notes out of it |

The launcher is frozen on purpose: it is what people install from. The demo is
maintained beside it, and it stays self-contained so the public Pages site can
never pick up desktop files. `dither.js`, `video.js`, `samples.js`, `render-queue.js` and `render-worker.js` are the
shared files, and they exist in one place: `launcher/`.
`desktop/tools/sync-renderer.js` writes the copies in `desktop/src/renderer/`
and `demo/` from it, and `--check` fails on a drift, so a change to the engine
is made once and generated everywhere. The web shell stays in `demo/`. The exceptions shared with desktop are listed below.

### The web demo

`demo/` is the public page at <https://thijnperd.github.io/dither-studio/>. It
has its own shell, not a copy of the launcher's, because it is the build most
people meet first and it has to read well in a browser, in the publicity site's
frame and on a phone.

- **Palette.** The console uses the same room as the publicity site: void
  `#0B0D12`, panel `#121722`, ivory `#EFEADF`, lapis `#7E93BE`. The tokens at
  the top of `demo/style.css` are the source of truth.
- **The station strip** is a five-column, two-row grid, so all ten stations are
  visible together while editing on a phone.
- **The phone console** is a capped sheet (52dvh, up to 480px). The stage refits after the
  sheet opens or closes; the proof is never clipped. A phone held sideways uses
  a narrow side rail instead.
- **The chrome is quieter on touch.** The status bar and toolbar are one
  scrolling row each, and the keyboard hints give way to a gesture hint.
- **Embed mode.** `?embed=1` skips the splash, hides the desktop masthead and
  applies a showcase recipe: Bayer 8×8, Blueprint ink, pixel size 2, with the
  tone lifted. The publicity site's iframe uses it; opening the page normally is
  unchanged.

The demo still opens from `file://`, still has no build step, and still shares
`dither.js`, `video.js`, `samples.js`, `render-queue.js` and `render-worker.js` with the other builds. The maintained shells
share `demo/proof-guide.js` and `demo/proof-guide.css`. Edit them in `demo/`
and run `node desktop/tools/sync-renderer.js` to refresh Electron. To run the
navigation checks, serve this repository on port 4173 and run
`node tools/check-navigation.cjs` with Playwright available. `CHROMIUM_PATH`
selects a local Chromium executable.

#### Offline shell and project compatibility

Desktop owns `src/renderer/workflow.js`, `layers.js` and the credited JSON
packs in `src/plugins/`. Renderer sync copies the codec and mask math into
`demo/` and generates `packs.js` from preset and palette packs only. Desktop
tool code stays out of the web build. The engine still lives in `launcher/`.

After editing web assets, run these checks from the repository root.

```bash
node desktop/tools/sync-renderer.js
node tools/sync-shell.js
node desktop/tools/sync-renderer.js --check
node tools/sync-shell.js --check
node tools/check-pwa.cjs
ENGINE=webkit node tools/check-pwa.cjs
```

The last two commands use Playwright installed outside the project. Set
`CHROMIUM_PATH` for a system browser and optionally `DITHER_CAPTURES` for
screenshots and a sample project. The test serves the actual demo under a
local Pages-style subpath, disconnects the server, exercises recovery and
exports, and simulates standalone indicators. Chromium also tests worker
upgrades. Verify Home Screen launch, device photo selection, share sheets,
notch insets and suspension separately on real iOS and iPadOS hardware.

`shell.js` fingerprints the published assets. The scope-relative worker
precaches only this list, including workers and the inlined sample table.
A new worker waits until existing clients close. Cache repair and activation
never clear project data. IndexedDB stores DST1 buffers and separate thumbnail
metadata, scoped by path. The app skips registration, recovery and install
controls in `?embed=1`. Installation requires HTTPS or localhost.

### Replacing a built-in sample

`launcher/samples.js` is generated and committed, and never hand-edited: the
desktop's and the demo's copies are written by `desktop/tools/sync-renderer.js`
and `--check`-ed against it, and the portfolio's `dither studio web/` follows
the demo. The paintings are read out of the git-ignored `inbox/` drop box, cropped
to the picture itself, encoded at WebP quality 80 and base64'd into the table;
`SOURCES.md` holds the works, the collections and the rights. Keep a new sample
under about 150 KB of pixels: the table loads with the page, in all three
builds.

## The desktop shell

| File | |
|---|---|
| [`electron/main.js`](desktop/electron/main.js) | the window, the splash, the native dialogs, the clipboard, the application menu, and the smoke harness (which runs on a profile of its own) |
| [`electron/preload.js`](desktop/electron/preload.js) | the only bridge to the OS — `window.ditherDesktop`, context-isolated, no Node in the renderer |
| [`electron/update.js`](desktop/electron/update.js) | checks the public GitHub release, downloads the asset for this machine, installs it after exit, and opens the post-update **What's New** notes |
| [`electron/update-version.js`](desktop/electron/update-version.js) | the pure update rules: version comparison, asset choice, download-name sanitising and the changelog section parser |
| [`electron/update-script.js`](desktop/electron/update-script.js) | the Windows helper: a PowerShell script that waits for the app to close, installs silently, relaunches and cleans up |
| [`electron/splash.html`](desktop/electron/splash.html) | the startup animation: **this is the file to replace** (see below) |
| [`electron/Splash/`](desktop/electron/Splash/) | the source PNGs the animation was built from (Adam, Adam dithered, God). The document inlines its own copies, so `build.files` keeps this folder out of the package |
| [`src/index.html`](desktop/src/index.html) | the window's markup: caption, menus, options, the rail (its glyphs masked from `src/assets/`), document tabs, dock, status |
| [`LICENSE-TABLER.txt`](desktop/LICENSE-TABLER.txt) | the MIT notice for the supplied Tabler-style icon set that the rail, studio menu, Help index and find fields draw from; `build.files` ships it beside the app |
| [`LICENSE-LUCIDE.txt`](desktop/LICENSE-LUCIDE.txt) | the ISC notice for the two remaining inline Lucide paths, the studio menu's back and close marks; `build.files` ships it beside the app |
| [`LICENSE-WEBM-DURATION.txt`](desktop/LICENSE-WEBM-DURATION.txt) | the MIT notice for the vendored WebM duration patcher; `build.files` ships it beside the app |
| [`src/menu-spec.js`](desktop/src/menu-spec.js) | the one menu definition, shared by the native menu and the drawn one |
| [`src/tour-spec.js`](desktop/src/tour-spec.js) | the tutorial's lessons, as data: a target selector, a body, an optional panel, an optional command and a `when` predicate per step |
| [`src/renderer/core.js`](desktop/src/renderer/core.js) | the desktop core: the colour pair, the catalogue lookups, the settings paths, the one dropdown builder |
| [`src/renderer/dither.js`](desktop/src/renderer/dither.js) | the engine — DOM-free, byte-identical to the web builds |
| [`src/renderer/video.js`](desktop/src/renderer/video.js) | the video source, clock and recorder |
| [`src/renderer/webm-duration.js`](desktop/src/renderer/webm-duration.js) | the vendored `fix-webm-duration` parser that writes the Duration element `MediaRecorder` leaves out |
| [`src/renderer/samples.js`](desktop/src/renderer/samples.js) | the built-in source table — generated from the launcher build, like the engine |
| [`src/renderer/app.js`](desktop/src/renderer/app.js) | the desktop shell: rendering, controls, the native routes, and the command surface the menus drive |
| [`src/renderer/print-tools.js`](desktop/src/renderer/print-tools.js) | Ink Trap and Contact Sheet read copied proof, source and recipe data through DS. Pixel indexing, edge growth and tone brackets live in the desktop core. |
| [`src/renderer/plugins.js`](desktop/src/renderer/plugins.js) | the plugin manager: package validation and storage, file install, the Functionality / Presets & color schemes sections, and disk sizes |
| [`src/renderer/ink-extractor.js`](desktop/src/renderer/ink-extractor.js), [`src/renderer/color-scheme.js`](desktop/src/renderer/color-scheme.js) | the two colour dialogs with dedicated window layouts; the scheme dialog also imports Lospec palettes, seeds from the image, measures ink safety and exports palette packs |
| [`electron/lospec.js`](desktop/electron/lospec.js) | the bounded, host-checked Lospec palette reader used by the scheme dialog |
| [`src/renderer/shell.js`](desktop/src/renderer/shell.js) | the chrome: menus, tool rail, caption, slider fills, window verbs |
| [`src/renderer/tour.js`](desktop/src/renderer/tour.js) | the tutorial's runner: the Learn panel's list, the coach mark, step navigation, Skip, focus return and progress |
| [`src/styles/tokens.css`](desktop/src/styles/tokens.css) | tokens, the page grid, every element-level control |
| [`src/styles/chrome.css`](desktop/src/styles/chrome.css) | caption, menus, options bar, rail, document tabs, the well, the bars |
| [`src/styles/panels.css`](desktop/src/styles/panels.css) | the dock: panel tabs, fields, sliders, swatches, the effects stack |
| [`tools/sync-renderer.js`](desktop/tools/sync-renderer.js) | keeps `src/renderer/{dither,video,samples}.js` byte-identical to the launcher build's copies |
| [`tools/tour.test.js`](desktop/tools/tour.test.js) | the tutorial data's own suite: real panels, real commands, nothing already done on a fresh app |
| [`tools/update.test.js`](desktop/tools/update.test.js) | the updater's own suite: semver ordering, platform asset choice, changelog extraction and the Windows helper |
| [`tools/smoke.js`](desktop/tools/smoke.js) | the smoke runner: picks a suite and starts the app with it |
| [`tools/smoke-in-page.js`](desktop/tools/smoke-in-page.js) | the page half of the full smoke run |
| [`tools/smoke-quick.js`](desktop/tools/smoke-quick.js), [`tools/smoke-plugins.js`](desktop/tools/smoke-plugins.js), [`tools/smoke-animation.js`](desktop/tools/smoke-animation.js), [`tools/smoke-menu.js`](desktop/tools/smoke-menu.js), [`tools/smoke-help.js`](desktop/tools/smoke-help.js) | the focused suites behind `npm run smoke`, `smoke:plugins`, `smoke:animation`, `smoke:menu` and `smoke:help` |

The desktop shell is its own code. It used to be the web shell with ten patches
applied, which meant every helper existed twice, so the desktop now has a core of
its own (`src/renderer/core.js`) holding the shared helpers once. What every
build shares is the engine and the sample table.

```bash
node tools/sync-renderer.js          # refresh the engine and sample copies
node tools/sync-renderer.js --check  # fail if any has drifted (CI runs this)
node tools/core.test.js              # the core's own rules, in Node
```

### What is genuinely native

- **Open and save dialogs** are the operating system's, with filters for the
  formats the app actually writes. A save returns a path, and the caption bar
  shows it.
- **Files arrive as bytes, not as paths.** The main process reads the file and
  hands the renderer an `ArrayBuffer`; a `file://` image in a `file://` page is
  an opaque origin to Chromium, which would taint the canvas and kill
  `getImageData` — the whole engine.
- **The clipboard** is Electron's, so a copied proof is a real PNG on the system
  clipboard, ready to paste into anything.
- **One window per app**: a second launch focuses the running one, and image
  files can be opened *with* Dither Studio (`Ctrl+O` is not the only way in).
- **The application menu** is a real Electron menu, which is what gives macOS a
  menu bar. On Windows and Linux the window is frameless and draws its own menu
  bar, so the chrome binds those accelerators itself.

### Desktop MP4 export

`desktop/electron/mp4.js` starts the user's local FFmpeg tools without a
shell. Only the native Open Clip dialog supplies the source path. An opaque
clip ID travels back from the renderer. The main process checks the file
identity and size before and after the export and owns the save dialog,
private temporary folder and final rename. The input is limited to local
movie demuxers. No video or audio goes over the network.

FFprobe identifies the first audio stream. FFmpeg reads the source timestamps,
samples at the Motion rate and scales to the even working dimensions. Each
RGBA frame goes through a dedicated instance of the existing render worker
and the optional Type pass. The rawvideo encoder waits for one processed
frame at a time. The output uses H.264 (libx264, CRF 15, 4:2:0) and fast start.
Existing AAC packets are remuxed. Other audio is encoded as AAC at 192 kb/s.
A shorter soundtrack does not cut off the picture. Mapped audio errors fail
the job. Clips still need to open in Electron, which loads the original file
into memory for preview. Only the export frame queue is bounded.

The app ships **no extra FFmpeg executables** and never downloads them.
Electron's own media library handles preview. Keep its notices in packaged
builds. To redistribute the external tools in future, review the exact build
configuration, licence texts, notices, corresponding sources, distribution
terms and codec patent considerations first. In particular, libx264 enables
GPL terms for the FFmpeg binary. See [FFmpeg's licensing guidance](https://ffmpeg.org/legal.html).

From `desktop/`, run `npm run test:mp4` with FFmpeg, ffprobe and a display
(Xvfb works). Fixture creation also needs libvpx and libopus. Set
`DITHER_SMOKE_APPIMAGE` to an absolute AppImage path to test the package.
The suite drives Open Clip and Export MP4, checks cancellation and source
protection, plays the results in Electron, and verifies frame timestamps,
dithered pixels, copied AAC packets, an Opus test tone and a silent clip.

### The tutorial

The first view opens Source and Press. The tour starts on request through
Source, Learn or Help. The first visit offers Skip to fold Learn as well as Exit
and Escape to leave the lesson.

Eleven short lessons, one per surface, from the first proof and the Studio menu
to the last export. Each lesson is a handful of steps, and each step dims the window, opens the panel
it is about, and settles a ring around the one control it means. If that control
is far down the rail, the rail is scrolled to it first, the way a guide turns the
page for you.

The learner does the work, not the app. The spotlight never takes a click, so
every control under it stays live; a step the app can check — an algorithm, a
palette, a recipe applied, text mode on — ticks itself off the moment the state
changes, and a step that cannot be checked simply says what to do. **Show me**
performs that one step for a stuck learner, **Back** and **Next** move, and
`Escape` leaves. Progress is kept per lesson and per step, so a lesson resumes
where it was left; **Reset** clears the ticks and puts the intro back on offer.
**Hide Learn** beside Reset, or unticking *Help ▸ Learn Panel*, stores a `hidden`
flag with the progress, removes the Learn station and its jump chip, and hides
the tour button in Source. The same menu item ticks it back without erasing what was learned. Finishing the last lesson folds the Learn station away
and closes the verdict card on its own a moment later, so a finished tutorial
stops taking up the dock.

The lessons are data ([`src/tour-spec.js`](desktop/src/tour-spec.js)): a title, a
body, a selector for the control, an optional panel to open, an optional command
and an optional predicate over the app's own state. Nothing in the tutorial draws
a second copy of a control, which is why a renamed panel or a retired verb comes
out as a failed test rather than as a lesson pointing at nothing. It also costs
nothing while idle: the card is placed once per step and once per state change,
never per frame.

### The updater

`electron/update.js` checks the public GitHub release for the repository named
by `updateRepo` in `desktop/package.json`. It compares the tag's numeric version
with `app.getVersion()`, chooses the asset for this OS and architecture, and
shows the release notes before a download. The app is unsigned, so this follows
the W3Plan model rather than `electron-updater`: Windows hands the downloaded
setup to a hidden PowerShell helper that waits for Dither Studio to exit,
installs with `/S`, checks the new `ProductVersion` on disk and starts it again;
macOS unpacks the zip and replaces the `.app` after exit. A missing platform
asset simply leaves the app current, and a failed startup check is silent.

The release body and the post-update **What's New** dialog both come from
`CHANGELOG.md`, which is copied into the package as an extra resource. The
running version is written to `last-version` in the app's userData folder; a
mismatch on the next launch opens the matching changelog section once. *Help ▸
Check for Updates…* and *Help ▸ What's New…* expose the same paths by hand.

## Build in GitHub Actions

**Always build through GitHub Actions.** `.github/workflows/build.yml` is the
only supported packaging and release path. It runs the tests and the full smoke
set on Windows and macOS. On Ubuntu x86_64 it builds the AppImage with
`npm run dist:linux`, validates the desktop entry and runs the workflow and
render suites against the packaged app under Xvfb. The release job attaches
the builds and SHA-256 checksums to a `v<version>` tag. Do not package a release on
a workstation, and never upload a local `dist/` output.

Validate locally with the checks, not with a release build:

```bash
cd desktop
npm install
npm test
node tools/sync-renderer.js --check
npm run smoke:all
```

The local Windows diagnostic `npm run build` checks committed renderer copies
before running tests and invoking electron-builder once with publishing disabled.
If shared sources changed, run `npm run sync` separately and review the diff.
Use `npm run test:build` to exercise drift rejection and the packaging command
in a temporary copy with a stand-in packager. The workflow
prints the artifact names and uploads them; the release job is what publishes
them.

electron-builder writes an NSIS installer (per-user, choose the folder, Start
menu shortcut) and a portable single-file executable on Windows, and one
unsigned disk image and one zip per Mac architecture on macOS. The zip is the
asset the built-in updater uses; the disk images are the first-install download.
The packaging icon comes from
`desktop/build/icon.png`, the app's own dithered mark. The web builds' mark is
made by [`tools/make-icons.js`](tools/make-icons.js), which writes
`launcher/icons/icon.svg`, `icon-192.png` and `icon-512.png` through the same
press.

Installing a newer setup removes the older ones first. electron-builder removes
the copy it knows about, under the app's own registry key in the install context
being used; [`desktop/build/installer.nsh`](desktop/build/installer.nsh),
compiled in through `nsis.include`, covers what that misses — a build installed
for all users and replaced by a per-user setup or the reverse, an install whose
folder was picked somewhere else the first time, and a row in *Apps & features*
whose files are already gone. It removes those files itself and never runs an
older build's uninstaller: that uninstaller works out its own folder from a
registry key and falls back to the default per-user folder, which is exactly
where the new setup is writing. In *Apps & features* it appears once, as
"Dither Studio", with the version beside it, and everything in
`%APPDATA%\Dither Studio` — presets, panels, tutorial progress — is kept.

### The startup screen

Adam's arm reaches in from the left, God's from the right. When the fingertips
touch, Adam is dithered — his own pre-screened image is revealed over the painted
one, spreading from the fingertip back along the arm — and starts to glow; God
stays painted. The wordmark inks in underneath and the window opens.

`electron/splash.html` is one self-contained document (inline style, inline
script, every image inlined as a data URI, nothing fetched from disk) and it is
meant to be replaced. Its header names the three parts to change: `HANDS`, the
three images and the fingertip inside each one; `T`, the whole schedule in
milliseconds; and the ink colour. The frames only blit — the three images decode
once, the light dots of the dithered one are recoloured to the ink once, the glow
is a single blurred copy built when the box is laid out, and every frame after
that only draws them. If you change the total, change `SPLASH_MIN_MS` in
`electron/main.js` (2900 ms) to match.

To look at a single frame while you work on it, hold the animation and shoot it:

```bash
DITHER_SPLASH_MS=99999 DITHER_SPLASH_AT=2400 npm run smoke:all
# -> $DITHER_SMOKE_DIR/dither-splash.png, frozen at 2.4 s
```

## Performance

The desktop, launcher and demo use the same still-image render queue. Each
worker retains the full and half-size sources. A request can contain one
recipe per visible layer. At most one job runs and one waits. Returning
results are matched against the current source, settings and custom colours.
The cache keeps up to 128 outputs within a 64 MiB pixel budget. Mask blending,
post effects, Type drawing and gallery previews run on the renderer thread.
Synchronous proof readers and exports can flush a pending job. If a browser
blocks local workers, the same engine runs synchronously.

For timing tests, call `await window.__dither.whenRendered()` after the last
edit and inspect `window.__dither.renderStats()` for worker, uploads, skipped
requests and cache hits. The Render readout measures time from submission
through painting. The engine's `ms` field measures computation alone.

The working image is capped at 1600 px on its longest side. Video keeps its
own 720 px frame budget and drops frames that overrun their slots.
Desktop batch processing uses a separate queue for one input at a time.
The main process owns folder paths and writes new files exclusively.

## Requirements

A modern browser (Chrome, Edge, Brave, Firefox or Safari) is enough for the web
builds. A Chromium-family browser is only needed for the app-window launchers.
No Node, no Python, no package manager — Node is needed only to run the tests or
regenerate the icons. The desktop build requires Node 22.12 or newer for
Electron and its build tools. MP4 export uses external FFmpeg and ffprobe.

## Verification

Three layers of checks ship with the app.

### The engine, in Node

```bash
node launcher/test.js
```

The tests use Node's built-in `assert`; nothing needs installing. They cover
matrix generation and endpoint safety, void-and-cluster determinism, blue-noise
bounds, palette lookup, tone reproduction on flat patches, palette membership of
every output pixel, seeded determinism across the algorithm registry, the
structure-aware screens, pixel chunking, settings clamping, the adjustments,
every effect and its modes, glow, tone maps, the three alpha modes, the video
temporal rules, and the performance budget — and they print the timings for the
1024×1024 pixel-size-1 budget, so a regression is visible even when the generous
cap still passes. CI runs the same command on Node 20 and 22.

### The page, in a real browser

`tools/` holds a small headless driver that loads a page, records console and
page errors, can press keys, click, assert selectors exist, evaluate JS and
screenshot. It prints a JSON summary and exits non-zero on any error or missing
`--expect`.

```bash
bash tools/check.sh launcher/index.html --expect canvas --screenshot /tmp/dither.png
```

| Option | Meaning |
|---|---|
| `--wait <ms>` | wait after load before checking (default `1000`) |
| `--size <WxH>` | viewport size (default `1000x700`) |
| `--expect <sel>` | fail unless the selector exists (repeatable) |
| `--press <key>` | press a key after load, e.g. `c`, `0`, `r` (repeatable) |
| `--click <sel>` | click an element after load (repeatable) |
| `--screenshot <file>` | save a PNG of the final state |
| `--eval <js>` | evaluate JS in the page and print the result |
| `--headed` | show a real window (default: headless) |

A local path is turned into a `file://` URL automatically. `check.sh` is a
wrapper that points `NODE_PATH` at the global npm root; `browser-check.cjs` also
falls back to `npm root -g` itself, so the wrapper is a convenience, not a
requirement. It needs Playwright installed **globally**, so the app stays
dependency-free:

```bash
npm install -g playwright
playwright install chromium
```

The page exposes `window.__dither`, so a check can set a recipe, run a preset or
step through video frames without clicking anything:

```bash
# what the app currently reports
bash tools/check.sh launcher/index.html --eval "JSON.stringify(window.__dither.stats())"

# a preset, then the inks actually drawn on the canvas
bash tools/check.sh launcher/index.html --eval \
  "window.__dither.applyPreset('matrixrain'); window.__dither.canvasColors()"

# the console: station state, the effects stack, the update mode
bash tools/check.sh launcher/index.html --eval "(function(){ var d = window.__dither; \
  d.addEffect('scanlines'); d.addEffect('grain'); d.moveEffect(1, -1); \
  return { stack: d.activeEffects(), quality: d.setQuality('still'), \
           groups: d.groups().length, swatches: d.swatches().length }; })()"

# video, with no file and no camera: the generated clip drives real frames
bash tools/check.sh launcher/index.html --eval \
  "JSON.stringify(window.__dither.videoSynthetic(480, 320))"
```

Run from the repository root so `launcher/index.html` resolves, and note that the
harness takes only the last `--eval` — chain multi-step checks inside one
(async) expression. `ok` is `true` only when there are no console errors, no page
errors and every `--expect` matched. [GUIDE.md](GUIDE.md) describes what the app
should do when you drive it, and lists every hook.

The demo has its own shell, so check it as a page:

```bash
bash tools/check.sh demo/index.html --expect canvas --wait 1200 \
  --screenshot /tmp/demo.png --eval "JSON.stringify(window.__dither.stats())"
```

Then open `demo/index.html?embed=1` and confirm three things: the splash never
runs, the desktop masthead is gone, and the proof starts on Bayer 8×8 with
Blueprint ink. Resize to a phone, or use a touch-emulating browser, and open the
console: the proof must stay whole while the panel is open. Check desktop,
tablet, phone and landscape widths before a publish; the engine tests say
nothing about the demo's shell.

### The examples folder

`examples/` is generated rather than maintained — [`tools/make-examples.js`](tools/make-examples.js)
writes the pictures, the contact sheet, the manifest and the README's table from
one list — so what it needs is a check that the four still describe the same set:

```bash
node tools/check-examples.js
```

It runs in Node with no browser and no dependencies, reads each PNG's own header
to confirm the size the manifest claims, and fails on a file that was added by
hand, a picture re-exported at another size, a table row that lost its picture,
prose that names a file which is not there, or a page that reaches outside the
folder. `test.yml` runs it beside the engine tests.

Rebuilding the set needs a browser, because it is the app's real press:

```bash
node tools/make-examples.js                 # every picture
node tools/make-examples.js vhs text        # only the ones named
node tools/make-examples.js --list          # print the set, draw nothing
node tools/make-examples.js --width 1400    # draw bigger; 0 uses the painting's own size
```

It opens [`launcher/index.html`](launcher/index.html) in Chromium through the
global Playwright, applies each recipe through the same calls the panels make,
and saves the pixels on the proof canvas. Before it draws anything it checks
every recipe against the app's own catalogues, so a name the app does not have
fails the run and names itself.

### The desktop app's own checks

```bash
cd desktop
npm test                                       # core, tour and updater: 67 checks, no window
npm run smoke                                  # quick boot, chrome and a live proof
npm run smoke:plugins                          # plugin store, Glyphwright, the five effect tools, presets, palette packs, Ink Extractor, Color Scheme Maker
npm run smoke:export                         # Ctrl+S, native File menu, cancellation and write failure
npm run smoke:render                         # rendering, worker parity and batch files
npm run smoke:workflow                       # native project round trip, mask history and gallery
npm run smoke:animation                        # timeline, seed drift, WebM duration and still restore
npm run smoke:menu                             # studio menu routes, counts and icons
npm run smoke:help                             # shortcut editor, guide page, update row and Learn toggle
npm run smoke:all                              # the full in-page set; exit 0/1
```

`npm test` runs the three Node suites. `tools/core.test.js` covers the colour
round trip, the catalogue lookups the steppers and the menus share, the settings
paths, the station notes and the dropdown builder (44 checks); `tools/tour.test.js`
covers the tutorial's lesson data (18 checks), and it reads `app.js` itself for
the command names and panel ids, so a lesson cannot outlive the verb it drives;
`tools/update.test.js` covers version ordering, platform asset choice, changelog
extraction and the Windows helper (5 checks). None of them needs a window.

`npm run smoke` runs `tools/smoke.js` with the `quick` suite. The runner maps a
suite name to an in-page script, boots the real app, waits for it to signal
ready, then lets the harness print one JSON report and exit non-zero on any
console error, page error, failed check or failed command — the page's own
verdict is part of the run's, not a footnote beside it. `tools/smoke-quick.js`
checks the boot surface and one live render; `tools/smoke-plugins.js` installs
from the bundled package path and checks the Glyphwright gate, a preset pack,
the Ink Extractor, the manager's sections and disk sizes, and a generated Color
Scheme Maker palette; `tools/smoke-animation.js` scrubs the timeline, checks a
seed track on a fixed screen, records a real WebM and reads its patched
duration, then restores the still; `tools/smoke-help.js` edits and resets a
shortcut, reads the guide through IPC, checks the update row and the single
Learn toggle. The focused suites set `DITHER_NO_SPLASH=1`, so they take seconds.
`npm run smoke:all` runs `tools/smoke-in-page.js`, the complete set, and is what
CI and a release use.

The full run photographs both windows into `$DITHER_SMOKE_DIR`: the splash
window shoots itself as its animation reaches the wordmark (it is over in under
three seconds, so waiting for the page checks to finish would miss it), and the
app window is shot at the end. The run also gets a profile of its own, deleted
before it starts, so it always meets the app the way a fresh install does — the
presets, panels and tutorial progress on the machine running it are untouched.

The full run checks: the chrome exists, the catalogues fill their
lists, every slider is painted, the menus draw, their submenus expand to the full
catalogue and stay open while the pointer is on one of their rows, the 32 command
names the run exercises are all wired, the effects stack is the real markup,
panels answer to their own verbs, and **a key press runs exactly one command**.
The tutorial is checked the same way: every one of its lessons points at a
control that exists and names a command that is wired, starting a lesson puts the
ring over the named control (measured against that control's own box), Next and
Back move one step at a time, **Show me** performs the step and the card ticks
itself off once the app agrees, a row the app is hiding is pointed at through the
panel around it, the rail is scrolled until that panel is on screen, Escape
leaves, and finishing a lesson records it and offers the next one. The first-run
checks cover the unobstructed first proof, three recipe previews and opt-in
tour. Skip folds Learn, *Take the Tour* brings it back, **Hide** removes the
station and its shortcut, and **Show** restores them. Finishing every lesson
folds the station and closes the card.

Environment variables let it exercise the parts a page cannot reach:

| Variable | What it does |
|---|---|
| `DITHER_SMOKE_DIR` | where the screenshots go (default: the temp directory) |
| `DITHER_SMOKE_SAVE=<path>` | answer every save dialog with this path for manual diagnostics |
| `DITHER_SMOKE_OPEN=<path>` | answer every open dialog with this file (an image or a clip) |
| `DITHER_SMOKE_MENU='File/Save Proof as PNG'` | click that native menu item, then report whether a file landed |
| `DITHER_SMOKE_KEY=ctrl+s` | send that key through the window's input pipeline (`DITHER_SMOKE_KEY_BEFORE=1` to press before the page script) |
| `DITHER_SMOKE_REPORT=<path>` | also write the JSON report to a file — the only way to read the verdict of a packaged `.exe`, which has no console |
| `DITHER_SPLASH_MS=<ms>` | keep the splash up this long, to photograph it |
| `DITHER_SPLASH_AT=<ms>` | hold the splash animation on that one frame — how each stage was checked and how `docs/desktop-splash.png` was taken |
| `DITHER_NO_SPLASH=1` | skip the splash entirely |

```bash
# Verify decoded PNGs against the live proof in a temporary profile.
npm run smoke:export

# Negative controls. Run separately. Each must exit nonzero.
npm run smoke:export -- --fault=unbound
npm run smoke:export -- --fault=stale
npm run smoke:export -- --fault=encode

# video mode: DITHER_SMOKE_OPEN answers the open-clip dialog with a real file
DITHER_SMOKE_OPEN=/tmp/clip.mp4 npm run smoke:all
```

The same harness runs against a packaged build, which is the only way to check
what actually shipped. Give the script an absolute path there: a portable
executable unpacks into its own temporary folder and runs with that as its
working directory.

```bash
DITHER_SMOKE_REPORT=/tmp/report.json DITHER_SMOKE_SAVE=/tmp/proof.png \
  DITHER_SMOKE_KEY=ctrl+s ./dist/Dither-Studio-<version>-portable.exe --smoke \
  --smoke-script "$PWD/tools/smoke-in-page.js"
```

## CI and releases

- **`test.yml`** runs the engine tests on Node 20 and 22, the desktop core,
  tour and updater suites, and the renderer-sync check, so a drifted engine copy
  fails the build.
- **`build.yml`** builds both platforms for every push that touches the app — the
  setup and the portable exe on a Windows runner, the x64 and arm64 disk images
  and zips on a macOS one — and runs the full check set first (engine tests,
  desktop core tests, tour tests, updater tests, engine-copy sync, two smoke
  runs), so a broken commit is never packaged. Push a `v<version>` tag, with
  `version` in `desktop/package.json` bumped to match, and a third job attaches
  every artifact to that tag's GitHub release.
- **`pages.yml`** publishes `demo/` to <https://thijnperd.github.io/dither-studio/>,
  after checking the demo is self-contained: no relative path may escape its own
  folder, and there must be no build step and no server.
