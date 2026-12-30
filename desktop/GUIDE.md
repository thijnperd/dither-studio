# Dither Studio, the desktop app — a guide

The web versions are a page you open. This one is an application you launch: it
has a window it draws itself, menus that hold the whole catalogue, dialogs the
operating system owns, and a file on disk when you are done. This guide is about
*that* — the desktop half. For what each dithering control does, the algorithm
catalogue, the palettes, the effects and the video rules, read the repository's
[`GUIDE.md`](../GUIDE.md); every one of those controls is here, unchanged.

---

## 1. Getting it

Choose the file for your platform on the
[GitHub release page](https://github.com/thijnperd/dither-studio/releases/latest).
The release includes `SHA256SUMS.txt` for all seven application downloads.

| File | What it is |
|---|---|
| `Dither-Studio-Setup-<version>.exe` | an installer. Per-user by default (no administrator prompt), you choose the folder, it adds a Start menu entry and a desktop shortcut if you ask. A newer one removes any older Dither Studio first |
| `Dither-Studio-<version>-portable.exe` | one file, no install. Put it on a USB stick and it runs from there |
| `Dither-Studio-<version>-arm64.dmg` / `-x64.dmg` | macOS installers for Apple silicon and Intel |
| `Dither-Studio-<version>-arm64.zip` / `-x64.zip` | macOS updater archives for Apple silicon and Intel |
| `Dither-Studio-<version>-x86_64.AppImage` | Linux x86_64. Verify with the matching `.AppImage.sha256` file, make the AppImage executable and run it. Download a new AppImage to update |

Both Windows builds write settings to the standard per-user application data
folder, so your panels and presets survive moving the portable file around.

On Windows, installing a newer version replaces the old one. The setup looks for any earlier
Dither Studio first — one you put in a folder of your own, one installed for all
users, one left behind with its files already gone — removes it, and only then
installs itself. It shows up in *Apps & features* once, as "Dither Studio", with
the version beside it. Presets, panels and tutorial progress live in
`%APPDATA%\Dither Studio` and survive the upgrade.

Windows may show a SmartScreen notice the first time, because the builds are not
code-signed. *More info* → *Run anyway*.

### Updating

The app checks the public GitHub release feed quietly on launch. If a newer
release has a build for this machine, it offers the notes and a download; a
failed check never interrupts a press that is working offline. You can ask at
any time with *Help ▸ Check for Updates…*; it opens the About page with the
update row already in view, and the check reports there instead of in a system
dialog.

On Windows the downloaded setup runs after the app closes, installs silently and
starts the new version. On macOS the downloaded zip replaces the app after it
closes and reopens it. The first macOS install still comes from the disk image.
Neither build is signed, so the usual SmartScreen and Gatekeeper warnings apply.

After an update, the first launch reads the matching section of the repository's
`CHANGELOG.md` and opens its **What's New** page once. *Help ▸ What's New…* shows
the notes for the running version whenever you want them again. Keyboard
shortcuts and About live in the same window: one searchable Help surface with a
grouped page list on the left.

## 2. Starting it

Launching shows the app's own startup screen: Adam and God reach toward each
other across a dark panel, and the moment their fingertips touch, Adam is
dithered — real dots, spreading back from the fingertip — and starts to glow.
The wordmark inks in underneath and the window opens. It is one self-contained
file (`electron/splash.html`) and it is yours to replace; the README names the
three things to change in it.

The screen stays up for 2900 ms or until the window is genuinely ready,
whichever is longer, so it never covers a half-drawn app. The main window then
takes focus.

The app opens on a built-in sample — three public-domain paintings (Moreau's
*Oedipus and the Sphinx*, Winge's *Tor's Fight with the Giants*, and *The Council
of the Gods* from the Villa Farnesina) travel with the app — so there is something
to dither before you have found a file.

## 3. Choosing something to work on

Four ways in, all of them native:

- **File ▸ Open Image…** (`Ctrl+O`) — the system dialog, filtered to the formats
  that make sense (PNG, JPEG, WebP, GIF, BMP, AVIF).
- **Drag a file onto the proof.** A dashed veil appears while you hover; the file
  loads on drop.
- **Paste** with `Ctrl+V` — an image on the clipboard becomes the source. A
  screenshot pasted straight out of a capture tool is the fastest path there is.
- **Open *with* Dither Studio** — image files can be associated with the app in
  Windows; double-clicking one opens it here. A second launch focuses the window
  that is already running instead of starting another.

The **Source** panel shows what is loaded and offers the built-in sources as a
picker: a dropdown with all three names, a thumbnail of each painting underneath,
and the arrows beside the dropdown to step through them. `Ctrl+D` still steps on
to the next painting from anywhere, and after the third it comes round to the
first. The caption bar and the document tab both name whatever is on the stage.

**Clips and webcams** live in the **Motion** panel, and in *File ▸ Open Clip…*
(`Ctrl+Shift+O`). The transport appears under the proof; see §8.

## 4. Reading the window

The window is deliberately shaped like a professional editing app rather than a
web page:

- **Menu bar** — eight menus. If a control exists anywhere in the app, its verb
  is in one of them, with its shortcut printed on the right. Alt plus the first
  letter opens a menu (`Alt+P` for Press); ← → walk along the bar, ↑ ↓ within a
  menu, Enter runs, Escape closes.
- **Options bar** — how you are *looking*: zoom controls and the zoom readout,
  the update mode (Full / Live / Still), Compare, Split, Random, Copy PNG, the
  export scale and Export PNG.
- **Tool rail** — the verbs worth a button: Studio menu, Switch Plugin, open, the built-in
  sources, Layers & Object Detection (`Ctrl+L`), compare (hold to see the
  source), random, webcam, clip, record, presets. Hover or tab to an icon and a
  tooltip names it; a tool that is engaged lights up in the accent colour.
- **Document tabs** — the proof's name, its pixel size and the zoom it is at.
- **The well** — the proof sits on a solid ground. A checkerboard shows transparency.
  Drag to pan when zoomed in. Use `+` / `−` / `0` to zoom or fit.
- **Dock** — twelve panel tabs (including **Layers** for per-object dithering)
  over one scrolling column of collapsible panels. The first row holds Source, Press, Effects and Presets.
  The next two rows cover adjustments, layers, other media and lessons. The current tab is underlined and the panel
  heading stays pinned as you scroll. Click a tab to jump
  to its panel, or press `Ctrl+K` and type what you want. Every slider draws the
  part it has travelled in the accent colour.
- **Find anything** — `Ctrl+K`, or the magnifier at the right of the panel tabs,
  opens one field over the whole app: the stations, all 52 algorithms once their plugins are installed, the
  palettes, tone maps, effects, recipes and the common verbs. ↑ ↓ move, Enter
  runs, Escape closes. It is the fastest way to an algorithm whose name you only
  half remember.
- **Two status lines** — the status bar (file, size, algorithm, palette, colours,
  last render time, and the app's own message, e.g. `Saved proof.png`), and the
  viewport bar under the proof, which appears only while a clip is loaded and
  carries the transport.

### Menu by menu

**File** — open an image or a clip, the next built-in source (`Ctrl+D`), save the
proof as a PNG, copy it to the clipboard, export a text proof, import and export
presets, import a color palette, extract one from an image, open the Color
Scheme Maker, manage saved schemes, switch plugins, open the Plugin Manager, quit.

**Edit** — undo and redo edits (`Ctrl+Z` / `Ctrl+Shift+Z`), roll a
fresh recipe (`Ctrl+R`, the equivalent of the Random tool), a new seed
(`Ctrl+Shift+R`), and Reset Every Control, which puts every slider back to the
shipped default without touching your source. Undo covers recipes, character settings, layer order, visibility, opacity,
feathering, mask tools and object detection. A brush stroke or slider drag
counts as one step. History holds up to 80 states and trims older masks to
manage memory. Opening another image or project starts fresh history.

**Image** — the pixel stage: the tone map (the whole list), transparency mode
(flatten onto paper / dither the matte / keep as PNG alpha), print with
characters, the character ramp, and shortcuts to the Layers (`Ctrl+L`), Tone
and Detail panels.

**Press** — the heart of it: the full algorithm menu (all 52, including No
dither passthrough and the five Chapbook presses (Chapbook Press plugin), each with its `name` as
written in the app), the full
palette menu, previous/next for both (`Ctrl+↑↓`, `Ctrl+←→`), Serpentine Sweep,
and the 26 built-in recipe presets (plus any installed preset packs). A recipe may carry Type mode as well as the press settings — the Foundry rune recipe does — so one pick can bring back both halves of a look. Without the set's plugin the app names the plugin instead of substituting another ramp. The item
you are on is ticked, so the menu doubles as a readout of the current press.

**Effects** — add any effect from the stack catalogue; the stack is ordered and
reorderable in the Effects panel, and Clear the Stack empties it.

**View** — zoom in/out/fit, the update mode, **Warm Studio Theme** (parchment,
charcoal and terracotta, remembered per machine), Compare with the Source, Split
Compare, whether the dock is shown at all, reload the window, developer tools,
full screen.

**Window** — every panel by name (tick = open), Open Every Panel, Collapse Every
Panel. Collapsing the panels you are not using is the fastest way to give the
proof more room; *View ▸ Panels on the Right* hides the dock entirely.

**Help** — the tour, one **Learn Panel** tick that hides or shows the station,
the guide (read inside the Help window), Keyboard Shortcuts, Check for Updates,
the engine's sources document, the project page, and one Help window holding
the keyboard list, What's New and About. The shortcut page is editable: press
**Change** on a row and then the combination you want. `Ctrl+?` (`Cmd+?` on a
Mac) opens that page from anywhere.

## 5. The tutorial

The first proof opens in **Source**. Choose **Newsprint**, **Riso Poster**
or **VHS Decay** under **Try a recipe**. Each sample uses the current still
image. Applying a recipe replaces the current settings. Use Undo to go back.

**Adjust pattern** opens Press. **Try effects** opens Effects, where **Preview
an effect** compares the current recipe with one more effect on a small copy
of the full source, before masks and type. Change the amount and choose **Add
to stack** to commit it. The direct picker still adds an effect immediately.

Open **Guided tour** in Source, **Take the Tour** in Learn or *Help ▸ Take the
Tour*. The arrow keys move between panel shortcuts. Enter opens the panel and
puts focus on its heading. During a lesson, Tab from Next moves to the highlighted
control when available, and Shift+Tab returns. Escape leaves the lesson.

Eleven lessons, one per surface, in the order the work happens: the first proof,
the Studio menu, the press itself, the grade, ink and paper, the effects stack,
text mode, the three structure-aware looks, motion, recipes and exports, and
finding your way around the window. Each lesson is a handful of steps, and each
step has one job.

A step dims the window, opens the panel it is about and draws a ring around the
one control it means — scrolling the rail to it if it is further down than the
screen. It never takes your click: you use the real control while the card waits.
A step the app can see — a chosen algorithm, a palette, a recipe applied, text
mode switched on — ticks itself off the moment the state changes, so the card
agrees with the proof rather than with your memory of it.

Three buttons do the rest. **Show me** performs the current step's own setting
for you, **Back** and **Next** move one step at a time, and the last *Next*
records the lesson as finished and offers the next one by name. **Reset**, beside
*Take the Tour*, clears every tick, starts the count again and puts the intro
back on offer. *Exit*, *Skip* or `Escape` leaves at any point, and whatever you
set while following a lesson stays set: the tour changes settings, never files.

Finish the last lesson and the tutorial takes itself out of the way: the Learn
station folds and the verdict card closes on its own a moment later. *Help ▸
Take the Tour* opens the station again with every tick still in place.

If you have learned it and want the station gone, press **Hide Learn** beside
*Reset*, or untick *Help ▸ Learn Panel*. That removes the Learn station and its
jump chip and the Guided tour button in Source. The setting survives a restart. The same menu
item ticks it back.

Two notes. The tour describes the *desktop* panels; the web console has the same
controls in its own layout, and its [GUIDE.md](../GUIDE.md) is the tour for that
one. And nothing about it runs in the background: the card reads the app's state
when the app says it changed, and is otherwise asleep.

## 6. Making a proof

Nothing changes from the web versions: pick an algorithm and a palette, set the
pixel size, threshold and strength, tune the tone, ink, detail, effects and
glow, and the proof updates as you drag. Three things are worth repeating
because they are what the app is for:

- **Live** mode renders a half-resolution preview while your finger is down and
  the full pass the moment you let go. **Still** waits for the release. **Full**
  is for when you want to watch an expensive algorithm work.
- **Hold Compare** (or the eye in the tool rail, or `C`) to flash the source
  under the proof. What you are judging is how much of the picture survived.
  **Split** keeps both visible at once: drag the divider, or focus it and use
  the arrow keys. The split is a view only, so exports contain the proof alone.
- The proof is deterministic: the seed in the Press panel drives every random
  stage, and the same recipe always produces the same image.
- **Bring your own inks.** *File ▸ Import Color Palette…* opens a small import
  window. Paste a JSON array, a `{ "name", "colors" }` object, or a plain list
  of `#rrggbb` values, or choose a `.json`, `.hex` or `.txt` file. The strip
  under the field previews the inks it read. A palette needs 2–64 distinct
  colours; imports are saved with the app's settings, join the palette menu
  and Find, and are selected when they arrive. Importing the same name again
  updates that palette in place.

### Compare recipes

Open **Press ▸ Recipe Gallery…** or **Presets ▸ Browse & compare recipes…**.
A starts with your current recipe. B starts with Newsprint. Click either large
preview to choose which side to change, then click a thumbnail. Search by
recipe, algorithm or palette. **Apply A** or **Apply B** commits one edit.
**Close** or **Esc** leaves your settings alone.

The previews use a smaller copy of the full source, so fine dots and type can
look different at working size. In Layers mode the chosen recipe goes on the
selected background or object. Type settings apply across the proof.

## 7. Getting it out

### Keep an editable project

**File ▸ Save Project As…** (`Ctrl+Shift+S`, or `Cmd+Shift+S` on Mac) creates
a `.dither` file. **File ▸ Open Project…** brings it back. The file embeds the
working image (up to 1600 pixels on the longest side), all layers and masks,
the post effects, custom inks, Type settings, animation tracks and PNG scale.
It works even after the original image moves. A project can contain private
source pixels, including areas hidden in the proof.

Save before changing sources. History stays in the current session. Projects
support still images and their animation timelines. Video clips and recordings
stay separate. Install any required effect, algorithm or type plugins on the
receiving machine. Project inks travel with the file and leave local palettes
untouched. Files are limited to 128 MiB, 2 MiB of metadata and 128 object layers.

### Process a folder

1. Set up a recipe on a representative image. For a layered project, select
   the background or an object. The batch applies that layer’s recipe to the
   whole of each new image. Masks, other layers and the post layer stay in
   your project. Type settings carry over.
2. Open **File ▸ Batch Process Folder…** or use **Batch process folder…**
   in Source. Choose a folder with PNG, JPEG, WebP, GIF, BMP or AVIF files.
   Only files directly inside the folder are included. Animated files use
   their first frame.
3. Choose the destination and a PNG export scale from 1× to 8×. The default
   destination is inside the source folder. The 1600 px working limit applies
   before scaling. Higher scales take more memory.
4. Click **Process**. Each run creates a new **Dither Studio exports** folder
   with a numeric suffix if needed. Numbered filenames keep matching stems
   distinct. **Stop batch** leaves completed PNGs in place. Check **Skipped
   images** for errors or click **Show exports** to find the results.

### Export a finished proof or a reusable recipe

- **File ▸ Save Proof as PNG…** (`Ctrl+S`) writes what is on screen, at the
  export scale you chose (1×, 2×, 4×, 8×, nearest-neighbour, so pixels stay
  pixels). The system save dialog proposes a name derived from the source —
  `portrait-dither-2x.png` — and remembers nothing you did not tell it.
- **File ▸ Copy Proof to Clipboard** (`Ctrl+Shift+C`) puts a real PNG on the
  system clipboard, ready for a document, a chat window or an image editor.
- **Export Text Proof…** writes the character proof as a `.txt` grid when Type
  mode is on; the status line reports the grid's size.
- **File ▸ Export Preset…** writes the current recipe as JSON — algorithm,
  palette, every control and the effect stack. **Import Preset…** reads one back.
  These are the files to share; they are the same JSON the web build writes.

After any save, the caption bar shows a receipt with the file's name. Click it
and the folder opens with the file selected.

Where the file goes is the operating system's business: the dialog starts in the
last folder Windows used, and you can type a path. The app never writes anywhere
you did not point it at.

## 8. Clips, webcams and recording

**Motion** panel, or *File ▸ Open Clip…*:

- **Webcam** asks the operating system for the camera. The permission prompt is
  the system's own, and the app keeps no camera permission of its own beyond
  that.
- **Open clip…** plays a video file — MP4, WebM, MOV, MKV, AVI, M4V — through
  the press, frame by frame.
- **Frame** scrubs a file with a known duration. Pause to edit the current
  frame or save it as a PNG.
- **Pattern anchor** applies to Ordered and Stochastic algorithms in clips
  and webcams. **Screen** (default) fixes the grid in the viewport.
  **Transform** matches one known 2D motion. Enter signed right/down speeds
  in working pixels per second and clockwise degrees per second. The initial
  pivot uses percentages from the top left (50/50 centres it). Other presses
  and still animations ignore the anchor.
- The whole grid moves through cuts and occlusions. There is no object
  tracking or mesh UV data. Split shots when the motion changes. A rotation
  can skip or repeat grid cells. File loops restart the motion. Webcams count
  draws and cannot scrub.
- **Temporal dither** works independently. **Frozen** holds the seed and phase,
  **Shimmer** (default) varies the seed per frame, and **Crawl** slides tiled
  patterns one cell per frame. Use **Compare anchors and noise** for an
  isolated example. JSON recipes retain both choices, the rates and pivot.
- The transport under the proof plays and pauses; the readout gives the frame
  number and the frame rate, and reports dropped frames if the machine cannot
  keep up.
- **Record** (the circle in the tool rail, or the record button in the panel)
  captures silent playback to a WebM — the recording pulses in the accent colour
  while it runs, and the file lands through the same system save dialog.

### Export a clip with sound (since v1.7.0)

MP4 export uses two local command-line tools, **ffmpeg** and **ffprobe**.
Dither Studio does not bundle or download them. Choose a build with the
**libx264** video encoder and **AAC** audio encoder.

- **Windows** — Choose a Windows build from the [FFmpeg download page](https://ffmpeg.org/download.html).
  Extract the archive to a permanent folder. In **Edit environment variables
  for your account**, edit **Path** and add the full path of the `bin` folder
  containing both `ffmpeg.exe` and `ffprobe.exe`.
- **macOS** — With [Homebrew](https://formulae.brew.sh/formula/ffmpeg),
  run `brew install ffmpeg`. The app checks `/opt/homebrew/bin` and
  `/usr/local/bin` as well as PATH.
- **Linux** — Install your distribution's FFmpeg package. On Debian or
  Ubuntu, run `sudo apt install ffmpeg`. If you install the tools manually,
  add their directory to the PATH used by your desktop session.

Open a new terminal and run `ffmpeg -version` and `ffprobe -version`.
Both should print a version. Check that `ffmpeg -encoders` lists `libx264`
and `aac`. Completely quit and reopen Dither Studio after setup.

1. Choose **File ▸ Open Clip…**. The clip must play in the app and decode in FFmpeg.
2. In **Motion**, set **Frame rate**, **Pattern anchor** and **Temporal dither**. Check your recipe
   on the proof. Preview playback is muted.
3. Choose **Export MP4…** and save to a different file ending in `.mp4`.
   Playback pauses. The press works from the beginning with the recipe at
   the time you clicked. The progress line shows how much clip time it has
   processed. **Cancel MP4** discards unfinished work.

The file uses H.264 at the preview's working dimensions (up to 720 px on the
longest side) and the selected constant rate of 1–30 fps. A slower render
takes longer without skipping output frames. Frame boundaries can round the
video length by up to one frame. MP4 is opaque. For clips with sound, the
first audio stream is copied if it is AAC and converted to AAC otherwise.
Muting playback has no effect on the export. Preview and export resolve the
same pattern for a given recipe and frame index. Browser decoding and FFmpeg
can differ in frame sampling, scaling and colour conversion. H.264 is lossy.
Clips without audio stay silent. Other tracks and subtitles are omitted.

If FFmpeg is unavailable or fails, the app reports the problem in Motion.
**Record WebM** still captures silent playback without FFmpeg. Use WebM for
a webcam or an animated still. Browser WebM recording is also silent.

## 9. Plugins, the Color Scheme Maker and the animation timeline

### Switching plugins

**File ▸ Switch Plugin…** (`Ctrl+Shift+P`, or
`Cmd+Shift+P` on Mac) opens the enabled list. The second rail button and
**Studio menu ▸ Plugins** reach the same list. Search by name, purpose or
category. Use ↑ and ↓ to move and Enter to open. From a tool window, click
**Switch plugin…** and press Escape to return to the same controls. Selecting
a different tool closes the first one. **Current** marks an open tool and
**Last used** marks the most recent choice after it closes. You can also find
an enabled package with `Ctrl+K`.

In **File ▸ Plugin Manager…**, combine search and category with **Available**
(to install), **Installed** (all local packages), **Disabled**, **Tools** or
**Packs**. Arrow keys move between filters. **Use** opens a tool or its panel.
**Disable** keeps the package on disk and hides its contributions until you
choose **Enable**. Removing a package deletes the local copy. Save your project
before disabling a palette, screen or type set in use, since the picker will
fall back to a built-in choice. Enable required packages before reopening a
project that uses them.

### Ink Trap and Contact Sheet

Both tools are under **Print & paper**. Use **Actual pixels** to inspect
the preview at 1:1, then **Fit preview** to see it all. They write new PNGs
and leave the recipe alone.

- **Ink Trap** uses the raster proof before the type overlay. Select a
  printing ink and a neighbour. **Spread** adds the printing ink under the
  neighbour. **Choke** pulls it back. Each step moves one pixel along shared
  sides, up to 8 px. At 0 px you see the untreated plate. Only fully opaque
  pixels matching those palette colours exactly participate. Transparent
  gaps, other inks and blended colours stop the operation. For a solid
  positive, start with flat inks and turn off glow and tone mapping.
  Compare **Original**, **Changes** and **Positive**. Blue shows additions,
  orange shows removals. **Save positive PNG** always writes the black plate
  on white at the proof dimensions, even while viewing the overlay. The
  neighbouring plate stays untouched. An empty positive cannot be saved.
- **Contact Sheet** samples the full source once at up to 600 px on the
  long side. It uses the active recipe and seed without layer masks or type.
  Choose one algorithm for each of three rows and a brightness, contrast or
  gamma step for the columns. Near a limit, the three values shift together
  to avoid duplicates. The preview updates as you work. **Save sheet PNG**
  writes the labelled grid on white, with the palette, seed and sample size.
  Use the same source, recipe, rows and step to repeat the comparison.

### Package catalogue

**Plugins are packages of data.** *File ▸ Plugin Manager…* fetches the
catalogue over HTTPS from this repository. Bundled entries remain available
when offline or ahead of the published list. The manager groups it into **Functionality** and
**Presets & color schemes**, and installs or removes a package. Every row is
labelled with what the package does — **Color & ink**, **Light & screen**,
**Print & paper**, **Type & glyphs**, **Recipes** or **Workflow & output** — and
rows are sorted by that label, and the list beside the filters narrows the rows
to one category. The **Plugins** route in the Studio menu groups
the enabled packages under the same headings, so a package is found by its
job. Every row says how much space the package takes; the line below the list
totals what is stored on this machine. Installed packages are kept in this
app's local settings. A package is declarative JSON — a tool capability, a set
of recipes or a palette pack — and no downloaded JavaScript is ever executed.
**Install from file…** loads a package someone exported, including a palette
pack from another Dither Studio.

- **Ink Extractor** (tool) opens a dialog that pulls a limited palette out of the
  open image with CINS, median-cut, octree or polarity clustering; the result is
  previewed and can be imported as a palette.
- **Plate Separator** (tool) shows one positive per ink with the coverage each
  plate would carry, saved as one labelled sheet or as a PNG per ink.
- **Proof Kit** (tool) puts the proof on a print page — one, two or four up —
  with crop and registration marks, fold marks, an adjustable margin, gutter and
  a slug line naming the press, then saves the page as a PNG.
- **Ink Ration** (tool) reduces the current palette to a chosen number of inks
  by farthest-point colour, showing the share of the proof each reduced ink
  would carry, and installs the result as a palette in one pick.
- **Ink Check** (tool) lists the WCAG contrast ratio of every ink pair, flags
  pairs too close to read apart, and previews the proof through protan, deutan
  and tritan simulation.
- **Chop** (tool) stamps an artist's seal — square, circle or oval cut, up to
  three initials, a palette or custom ink, and a corner or centre placement —
  onto the proof for export.
- **Reel** (tool) encodes a looping GIF of the seed drift, or of the animation
  timeline's tracks, with frame count, speed and output size set in the window.
- **Recipe Shelf** (tool) keeps named recipes on this machine beside the built-in
  ones; a recipe saved here carries its Type setting too, and the shelf exports
  and imports as one bundle.
- **Foundry Setting** (tool) sets where the Type block sits — margin, left/
  centred/right alignment, leading and tracking. It is layout only: the
  character set, font and inks stay in Type mode and Glyph Foundry.
- **Color Scheme Maker** (tool) opens *File ▸ Color Scheme Maker…*. Start from a
  base ink and choose Free, Analogous, Complementary, Split complementary,
  Triadic, Tetradic or Monochrome. Generate the unlocked swatches, lock the ones
  you want to keep, sort by tone or hue, add or remove inks (2–32), name the
  result from its colours, copy the hex list, or save it straight into the
  palette menu. Press **Space** to generate again without reaching for the
  button. The import field takes a Lospec palette link or slug, palette JSON
  (including Lospec's own `.json`), or a pasted hex list; **Seed from image**
  pulls its inks from the open photo through Ink Extractor. The safety meter
  below the swatches reports the smallest tone step, the widest contrast and
  whether the inks run dark to light, and calls a too-tight pair muddy.
  **Export pack…** writes the scheme as a declarative palette plugin that can be
  installed through the Plugin Manager. *File ▸ Manage Color Schemes…* lists the
  schemes you saved or imported: rename one in place, reopen it here (Save
  changes keeps the same palette, even if the name changed), or delete it with a
  second confirmation. It is the Coolors/Lospec-shaped drafting table, built on
  the app's own palette store rather than a second format.
- **Glyphwright** (tool) adds one effect to the stack: a grid of 24 shapes —
  squares, circles, diamonds, triangles, crosses, arrows, hearts, stars and
  abstract glyphs — with **Start/End Size**, **Start/End Width**, **Scatter**,
  **Scatter Pattern** (rows, diagonal, radial, noise), **Start Tone**, **Cell
  Size**, **Shape Size**, **Size Scaling** and **Jitter**. **Import pack…** and
  **Export pack…** share a shape set as JSON, and the six classic sets (barcode,
  cross-stitch, halftone, bitmap, diamond, rings) remain the `auto` default. It
  is hidden from the effect picker until the tool is installed; a recipe that
  names it still renders through the engine.
- **Crepuscular Rays** (tool) adds the *Crepuscular rays* effect: true outward
  volumetric radial light scattering from bright pixels and thin 1-bit dither
  lines, in four modes (**Euphoria**, **Prismatic**, **Source light** and
  **Solar**), with an Origin X/Y row and a crosshair **Pick** button so you can
  click or drag directly on the proof to place the light centre.
- **Epsilon Glow** (tool) adds *Epsilon glow*, inspired by Studio AAA's Dither
  Boy glow workflow: a dither-preserving, thresholded two-octave bloom and
  chromatic halation pass (**Euphoric aura**, **Classic bloom**, **Film
  halation** and **CRT phosphor**) that lets bright dots glow without washing
  out dark grounds.
- **Neo Glow** (tool) adds a light-only highlight bloom and phosphor halo,
  with **Cool phosphor**, **Terminal green**, **Cyan & magenta** and **Vellum
  amber** grades. It draws no characters. The old mode ids (`ascii`, `matrix`,
  `cyber`, `medieval`) are kept so saved recipes keep loading; every rune and
  illuminated character is rendered by **Glyph Foundry** in Type mode instead.
- **Riso Misprint** (tool) adds a subtractive two-plate riso screen with rotated
  halftone dots, registration slip and warm stock, in **Duotone**, **Black
  ink**, **Teal & amber** and **Crimson & ink**.
- **Phosphor Mask** (tool) adds scanlines, a luminance-compensated RGB triad and
  highlight halation, with **Aperture grille**, **Shadow mask** and arcade
  **Slot mask** variants.
- **Guilloche Plate** (tool) engraves security **Rosette**, **Banknote waves**
  or **Orbital** spirograph lines in fine light and dark ink. Its Origin X/Y row
  and crosshair **Pick** button place the centre directly on the proof.
- **Palette packs** add colour schemes to the palette picker. A pack exported
  from the Color Scheme Maker is one; removing the pack removes its inks and
  falls back to the built-in palette if one was selected.
- **Preset packs** add whole recipes to the Presets station. The picker keeps
  the built-ins under **Built-in recipes** and gives each installed pack its own
  heading, so it is clear where a recipe came from. The bundled catalogue
  includes **Euphoria & Light**, Niko's Glitch Universe, Caroline's Undead
  Dithering, 2_s0ur's Broken Signal and Dreamy Cyberpunk (the last adapted from
  Studio AAA's Dither Boy download). Removing a pack removes its heading and
  recipes and leaves the rest of the catalogue alone. Installed packages also
  carry a **Use** button inside the Plugin Manager and open directly from the
  Studio menu.

**Animate the still.** *Effects ▸ Animate the Still* puts a timeline over the
proof. Set the duration (1–12 s) and frame rate (6–30 fps), then add tracks for
Strength, Seed drift, Screen shift, Threshold, Pixel size, brightness, contrast,
saturation, hue, glow radius and glow intensity. Each track has a from/to value,
a slice of the timeline and one of four eases (linear, in, out, in-out); scrub
the playhead or press Play with the loop on, and export the take as a WebM.
On a fixed ordered or formula screen the seed track drifts the screen itself;
a diffusion press has no screen to drift, and the track says so rather than
pretending to move. The exported WebM carries its duration, so players can seek
and report its length instead of treating it as a broken file.
Closing the timeline returns the still at the frame you stopped on. The
timeline is separate from clip playback: the normal video transport still owns
a clip while it plays.

## 10. Panels, and how they remember themselves

Panels collapse by clicking their header and open by clicking their tab in the
dock strip. Which ones are open is remembered between sessions, exactly as in
the web build: the app stores a list of station names, not a blob of state, so
a future version that adds a panel does not leave a stale one behind.

The rest of your recipe is not silently persisted. Presets are files, on purpose:
a `.json` you can read, diff and keep. Imported palettes are the deliberate
exception: they live in the app's local settings so they are there next launch.

## 11. Troubleshooting

**The window is white or empty.** Almost always a failed load of the renderer.
Press `F5`; if it persists, start the app from a terminal (`npm start` in
`desktop/`) and read the first error — the same code runs in both.

**The window has no shadow or looks like it lost its border.** It is frameless on
purpose: the caption bar is drawn in HTML, so the app's edge is the content's
edge. Drag the caption bar to move it, double-click it to maximise, and use the
buttons at the right to minimise, maximise and close. `F11` toggles full screen.

**A menu opens and closes immediately.** Something is hovering it: the menus
close on click-away, and a stray pointer resting on a menu row will close a
submenu. Move the pointer off the menu and reopen it.

**Ctrl+S does not open a save dialog.** Check that the window has focus (click
the proof once). The save dialog is the operating system's and it appears over
the app, not over your terminal.

**The webcam is missing.** Another application is holding the camera, or Windows
camera privacy settings are blocking desktop apps. Close the other app, or check
Settings ▸ Privacy ▸ Camera.

**An export is refused or huge.** At 8× on a 1600 px source the PNG is a 12800 px
image — the app writes it, but the file is tens of megabytes and some viewers
will struggle. Export at 1×–2× for anything that will be shown on screen.

**The app feels slow on a big frame.** Update mode *Live* is the setting for
tuning; *Full* re-renders everything on every drag. The engine caps the working
image at 1600 px on its longest side, which is the number that keeps a laptop
comfortable.

**Where are my files?** Installer builds put the application in
`%LOCALAPPDATA%\Programs\Dither Studio`; the portable build is wherever you put
it. Neither writes into Documents; proofs go only where you saved them.

## 11. For the curious: how the three builds relate

There is one dithering engine — `dither.js`, DOM-free, shared byte-for-byte by
the web demo, the launcher app and this one. Everything around it differs on
purpose: the web builds are a page with a rail, the desktop build is a window
with docks and menus. The desktop has its own core (`src/renderer/core.js`) and
its own shell (`src/renderer/app.js`); what is copied from the shared engine is
just the engine, and `desktop/tools/sync-renderer.js --check` — which CI runs —
fails if those copies drift. If you want to change something that is about
*dithering*, change it once, in `dither.js`, and all three builds get it.

**Every published build is made by GitHub Actions.** Push the commit and let
`.github/workflows/build.yml` run the tests and full smoke set on Windows and
macOS; a `v<version>` tag makes the release job attach those artifacts. Do not
package a release locally or upload a workstation build — a local `npm run build`
is only a diagnostic.
