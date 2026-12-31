# 🌳 LinkTree

A modern, animated, single-page link-in-bio site. No build step, no
dependencies, no tracking — just three files you can drop on any static host.

![Static site](https://img.shields.io/badge/static-no%20build%20step-7c5cff)
![Dependencies](https://img.shields.io/badge/dependencies-0-22d3ee)

## What's in it

- **Liquid-glass material** in the spirit of macOS Tahoe — transparent,
  heavily saturated panes with a bright specular top edge, soft inner glow,
  capsule controls and springy presses
- **Typed tagline** that cycles through as many phrases as you like, with a
  blinking cursor and smart backspacing
- **Drifting wallpaper** — a vector backdrop that slowly pans and scales,
  over an iOS-style colour mesh with bokeh as the no-image fallback
- **A butterfly** that flies in once and perches on the last letter of your
  highlighted first name, with a note behind it explaining why it is there
- **Spinning gradient ring** around your avatar, over a steady glow
- **Staggered entrance** animation for every element
- **Cursor-following spotlight** and a sheen sweep on each link
- **Featured links** with an animated gradient border
- **Theme follows the system** by default; the control cycles System → Light →
  Dark, so a visitor can always hand control back — and the change is a
  **View Transition**, wiped in as a circle growing from the button pressed
- **Attention dimming** — `:has()` lets the list of links react to its own
  child's hover, so the rows you are not considering recede
- **Email chooser popup** — one row opens a glass modal listing every address
  (personal, work, press…), each with copy and compose buttons
- **Latest posts** read live from your blog's Atom/RSS feed, newest first
- **QR panel** behind a toolbar button, for handing the page over in person
- **vCard download** built from the same config, so there's no second copy of
  your details to keep in sync
- **Glass tooltips** replacing the browser's `title=` popup, with the macOS
  timing: a delay before the first, instant while you keep moving
- **Copy-to-clipboard** buttons with a toast
- **Share button** using the Web Share API, falling back to copying the URL
- **Fully responsive**, keyboard accessible, and respects
  `prefers-reduced-motion` and print styles
- **A source line** under the footer: three checkable claims and a link to
  the repository that settles them

## Files

| File | What it's for |
| --- | --- |
| `config.js` | **Edit this.** Your name, avatar, links and colours. |
| `index.html` | Layout, styles and rendering logic. Rarely needs touching. |
| `avatar.jpg` | Your photo, served from here rather than a third party. |
| `favicons/` | Tab icon, shared with blog.kiarashs.ir. |
| `og.jpg` | 1200×630 social preview card. Generated — see [The social preview card](#the-social-preview-card). |
| `qr.svg` | QR code for the site, shown in the toolbar's QR panel. |
| `wallpaper.svg` | Background, light theme. |
| `wallpaper-night.svg` | Background, dark theme. |
| `CNAME` | Custom domain for GitHub Pages. |
| `scripts/checks.js` | Optional dev tooling — see [Checks](#checks). |
| `scripts/og.js` | Regenerates `og.jpg` from the live page. |
| `README.md` | This file. |

## Getting started

1. Open `config.js` and replace the placeholder URLs (`https://example.com`,
   `your-handle`) with your own.
2. Open `index.html` in a browser — that's it, it works straight from disk.

### Adding a link

```js
{
  label: "Newsletter",
  description: "One email a month, no spam",
  url: "https://example.com/newsletter",
  icon: "mail",       // see the icon list at the top of config.js
  featured: true,     // optional — animated gradient border
  copy: "hi@you.com", // optional — adds a copy-to-clipboard button
}
```

Built-in icons: `tennis`, `walking`, `cooking`, `gaming`, `watch`, `cycling`,
`book`, `swimming`,
`github`, `gitlab`, `linkedin`, `x`, `facebook`, `instagram`, `youtube`,
`telegram`, `whatsapp`, `medium`, `devto`, `dribbble`, `mastodon`, `scholar`,
`academic`, `arxiv`, `researchgate`, `donate`, `coffee`, `mail`, `globe`, `blog`,
`rss`, `docs`, `resume`,
`calendar`, `music`, `store`, `chat`, `star`, `home`, `link`.
Anything else falls back to a generic link icon.

### Highlighting part of your name

`nameHighlight` picks the slice of `name` that gets the animated accent
gradient and its soft bloom; the rest stays plain:

```js
name: "Kiarash Soleimanzadeh",
nameHighlight: "Kiarash",
```

Omit `nameHighlight` and the first word is used. Set it to `""` to render the
whole name plain. If the string doesn't appear in `name`, the name renders
plain rather than breaking.

The gradient uses `--accent-ink-from` / `--accent-ink-to`, which are your
accent colours darkened for the light theme — raw cyan on a white card is
about 1.9:1, well under any legibility bar. Both ends clear 4.5:1 in both
themes at every point of the sweep, and they're derived with `color-mix`, so
changing `accentFrom` / `accentTo` still flows through.

### The avatar

**The frame takes its shape from the photo, so none of it is cropped.**
`.avatar-ring` has no `aspect-ratio` and no height; `.avatar` is `width: 100%`
and `height: auto`. Whatever photo `config.js` points at, the frame becomes
that shape and `object-fit: cover` has nothing to crop. Corners come from
`--radius`, the same 22px the link rows use.

**`profile.avatarShape` chooses between that and a circle**, and defaults to
`"rectangle"`. `"circle"` (matched case-insensitively; anything else falls
back to the photo's own shape) puts `data-avatar="circle"` on `<html>`, and
the stylesheet gives the frame `aspect-ratio: 1 / 1` and `border-radius: 50%`
from there. The attribute is set by the renderer rather than from CSS alone,
and the card stays hidden until the renderer has run, so the frame is never
seen briefly in the wrong shape.

It is a real choice with a real cost, which is why the config comment states
it rather than leaving it to be discovered: a circle has a shape of its own,
so it crops the photo to a square to fit. For the 214x324 portrait that ships
here that is rows 55 to 269 of 324 -- the top of the head and the tie both
fall outside it. Choose it with a photo that is already square, or one with
room to spare top and bottom.

A check routes a patched `config.js` through four values (`rectangle`,
`circle`, `CIRCLE`, and a nonsense one) and asserts the frame is square only
for the two that ask for a circle. Remove the renderer's branch and it
reports *"profile.avatarShape: "circle" left the frame at the photo's own
shape"*; make the match case-sensitive and it reports *""CIRCLE" was not
matched -- the value should be case-insensitive"*.

The rectangle is the third framing this has had, and the first two are worth
keeping written down, because both were attempts to answer a question that
should not have been asked at all -- *which part of the photo do we throw
away?*

The frame was a **circle**. A circle can only show a portrait by cropping it,
and `.avatar` had `width: 100%; height: 100%`, which does not resolve on a
centred grid item: the box fell back to the image's own ratio, so the avatar
was round only because the file happened to be square. The file was square
because it shipped with **53px of pure black down each side** -- a 218x324
portrait letterboxed by hand, papering over the bug in the artwork.

Trimming the bars and squaring the box made it a real circle, and the circle
then showed source **rows 53 to 271**. The hair starts at row 22 and the tie
knot at 222, so the top of the head was cut and the tie clipped at the rim.
No crop could fix that -- the content needed is about 290px tall and the
photo is 214 wide -- so the photo was **padded** out to 290x290 by extending
its own backdrop sideways. ImageMagick's `-virtual-pixel Edge` does that by
repeating the frame's edge column, which is seamless right up until the edge
pixel stops being backdrop: the suit reaches the left edge at row 220 and the
right at 223, and from there down the shoulder was smeared 38px out to the
rim as a flat slab with a dead-straight top. Two horizontal bands across the
shoulders. Filling the padding with backdrop instead removed the bands and
left the shoulders stopping short of the rim beside invented pixels, which
was no better.

So the photo now ships as photographed, 214x324, with only those black bars
trimmed:

```sh
convert original.jpg -crop 214x324+55+0 +repage -strip -quality 86 avatar.jpg
```

The `+55` rather than `+53` also drops a 1-2px dark hairline just inside the
bars. Nothing else is done to it.

Two things follow. The face is **35% larger** than the circle showed it
(55px against 41px at a 108px frame), because none of the frame is spent on
backdrop beside the head. And the profile is about 50px taller, which is the
real cost: the first link sits at 480px on a 390px-wide screen against 451px
before.

`checks.js` holds both halves, and neither can be satisfied by cropping: a
deliberately tall source must render at its own ratio and inside the ring,
and so must the photo that actually ships. Revert the box to
`aspect-ratio: 1 / 1` and they report *"a 60x140 portrait renders 88x88 --
133% off its own ratio"* and *"the shipped photo is 214x324 but renders
102x102 -- 51% off, so cover is cropping it"*.

The initials fallback keeps `aspect-ratio: 3 / 4` of its own, since it has no
photo to take a shape from and the frame should not jump between the two
states.

**The size tracks the viewport.** `clamp(84px, 24vw, 108px)`, where a
constant 108px used to be the one part of the profile that did not scale —
39% of the card at 320px against 21% at 900px. It is 30% and 21% now, and
still 108px from about 450px up.

What that does *not* do is hold the avatar-to-name ratio steady, which is
worth saying plainly because it was the first thing claimed for it. The two
clamps turn on and cap at different widths, so the ratio still bulges in the
middle — 3.65 / 4.07 / 4.49 / 4.15 / 3.72 from 320px to 900px, a spread of
0.84 against 1.0 for a fixed size. `clamp(84px, 19.2vw, 108px)` tracks the
name's own breakpoints and flattens it to 0.07; it was rendered and not
taken, because it pins every phone at 84px and beside a wrapping name the
avatar stops carrying the block. The point of the clamp is the absolute size
on a small screen, not the ratio.

**The halo does not breathe.** It used to pulse between `.45` and `.75` on a
3.6s loop, for ever. Measured across the whole avatar that is **4.60** mean
channel change between trough and peak — about what the ring's own spin does
— and in a side-by-side of the two phases the two are not tellable apart. A
perpetual blurred, scaled layer for an effect nobody can see.

It rests at `.68`, not the `.45` that deleting the keyframes would leave.
`.45` was the animation's *trough*, so removing the pulse naively makes the
avatar dimmer than it was. `.68` is the static value whose halo is closest to
the mean of a whole cycle, found by averaging twelve steps and comparing
static candidates against it. It is above the midpoint of `.45` and `.75`
because the pulse also scaled to `1.06` — a halo that stays small needs more
opacity to carry the same weight.

The first run of that sweep was not monotonic in opacity, which is how the
error showed itself: only `spin` and `pulse` were paused, so the wallpaper's
own drift was landing in the difference. Freeze everything that is not the
thing under test.

The ring still spins, 6s, for ever. That one earns its keep — it is the
accent gradient that the name and the featured row use, and it is what ties
them together. Hovering scales the photo by 1.05, which at **26.31** is the
largest of the three effects and the only one the visitor causes.

**That hover carries `will-change: transform`, and it is a fix rather than an
optimisation.** Chromium gives the photo its own compositor layer for the
length of the scale and takes it away again about 30ms *after* the transition
has already ended. The re-rasterisation lands on a different sub-pixel offset,
so the photo and the shadow around it shift by about a pixel in a single
frame, long after anything should still be moving — which is what it looks
like when the shadow jumps. Measured in dark: **1731 pixels inside the frame
and 233 out in the halo** step by up to 67 levels at +28 to +36ms, in three
runs out of three. Light is the same fault but showed in only one run of
three, because whether the compositor bothers to demote depends on what else
it is holding. With the hint declared the step is **0 px** in every run.

`isolation: isolate` on the ring and `will-change` on the ring were both tried
and neither fixes it; the first also changes how the halo looks at rest, by
up to 18 levels over about 5000 pixels. `backface-visibility: hidden` and a
`translateZ(0)` at rest do work, but they are the same promotion written as a
trick.

The check hovers **three times** — on, off, on — and takes the worst step in
the 500ms after each `transitionend`. One hover was not enough: with the fix
removed it caught the fault in two runs of three, and three hovers catch it in
three of three. It anchors to `transitionend` as the page itself reports it,
because the fault lands *after* the animation and a guessed window misses it
entirely, and it reads frames over CDP screencast, because the step is one
frame and `page.screenshot()` is far too slow to see it.

### The butterfly

A monarch flies in from off-screen once, a second after the page settles, and
lands on the ascender of the last letter of `nameHighlight` — the `h` that
ends *Kiarash*. With no highlight set it falls back to the end of the whole
name. Clicking it opens a note.
Both are off by default; they appear when `profile` carries them:

```js
profile: {
  name: "Kiarash Soleimanzadeh",
  butterfly: true,
  butterflyNote: {
    title: "Why a butterfly?",
    text: "...",
  },
},
```

Set `butterfly: false` to drop it entirely. Keep `butterfly: true` but omit
`butterflyNote` and you get the butterfly with nothing behind it — it then
renders as an `aria-hidden` decoration rather than a button, which is the
honest markup for something a reader cannot act on.

**The title is set in sentence case**, not in the small-caps label treatment
the page uses for `.mail__label` and `.posts__head`. Those name a region —
`WORK`, `PERSONAL`, `MY FREE TIME:` — and caps say *this is what the thing
below is called*. This one is a question, and a question mark in caps reads
as shouted; it is also the only genuinely personal prose on the page, where
UI chrome sits badly. The note title was already half outside that family,
being the only uppercase label in the accent colour rather than
`--text-faint`.

The size and tracking moved with the case, and had to. 10.5px at `.07em` was
chosen *for* caps, which have no descenders and need the extra
letter-spacing to breathe; lowercase at those values looks undersized and
loosely set. It is 13px at `.005em` now.

**The landing sweep.** A wave of light starts where the butterfly touches
down and runs out through the letters of the name, once, over 1150ms.

**It lights the ink, not the air behind it**, and that is the whole design.
A bloom *behind* the glyphs was built first, and it only worked in one
theme. A glow is emission, and emission reads only against something darker
than itself — so on the near-white light card the same bloom was a milky
stain rather than light. Painting the letters works in both: in dark the ink
lifts toward white and reads as emission, in light it deepens and saturates
and reads as ink catching the light. It also cannot move the contrast of the
surface the text sits on, because it never touches that surface. Measured as
mean channel change over the name's own ink pixels:

| | light | dark |
|---|---|---|
| the wave at its strongest | **24.1** | **15.4** |
| painted with the text's own colour | 1.6 | 6.0 |

Dark is the weaker of the two, and necessarily: near-white ink has less room
to lift than near-black ink has to deepen.

**The overlay is a real `<span aria-hidden="true">`**, not a `::after` of
`attr(content)` and not the name split per character. Chrome exposes
pseudo-element content to the accessibility tree, so `::after` would have the
name announced twice; 21 one-letter spans make some screen readers spell it
out. A single aria-hidden element over an untouched text node avoids both.

**Land, then light, then speak.** The note used to start growing in the same
frame as the landing, so the wave and the note's slide ran on top of each
other on the same 150px of screen. The note now waits 480ms, by which point
the wave is most of the way across, and the two read as one thing causing
the next.

That sequencing took two goes. The first version just asked whether the
wave had started: wait if so, open at once if not. It silently did nothing,
because `placeNote` resizes the card, the `ResizeObserver` sees that and
calls `rest()` again in the *same frame*, and the second call takes the
"open at once" branch. Measured 0ms apart — exactly the overlap it exists to
prevent. `introPending` closes it.

Three traps worth knowing, all of them in the tests rather than the page:

- **A `MutationObserver` cannot time this.** Timing the wave and the note
  from outside read 483ms on an idle machine and 31ms on a loaded one with
  nothing changed between: observer callbacks are batched, so under load
  both attributes land in one callback and get the same timestamp. The check
  reads the wave's own `currentTime` at the moment the note opens instead.
- **A reflow has to be one that actually moves the letter.** 390→430 keeps
  the name on one line and the recomputed origin comes out the same number
  either way: 0.00px moved with the guard and 0.00px without it, so the
  first version of that check only "failed" on floating-point noise in the
  ninth decimal. 390→320 wraps the name to two lines, and the origin moves
  80.05px without the guard.
- **The wave contaminates anything that diffs the name.** The butterfly's
  coverage check pauses every animation and then steps the butterfly through
  five poses — but it runs *before* the landing, so the wave does not exist
  yet to be paused, and it then runs across the five captures. Its colour
  change was counted as butterfly: 9.36% covered against a bar of 3.5, with
  nothing wrong with the perch. That check hides `.name__sweep` now.

Engines without `@property` cannot interpolate the ring's radius — it would
snap to full reach in one frame, which is a flash rather than a sweep — so
they get no sweep at all and the name simply arrives. `prefers-reduced-motion`
does the same.

**The tap ripple.** Three rings spread from the point a reader touches,
0.9s each on `cubic-bezier(.2, .6, .35, 1)`, starting at 0, 340 and 820ms
and fading from 0.60, 0.40 and 0.25 — blog.kiarashs.ir's own timings, sizes
and opacities.

The blog spreads them when its butterfly **lands**. Lifted as-is, that puts
them in the busiest instant on this page: the intro note opens at the same
moment and pushes everything below it down by 104px at 900px and 162px at
320px, over 700ms. Measured against that, the rings could not be isolated at
400ms at all — the note's growth dominated the frame at 5.95% against the
rings' 0.21%. The note also already says *something happened here*, and says
what. On a tap, nothing else is moving, the reader caused it, and it marks
where their finger went, which the page had no feedback for at all.

The layer is `position: fixed` on the body rather than inside the card: the
outermost ring is 84px across and the card would clip it, and a fixed layer
outside the flow cannot widen the page at any width. It is `aria-hidden`,
`pointer-events: none` so it cannot swallow the tap that made it, and it
takes itself out of the document at 1800ms — without that, a page tapped
twenty times would carry twenty dead layers.

**The ring has a different colour on each theme**, and the measurement that
settled it is worth knowing. The butterfly's gold is right on the dark theme
and nearly invisible on the light one. In plain sRGB that does not show at
all: the gold reads a peak step of 63 against the light backdrop and 61
against the dark, which says parity. In CIELAB L\*, where the eye judges
lightness, the gold clears the perceptual threshold on **99 pixels** of ring
in light against **931** in dark — a channel step near white is worth far
less than the same step near black. The light theme uses a deep amber, which
clears it on 1099 for a mean of 7.9 L\* against dark's 8.7. The check
measures the ratio, not the absolutes: the amber reads about 0.88 and the
gold 0.38, so its bar sits between the two rather than at a round number.

Three things in it are less obvious than they look:

**Where it lands.** The perch comes from a `Range` over the accent span's
last character, and the top of the ink from the font's own metrics
(`actualBoundingBoxAscent`) rather than from the box — the box carries the
font's leading, which would park the butterfly in mid-air above the letter.
The feet go at 24% across the glyph, which is the stem of an `h`, not the
arch.

**`--bf-perch`.** The drawing lands with its feet on the ink, which is right
on a large name and wrong on a small one: at `0` the body covered the letter
outright and the name once read *Soleimanzaden*. The perch lifts it by a
share of its own height so only a wing tip overlaps. It is a CSS custom
property, read by the script, so the breakpoint lives with every other
breakpoint rather than as a number in JavaScript.

It **drops to `0.13` below 560px**, because the same share eats more of a
17px letter than of a 22px one. The box numbers hide this completely — the
boxes overlap by about the same amount at every width — because the
butterfly's lowest ink is a hindwing tip inside a box that is mostly empty.
Measured on rendered pixels instead, the drawing met the letter by 2px on a
desktop and only 1px on a phone, which is what reads as hovering a hair
above it. With the override it is 5px.

That share is what lets the butterfly be large. A bigger drawing lifts
proportionally higher, so size costs little in legibility: measured across
the whole name, the ink stays under 0.6% covered from `0.72em` right up to
`1.40em`. The default `width` is `1.20em` — wider than the name's cap
height, so it reads as a monarch rather than a speck. Turn it up and the
only real limit is the avatar above it.

`checks.js` measures the coverage in pixels — it hides the butterfly, hides
the name, and diffs the two to find which pixels are ink, then counts how
many the butterfly takes. Three details in that are there because the
simpler versions were wrong:

- It crops the **whole name**, not the letter under its feet. Perched
  mid-name, the letter it could spoil is as likely to be the `S` beside it.
- It runs in **dark**, the worse of the two themes, because the glow around
  the wings hides against a pale background and tells against a dark one.
- It **pauses every animation** and steps the butterfly through its own
  cycle by hand, taking the worst pose. One frame is luck — the same build
  read 0.58% and then 0.86%. But waiting between frames is worse: the name's
  accent gradient sweeps too, so a reference shot taken a second later
  disagrees everywhere the gradient moved, and the whole accent span counts
  as covered. That read 24%.

Perched it covers 2.3% — the glow's halo on the letter tops, with the name
fully legible in every pose. At `PERCH: 0.12` it is 4.6% and the body starts
to eat the `h`; at `PERCH: 0`, 7.5%. The check fails above 3.5%, which sits
between the last legible reading and the first spoiled one.

A second check asks that it landed on the *right* letter, since covering no
ink is just as true at the far end of the name — dropping the accent-span
lookup slipped past every other check here.

**The flight path.** A cubic Bézier sampled at 90 steps, with the rotation at
each step taken from the heading between its neighbours, easing to a fixed
tilt over the last fifth. It's one Web Animations keyframe list, so the
browser runs it off the main thread; nothing drives it per frame.

**At rest it breathes, and in the dark it glows.** The wings give two quick
beats and then hold open for a long pause — a butterfly settled on a flower,
not one about to leave. On the dark theme the drawing also carries a gold
lantern glow, brightening on the same clock as the beats, because black edges
on a near-black page otherwise let its outline sink into the background. The
light theme keeps the plain shadow: on a pale page a glow reads as a yellow
haze, and the black border already stands out.

**It reacts to you.** Pointing at a resting butterfly, or clicking it, sets
its wings fluttering at `bf-flap`'s 0.14s — the blog's own beat, the one it
uses in flight. The glow keeps the same clock, brightening as the wings
close. A click holds the flutter for 900ms afterwards, which is what makes
it work on a phone: there is no hover on a touch screen, so without that a
tap would do nothing to the wings.

The blog itself has no hover or click reaction — its wings move in flight
and on the resting cycle and nowhere else — so this part is an addition, not
a port. What *is* taken from it is the beat: an earlier version here invented
two speeds, 0.5s for hover and 0.16s for a click, and they are gone.

Hover is gated behind `(hover: hover) and (pointer: fine)`. On a touch screen
the hover state sticks after a tap, which would leave a phone with a
butterfly beating its wings at nobody.

**It introduces itself.** A 30px butterfly with no affordance is
undiscoverable — almost nobody learns the note is there. So as it lands, the
note opens by itself, on every visit. It was once-per-visitor via
`localStorage`, which meant the note the butterfly exists for was never seen
again by anyone coming back; nothing is stored now.

Three things make that worth having rather than annoying:

**The room opens with it.** The note used to fade into a gap that was
already there: everything below jumped its full height — 104px at 900px,
162px at 320px — in one frame, and the note then caught up inside the space.
Now the box itself grows, so the page settles downward as the note slides in.

Two things that are easy to get wrong here, both found by measuring rather
than reasoning:

- **The height cannot be a fixed cap.** `--note-h` is the note's own height,
  set from script in the same frame the animation starts — reading
  `offsetHeight` forces layout but not a paint, so the full-height state is
  never on screen. A constant cannot work: 260px on a 104px note finishes the
  growth in the first 40% of the duration and then stalls. The cap is
  released once the animation ends, or the note stays pinned to the height it
  opened at and clips itself the first time its text rewraps.
- **`box-sizing: border-box` does not collapse the padding.** A border box
  cannot be shorter than its own padding and border, so `max-height: 0` floors
  at 23px here unless the padding is animated too — a bar of empty note
  sitting open before the reveal starts.

It also needs its own easing. `--ease` is near-expo and puts **76% of its
travel in the first quarter**, which is right for a small control settling and
is exactly the "all at once, then a long tail" this was meant to fix.
`--ease-reveal` is even — 4% / 24% / 78% at the quarters — so the growth has a
middle.

The note sets `text-align: left` rather than inheriting the profile's
centring. It is a paragraph: centred, its five lines start at five different
x positions spanning 21px, so the eye hunts for each line's start. It also
made the same words read two ways, since the intro below was left-aligned
and the popover was not.

- **It hides nothing.** The intro sits in the page's *flow*, under the name,
  and pushes the rest down. Both overlay positions were measured and both
  were bad: over the butterfly it covers **84% of the avatar**, and below the
  name as an overlay it buries **100% of the tagline** and 61% of the handle.
  Pushing costs about 155px, which still leaves the first link above the fold
  on a 360px-tall-viewport phone.
- **It waits to be closed**, rather than vanishing on a timer — and it has a
  close button rather than dying to any stray tap, which would lose it for
  most visitors before they read a line. The intro is `position: relative`
  for that button's sake: it lays out the same as `static` in the flow, but
  `static` is not a containing block, so the absolutely positioned button
  escaped to `#card` and sat 214px above the note in the card's corner. A
  check asserts it is *inside* the note, because clicking it worked
  perfectly from there. Closing collapses the space back
  gradually, so the links do not jump up under a finger already moving
  towards one.
- **Closing it is final for that reading.** Nothing is remembered, so a
  reload brings it back, but within one visit it goes away and stays away.
  That is less obvious than it sounds: collapsing the intro resizes the card,
  which is what the observer keeping the butterfly on its letter watches, so
  the path that shows the intro runs again. `introDone` stops it. Without
  that guard the DOM still *looks* right — the close finishing strips the
  attributes back off — and all that is left is a flag saying the intro is
  up, so the butterfly's next click closes something invisible instead of
  opening the note. The close's fallback timer is guarded for the same
  reason: it used to be able to fire after a reader had reopened the note and
  tell a screen reader it was shut.

This is why the hover rule is `:has()` and not `+`. The note used to be the
butterfly's next sibling, which is what the adjacent combinator needs; the
intro puts it in the flow under the name, nowhere near the butterfly in the
DOM. Asking the card whether its butterfly is hovered works wherever the note
lives.

With `prefers-reduced-motion` it skips the flight, is simply already there,
and does not react to hover or clicks. Those two rules are named explicitly
in the reduced-motion guard — they are more specific than the resting rules
it already covered, so without them a reader who asked for less motion would
still get a flutter the moment the pointer crossed it.

A `ResizeObserver` re-perches it when the card reflows — but it follows
**width** changes only unconditionally. The intro note animates the card's
*height*, and re-perching on that fights the animation for no reason: the
letter has not moved, only what is under it. Width is different, because it
re-wraps the name and does move the letter, and the observer used to skip
those too while the intro was open. Open the intro on a phone, turn it to
landscape, and the butterfly floated **63px left and 27px above** its letter
until the note was closed.

**It keeps 13.0px (390) / 9.8px (900) of clear air from the photo.** Nothing
set that distance — it is whatever the profile grid's 10px row gap, the
name's top margin and `--bf-perch` leave over, and at the 6px margin it
started with, a wingtip passed within **3.7px** of the frame's corner at
430px wide and under 7px at every width. The lever is the name's top margin,
now 14px, because the butterfly rides down with the name; the corner radius
is a second one, worth about 5px between 22px and 34px.

Box overlap cannot see any of this — an SVG box is mostly empty — so
`checks.js` isolates the butterfly's own ink by diffing a frame with it
against one without, then measures each inked pixel's distance to the
frame's rounded rectangle. Two things that measurement needs, both learned
the hard way: wait for the geometry to **stop moving** rather than for
`state === "resting"`, which is set at touchdown while the note is still
growing underneath (a reading 300ms later gave −22px, a collision that is
not there); and wind the wings back to `currentTime = 0`, since the pose
they happen to be paused in moves the nearest wingtip by about a pixel.

The drawing, the flight, the resting beat, the dark-theme glow and the note
are ported from [blog.kiarashs.ir](https://blog.kiarashs.ir/)
([KiarashS/personal-academic-blog](https://github.com/KiarashS/personal-academic-blog)),
where the same butterfly sits on the site's title.

**The values come from the deployed stylesheet, not from the repository.**
The first port read `personal-academic-blog` at `30bf40a` and took a glow of
`2px/55%` and `7px/35%`; the live site had since softened it to `1.5px/40%`
and `5px/18%`, and the two sat visibly apart with nothing to say so. The
glow is now pinned numerically in `checks.js`, so if the blog changes again
this fails rather than drifting — which is right: someone then has to decide,
instead of the two quietly diverging a second time.

### The typed tagline

Give `tagline` a **list** and it types each phrase out, holds, backspaces and
moves to the next, forever:

```js
tagline: [
  "Researcher",
  "ML/AI Enthusiast",
  "Senior Software Engineer",
  "Blogger",
],
```

Give it a **plain string** instead and it renders as static text, no animation:

```js
tagline: "Software engineer · builder of things for the web.",
```

Pacing and the lead-in live in the `typing` block (times in milliseconds):

| Option | Default | What it does |
| --- | --- | --- |
| `prefix` | `"I'm a "` | Static muted text before the typed phrase. `""` for none |
| `typeSpeed` | `90` | Delay between typed characters |
| `backSpeed` | `45` | Delay between deleted characters |
| `holdDelay` | `1800` | Pause once a phrase is complete |
| `startDelay` | `500` | Wait before the first character |
| `cursor` | `"\|"` | The blinking character. `""` hides it |
| `smartBackspace` | `true` | Keep the shared opening of adjacent phrases |
| `loop` | `true` | `false` stops on the last phrase |

`smartBackspace` only deletes back to the last character two neighbouring
phrases share — so `"Blogger"` → `"Blogging"` rewrites just the tail rather
than retyping the whole word. Order your phrases with that in mind.

`prefix` renders in the muted text colour so the typed phrase stays the
emphasis, and it only applies when `tagline` is a list. The article lives in
each phrase rather than the prefix — `"I'm "` plus `"an ML/AI Enthusiast"` —
because a fixed `"I'm a "` reads wrong before a vowel *sound*.

Two things worth knowing: typed phrases **don't wrap**, because a word hopping
to a second line mid-keystroke reads as a glitch — so keep them short. And
visitors who ask their system for reduced motion get the first phrase as plain
static text with no cursor. The full list is always exposed to screen readers
as ordinary sentences, so nothing is lost to assistive tech.

### Several email addresses

Rather than one `mailto:` row, the page can open a popup listing every inbox
you want to publish. Any link or social with `action: "emails"` opens it:

```js
{ label: "Email me", description: "Pick the right inbox", action: "emails", icon: "mail" }
```

The addresses themselves live in one place, so a link and a social icon can
share the same list:

```js
emailer: {
  title: "Say hello",
  subtitle: "Tap an address to copy it, or open it in your mail app.",
  addresses: [
    { label: "Personal", address: "you@gmail.com",  note: "Anything and everything", primary: true },
    { label: "Work",     address: "you@company.com", note: "Consulting and contracts" },
  ],
}
```

Addresses are stored split, so no `user@domain` string sits in the source for
a harvester to lift with a regex:

```js
{ label: "Work", user: "you", domain: "gmail.com", note: "…" }
```

The page joins them at render time. `address: "you@gmail.com"` still works if
you'd rather not bother. This stops naive scrapers, not ones that run
JavaScript — the same limit any client-side obfuscation has, including the
HTML entities it replaced.

`primary: true` gives a row the gradient icon and an accent border. Each row
has a copy button (the label flips to "Copied") and a compose button that
opens the visitor's mail app. The popup closes on Esc, on a backdrop click,
or via the close button, and returns focus to whatever opened it. Add as many
or as few addresses as you like — a single one works fine.

### Interests

```js
interests: {
  heading: "My Free Time:",
  items: [
    { label: "Swimming", icon: "swimming" },
    { label: "Collecting Watches", icon: "watch" },
  ],
}
```

A wrapped cluster of chips. A spotlight walks along them **once**, the first
time the section comes into view, and then stops for good: every chip ends at
full ink (`.interests.is-rested`) and nothing moves again.

It used to loop, and that was worse than no animation at all. Two reasons,
both measurable:

- A full pass was nine chips x 1.9s = **17 seconds**, far longer than anyone
  spends on a link page — and scrolling away reset it to the first chip, so
  the last few effectively never lit.
- The highlight worked by leaving everything else dimmed, so eight of the
  nine sat de-emphasised the whole time a visitor was reading them. People
  read a cluster like this in one sweep, not one item at a time.

Playing once keeps the sequential reveal and ends in the state the content
actually wants. The walk takes about 3.9s (`STEP` 380ms, `HOLD` 520ms) and
starts only after the section's entrance animation has landed — otherwise
half of it would play behind `opacity: 0`.

Only light moves. The lit chip changes colour, lifts 2px and takes an accent
ring — its box never changes size, so nothing can reflow the page while
someone is reaching for a link below it. The last chip's ring fades at the
same moment every chip rises to full ink, so the walk dissolves into the
rested state rather than switching off.

The heading renders uppercase, so write it in ordinary case and let the CSS
do that.

**The heading is centred, because the chips are.** The list is
`justify-content: center`, so a left-aligned label was sharing an edge with
nothing: measured against the nearest chip on the first row, it sat **24-26px**
to the left at 320, 430 and 900, and 6px at 390. The fix is one rule on
`.interests > h2`.

The other way round — left-packing the chips so the heading's edge means
something — was built and rejected on measurement. Centring splits the slack
in a wrapped row; packing piles it all on the right, which doubles the ragged
edge at every width:

| | centred | left-packed |
|---|---|---|
| 320px | 39px | 77px |
| 390px | 74px | 147px |
| 430px | 94px | 187px |
| 900px | 143px | **285px** |

With nine items the last row holds one chip, and at 900px it would sit against
a 285px hole. Centred, the same chip reads as a taper.

The rule is scoped to `.interests > h2`, not to `.posts__head`, which the two
sections share. The blog heading sits over full-width posts and belongs on the
left; it is off the page today only because the `blog` block in `config.js` is
commented out, so a shared rule would break silently the day it comes back.

`text-indent: .09em` pays back the trailing letter-spacing, which the line box
counts and which therefore pushes centred text left. On painted pixels at
dpr 2 the heading is **1.5px left of the card's centre without it and 0.5px
with**. A `Range` over the text reports 0.00 either way and nearly had the
indent deleted as a mistake — the Range's own width *includes* the trailing
space, which is the entire quantity in question. The remaining 0.5px is glyph
side bearing, specific to this string, so widening the indent would only be
right until the words changed.

The check asserts both halves — the heading centred over its chips, and the
chips centred under it. Either alone is not the invariant: a left-packed list
still has a full-width box, so a centred heading sits over its centre and
passes while every chip has moved away from it. Reverting the heading reports
*"sits -103px off the centre of its own chips"* at 390; left-packing the chips
reports *"a row is 146px lopsided"*.

With `prefers-reduced-motion` the walk never runs and the section goes
straight to its rested state, which is the legible one anyway — so nothing
is lost by turning motion off.

Icons available for these: `tennis`, `walking`, `cooking`, `gaming`, `watch`,
`cycling`, `book`, `swimming`, `music`, plus everything in the main list.
They are drawn on the same 24x24 stroke grid as the link icons, which matters
more than it sounds: a tennis *racket* reads as a magnifying glass at 15px,
because the strings fall below the stroke width. It is a ball instead.

### Latest posts from your blog

Point `blog.feed` at an Atom or RSS feed and the page lists your newest posts
under the links:

```js
blog: {
  feed: "https://blog.kiarashs.ir/feed.xml",
  heading: "Latest writing",
  count: 3,
}
```

Three details worth knowing:

- Each post shows its publication day, formatted in the **visitor's** locale —
  "16 Feb 2026" or "Feb 16, 2026" — with the ISO date in a `<time datetime>`
  for anything reading the page rather than looking at it. Below 430px the
  date moves under the title instead of disappearing.
- Posts are sorted by **published** date, not last-modified. Fixing a typo in
  a 2020 post shouldn't push it back to the top of "latest". RSS only carries
  `pubDate`, and some Atom feeds omit `published`, so `updated` is the
  fallback rather than the first choice.
- The fetch is **deferred to idle** (`requestIdleCallback`, 2.5s timeout) so a
  slow feed can't hold up first paint. The section appears when it arrives.
- Any failure — feed down, no CORS header, malformed XML — leaves the section
  **absent**, silently. There's no error state to design around, and nothing
  shifts once the page has settled. Your feed does need to allow
  cross-origin reads (`access-control-allow-origin`), which most static hosts
  send for free; if yours doesn't, drop `feed` and the section goes away.

Remove the `blog` block entirely to turn the feature off.

### QR code

The toolbar's QR button opens a panel with `qr.image` in it — useful when
someone's standing in front of you:

```js
qr: {
  title: "Scan to open",
  subtitle: "Point a camera at the code.",
  image: "qr.svg",
  url: "https://links.kiarashs.ir/",
}
```

`url` is the address the code encodes. It isn't read at runtime — the image is
a static file — so **regenerate `qr.svg` whenever the URL changes**; `url` is
there to record what the shipped image actually points at. Any QR generator
will do, at medium error correction or better.

The code is drawn dark-on-white on its own white tile regardless of theme.
Letting it go transparent over dark glass would look better and scan worse,
and a code that doesn't scan has no reason to exist.

### vCard

A link with `action: "vcard"` builds a contact card from the config you've
already written and downloads it:

```js
{ label: "Save my contact", description: "Downloads a vCard with my details", action: "vcard", icon: "contact" }
```

Name, job title, every address the email chooser offers, and the URL of every
link and social on the page all come from the existing blocks, so there's no
separate `.vcf` to keep up to date. It's vCard 3.0, which is what Contacts on
iOS/macOS, Android and Outlook all read without complaint.

Each address keeps its `label`: `Work` becomes `TYPE=WORK` and `Personal`
becomes `TYPE=HOME`, so they import filed rather than as a pile of untyped
addresses. Any other label goes in untyped rather than being forced into a
category it doesn't fit. The row you mark `primary: true` gets `TYPE=PREF` —
the inbox a contact app replies to — and if no row is marked, the first one
does. Duplicates are dropped.

The URLs come from `links` and `socials` — **not** from `seo.sameAs`.
`sameAs` is a search-engine signal and deliberately lists canonical profiles
whether or not the page links to them, so building the card from it put rows
you'd commented out into people's address books. Comment a link out of
`config.js` and it leaves the card too.

One consequence: the card carries your links exactly as written, so a
`go.kiarashs.ir/…` shortlink goes in as the shortlink. That's the same URL a
visitor would get by tapping the row. If you'd rather a contact stored the
canonical destination, put the canonical URL on the link itself — `sameAs`
won't do it for you.

### The wallpaper

The shipped pair is **Fluent Web** — abstract ribbons and a sphere arc over a
starfield, as `wallpaper-night.svg` (dark) and `wallpaper.svg` (light). Both
are **vector**, which is the whole reason they suit this page: the artwork is
long hairline curves, and a sheet of glass can only visibly bend an *edge*.
Those curves run behind the link rows and bend through them.

Both are the artwork as supplied. An earlier `wallpaper.svg` was **derived**
from the dark one by flipping each mark's deviation from its field, because
no light file was to hand; it is gone. The derivation was a reasonable
stand-in and it was never the same picture — it carried the dark file's
tonality remapped, not the light variant's own geometry.

Replacing it moved three things, all measured:

| | derived | supplied |
|---|---|---|
| light contrast, worst of 50 spots | 5.19:1 | **5.64:1** |
| L\* texture against dark | 4.6 vs 4.2 | **4.0 vs 4.2** |
| mean tone, which `--wall-base` must match | `#abb1d5` | **`#f3f3f8`** |

The L\* check compares the two wallpapers on a patch of bare wallpaper and
fails if light drops below 0.8 of dark. It was written because the first
derivation *was* flat — mapped into a narrow band near white, where a given
luminance step is worth far less to the eye than the same step near black,
so both files measured a similar luminance ratio while light plainly read as
the flatter image. The supplied pair passes it at 0.95 without being asked
to.

They gzip to about **9 KB each**, which is less than a tenth of the WebP
photographs they replaced, and they do not pixelate on a 6K display.

Behind them there is a **flat tone**, not the mesh: `--wall-base`, sampled
from each wallpaper's own average over a full-bleed render — `#abb1d5`
light, `#252837` dark. This matters at load, not at rest. The sheet paints
the wallpaper, but not from the first frame: the file has to be fetched
*and decoded*, and whatever sits under it is what a reader sees until then.
That used to be the mesh, so a page with a wallpaper set opened on an
orange wash and then swapped it out. It is also the better failure — if the
file 404s the page rests on its wallpaper's own colour rather than a bridge
it no longer has. A check hides the sheet, which is that decode gap held
still, and fails on any warm pixel in either theme.

The drawn mesh remains as the fallback for `wallpaper` being
unset, in a Golden Gate palette: international orange for the span, low sun
through fog, washed morning blue, and the bay. Its four colours
(`--wall-span`, `--wall-haze`, `--wall-sky`, `--wall-water`) are deliberately
**independent of `accentFrom` / `accentTo`**. The accent belongs to your name
and the featured row; tying the sky to it means one can never change without
the other.

#### The pan

The wallpaper is never still. It travels an **ellipse**, as two nested
layers: `.backdrop__pan` carries the horizontal sweep and the zoom,
`.backdrop__sheet` inside it carries the vertical one, a quarter cycle
behind via a negative `animation-delay`. With x on a cosine and y on a sine,
the pair traces an ellipse.

| | |
|---|---|
| `--wall-drift` | `22s` per axis sweep, so a full circuit is 44s |
| `--wall-reach` / `--wall-rise` | `10%` / `6.5%` — the ellipse's two radii |
| `--wall-zoom` | `1.05`, constant |
| `--wall-bleed` | `14%` of oversize on every side |

**Why an ellipse rather than one sweep back and forth.** A single alternating
sweep has to stop and reverse at each end, and `ease-in-out` makes it
decelerate into that stop. Measured on the version that did this, the motion
a visitor saw in their first five seconds ranged from **2.1% to 36.8%** of
the image depending purely on when they arrived — a 17x swing, with about a
third of arrivals landing in a dead zone and reading the page as static.
Speeding that up does not fix it: it brings the dead zones round more often
and makes the reversal itself visible, which reads as a pendulum.

Offset by a quarter cycle, the two axes cover for each other — when x is at
its turn, y is at full speed — and the path closes on itself, so the loop is
seamless and the direction never reverses. Tracked live, the speed holds
between **8.7 and 13.3 px/s** wherever you arrive. That 1.5x range is just
the ratio of the ellipse's two radii, and it is never a stop.

**Two ways a moving wallpaper jumps, both fixed and both guarded.**

`.backdrop` is `position: fixed` with `height: 100lvh` — `lvh` specifically.
A fixed element is sized by the viewport, and on a phone the viewport changes
height every time the URL bar hides or returns, which resizes the backdrop
and rescales the `cover` image under it. Measured at 390px wide, a 844-to-788
change took the sheet from 1134px tall to 1059 and moved **10.9%** of the
pixels on screen mid-scroll. `lvh` is the *large* viewport height, the one
with the bar retracted, and it does not move as the bar comes and goes; `dvh`
is exactly the wrong choice, since tracking the bar is its whole purpose.
Scrolling with the viewport held constant moves the wallpaper 0.00%, so the
URL bar was the only cause. Headless has no URL bar, so the suite checks the
declaration rather than the behaviour.

The theme toggle **pauses the pan for the length of the wipe**. A view
transition freezes the outgoing page into a snapshot while the live DOM
carries on, so the pan and the snapshot ended **6.9px** apart and the
wallpaper snapped when the snapshot was dropped. Paused, the two agree, and
the only thing the wipe reveals is the other theme's image.

It is a **transform on elements the compositor owns**, not an animated
`background-position`, which would repaint the full viewport every frame.
The outer layer is oversized by `--wall-bleed` so the reach plus the zoom
can never pull an edge into frame; `scripts/checks.js` steps the pan by hand
and asserts the sheet still covers the viewport at sixteen points round the
path. Both layers hold still under `prefers-reduced-motion` — a guard naming
only one leaves half the motion running, which the suite checks for.

**Measure the drift over a few seconds, not over the whole sweep.** Two
earlier versions of this got it wrong and both shipped a backdrop that looked
static:

| What was measured | Reading | Why it was the wrong question |
|---|---|---|
| How far the sheet's left edge travels | 3px | Translate and scale nearly cancel at the boundary — a third of the image was changing while the edge sat still |
| Change from one end of the sweep to the other | 29% | Nobody watches for 72 seconds. That same page changed **0.42% in the first five seconds** and was indistinguishable from a still image |
| Change in a five-second window, at one phase | 26% | Sampled where that path happened to be fastest. The same page read **2.1%** near its turning points, which is where a third of visitors arrived |
| **Worst five-second window, swept round the whole path** | **28%** | What the unluckiest visitor sees |

The bar is 18%, which sits between the two shapes rather than at a round
number: the elliptical pan's worst window is 28%, the same page with the
quarter-cycle offset removed is 10%, and the backdrop that shipped looking
static was 2.2%. A bar of 10 passed the broken shape.

`--wall-bleed` is what pays for the travel: it oversizes the sheet, and
oversizing crops the artwork. 14% is as far as that trade is worth making —
at 18% the sphere arc and the ribbons are visibly tighter in exchange for
motion past what a backdrop should be doing.

#### Why the wallpaper is named twice

The two filenames appear both in `config.js` and as `--wallpaper` /
`--wallpaper-dark` in the stylesheet, and `<html>` carries a literal
`data-wallpaper`. That duplication is deliberate.

`config.js` is a separate request. Anything that waits for it cannot be on
screen at the first paint — so while the wallpaper was set from there, the
page opened on the *drawn mesh fallback*, a completely different pastel
backdrop, next to the card's empty glass shell, and only then swapped. On an
iPhone 13 emulation over slow 3G with 4x CPU throttling, served by a gzipping
server to match GitHub Pages, that wrong page was up for **535ms**.

CSS needs no fetch, so the defaults live there and the first paint is already
right. `config.js` still has the last word: it overrides both URLs, and a
config with no `wallpaper` removes the attribute and lets the mesh through.
That one case still flashes, and it is the right way round — the shipped
config has a wallpaper, so the common path is the fast one.

| | first paint | content | wrong backdrop |
|---|---|---|---|
| wallpaper set from `config.js` | 1056ms | 1621ms | **535ms** |
| wallpaper in CSS | **912ms** | 1732ms | **0ms** |

Content lands 111ms later because the wallpaper now starts downloading at the
first paint instead of after `config.js`, so the two share the pipe. A
`<link rel="preload">` on `config.js` was tried and made it *worse* (1809ms),
so it is not there.

Measure this over HTTP, never `file://` — `file://` ignores network
throttling, which reported 24ms for a 1.8-second problem. And measure against
a server that compresses: `python3 -m http.server` does not, and served the
56KB raw wallpaper instead of the 9.6KB GitHub Pages actually sends, which
inflated the content cost 6x.

Nothing stops the two copies drifting apart, so `scripts/checks.js` compares
them — the CSS side read from the file, since a live page has already been
overridden by `config.js`, and the config side read from the live page, since
a commented-out block is still text in the file.

The card is hidden until it has content, for the same reason: it is in the
static markup, so until the renderer runs it is an empty glass slab. Scripting
off is handled by the `<noscript>` style, and a `config.js` that fails replaces
`#card` outright, so neither case is left looking at nothing.

#### Using your own image instead

```js
theme: {
  wallpaper: "wallpaper.svg",
  wallpaperDark: "wallpaper-night.svg",   // optional, falls back to `wallpaper`
  wallpaperScrim: 0.82,                   // 0-1, the veil over it
}
```

Any raster format works too — the shipped pair is simply vector. Change these
and change the `--wallpaper` / `--wallpaper-dark` defaults in `index.html` to
match, or the checks will say so.

The image replaces the drawn mesh — which gives way to the flat
`--wall-base` described above, so nothing unrelated shows through before
the image decodes — the drawn bokeh switches off (an image brings its own
edges), and the vignette becomes a flat scrim. That scrim is
not decoration: an image behind 13px body text is where this page's contrast
gets spent, and `scripts/checks.js` is the arbiter — measured here, a busy
*photograph* at full strength took light to 4.14:1, under AA.

`wallpaperScrim` overrides **both** themes, so it is normally left unset.
The shipped default is `0` in both: no veil, the wallpaper at full strength.

**How much that costs depends entirely on the artwork, and the history here
is the argument for measuring rather than reasoning.** Under the Golden Gate
photographs at scrim 0, light's footer sat straight on the image and fell to
**2.87:1**; getting it back over AA cost a less clear card (`--pane` 0.26 to
0.36) *and* darker muted ink (`#3e4360` to `#2a2f4a`), split so neither lever
had to pay it alone.

Fluent Web is calm enough to need only half of that. The card is back at
**0.26**, because measured against this wallpaper light's worst reading moves
only 5.72 to 5.61 across `--pane` 0.36 to 0.22 — the binding spot is not on
the card at all. The darker ink **is** still doing work and cannot be given
back: restore `#3e4360` and light falls to 4.62, with 0.12 to spare.

Re-encode any raster image you drop in. The Golden Gate pair started as
6016x4147 PNGs at ~17 MB each; at 3200px wide and WebP q90 they were 55 KB
and 49 KB. Shipping the originals would have made the wallpaper 99.7% of the
page weight. The SVGs sidestep this — 9 KB gzipped each, at any resolution.

**On rights:** both wallpapers are Microsoft's Fluent Web artwork, supplied
by the repository owner and here at their decision. No licence accompanies
either. If you are forking this, replace them
with artwork you have the right to publish rather than inheriting that
choice. (The Golden Gate pair this replaced was Apple's, and carried the same
caveat.)

#### How the drawn one is built

Two layers, no image file. A **mesh** in the iOS manner — several broad colour
fields bleeding into one another rather than one gradient — and **bokeh**
orbs on top of it.

The bokeh is the part that matters for the glass. A sheet of glass can only
visibly bend an *edge*, and a mesh is pure gradient: it has none. That is why
a blurred photograph works so well behind this material — a blurred
photograph is just big soft-edged shapes. So the shapes are drawn rather than
photographed: nothing to ship, both themes from one source, and the strength
is a token per theme.

`--mesh-warm` and `--mesh-deep` are the two hues *outside* the accent pair; a
mesh built only from `accentFrom` and `accentTo` reads as a two-colour ramp,
not a wallpaper. `--mesh-a` / `--mesh-b` set how far each field carries,
`--vignette` how hard the edges fall off, and `--bokeh-opacity` /
`--bokeh-blur` the orbs.

Keep `--bokeh-blur` low. Out-of-focus highlights have *defined* circular
edges — that is what makes them bokeh rather than a wash, and the edge is the
only thing the glass can visibly bend. Blur them far enough and you are back
to a gradient with nothing to refract. Sharpening costs almost nothing here:
the binding contrast constraint on this page is the footer, which sits on the
card rather than on the wallpaper, so it barely moves with this value.

**The two themes are deliberately not symmetrical.** Dark runs the bokeh at
full strength; light runs it at a quarter. Measured on this page, the orbs at
dark's strength take light's muted text to 4.38:1, under AA — dark gets away
with it because its ink is pale and the orbs read as a dark field. Light is
also where this page is mostly read, on a phone, outdoors.

A flatter wallpaper means flatter buttons but a calmer page. Raising these
makes the glass more dramatic and the text harder to read, in that order.

### Sharing your Wi-Fi

A toolbar button opens a panel that turns a network into a QR code. A guest
points a camera at it and joins — no password read out letter by letter, no
`1` that might be an `l`.

**There are two ways to hold the network, and the choice is a security
decision, not a convenience one.**

A `network` in `config.js` is **published with the page**. Every visitor's
device can then draw the code, the panel opens straight to it, and the
address `?wifi` is enough on its own — put it on a printed card or a sign
and nobody has to find a button. The cost is that the password is readable
by anyone who finds the site, stays readable in this repository's history
after you change it, and lets anyone who has it join while they are within
radio range. That is a fair trade for a phone hotspot or a guest network
you are content to hand out, and a bad one for a home or office network.

Leave `network` out and the panel asks instead, keeps the answer in that
browser's `localStorage`, and draws the code there. Nothing is uploaded,
nothing is in the page's source, and only a device you have set up can show
a code at all — so guests scan it off your screen. This is the only way to
share a network whose password must not be published.

Beside the code the panel shows the **network name and the password**,
each with a copy button, because a code only helps a device with a camera —
a laptop, a console or a guest reading it out needs the two strings. The
password is monospace, where a lowercase `l` and a digit `1` cannot be
confused.

Both rows carry a word — `Network`, `Password` — set **inline rather than
stacked above the value**, the way the setup form's labels are. A lock icon
could as easily mean "this network is secured" as "this is the password",
so the word settles it; stacked, the two labels would have cost 40px of
height on a panel that only just fits. A check holds each row to one line,
so a longer word in another language cannot buy that clarity back with the
height.

The two labels share a **column**, so the name and the password start at
the same x instead of 6.6px apart — the raggedness came from `Password`
being a wider word than `Network`. The column's width is measured from the
labels after they render, not set in `em`, which would be a guess about one
language. It is measured with `offsetWidth` rather than a bounding rect:
the panel scales as it opens, so a rect taken at that moment is the
*scaled* width — 62px for a label that lays out at 66 — and the column came
out too narrow to hold the very label it was measured from.

There is **no colon** after either label, which was considered and
measured. With the labels left-aligned, where each sits the same distance
from its own icon, the colons land 6.6px apart and make a second ragged
edge inside a column built to remove one. Lining the colons up means
right-aligning the labels, which then raggeds each label's distance from
its icon by that same 6.6px — trading the fault for its mirror image. The
column, and the contrast in size, weight and case, already separate label
from value; a colon is punctuation for running text, and in a two-column
layout the column is the separator.

The password is set in the **same ink and the same weight** as the network
name. They were already the same colour; what still told them apart was
weight 400 against 600, which reads as a lighter grey even when the pixels
are the same hue. They are peers — both are things a guest copies — so the
only difference left between them is the monospace face.

A second check holds each label **quieter than the value it labels**, which
is not a matter of taste. In the light theme `--text-faint` is *darker* than
`--text-soft` — faint was darkened to clear the 4.5:1 contrast floor and
overshot soft on the way — so anything reaching for "the quietest ink"
there gets the second loudest instead. The password was left standing
quieter than its own label until this was measured. It is compared against
the row's own background, because which direction counts as quiet flips
between the themes.

Whether it is masked follows from which mode is in play, rather than being
a setting. A **published** password is plain on screen: `config.js` is in
the page's source and the code directly above it encodes the same string,
so dots would be a gesture at a privacy the page does not have, costing a
guest a tap for nothing. A password **kept on the device** is nowhere else,
so it stays behind an eye until asked for.

There is also an **Apple configuration profile** (`.mobileconfig`). A
scanned code joins the network once; a profile adds it to the device's own
settings, so an iPhone, iPad or Mac rejoins by itself afterwards. It is
built in the page from the same network, never fetched, and it is unsigned
— iOS says so and asks before installing, which is honest, since signing
needs a certificate this page cannot hold without publishing its private
key. `profile: false` removes the button and leaves everything else.

`enabled: false` removes the button, the panel and the `?wifi` link.

**`?emails`** does the same for the address chooser — a link to hand
someone who only wants to write to you. Both are read as flags, so
`?wifi=1` and `?utm_source=card&emails` work while `?wifibar` and
`?emailsomething` do not, and neither is stripped from the address, so a
bookmark of one still does what it did.

The second mode is why there is **a QR encoder in `index.html`**. The
easy way to make a QR code is to ask a service for one, which would mean
sending the password to a third party — and a password that leaves the
device is no longer a password. So the page encodes it itself: ISO 18004,
byte mode, error correction level M, versions 1 to 12, which is ample for
the 115-odd bytes a maximum-length SSID and WPA password come to.

Writing a QR encoder is the kind of thing that appears to work long before
it does, so it is checked two ways:

- Against **segno**, an independent encoder. For payloads that exactly fill
  a version's capacity the two matrices are **identical, module for module,
  from version 1 to 10**. Shorter payloads differ only in their padding
  bytes, which decoders never read.
- Through **jsQR**, an independent decoder: 861 round-trips covering every
  length from 1 to 287, all twelve versions, all eight masks, Persian and
  accented text included — every one came back byte for byte.

Three bugs surfaced in the process, and the first two are the reason the
module-level comparison was worth doing at all. The format information was
placed at `(row, col)` where the spec gives `(x, y)`, which writes the whole
format string down its own mirror image. The version-information BCH
remainder was computed by hunting for the top set bit each round, which is
wrong — and wrong **only from version 7 up**, since smaller symbols carry no
version block, so short payloads all worked. And alignment patterns were
skipped whenever their centre was already marked used, which also dropped
the legitimate ones sitting on the timing lines; versions 2 to 6 survived
that because there the only centres on a timing line are under a finder
anyway.

**The payload** is the ZXing format both iOS and Android parse:

```
WIFI:T:WPA;S:<ssid>;P:<password>;H:true;;
```

`\ ; , " :` are backslash-escaped, as in MECARD. This is not cosmetic: all
five are legal in an SSID or a WPA password, and unescaped they end the
field early, so the scanner reads a different network or nothing at all. A
check feeds it an SSID of `Guest;Net,"x":\` with a password of
`p;ss:w,o"rd\` and decodes the rendered code back.

Twenty-four checks cover the panel. They inject the config they need rather than
inheriting whatever is committed, so each keeps testing the mode it is
named for however `network` is set: the published-network path opens
straight to its code with nothing stored, the device-local path keeps a
typed password **out of the rendered DOM and out of every committed file**,
`?wifi` opens the code on arrival while a parameter that merely starts the
same way does not, and `enabled: false` beats all of it. One check fails if
the committed password is still the placeholder — a stale or unreplaced
password builds a code that scans perfectly and then fails to join, which
is the worst way for this to break.

The profile gets its own, and it parses what the page produced with a real
XML parser rather than matching on the string: iOS rejects a malformed
plist outright, and a profile can read correctly to a regex while carrying
an unescaped `&` that no parser will accept. It is checked with XML
metacharacters in both the name and the password, on an open network, and
on WEP.

Two of them are about the panel as an object on a screen rather than what
it encodes: that it fits **without a scrollbar** at eight screen sizes from
a 320x568 phone up, shrinking the code rather than scrolling when the room
runs out — and refusing a code too small to point a camera at as a way of
achieving that — and that **opening a dialog raises no tooltip**, which it
did, in two of the four ways a dialog can be opened.

### The social preview card

`og.jpg` is what Slack, WhatsApp, LinkedIn, Telegram and X render when the
link is shared. It is also the one part of this page nobody ever looks at,
which is why the card this replaced had drifted two redesigns behind: it
still showed a circular avatar, the photo with its black letterbox bars in
it, and the purple-and-grid wallpaper. Its alt text named three roles when
`config.js` listed four. None of that broke a check, because nothing checked
it.

Regenerate it after any visible change:

```
node scripts/og.js
```

**The card is not drawn from a template of its own.** It is built *inside*
`index.html`, out of the page's own elements and classes with the page's
stylesheet still attached — so the wallpaper, the accent gradient, the
avatar's frame and radius, the glass pill and every colour come from the
live page rather than a copy of it. Change the palette, the photo or the
roles and the card follows. Only the landscape arrangement and the type
sizes belong to the generator, because a 1200×630 card cannot borrow those
from a column 512px wide.

Two details:

- **The URL comes from `og:url`, not from `footer.linkLabel`.** The footer
  points at the main site; a card for `links.kiarashs.ir` that reads
  `kiarashs.ir` sends people somewhere else.
- **The pill has no green dot**, though the page's does. A card cannot
  expire, so a dot on it would still be claiming availability long after
  the page had stopped — see the next section.

**It has to be reproducible**, because the check regenerates it and compares.
Everything that moves is stopped and the wallpaper is parked at the start of
its path rather than wherever it had drifted to. Two runs give byte-identical
files.

The check compares mean absolute difference per channel rather than
demanding an exact match, since `og.jpg` is a JPEG and the fresh render is a
PNG of the same scene. The current card measures **2.4/255**; the stale one
measures **44.4**; the bar is 6.

### The availability pill's end date

```js
status: "Available for interesting work",
statusUntil: "2027-03-31",   // gone from 1 April; "" means it stays
```

`statusUntil` is optional and the last day is included. Leave it `""` or
delete the line and the pill stays until you clear `status` by hand — that
is the default and the original behaviour.

An availability notice is exactly the kind of line that goes on being shown
months after it stopped being true, and the person it is wrong about is the
last to notice, because they never read their own page.

**A date in the wrong shape is ignored and the pill stays.** Hiding it over
a typo is the worse failure: a pill that lingers a day is obvious, a pill
that silently vanished is very hard to diagnose.

Five checks cover it, and the two that matter most are the ones that must
*not* hide the pill — no end date at all, and a malformed date. The
malformed case is subtle: the obvious bad value, `"31/03/2027"`, sorts
*above* today's date as a string, so it leaves the pill up whether or not
the shape is checked, and the first version of that check passed with the
guard deleted. It now uses today's own year-and-month, which is a prefix of
today's date and so sorts strictly below it — that fails closed without the
guard, so it actually tests it.

### Snow

Off by default outside winter, and removable outright. Two switches, kept
separate so that "is it on?" is never buried inside a date comparison:

```js
seasonal: {
  enabled: true,     // the master switch — false turns it off every day of
                     // the year; deleting the block does the same
  from: "12-18",     // the window it may run in, "MM-DD", both ends included
  to:   "01-06",     // the window may wrap the new year, as this one does
}
```

There are two halves to it. Flakes fall **outside the card only**, and a
crust of snow settles on the **top rim of every link row**. The fall runs
once and removes itself after 14 seconds; the crust stays. That matches what
the rest of the page does — the interests walk once and rest, the butterfly
flies in once and perches — rather than adding the one thing that never
finishes.

**Why the flakes never cross the card.** A white flake behind pale body text
is not a small contrast cost, it is a total one. Parking one flake behind
every muted-text sample and measuring:

```
                           dark            light
no snow                    6.12:1          5.28:1
flake behind the glass     1.00:1  ✗       8.76:1
flake over everything      1.29:1  ✗       9.25:1
flake at 0.45 opacity      1.47:1  ✗       7.31:1
```

Dark fails all fourteen spots in all three variants. The rows are glass —
`--glass-fill` is 12% in dark — so there is nothing between a flake and the
text. Light is untouched or improved, because its ink is dark and a white
overlay only pushes it further apart; the two themes pull opposite ways.

So the falling layer carries a mask with the card's live rectangle cut out
of it, and a check asserts that **zero** flake pixels paint inside the card
in both themes at 390px and 900px. The crust is safe for a different reason:
it sits on the rim, 9px clear of a row's first line, which is also checked.

Three details that are not obvious:

- **The hole has to be recomputed, not computed once.** The layer is
  `position: fixed`, so the hole is in viewport coordinates, and three
  things move it: a resize, a scroll, and the card changing height on its
  own. The butterfly's intro note alone grows the card by about 104px — a
  hole computed once read 95px tall against a card that settled at 1473px.
  A `resize` listener, a passive `scroll` listener and a `ResizeObserver` on
  the card all feed it, and all three are torn down with the layer.

- **Flakes are aimed at the gutters.** A flake over the card is painted and
  then thrown away by the mask, so placing them uniformly spends most of
  them on nothing. The card leaves 43% of a 900px window uncovered but only
  10% of a 390px one, so a phone saw a quarter of the flurry a desktop did
  (130–300 flake pixels on screen against 390–570). Most of each flake's
  fall is now steered into a gutter — 595–913 on a phone — and its sway is
  clamped to that lane, because an unclamped 32px sway in a 20px gutter
  crosses the mask edge and back three times on the way down, which blinks
  rather than falls.

- **The crust is a ridge, not beads.** The first version gave each mound its
  own position, width and opacity at random: they landed with gaps and read
  as white pills floating above the button. Mounds are now spaced on a step
  and made wider than the step so they overlap, and the opacity is carried
  by the strip rather than the mound, so an overlap is invisible instead of
  a bright seam. The strip clips at 24px from each end — just past the 22px
  corner radius — so a 102px mound cannot hang off the row into open air.
  Light mode needs the shadow the ridge casts onto the row below it, since
  white snow on a pale lilac wallpaper has nothing else to separate it, so
  the strip reaches 6px into the row to give that shadow somewhere to land.

**Cost.** 34 flakes. Measured on a 390×844 viewport over five seconds, with
`Performance.getMetrics` task duration:

```
  0 flakes   14.9% of a core
 34 flakes   ~21%
 40 flakes   22.6%   (+52%)
160 flakes   30.1%
```

`LayoutCount` and `RecalcStyleCount` do not move, so it is raster and
compositing rather than layout.

Under `prefers-reduced-motion` the crust settles and nothing falls.

**One thing to know if you run the checks out of season.** Both wallpaper
checks sample the gutter beside the rows, which is exactly where the snow is
aimed. Between 18 December and 6 January they would measure snow rather than
artwork — the texture check read a dark L\* spread of 30.2 against its usual
4.2 — so they hide the falling layer first. The snow checks themselves force
the window open or shut through the config object rather than trusting the
calendar, so they exercise the feature in March as well as December.

### The theme wipe, and dimming

Two things on this page are done by the platform rather than by script, and
both are worth knowing about if you change them.

**The theme change is a View Transition.** The browser snapshots the old and
new documents; all the CSS has to say is how they are drawn:

```css
::view-transition-old(root),
::view-transition-new(root) { animation: none; }
::view-transition-new(root) { z-index: 1; animation: theme-wipe .5s var(--ease) forwards; }
```

The default is a cross-fade of *both* snapshots, which here shows two themes
at half strength at once and looks muddy — hence `animation: none` on the
pair, with the old one simply holding still underneath. The circle's centre
and radius come from the button that was pressed, set as `--wipe-x`,
`--wipe-y` and `--wipe-r` on `:root` for the duration. The radius has to
reach the furthest corner (`Math.hypot` of the larger distances on each
axis) or the wipe stops short and leaves a crescent of the old theme.

Without `startViewTransition`, or with reduced motion, the theme simply
changes — which is what it did before, so there is nothing to fall back to.

**The dimming is `:has()`.** While one row is hovered or focused, the others
drop to half opacity:

```css
@media (hover: hover) and (pointer: fine) {
  .links:has(.link:hover) .link:not(:hover) { opacity: .5; }
}
```

The list reacts to the state of its own child — before `:has()` that needed
a `pointerenter`/`pointerleave` pair on every row and a class toggled from
JS. Hover and keyboard only: on a touch screen there is no "considering",
and a finger landing on one row should not dim the other six. It is opacity
alone on purpose — a `filter` on a row would make it a backdrop root and put
out its own glass.

### The source line

```js
source: {
  label: "View source",
  url: "https://github.com/KiarashS/LinkTree",
  note: "No frameworks · no build step · works without JavaScript",
}
```

A quiet line under the footer. The claims are the point and they are only
worth making because the link settles them in one tap — so if you fork this
and add a dependency, change the note. Set `url` to `""` to drop the line.

It is the lowest-contrast text on the page, and it sits at the very bottom
of the card over the brightest part of the wallpaper, so it uses
`--text-faint` rather than the usual `--text-soft` for a quiet link:
`--text-soft` measured **3.49:1** there in light mode.

### Changing the colours

Everything is driven by two accent colours in `config.js`:

```js
theme: {
  accentFrom: "#7c5cff",
  accentTo:   "#22d3ee",
  default:    "auto",   // or "dark" / "light" to force one
}
```

The glass itself is tuned by a second set of tokens at the top of
`index.html` — `--glass-blur`, `--rim-top`, `--rim-side`, `--rim-bottom`,
`--inner-glow` and `--spec`. Raise `--rim-top` and `--spec` for a glassier,
more reflective surface; lower them for something flatter and calmer. Each is
defined once per theme.

Two tokens control how much of the background reaches your text. `--pane` is
the card's own fill — unlike `--surface` it *occludes*, so the aurora reads
around the card rather than through the words. `--blob-opacity` sets how
strong the drifting colour is. Lowering `--pane`'s alpha or raising
`--blob-opacity` makes the page more atmospheric and less readable; the
shipped values keep every row above 4.5:1 in both themes.

### Why the rows look like glass

A pane only reads as glass when something uneven shows through it. Every
button here is real glass: a thin fill, its own `backdrop-filter`, and a
Tahoe-style edge — a bright lip along the top where light catches the bevel,
a dimmer return along the bottom, a hairline ring, and a tight dark line just
inside the lip that reads as the thickness. The body stays nearly empty on
purpose; on this material the edge *is* the material.

**The glass is clear, not frosted.** `--glass-edge` is `saturate()` and
`brightness()` with no `blur()`. The wallpaper is built from long hairline
curves, and a blurred pane smears them where they cross a row — the curve
arrives at a row and leaves it somewhere else. Clear, the line runs straight
through and the rows read as glass rather than as frosted plastic. It costs
nothing in legibility here (5.20 dark / 4.81 light with the blur, the same
without) because the wallpaper is smooth gradients and there is nothing for
a blur to hide. Behind a busy photograph that would not hold — put the blur
back in `--glass-edge` and re-run the checks.

It also means nothing on the page depends on `backdrop-filter` surviving a
View Transition snapshot, which is engine-specific. `scripts/checks.js`
compares the rows mid-wipe against the rows after it, so if that ever starts
to differ the checks say so.

> **The trap, if you ever touch the entrance animation.** A row's
> `backdrop-filter` only works if nothing above it is transformed — Chromium
> confines a backdrop-filter to the subtree of the nearest transformed
> ancestor. `.reveal` leaves a transform on each `<li>`, so while that class
> is attached, every row's blur is a silent no-op that still looks correct in
> the source. That is why `settleReveals` **removes** the class once the
> animation ends rather than letting it sit there finished. Measured: 0% of
> the row's pixels move with the class on, ~12–20% with it off.
>
> This was misdiagnosed for a long time as "an ancestor with `backdrop-filter`
> is a backdrop root". That is a real rule, but it was not the cause here —
> removing the card's blur alone changed nothing. `scripts/checks.js` now
> toggles the filter and counts pixels, so the no-op cannot come back quietly.
> Its test pattern has to be **coloured**: the rows' filter is `saturate()`
> and `brightness()`, and `saturate()` cannot act on greyscale at all, so a
> black-and-white pattern cut the signal from 97% to 45%.

Every glass surface is thin enough to let the wallpaper through, which is
what makes them read as panes rather than paint: `--glass-fill` for the rows
and chips, `--pane` for the card, `--modal-bg` for the chooser, `--tip-bg`
for tooltips.

**In light the wallpaper is hardened, not the panes.** The supplied light
artwork is gentle — its green runs 230..255 — and behind a pane that reads
as almost nothing, so the rows looked like white cards with shadows. A
tinted `--glass-fill` was tried first and taken out: colouring the panes
makes them a visible *material*, which is a different thing from glass, and
it cost the Wi-Fi panel's smallest lines 5.64:1 → 4.96:1. What makes a pane
read as glass is the wallpaper coming **through** it, so the fix belongs on
the wallpaper.

`--wall-edge` is a **linear stretch anchored at white**, not a contrast
boost, and the distinction is the whole thing. `contrast()` pivots on
mid-grey; every value in this picture is above that pivot, so it gets pushed
into the clip — `contrast(1.4)` alone renders the entire wallpaper
`255,255,255`. Anchoring at the top widens the range downward, where there
is room. `brightness(b)` then `contrast(c)` composes to
`out = v·b·c + 0.5(1−c)`, so for a slope `k` that leaves white at white:

```
c = 2k − 1       b = k / (2k − 1)       k = 2.5  →  brightness(0.625) contrast(4)
```

| | flat | hardened |
|---|---|---|
| local edge step, 99.9th percentile | 10 | **25** |
| wallpaper's own L\* spread | 4.3 | **11.0** |
| L\* still visible through a link row | 2.8 | **6.2** |
| worst of the 50 contrast spots | 5.53:1 | 5.38:1 |

Dark sets `--wall-edge: none` — its artwork is already contrasty and the
same stretch would crush its shadows. Set it in **all three** theme blocks:
miss the explicit `:root[data-theme="dark"]` one and a page *toggled* to
dark inherits light's stretch, which the checks' four-route test catches.

`--wall-base` moves with it, `#f3f3f8` → `#e2e2ee`. Sample it from a real
viewport rather than a full-bleed render: the stretch amplifies the
difference between crops, so full-bleed reads `#f3f2f7` while a phone shows
`#dfe1ee`, and the pre-decode tone would visibly step.

How clear they can go is set by the text on them, and the binding element is
not the obvious one. Make the rows clearer and the first thing to fail is the
**chooser's subtitle**, because it sits on `--modal-bg` and uses
`--text-soft` — a different surface and a different ink from anything on the
card. That is why `scripts/checks.js` opens the dialog and measures inside
it, in a second pass: while the dialog is open its `::backdrop` dims
everything behind, so the card and the modal cannot be read together. There is no
texture layer on the card or the backdrop — no grain, no mottle, no bands.
Everything the glass bends is the wallpaper itself.

`scripts/checks.js` measures the colour each piece of muted text actually
sits on — it hides the ink and samples the pixel underneath — in both themes,
so turning anything up will tell you when you've gone too far. Tune by
measuring, not by eye: the value that looks fine on your monitor is the one
eating the contrast on someone else's.

A few accent combinations that work well:

| Look | `accentFrom` → `accentTo` |
| --- | --- |
| Violet → cyan (default) | `#7c5cff` → `#22d3ee` |
| Sunset | `#f97316` → `#ec4899` |
| Mint | `#22c55e` → `#06b6d4` |
| Royal | `#6366f1` → `#a855f7` |

### Search engines

The `seo` block feeds a JSON-LD `Person` record, built from config at render
time so it can't drift from what the page actually links to:

```js
seo: {
  url: "https://links.kiarashs.ir/",
  jobTitle: "Researcher, Senior Software Engineer",
  sameAs: ["https://github.com/…", "https://scholar.google.com/…"],
}
```

Give `sameAs` the **canonical destinations**, not shortlinks that redirect —
a redirector is a weaker signal for tying your profiles together.

The social card is `og.jpg` at 1200×630 with `twitter:card:
summary_large_image`, so shared links render as a full-width preview rather
than a thumbnail. Regenerate it however you like; only the dimensions and the
filename matter.

## Checks

`scripts/checks.js` guards the things that are easy to break by editing
`config.js` and hard to spot by eye: text contrast in both themes, overflow at
four widths, placeholder URLs left behind, plain email addresses leaking into
the source, the popup opening, the vCard matching the page link-for-link and
address-for-address, the no-JS fallback still reaching a link, feed ordering,
and the JSON-LD parsing.

It also guards the Wi-Fi panel — that its code decodes to the right
payload, and that a password typed into it reaches neither the DOM nor the
repo — the
social preview card against drifting away from the page,
the roles in its alt text, and the five cases of the availability pill's end
date.

In season it also guards the snow: both switches, the date gate, the crust
landing on every row, the clearance between the crust and a row's first
line, reduced motion leaving the fall unstarted, the fall actually ending —
and, the one the whole design rests on, that no flake paints inside the
card. Each forces the window open or shut through the config object rather
than reading the calendar, so they run the same in March as in December.

The contrast check measures **rendered pixels**, not computed CSS: the rows
are translucent over a wash, so the number that matters is the colour painted
behind the glyphs. It hides the ink, screenshots, and samples where the text
was — decorative glyphs (`aria-hidden`) are left out, since a contrast floor
is about text people have to read. It kills each element's transition before
hiding the ink: anything that fades its colour is still half-painted 0ms
later, and the sample then reads a half-faded glyph as the background. That
is how the source line once measured 1.24:1 against a background that is in
fact dark.

The animated pieces are checked by what they end up doing, not by whether the
code is present — the interest walk lights every chip and then stops, the
theme wipe actually runs on `::view-transition-new(root)`, the butterfly
flies in, lands on the right letter, and covers under 3.5% of the name's
ink at the worst pose in its rest cycle. Each of those
checks was confirmed to **fail** when the thing it guards was broken on
purpose; a check that has never failed is a check you don't know works.

```bash
npm i -D playwright pngjs && npx playwright install chromium
node scripts/checks.js
```

Set `CHROMIUM_PATH` to use a browser you already have instead of Playwright's
own download.

The feed test runs against a **stub**, so the suite passes offline and a feed
outage can't turn CI red — console errors coming from the feed host are
ignored for the same reason. It exits non-zero on failure, so CI can use it
unchanged. The site itself stays dependency-free; nothing here ships to
visitors.

## Deploying to GitHub Pages

1. Push to the `main` branch of this repository.
2. **Settings → Pages → Source: Deploy from a branch**, pick `main` and `/ (root)`.
3. Your page goes live at `https://<username>.github.io/LinkTree/`.

It's plain static HTML, so Netlify, Vercel, Cloudflare Pages or any web host
works exactly the same way — no build command, publish the repository root.

### Seeing your edits (caching)

The page and its config are cached for very different lengths of time.
Measured on the live site, where Cloudflare sits in front of GitHub Pages:

```
index.html   max-age=600     10 minutes
config.js    max-age=14400   4 hours
```

`config.js` is held **twenty-four times longer than the page that loads it**.
So you edit it, reload, and nothing changes — the browser reuses what it has
without asking the server, for up to four hours. Reproduced against a server
sending exactly those two headers: the edit was invisible on the next load,
and the request never left the machine.

`index.html` carries a small `freshConfig` block that fixes this. After the
page has painted it reads the copy the browser already has, asks the server
for the current one, and reloads if the two differ.

Three details are load-bearing:

- **The cached read is free.** The `<script>` tag has just put `config.js`
  in the HTTP cache, so `cache: 'force-cache'` is served from there without
  touching the network. Only the second request goes out, and it goes out
  after `load`, so nothing a reader sees waits for it. Measured cost: one
  6.8 KB request, after paint.
- **The order of the two fetches matters.** `cache: 'reload'` writes what it
  gets into the cache, so asking for the cached copy *afterwards* hands back
  the new file and the two always match. The cached read has to finish
  first, which is why they are chained rather than run together.
- **It compares text, not the parsed object.** The alternative is to `eval`
  the fetched file to compare it against `window.LINKTREE_CONFIG`. There is
  no Content-Security-Policy on this page today, and that is not a reason to
  need one gone tomorrow.

It reloads at most once, and only if it can record in `sessionStorage` that
it did — without somewhere to write that down there is no way to stop a
loop, so it leaves the page alone instead of starting one.

Two things it deliberately does not do. It does not re-render in place: the
reload is simpler and cannot leave the wallpaper attributes, the structured
data or a half-played animation describing the old config. And it does not
run over `file://`, where there is no cache to be stale.

If you would rather fix this at the edge instead, a Cloudflare cache rule
setting **Browser Cache TTL** for `config.js` to *Respect Existing Headers*
brings it back in line with the page's own 10 minutes. That is a setting in
your Cloudflare dashboard rather than anything in this repository, and the
block above works whether or not you change it.

## Notes

- The social preview image and `<title>` live in the `<head>` of `index.html`;
  update them when you change your name or avatar.
- Your email address is public on the page by design. If you'd rather not
  publish it, remove the email entry from `links` and `socials` in `config.js`
  and point people at a contact form instead.

## License

MIT — do whatever you like with it.
