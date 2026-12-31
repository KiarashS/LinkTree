/* ------------------------------------------------------------------
 * scripts/checks.js — optional development tooling.
 *
 * The site itself has no dependencies; this file is the exception, and
 * nothing in it ships to visitors. It guards the properties that are
 * easy to break by editing config.js and hard to notice by eye.
 *
 *   npm i -D playwright && npx playwright install chromium
 *   node scripts/checks.js
 *
 * Exits non-zero if anything fails, so CI can use it as-is.
 * ------------------------------------------------------------------ */

const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PAGE = 'file://' + path.resolve(__dirname, '..', 'index.html');
const OG_FILE = path.resolve(__dirname, '..', 'og.jpg');
const WIDTHS = [320, 390, 430, 900];
const MIN_CONTRAST = 4.5;          // WCAG AA for normal-size text
/* Everything painted in the muted ink. They sit on different surfaces — a
   link row, a post row, the card itself — so each needs its own reading. */
/* aria-hidden ones are decoration — the separator dots and the footer heart —
   and a contrast floor is about text people have to read. */
const notHidden = (s) => s + ':not([aria-hidden="true"])';
const ON_CARD = ['.link__desc', '.handle', '.post__date', '.posts__head',
                 '.foot span', '.interest__label', '.source a', '.source__note']
  .map(notHidden).join(',');
/* The chooser is its own glass surface, so making it clearer is a separate
   risk from making the rows clearer. These go unmeasured unless the dialog
   is opened — and once it is, its ::backdrop dims everything behind it, so
   the two sets cannot be read in the same pass. */
const IN_MODAL = ['.mail__note', '.mail__addr', '.mail__label', '.modal__sub']
  .map(notHidden).join(',');
/* The butterfly's note is a third surface again — denser than the glass, so
   it carries its own risk. It only exists while the note is open. */
const IN_NOTE = ['.butterfly-note__title', '.butterfly-note__text']
  .map(notHidden).join(',');
/* The Wi-Fi panel is a fourth surface, and it has two faces: the form it
   shows before a network is stored and the code it shows after. Both carry
   muted ink on the modal's glass, and neither exists until it is opened. */
const IN_WIFI_FORM = ['.wf-field > label', '.wf-note span', '.wf-seg button', '.modal__sub']
  .map(notHidden).join(',');
/* Split by where they sit, because the code face is taller than the
   modal's scroll box and no one scroll position has all of it in view. */
const IN_WIFI_CODE = ['.wf-row code', '.wf-sub'].map(notHidden).join(',');
const IN_WIFI_CODE_END = ['.wf-how li', '.wf-acts button'].map(notHidden).join(',');
const PLACEHOLDERS = [/example\.com/i, /your-handle/i, /YOUR-NUMBER/i, /^#$/];

let failures = 0;
const ok = (m) => console.log('  ✓ ' + m);
const bad = (m) => { failures++; console.log('  ✗ ' + m); };

/* --- relative luminance, per WCAG --- */
const chan = (v) => {
  v /= 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const lum = (c) => 0.2126 * chan(c[0]) + 0.7152 * chan(c[1]) + 0.0722 * chan(c[2]);
const contrast = (a, b) => {
  const [x, y] = [lum(a), lum(b)];
  return +((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(2);
};

(async () => {
  /* CHROMIUM_PATH lets you point at a browser you already have rather than
     letting Playwright download its own — handy in a sandbox or on CI. */
  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

  /* ---- 1. Text stays legible in both themes ----------------------
     Sampled from a screenshot rather than computed from CSS: the rows
     are translucent over a gradient, so the value that matters is the
     pixel actually painted behind the text.                          */
  const { PNG } = (() => { try { return require('pngjs'); } catch (e) { return {}; } })();
  for (const scheme of ['dark', 'light']) {
    console.log(`\ncontrast — ${scheme}`);
    const page = await browser.newPage({ viewport: { width: 900, height: 1400 }, colorScheme: scheme });
    /* The Wi-Fi panel has two faces and only one is reachable at a time: a
       network in config.js opens straight to the code, so the form never
       appears. Taking the network away here puts both in reach of one
       pass -- the form, then the code it makes -- and the code face is the
       same either way but for its Edit and Forget buttons, which only the
       device-local path has and which this way get measured too. */
    await page.addInitScript(`(function () {
      var held;
      Object.defineProperty(window, 'LINKTREE_CONFIG', { configurable: true,
        get: function () { return held; },
        set: function (v) { delete (v.wifi || {}).network; held = v; } });
    })();`);
    await page.goto(PAGE);
    await page.waitForTimeout(2200);

    if (!PNG) { console.log('  ! pngjs not installed, skipping'); await page.close(); continue; }

    /* Open the chooser so its text is measurable. Everything behind it is
       covered by the dialog's ::backdrop, which is the point — those spots
       are measured on the first pass below, before this runs. */
    /* Measured in two passes. The chooser's text only exists once the dialog
       is open, and while it is open its ::backdrop covers everything behind
       it — so the card has to be read first, then the modal. */
    const measure = async (sel, scrollTo) => {
      if (scrollTo) {
        await page.evaluate((to) => {
          const body = document.querySelector('dialog[open] .modal__body');
          if (body) body.scrollTop = to === 'end' ? body.scrollHeight : 0;
        }, scrollTo);
        await page.waitForTimeout(250);
      }
      const spots = await page.evaluate((sel) =>
        [...document.querySelectorAll(sel)].flatMap((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return [];
          /* The sample is a viewport pixel, so an element scrolled out of
             its own scroll box still has a rect and still gets sampled --
             against whatever is painted at that point instead. That is how
             a .wf-how row in the panel read 1.71:1 against the page behind
             the dialog, with nothing wrong with the row. Ask what is
             actually at the point before trusting it. */
          const hit = document.elementFromPoint(
            Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
          if (!hit || !el.contains(hit)) return [];
          const spot = {
            what: el.className.split(' ')[0] || el.tagName.toLowerCase(),
            ink: getComputedStyle(el).color.match(/\d+/g).slice(0, 3).map(Number),
            /* Read the colour the glyphs actually sit on: hide the ink, then
               sample where it was. Sampling beside the text was close enough
               on a flat card, but next to a wash that pixel can belong to a
               different surface — or to a neighbour's glyphs. */
            x: Math.round(r.left + r.width / 2),
            y: Math.round(r.top + r.height / 2),
          };
          /* Kill the transition first. Anything that fades its colour on hover
             — the links in the footer and the source line both do — is still
             half-painted 0ms after the ink is hidden, and the sample then
             reads a half-faded glyph as if it were the background. That is
             how .source a measured 1.24:1 against a background that is in
             fact dark: the pixel was 63% of the way through a .25s fade. */
          el.style.transition = 'none';
          el.style.color = 'transparent';
          return [spot];
        }), sel);
      const png = PNG.sync.read(await page.screenshot());
      const out = [];
      for (const s of spots) {
        if (s.x >= png.width || s.y >= png.height) continue;
        const i = (png.width * s.y + s.x) << 2;
        out.push({ what: s.what,
                   value: contrast(s.ink, [png.data[i], png.data[i + 1], png.data[i + 2]]) });
      }
      return out;
    };

    const readings = await measure(ON_CARD);
    await page.evaluate(() => {
      const b = document.querySelector('[data-open-emails]');
      if (b) b.click();
    });
    await page.waitForTimeout(700);
    readings.push(...await measure(IN_MODAL));

    /* Close the chooser — its ::backdrop would dim the note too — then open
       the note by hand. Its own opening is behaviour, checked further down;
       here the only question is what colour the words are painted on. */
    await page.evaluate(() => {
      const d = document.querySelector('dialog[open]');
      if (d) d.close();
      const n = document.querySelector('.butterfly-note');
      if (n) n.setAttribute('data-open', '');
    });
    await page.waitForTimeout(400);
    readings.push(...await measure(IN_NOTE));

    /* The Wi-Fi panel, both faces. Opened through the real button and
       filled in through the real inputs, so what is measured is what a
       reader sees rather than a hand-built copy of it. */
    await page.evaluate(() => {
      const n = document.querySelector('.butterfly-note');
      if (n) n.removeAttribute('data-open');
      const b = document.getElementById('wifibtn');
      if (b) b.click();
    });
    await page.waitForTimeout(600);
    readings.push(...await measure(IN_WIFI_FORM));
    await page.evaluate(() => {
      document.querySelector('#wf-ssid').value = 'Kiarash Home';
      document.querySelector('#wf-pass').value = 'correct horse battery';
      document.querySelector('[data-make]').disabled = false;
      document.querySelector('[data-make]').click();
    });
    await page.waitForTimeout(500);
    readings.push(...await measure(IN_WIFI_CODE, 'top'));
    readings.push(...await measure(IN_WIFI_CODE_END, 'end'));

    const worst = readings.reduce((a, r) => (r.value < a.value ? r : a), { what: null, value: 99 });
    worst.value >= MIN_CONTRAST
      ? ok(`muted text ≥ ${MIN_CONTRAST}:1 on all ${readings.length} spots (worst ${worst.value}:1)`)
      : bad(`.${worst.what} is ${worst.value}:1, below ${MIN_CONTRAST}:1`);
    await page.close();
  }

  /* ---- 2. Nothing overflows, at any width ---- */
  console.log('\nlayout');
  for (const width of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(PAGE);
    await page.waitForTimeout(1500);
    const bleeds = await page.evaluate(() => {
      const w = document.documentElement.clientWidth;
      const out = [];
      document.querySelectorAll('.link, .mail, .tagline--typed, .name').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.right > w + 1 || r.left < -1) out.push(el.className);
      });
      return { out, scrollsX: document.documentElement.scrollWidth > w };
    });
    !bleeds.scrollsX && !bleeds.out.length
      ? ok(`${width}px — no overflow`)
      : bad(`${width}px — ${bleeds.scrollsX ? 'page scrolls sideways; ' : ''}${bleeds.out.join(', ')}`);
    await page.close();
  }

  /* ---- 3. Links are real, and the page is quiet ---- */
  console.log('\ncontent');
  /* Light, and say so. This page took the default scheme, which is light,
     so every wallpaper check below has always run on the light artwork by
     accident rather than by choice — and the motion bar underneath was
     calibrated as though it were dark. */
  const page = await browser.newPage({ viewport: { width: 900, height: 1400 }, colorScheme: 'light' });
  /* Console errors are buffered with where they came from, and filtered once
     the page has told us which feed is live — reading config.js as text would
     match a commented-out block, which is exactly how you turn the section
     off. The parsed config is the only honest answer. */
  const noise = [];
  page.on('pageerror', (e) => noise.push({ text: 'pageerror: ' + e.message, from: '' }));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const where = (m.location && m.location() && m.location().url) || '';
    noise.push({ text: 'console: ' + m.text(), from: where });
  });
  await page.goto(PAGE);
  await page.waitForTimeout(2200);

  const feed = await page.evaluate(() => ((window.LINKTREE_CONFIG || {}).blog || {}).feed || null);
  const feedHost = feed ? new URL(feed).host : null;
  /* The blog feed is optional by design — the section just stays absent if it
     fails — so a feed outage must not fail this run. A failed fetch names the
     host in the message sometimes and only in the console location others
     ("Failed to load resource: net::ERR_…"), so check both. */
  const fromFeed = (n) =>
    feedHost && (n.text.includes(feedHost) || n.from.includes(feedHost));

  const hrefs = await page.evaluate(() =>
    [...document.querySelectorAll('.link__body[href], .social[href]')]
      .map((a) => ({ label: (a.textContent || a.getAttribute('aria-label') || '').trim().split('\n')[0],
                     href: a.getAttribute('href') })));
  hrefs.length ? ok(`${hrefs.length} link targets found`) : bad('no links rendered');
  for (const { label, href } of hrefs) {
    const hit = PLACEHOLDERS.find((re) => re.test(href));
    if (hit) bad(`"${label}" still points at a placeholder: ${href}`);
  }
  if (!hrefs.some(({ href }) => PLACEHOLDERS.some((re) => re.test(href)))) ok('no placeholder URLs');

  /* No plain address in the served source — the anti-harvesting split. */
  const sources = ['config.js', 'index.html']
    .map((f) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8')).join('\n');
  const leaked = sources.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
  const real = leaked.filter((a) => !a.endsWith('anthropic.com') && !a.includes('example'));
  real.length ? bad('plain address in source: ' + real.join(', '))
              : ok('no plain email address in the source');

  /* Email popup opens and lists every configured address. */
  const rows = await page.evaluate(async () => {
    const btn = document.querySelector('[data-open-emails]');
    if (!btn) return -1;
    btn.click();
    await new Promise((r) => setTimeout(r, 700));
    return document.querySelectorAll('.mail').length;
  });
  rows > 0 ? ok(`email popup lists ${rows} address${rows === 1 ? '' : 'es'}`)
           : bad('email popup did not open');

  /* The rows' glass is real, not painted on.
     This is silently breakable: Chromium confines a backdrop-filter to the
     subtree of the nearest transformed ancestor, so one transform left on a
     wrapper — the entrance animation used to leave one — turns every row's
     blur into a no-op that still looks fine in code review. Toggle it and
     count pixels; a working blur moves ~20% of the row. */
  /* The popup check above left a <dialog> open, and its ::backdrop covers the
     rows in the top layer — every pixel below would read as unchanged. */
  await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  await page.waitForTimeout(500);

  const reveals = await page.evaluate(() => document.querySelectorAll('.reveal').length);
  reveals === 0 ? ok('entrance animation settled, no transforms left behind')
                : bad(`${reveals} element(s) still carry .reveal — row refraction is dead`);

  if (PNG) {
    const clip = await page.evaluate(() => {
      const r = document.querySelectorAll('.link')[2].getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y),
               width: Math.round(r.width), height: Math.round(r.height) };
    });
    /* A test pattern behind the card, because blurring a flat backdrop is a
       no-op whether or not backdrop-filter works — and the wallpaper is
       deliberately smooth. This isolates the mechanism from the content: with
       something high-frequency back there, a live blur must change the row. */
    await page.addStyleTag({ content:
      /* Saturated colours, not black and white. The rows' filter is
         saturate() and brightness() now that the blur is gone, and saturate()
         cannot act on greyscale at all — a monochrome pattern left only
         brightness() doing the work and cut the signal from 97% to 45%. */
      '.backdrop{background-image:repeating-linear-gradient(45deg,#0b8f6a 0 6px,#a01f6e 6px 12px) !important}' +
      // The bokeh and the vignette paint over .backdrop, so they would hide
      // the pattern and make a working blur look dead.
      '.backdrop::after,.backdrop::before{display:none !important}' });
    await page.waitForTimeout(300);
    const on = PNG.sync.read(await page.screenshot({ clip }));
    await page.addStyleTag({ content:
      '.link{backdrop-filter:none !important;-webkit-backdrop-filter:none !important}' });
    await page.waitForTimeout(300);
    const off = PNG.sync.read(await page.screenshot({ clip }));
    let moved = 0;
    for (let i = 0; i < on.data.length; i += 4) {
      if (Math.abs(on.data[i] - off.data[i]) > 2 ||
          Math.abs(on.data[i + 1] - off.data[i + 1]) > 2) moved++;
    }
    const pct = (100 * moved / (on.data.length / 4)).toFixed(1);
    moved > on.data.length / 4 * 0.20
      ? ok(`row backdrop-filter is live (moves ${pct}% of a test pattern)`)
      : bad(`row backdrop-filter is a no-op (${pct}%) — something above it is transformed`);
    await page.reload();                      // undo the override for later checks
    await page.waitForTimeout(2600);
  }

  /* ---- The landing sweep ----
     A wave of light that starts where the butterfly touches down and runs
     out through the letters. Four things can go wrong, and the first two
     are invisible from the code.

     It can light nothing. The wave paints the INK, so it is measured on
     glyph pixels only, against the same name with the wave held at zero.
     A bloom behind the letters was built first and died here: it read in
     dark and was a milky stain in light, because emission needs something
     darker than itself to read against, and the light card is near-white.
     So both themes are measured, and light is the one that used to fail.

     The name can be announced twice. The overlay is the whole name over
     again; aria-hidden is the only thing stopping a screen reader reading
     it a second time, and nothing on screen would ever show that it had
     stopped working.

     It can replay. `rest()` runs on every reflow that moves the letter, so
     without the once-per-reading guard, turning a phone sets the name
     flashing.

     And it can race the note, which starts growing on the same landing. */
  if (PNG) {
    for (const scheme of ['light', 'dark']) {
      const pg = await browser.newPage({ viewport: { width: 390, height: 844 },
                                         deviceScaleFactor: 2, colorScheme: scheme });
      await pg.goto(PAGE);
      await pg.waitForFunction(() => {
        const b = document.querySelector('.butterfly');
        return b && b.dataset.state === 'resting';
      }, { timeout: 25000 });
      const box = await pg.evaluate(() => {
        const r = document.querySelector('.name').getBoundingClientRect();
        return { x: 0, y: Math.round(r.top) - 6, width: 390, height: Math.round(r.height) + 12 };
      });
      /* Hold everything but the wave, so two frames differ only by it. */
      await pg.evaluate(() => document.getAnimations()
        .forEach((a) => { if (a.animationName !== 'name-ink') a.pause(); }));
      const at = async (ms) => {
        await pg.evaluate((t) => {
          const a = document.getAnimations().find((x) => x.animationName === 'name-ink');
          if (a) { a.pause(); a.currentTime = t; }
        }, ms);
        await pg.waitForTimeout(120);
        return PNG.sync.read(await pg.screenshot({ clip: box }));
      };
      const base = await at(0);
      const isInk = (px, i) => {
        const mx = Math.max(px[i], px[i + 1], px[i + 2]);
        const mn = Math.min(px[i], px[i + 1], px[i + 2]);
        return scheme === 'light' ? mx < 140 : mn > 150;
      };
      let ink = 0;
      for (let i = 0; i < base.data.length; i += 4) if (isInk(base.data, i)) ink++;
      let best = 0;
      for (const t of [180, 420, 700]) {
        const f = await at(t);
        let sum = 0, n = 0;
        for (let i = 0; i < base.data.length; i += 4) {
          if (!isInk(base.data, i)) continue;
          sum += (Math.abs(base.data[i] - f.data[i]) +
                  Math.abs(base.data[i + 1] - f.data[i + 1]) +
                  Math.abs(base.data[i + 2] - f.data[i + 2])) / 3;
          n++;
        }
        if (n && sum / n > best) best = sum / n;
      }
      /* Shipped: 23.5 in light, 15.4 in dark. The bar sits under dark,
         which is the weaker of the two because near-white ink has less
         room to lift than near-black ink has to deepen. Painting with the
         text's own colour reads 0.1. */
      ink > 2000 && best > 8
        ? ok(`the landing sweep lights the name in ${scheme} (${best.toFixed(1)} mean change over ${ink} ink pixels)`)
        : bad(`the landing sweep barely touches the ${scheme} name: ${best.toFixed(1)} mean change over ${ink} ink pixels (want over 8)`);
      await pg.close();
    }

    /* Announced once, and the wave neither replays nor races the note. */
    const pg = await browser.newPage({ viewport: { width: 390, height: 844 } });
    /* Read the WAVE'S OWN CLOCK at the moment the note appears, rather than
       timing the two events from outside. The first version put a
       MutationObserver on both attributes and subtracted the timestamps,
       and it read 483ms on an idle machine and 31ms on a loaded one with
       nothing changed in between: observer callbacks are batched, so under
       load both attributes land in one callback and both get stamped with
       the same performance.now(). The animation's currentTime cannot be
       batched -- it is the wave's own progress -- so this says how far the
       wave had actually got, which is the thing being asserted. */
    await pg.addInitScript(() => {
      window.__waveAt = null;
      addEventListener('DOMContentLoaded', () => {
        const tick = () => {
          const n = document.querySelector('.butterfly-note');
          if (n && n.hasAttribute('data-intro')) {
            const a = document.getAnimations().find((x) => x.animationName === 'name-ink');
            window.__waveAt = a ? Math.round(a.currentTime || 0) : -1;
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
    });
    await pg.goto(PAGE);
    await pg.waitForFunction(() => {
      const b = document.querySelector('.butterfly');
      return b && b.dataset.state === 'resting';
    }, { timeout: 25000 });

    const spoken = await pg.evaluate(() => {
      const walk = (el) => {
        if (el.nodeType === 3) return el.textContent;
        if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return '';
        return [...el.childNodes].map(walk).join('');
      };
      const h = document.querySelector('.name');
      return { announced: walk(h).trim().replace(/\s+/g, ' '),
               full: (window.LINKTREE_CONFIG.profile || {}).name || '' };
    });
    spoken.announced === spoken.full
      ? ok(`the name is announced once ("${spoken.announced}")`)
      : bad(`the name is announced as "${spoken.announced}" — the sweep overlay is reaching the accessibility tree`);

    /* Reflow it WHILE the wave is crossing, which is the case the guard is
       actually for. Re-adding an attribute that is already there does not
       restart a CSS animation, so the replay this check first looked for
       could not happen anyway -- it passed with the guard deleted, which
       made it worthless. What the guard really stops is `sweep()` running
       again and moving the origin out from under a wave in flight: turn
       the phone mid-sweep and the band jumps to the butterfly's new place
       and carries on from there. So both are asserted, and the origin is
       the one with teeth. */
    const originBefore = await pg.evaluate(() =>
      document.querySelector('.name__sweep').style.getPropertyValue('--sweep-x'));
    /* 320, not 430. At 430 the name keeps its single line and the
       recomputed origin comes out the same number either way -- measured
       0.00px moved with the guard and 0.00px without it, so the first
       version of this check only "failed" on floating-point noise in the
       ninth decimal. At 320 the name wraps to two lines and the letter
       really moves: 0.00px with the guard, 80.05px without. */
    await pg.setViewportSize({ width: 320, height: 900 });
    await pg.waitForTimeout(300);
    const originAfter = await pg.evaluate(() =>
      document.querySelector('.name__sweep').style.getPropertyValue('--sweep-x'));
    await pg.waitForTimeout(1500);
    const again = await pg.evaluate(() => document.getAnimations()
      .filter((a) => a.animationName === 'name-ink')
      .map((a) => Math.round(a.currentTime || 0)));
    const moved = Math.abs(parseFloat(originAfter) - parseFloat(originBefore));
    again.length === 1 && again[0] > 1000 && moved < 1
      ? ok(`the sweep plays once and a reflow mid-wave neither restarts it nor moves it (origin held at ${parseFloat(originBefore).toFixed(1)}px)`)
      : bad(`a reflow disturbed the sweep: ${again.length} animation(s) at ${JSON.stringify(again)}ms, ` +
            `origin moved ${moved.toFixed(2)}px`);

    /* Land, then light, then speak. Shipped: the wave is ~480ms along, of
       1150, by the time the note starts growing. Under 200 the two are
       running together on the same 150px of screen, which is what the
       sequencing exists to stop. */
    const waveAt = await pg.evaluate(() => window.__waveAt);
    waveAt != null && waveAt > 200
      ? ok(`the note follows the sweep rather than racing it (the wave was ${waveAt}ms along)`)
      : bad(`the note and the sweep start together: the wave was ` +
            `${waveAt == null ? 'never seen' : waveAt + 'ms'} along when the note opened`);
    await pg.close();
  }

  /* The butterfly flies in once and perches on the ascender of the name's
     last letter. Two things can go wrong and neither shows up as an error:
     the flight can never finish, leaving it stuck mid-air or invisible, and
     it can land too low and sit *on* the letter instead of on top of it —
     at PERCH 0 it covered the "h" outright and the name read
     "Soleimanzaden". The second one is measured in pixels, because the
     margin is a few of them and no amount of looking at the code shows it. */
  {
    await page.reload();
    await page.waitForSelector('.butterfly');
    const state = () => page.$eval('.butterfly', (b) => b.dataset.state);

    let flew = false;
    for (let t = 0; t < 70; t++) {            // ~7s; 0.9s wait + 3.6s flight
      if ((await state()) === 'flying') flew = true;
      if ((await state()) === 'resting') break;
      await page.waitForTimeout(100);
    }
    const landed = (await state()) === 'resting';
    flew && landed
      ? ok('butterfly flew in and landed')
      : bad(`butterfly state: flew=${flew}, resting=${landed} (now "${await state()}")`);

    /* How much of the name's ink does it cover? Compare three renders of the
       whole name: the name as it is, the name with the butterfly hidden, and
       the bare background. The last two give the pixels that are ink; the
       first says how many of those the butterfly took.

       The crop is the whole name, not the letter it sits on. It perches
       mid-name now — on the "h" that ends "Kiarash" — so the letter it could
       spoil is as likely to be the "S" beside it as the one under its feet. */
    if (PNG && landed) {
      /* On its own page, in dark. The glow around the wings reads against a
         pale background and hides against a dark one, so dark is the worse
         of the two themes here — measure that one and the threshold does not
         depend on which scheme the suite happens to run in. */
      const dark = await browser.newPage({ viewport: { width: 900, height: 1400 }, colorScheme: 'dark' });
      await dark.goto(PAGE);
      await dark.waitForSelector('.butterfly');
      for (let t = 0; t < 70; t++) {
        if (await dark.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
        await dark.waitForTimeout(100);
      }
      await dark.waitForTimeout(300);
      const crop = await dark.evaluate(() => {
        const r = document.querySelector('.name').getBoundingClientRect();
        return { x: Math.floor(r.left), y: Math.floor(r.top),
                 width: Math.ceil(r.width), height: Math.ceil(r.height) };
      });
      /* Freeze the page, then step the butterfly through its own cycle.

         Both halves of that matter. The glow around its wings pulses and the
         wings breathe while it rests, so one frame is luck: the same build
         read 0.58% on one run and 0.86% on the next. But simply waiting
         between frames is worse than useless — the name's accent gradient
         sweeps too, so a "bare" shot taken a second later disagrees with the
         frames everywhere the gradient moved, and the whole accent span
         counts as covered. That read 24%.

         Pausing every animation first fixes both: the gradient holds still
         while the butterfly's own animations are stepped by hand. */
      await dark.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
      /* Take the landing sweep off the name first. Pausing is not enough:
         this runs before the butterfly has landed, so the wave's animation
         does not exist yet to be paused, and it then starts and runs ACROSS
         the five captures below. What it changes is the colour of the very
         ink this check measures, so the wave's own progress between one
         frame and the next was counted as butterfly — 9.36% covered, on a
         bar of 3.5, with nothing wrong with the perch at all. */
      await dark.addStyleTag({ content: '.name__sweep { display: none !important; }' });
      const frames = [];
      for (let k = 0; k < 5; k++) {
        await dark.evaluate((frac) => {
          const bug = document.querySelector('.butterfly');
          bug.getAnimations({ subtree: true }).forEach((a) => {
            const d = a.effect && a.effect.getTiming().duration;
            if (typeof d === 'number' && d > 0) a.currentTime = d * frac;
          });
        }, k / 5);
        frames.push(PNG.sync.read(await dark.screenshot({ clip: crop })));
      }
      await dark.addStyleTag({ content: '.butterfly{display:none!important}' });
      const bare = PNG.sync.read(await dark.screenshot({ clip: crop }));
      await dark.addStyleTag({ content: '.name{visibility:hidden!important}' });
      const blank = PNG.sync.read(await dark.screenshot({ clip: crop }));
      await dark.close();

      const differs = (a, b, i) =>
        Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) +
        Math.abs(a.data[i + 2] - b.data[i + 2]) > 24;
      let ink = 0;
      const taken = frames.map(() => 0);
      for (let i = 0; i < bare.data.length; i += 4) {
        if (!differs(bare, blank, i)) continue;   // not a glyph pixel
        ink++;
        frames.forEach((f, k) => { if (differs(f, bare, i)) taken[k]++; });
      }
      const pct = ink ? (100 * Math.max(...taken) / ink) : 0;
      /* The threshold is measured, not guessed, and it sits between two
         measured values rather than at a round number. Perched, the name's
         ink is 2.3% covered in dark at the worst pose — the glow's halo
         grazing the tops of the letters, not a wing over a glyph; all five
         poses leave the name fully legible. Lower the perch and it climbs:
         4.6% at PERCH 0.12, where the body starts to eat the "h", and 7.5%
         at PERCH 0, the state where the name read "Soleimanzaden". 3.5%
         sits between the last legible reading and the first spoiled one. */
      ink > 500 && pct < 3.5
        ? ok(`butterfly clears the name, covering ${pct.toFixed(2)}% of its ink`)
        : bad(ink <= 500 ? `could not find the name's ink (${ink}px)`
                         : `butterfly covers ${pct.toFixed(2)}% of the name — it is sitting on the letters, not above them`);
    }

    /* The right letter. Nothing above would notice if it landed somewhere
       else along the name — covering no ink is just as true at the far end
       — and dropping the accent-span lookup from target() really does slip
       through every other check here. Its feet belong on the "h" that ends
       the highlighted first name. */
    if (landed) {
      const where = await page.evaluate(() => {
        const span = document.querySelector('.name .name__accent');
        if (!span) return null;
        const a = span.getBoundingClientRect();
        const b = document.querySelector('.butterfly').getBoundingClientRect();
        const feet = b.left + b.width / 2;        // FEET.x is 0.5
        return { into: (feet - a.left) / a.width, text: span.textContent };
      });
      !where
        ? ok('no accent span in the name, so nothing to perch on — skipped')
        : (where.into > 0.8 && where.into < 1.02)
          ? ok(`butterfly perches on the last letter of "${where.text}"`)
          : bad(`butterfly sits ${(100 * where.into).toFixed(0)}% along "${where.text}", not on its last letter`);
    }

    /* Hovering must still raise the note. This used to be an adjacent-sibling
       rule, and the intro below moves the note out from beside the butterfly,
       so it is now :has(). Nothing else here would notice if that rewrite had
       silently stopped matching — the click path would carry on working. */
    /* The note introduces itself on every load, so the popover it becomes
       afterwards is only reachable once the intro is out of the way. Every
       check below this point is about that second life. */
    const dismissIntro = async (target) => {
      await target.waitForSelector('.butterfly');
      for (let t = 0; t < 80; t++) {
        if (await target.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
        await target.waitForTimeout(100);
      }
      /* Wait for the note, not for a guess at when it arrives. This was a
         flat 400ms, which worked only because the intro used to open in the
         same frame as the landing. It waits for the sweep now, and 480 is
         past 400 -- so this walked straight past an intro that had not
         opened yet, left it up, and the two checks below then measured the
         intro instead of the popover. A fixed sleep standing in for a
         condition fails silently the moment the condition moves. */
      await target.waitForSelector('.butterfly-note[data-intro]', { timeout: 4000 })
        .catch(() => {});                 // no intro in this config: nothing to dismiss
      if (await target.$eval('.butterfly-note', (n) => n.hasAttribute('data-intro'))) {
        await target.click('.butterfly-note__close');
        await target.waitForTimeout(800);
      }
      await target.mouse.move(5, 5);
      await target.waitForTimeout(250);
    };

    await page.reload();
    await dismissIntro(page);
    const noteVisible = () => page.$eval('.butterfly-note', (n) => getComputedStyle(n).visibility);
    await page.hover('.butterfly');
    await page.waitForTimeout(320);
    const onHover = await noteVisible();
    await page.mouse.move(5, 5);
    await page.waitForTimeout(320);
    onHover === 'visible' && (await noteVisible()) === 'hidden'
      ? ok('hovering the butterfly raises its note, and dropping it hides it again')
      : bad(`hover note: visible on hover=${onHover}, after leaving=${await noteVisible()}`);

    /* The note. A click opens it, a second click closes it, Escape closes
       it, and aria-expanded has to follow — a sighted reader sees the note
       either way, so only the attribute tells a screen reader. */
    const open = () => page.$eval('.butterfly-note', (n) => n.hasAttribute('data-open'));
    const expanded = () => page.$eval('.butterfly', (b) => b.getAttribute('aria-expanded'));
    await page.click('.butterfly');
    await page.waitForTimeout(200);
    const opened = (await open()) && (await expanded()) === 'true';
    opened ? ok('butterfly note opens on click, aria-expanded set')
           : bad(`butterfly note did not open (open=${await open()}, aria-expanded=${await expanded()})`);

    /* Inside the card, and pointing at the butterfly rather than past it. */
    if (opened) {
      const fit = await page.evaluate(() => {
        const card = document.getElementById('card').getBoundingClientRect();
        const n = document.querySelector('.butterfly-note').getBoundingClientRect();
        const b = document.querySelector('.butterfly').getBoundingClientRect();
        /* Not merely inside — off the rim, when there is room to be. Flush
           against the edge reads as clipped, and the clamp lands it exactly
           there unless placeNote keeps a margin. On a narrow screen the note
           is as wide as the card and the margin has to give way, so the
           requirement is only as strong as the slack allows. */
        const want = Math.min(6, Math.max(0, (card.width - n.width) / 2));
        return { inside: n.left >= card.left + want - 1 && n.right <= card.right - want + 1,
                 above: n.bottom <= b.top + 2,
                 arrow: +getComputedStyle(document.querySelector('.butterfly-note'))
                          .getPropertyValue('--arrow-x').replace('px', ''),
                 width: n.width };
      });
      fit.inside && fit.above && fit.arrow > 0 && fit.arrow < fit.width
        ? ok('butterfly note sits inside the card with its arrow on the butterfly')
        : bad(`butterfly note placement: inside=${fit.inside}, above=${fit.above}, arrow=${fit.arrow} of ${fit.width}`);
    }

    /* Both of these have to see the note open first, or they pass on a note
       that never opened at all — which is exactly what a broken click
       handler looks like, and it sailed through the first time. */
    const closes = async (how, act) => {
      if (!(await open())) {
        await page.click('.butterfly');
        await page.waitForTimeout(200);
      }
      if (!(await open())) { bad(`${how}: could not open the note to close it`); return; }
      await act();
      await page.waitForTimeout(200);
      !(await open()) ? ok(`${how} closes the butterfly note`)
                      : bad(`${how} left the butterfly note open`);
    };
    await closes('Escape', () => page.keyboard.press('Escape'));
    (await expanded()) === 'false'
      ? ok('aria-expanded goes back to false when the note closes')
      : bad(`aria-expanded is "${await expanded()}" with the note shut`);
    await closes('a click outside', () => page.mouse.click(5, 5));
  }

  /* It has to actually touch the letter on a phone, not hover a hair above
     it. Measured on rendered pixels, because the box tells you nothing here:
     the butterfly's lowest ink is a hindwing tip well inside a box that is
     mostly empty, so the boxes can overlap while the drawing visibly floats.
     That is what "it lands on the air on mobile" was — the box numbers were
     near-identical at every width while the phone render looked wrong.

     --bf-perch drops on narrow screens for this: the lift is a share of the
     butterfly's own height, and the same share eats more of a 17px letter
     than of a 22px one. */
  if (PNG) {
    for (const width of [390, 900]) {
      const p2 = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: 'dark' });
      await p2.goto(PAGE);
      await p2.waitForSelector('.butterfly');
      for (let t = 0; t < 80; t++) {
        if (await p2.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
        await p2.waitForTimeout(100);
      }
      await p2.waitForTimeout(250);
      /* The intro sits below the name and the crop stops at the name, so it
         does not reach this measurement — but it does change the card's
         height, so take it out rather than rely on that staying true. */
      await p2.evaluate(() => {
        const n = document.querySelector('.butterfly-note');
        if (n) { n.removeAttribute('data-intro'); n.style.display = 'none'; }
      });
      await p2.waitForTimeout(150);
      await p2.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
      const crop = await p2.evaluate(() => {
        const bb = document.querySelector('.butterfly').getBoundingClientRect();
        const n = document.querySelector('.name').getBoundingClientRect();
        return { x: Math.max(0, Math.floor(bb.left) - 14), y: Math.floor(bb.top) - 6,
                 width: Math.ceil(bb.width) + 28, height: Math.ceil(n.bottom - bb.top) + 10 };
      });
      const withBug = PNG.sync.read(await p2.screenshot({ clip: crop }));
      await p2.addStyleTag({ content: '.butterfly{visibility:hidden!important}' });
      const noBug = PNG.sync.read(await p2.screenshot({ clip: crop }));
      await p2.addStyleTag({ content: '.name{visibility:hidden!important}' });
      const blank = PNG.sync.read(await p2.screenshot({ clip: crop }));
      await p2.close();

      const differs = (a, c, i) =>
        Math.abs(a.data[i] - c.data[i]) + Math.abs(a.data[i + 1] - c.data[i + 1]) +
        Math.abs(a.data[i + 2] - c.data[i + 2]) > 40;
      let bugInkBottom = -1, letterInkTop = -1;
      for (let y = 0; y < withBug.height; y++) {
        for (let x = 0; x < withBug.width; x++) {
          const i = (withBug.width * y + x) << 2;
          if (differs(withBug, noBug, i)) bugInkBottom = y;
          if (letterInkTop < 0 && differs(noBug, blank, i)) letterInkTop = y;
        }
      }
      const overlap = bugInkBottom - letterInkTop;
      /* The floor differs by width, because the thing being guarded does.
         With the phone lift in place the overlap is 5px at 390 and 2px at
         900; take the override away and 390 falls to 1px, which is the state
         that was reported as floating. A single floor of 1px passed that
         regression — it had to be at least 2px above what the fault gives. */
      const floor = width <= 560 ? 3 : 2;
      overlap >= floor && overlap <= 8
        ? ok(`${width}px — the butterfly sits on the letter (${overlap}px of ink overlap)`)
        : bad(overlap < floor
            ? `${width}px — the butterfly only reaches ${overlap}px into the letter, needs ${floor}`
            : `${width}px — the butterfly is ${overlap}px into the letter`);
    }
  }

  /* profile.avatarShape actually switches the frame.

     Two settings that both need to work, and the rectangle is the one the
     page ships with, so only serving a changed config can test the other.
     "circle" is matched case-insensitively and anything unrecognised falls
     back to the rectangle, which is the safe side: an unknown value should
     show the whole photo, not crop it. */
  {
    const cfg = fs.readFileSync(path.resolve(__dirname, '..', 'config.js'), 'utf8');
    const seen = {};
    for (const value of ['rectangle', 'circle', 'CIRCLE', 'squircle']) {
      const ctx = await browser.newContext({ viewport: { width: 900, height: 1200 } });
      const sh = await ctx.newPage();
      await sh.route('**/config.js', (r) => r.fulfill({
        contentType: 'application/javascript',
        body: cfg.replace(/avatarShape:\s*"[^"]*"/, `avatarShape: "${value}"`) }));
      await sh.goto(PAGE);
      await sh.waitForSelector('.avatar', { state: 'attached', timeout: 10000 });
      await sh.waitForTimeout(900);
      seen[value] = await sh.evaluate(() => {
        const r = document.querySelector('.avatar').getBoundingClientRect();
        return { square: Math.abs(r.width - r.height) <= 1,
                 attr: document.documentElement.getAttribute('data-avatar') };
      });
      await sh.close();
      await ctx.close();
    }
    const faults = [];
    if (seen.circle.attr !== 'circle' || !seen.circle.square)
      faults.push('"circle" left the frame at the photo\'s own shape');
    if (seen.CIRCLE.attr !== 'circle' || !seen.CIRCLE.square)
      faults.push('"CIRCLE" was not matched — the value should be case-insensitive');
    if (seen.rectangle.attr || seen.rectangle.square)
      faults.push('"rectangle" came out square');
    if (seen.squircle.attr || seen.squircle.square)
      faults.push('an unrecognised value cropped the photo instead of falling back to the rectangle');
    faults.length === 0
      ? ok('profile.avatarShape switches the frame between the photo\'s shape and a circle')
      : bad('profile.avatarShape: ' + faults.join('; '));
  }

  /* Both checks below need a butterfly that has stopped moving, and "state is
     resting" is not that: resting is set when it touches down, and the intro
     note then grows underneath and pushes the layout for another ~600ms. A
     measurement taken 300ms after resting reads the clearance as 5.5px where
     a settled page gives 9.8 — so wait for the geometry to hold still rather
     than for a clock. */
  const settled = async (pg) => {
    for (let i = 0; i < 90; i++) {
      if (await pg.$eval('.butterfly', (b) => b.dataset.state === 'resting')
            .catch(() => false)) break;
      await pg.waitForTimeout(100);
    }
    /* Four consecutive identical readings, not two. Two was enough for the
       butterfly to be caught mid-landing with the note still growing under
       it, and the clearance then read -22px against the 13.0px a settled
       page gives — a check reporting a collision that is not there. The card
       is sampled as well as the butterfly, since it is the note's growth
       that moves everything. */
    const box = () => pg.evaluate(() => {
      const b = document.querySelector('.butterfly').getBoundingClientRect();
      const c = document.querySelector('.card').getBoundingClientRect();
      return [b.left, b.top, c.top, c.height].map(Math.round).join(',');
    });
    let last = await box(), same = 0;
    for (let i = 0; i < 50 && same < 4; i++) {
      await pg.waitForTimeout(200);
      const now = await box();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  };

  /* The butterfly keeps its distance from the photo.

     Nothing set this gap: it is what the profile grid's row gap, the name's
     top margin and the butterfly's perch happen to leave over, and it was
     3.7px at 430px wide — a wingtip almost touching the frame's corner. Box
     overlap cannot see it either way, since an SVG box is mostly empty, so
     this isolates the butterfly's own ink by diffing a frame with it against
     one without, then measures each inked pixel's distance to the frame's
     rounded rectangle. */
  {
    const near = (px, py, L, T, R, B, r) => {
      const cx = Math.min(Math.max(px, L + r), R - r);
      const cy = Math.min(Math.max(py, T + r), B - r);
      const d = Math.hypot(px - cx, py - cy);
      const inside = px >= L && px <= R && py >= T && py <= B && d <= r + 0.001;
      return inside ? -(r - d) : d - r;
    };
    const FLOOR = 8;                   // measured: 9.8 at 900, 13.0 at 390
    for (const width of [390, 900]) {
      const ctx = await browser.newContext({ viewport: { width, height: 1600 },
                                             deviceScaleFactor: 2 });
      const p3 = await ctx.newPage();
      await p3.goto(PAGE);
      await settled(p3);
      /* Pausing alone leaves the wings wherever the clock happened to stop
         them, and the pose moves the nearest wingtip by about a pixel. Wind
         the butterfly's own animations back to zero so the measurement is of
         one fixed pose; everything else keeps whatever state it settled in. */
      await p3.evaluate(() => document.getAnimations().forEach((a) => {
        a.pause();
        if (a.animationName && a.animationName.indexOf('bf-') === 0) a.currentTime = 0;
      }));
      const geom = await p3.evaluate(() => {
        const ring = document.querySelector('.avatar-ring').getBoundingClientRect();
        const bf = document.querySelector('.butterfly').getBoundingClientRect();
        /* A circle frame reports "50%", and parseFloat would read that as
           50px. Resolve it, and cap it at half the shorter side -- at which
           point the rounded rectangle IS the circle, so one formula serves
           both shapes. */
        const raw = getComputedStyle(document.querySelector('.avatar-ring'))
                      .borderTopLeftRadius;
        const r = Math.min(raw.endsWith('%')
                             ? ring.width * parseFloat(raw) / 100
                             : parseFloat(raw),
                           Math.min(ring.width, ring.height) / 2);
        const pad = 34;
        return { ring: [ring.left, ring.top, ring.right, ring.bottom], radius: r,
          clip: { x: Math.round(Math.min(ring.left, bf.left) - pad),
                  y: Math.round(Math.min(ring.top, bf.top) - pad),
                  width: Math.round(Math.max(ring.right, bf.right) -
                                    Math.min(ring.left, bf.left) + pad * 2),
                  height: Math.round(Math.max(ring.bottom, bf.bottom) -
                                     Math.min(ring.top, bf.top) + pad * 2) } };
      });
      const on = PNG.sync.read(await p3.screenshot({ clip: geom.clip }));
      await p3.addStyleTag({ content: '.butterfly{visibility:hidden!important}' });
      /* Without this the second frame can come back before the hide has
         painted, the diff finds no ink, and the check passes having measured
         nothing -- which is how it first read 16.8px where the page gives
         9.8. The ink count below is the guard that says it saw a butterfly. */
      await p3.waitForTimeout(200);
      const off = PNG.sync.read(await p3.screenshot({ clip: geom.clip }));
      await p3.close();
      await ctx.close();

      let best = Infinity, ink = 0;
      for (let y = 0; y < on.height; y++) {
        for (let x = 0; x < on.width; x++) {
          const i = (y * on.width + x) << 2;
          if (Math.max(Math.abs(on.data[i] - off.data[i]),
                       Math.abs(on.data[i + 1] - off.data[i + 1]),
                       Math.abs(on.data[i + 2] - off.data[i + 2])) < 24) continue;
          ink++;
          const d = near(geom.clip.x + x / 2, geom.clip.y + y / 2, geom.ring[0],
                         geom.ring[1], geom.ring[2], geom.ring[3], geom.radius);
          if (d < best) best = d;
        }
      }
      const MIN_INK = 1200;            // it draws 1600-2500 px² at these widths
      if (ink < MIN_INK) {
        bad(`${width}px — only ${ink} px² of butterfly showed up in the diff, so ` +
            'this measured nothing; the hide painted before the first frame');
      } else best >= FLOOR
        ? ok(`${width}px — the butterfly clears the photo by ${best.toFixed(1)}px ` +
             `(${ink} px² of wing)`)
        : bad(`${width}px — the butterfly comes within ${best.toFixed(1)}px of the ` +
              `photo's frame, needs ${FLOOR}; the lever is the name's top margin, ` +
              'which the butterfly rides down with');
    }
  }

  /* ...and it follows its letter when the name re-wraps, intro or no intro.

     The observer used to skip every change while the intro was open, because
     the intro animates the card's HEIGHT and re-perching would fight it. But
     a change of WIDTH re-wraps the name and does move the letter: open the
     intro on a phone, turn it to landscape, and the butterfly floated 63px
     left and 27px above its letter until the note was closed. */
  {
    const perch = (pg) => pg.evaluate(() => {
      const bf = document.querySelector('.butterfly').getBoundingClientRect();
      const hl = document.querySelector('.name__hl') || document.querySelector('.name');
      const r = hl.getBoundingClientRect();
      return { dx: Math.round(bf.left + bf.width / 2 - r.right),
               dy: Math.round(bf.bottom - r.top),
               intro: !!document.querySelector('.butterfly-note[data-intro]') };
    });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
    const grown = await ctx.newPage();
    await grown.goto(PAGE);
    await settled(grown);
    const small = await perch(grown);
    await grown.setViewportSize({ width: 900, height: 900 });
    await grown.waitForTimeout(900);
    const after = await perch(grown);
    await grown.close();
    await ctx.close();

    const ctx2 = await browser.newContext({ viewport: { width: 900, height: 900 } });
    const fresh = await ctx2.newPage();
    await fresh.goto(PAGE);
    await settled(fresh);
    const want = await perch(fresh);
    await fresh.close();
    await ctx2.close();

    const dx = Math.abs(after.dx - want.dx), dy = Math.abs(after.dy - want.dy);
    if (!small.intro) {
      bad('the intro was not open at 390px, so the resize check proved nothing');
    } else {
      dx <= 2 && dy <= 2
        ? ok('the butterfly re-perches when the name re-wraps, even with the intro open')
        : bad(`after a 390 to 900 resize with the intro open the butterfly sits ` +
              `${dx}px across and ${dy}px up from where a fresh 900 load puts it — ` +
              'the resize observer is skipping width changes while the intro is open');
    }
  }

  /* The intro. A 30px butterfly with no affordance is undiscoverable, so the
     note shows itself as the butterfly lands, every visit. The three things
     that make it worth having rather than annoying: it hides nothing, it
     waits to be closed rather than vanishing, and closing it is final for
     that reading. */
  {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 1200 } });
    const first = await ctx.newPage();
    await first.goto(PAGE);
    await first.waitForSelector('.butterfly');
    for (let t = 0; t < 80; t++) {
      if (await first.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
      await first.waitForTimeout(100);
    }
    /* Caught as the opening starts, then stepped through by hand. This used
       to watch it play, sampling once per animation frame — but a dropped
       frame makes one sample span two frames' growth, and the run then reads
       as a jump: measured here at 53px of a 104px note, against the usual
       24px, on a page whose animation had not changed. The property being
       tested belongs to the curve, not to frame delivery, so read the curve
       itself: pause it and ask for the height at fixed fractions. */
    const climb = await first.evaluate(() => new Promise((done) => {
      const n = document.querySelector('.butterfly-note');
      const t0 = performance.now();
      (function wait() {
        const a = n.getAnimations().find((x) => x.animationName === 'bf-note-in');
        if (a) {
          a.pause();
          const dur = a.effect.getTiming().duration;
          const out = [];
          for (let i = 0; i <= 12; i++) {
            a.currentTime = dur * (i / 12);
            out.push(Math.round(n.getBoundingClientRect().height));
          }
          /* finish(), not play(): played from its last frame the animation
             starts over, and the next check then finds the note still
             capped mid-opening. This ends it and lets animationend fire. */
          a.finish();
          done(out);
          return;
        }
        /* A page with the animation removed never gets one, which is the
           regression this exists to catch; report the empty sweep. */
        if (performance.now() - t0 > 8000) { done([]); return; }
        requestAnimationFrame(wait);
      })();
    }));
    /* Past showIntro's own 900ms fallback, so data-opening is gone by here
       whether animationend fired or not. */
    await first.waitForTimeout(1100);

    const state = () => first.evaluate(() => {
      const n = document.querySelector('.butterfly-note');
      const r = n.getBoundingClientRect();
      const over = [];
      document.querySelectorAll('.avatar, .name, .handle, .tagline, .status, .link')
        .forEach((el) => {
          const b = el.getBoundingClientRect();
          const ox = Math.max(0, Math.min(r.right, b.right) - Math.max(r.left, b.left));
          const oy = Math.max(0, Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top));
          if (ox > 2 && oy > 2) over.push(el.className.split(' ')[0]);
        });
      return { intro: n.hasAttribute('data-intro'),
               position: getComputedStyle(n).position,
               visible: getComputedStyle(n).visibility === 'visible',
               covers: over };
    });

    const shown = await state();
    shown.intro && shown.visible
      ? ok('the note introduces itself when the butterfly lands')
      : bad(`intro did not show: data-intro=${shown.intro}, visible=${shown.visible}`);

    /* The room opens with the note. It used to fade into a gap that was
       already there, so everything below it jumped its full height in one
       frame and the note then caught up inside the space. Stepped through
       the curve: the note's own height has to climb through the middle of
       its range, and no twelfth of the duration may carry most of the climb
       — a fade-only animation reads here as one step from nothing to
       everything, since the box is full size from the first sample. */
    {
      const full = Math.max(...climb, 0);
      const steps = [];
      for (let i = 1; i < climb.length; i++) if (climb[i] !== climb[i - 1]) steps.push(climb[i] - climb[i - 1]);
      const biggest = Math.max(0, ...steps.map(Math.abs));
      steps.length >= 5 && full > 40 && biggest <= full * 0.5
        ? ok(`the intro's box grows with it (${steps.length} steps to ${full}px, biggest ${biggest}px)`)
        : bad(`the intro's box did not grow gradually: ${steps.length} steps to ${full}px, biggest single frame ${biggest}px`);

      /* And the cap is let go afterwards, or the note stays pinned to the
         height it had when it opened and clips itself the first time the
         text rewraps. */
      const cap = await first.evaluate(() => {
        const n = document.querySelector('.butterfly-note');
        return { mh: getComputedStyle(n).maxHeight, opening: n.hasAttribute('data-opening') };
      });
      !cap.opening && !/^\d/.test(cap.mh)
        ? ok('the height cap is released once it has opened')
        : bad(`note still capped at max-height: ${cap.mh} (opening=${cap.opening})`);
    }

    /* The whole reason it sits in the flow. Over the butterfly it hid 84% of
       the avatar; below the name as an overlay it buried the tagline. */
    /* Any in-flow position will do — it is relative so that the close button
       has a containing block — but it must not be taken out of the flow, and
       it must cover nothing. */
    shown.position !== 'absolute' && shown.position !== 'fixed' && shown.covers.length === 0
      ? ok('the intro pushes the page down instead of covering any of it')
      : bad(`intro is ${shown.position} and covers: ${shown.covers.join(', ') || 'nothing'}`);

    /* The close button has to be on the note. It is absolutely positioned,
       and the intro used to make the note static — which is not a containing
       block, so the button escaped to #card and sat 214px above the note, in
       the card's top-right corner. Clicking it still worked, which is why
       the check below never noticed: a selector click finds it anywhere. */
    const btn = await first.evaluate(() => {
      const n = document.querySelector('.butterfly-note');
      const c = n.querySelector('.butterfly-note__close');
      const t = n.querySelector('.butterfly-note__title');
      const bx = (e) => { const q = e.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; };
      const nb = bx(n), cb = bx(c);
      /* The title's own box carries the padding reserved for this button, so
         they are meant to overlap. What must not touch is the lettering. */
      const rng = document.createRange();
      rng.selectNodeContents(t);
      const tb = (([l, tp, r, bm]) => [l, tp, r, bm])(
        (() => { const q = rng.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; })());
      const overlap = Math.max(0, Math.min(cb[2], tb[2]) - Math.max(cb[0], tb[0])) > 1 &&
                      Math.max(0, Math.min(cb[3], tb[3]) - Math.max(cb[1], tb[1])) > 1;
      return { shown: getComputedStyle(c).display !== 'none' && getComputedStyle(c).visibility === 'visible',
               inside: cb[0] >= nb[0] && cb[1] >= nb[1] && cb[2] <= nb[2] && cb[3] <= nb[3],
               parent: c.offsetParent ? (c.offsetParent.className || c.offsetParent.id) : 'none',
               fromTop: Math.round(cb[1] - nb[1]), fromRight: Math.round(nb[2] - cb[2]),
               onTitle: overlap, size: Math.round(cb[2] - cb[0]) };
    });
    btn.shown && btn.inside && !btn.onTitle && btn.size >= 24
      ? ok(`its close button sits on the note (${btn.fromRight}px in, ${btn.fromTop}px down, ${btn.size}px)`)
      : bad(`close button: shown=${btn.shown}, inside the note=${btn.inside} (offsetParent ${btn.parent}), over the title=${btn.onTitle}, ${btn.size}px`);

    /* It has no timer, so it needs a way out that is not "tap anywhere" —
       that would lose it for most visitors before they read a line. */
    await first.click('.butterfly-note__close');
    /* Waited for rather than slept through. The collapse hands off on
       animationend, but has a 700ms fallback for when that never fires, and
       the note's visibility transition is delayed another 160ms behind it —
       so a flat 900ms left 40ms of margin and failed about one run in three
       on a busy page. This still fails if it never closes; it just stops
       failing when it closes late. */
    for (let t = 0; t < 40; t++) {
      const s = await first.evaluate(() => {
        const n = document.querySelector('.butterfly-note');
        return !n.hasAttribute('data-intro') && getComputedStyle(n).visibility === 'hidden';
      });
      if (s) break;
      await first.waitForTimeout(60);
    }
    const closed = await state();
    !closed.intro && !closed.visible && closed.position === 'absolute'
      ? ok('its close button dismisses it and hands the note back to the popover')
      : bad(`after closing: data-intro=${closed.intro}, visible=${closed.visible}, ${closed.position}`);

    /* And the butterfly still works afterwards. This is not a formality: the
       collapse resizes the card, the observer that keeps the butterfly on its
       letter fires, and that path shows the intro. The DOM looks right either
       way, because the close finishing strips the attributes back off — what
       is left is a flag saying the intro is up, so the next click closes
       something invisible instead of opening the note. Only a click after a
       close can see it. */
    await first.mouse.move(5, 5);
    await first.waitForTimeout(200);
    await first.click('.butterfly');
    await first.waitForTimeout(300);
    const after = await first.evaluate(() => ({
      open: document.querySelector('.butterfly-note').hasAttribute('data-open'),
      expanded: document.querySelector('.butterfly').getAttribute('aria-expanded'),
    }));
    after.open && after.expanded === 'true'
      ? ok('closing the intro leaves the butterfly working, not stuck')
      : bad(`after closing, a click gave open=${after.open}, aria-expanded=${after.expanded}`);
    await first.click('.butterfly');
    await first.waitForTimeout(250);

    /* A click inside the window the close is still running in. The close has
       a fallback timer in case its animation never fires, and that timer used
       to tell a screen reader the note was shut — while it was open, because
       the reader had just opened it. */
    await first.reload();
    await first.waitForSelector('.butterfly');
    for (let t = 0; t < 80; t++) {
      if (await first.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
      await first.waitForTimeout(100);
    }
    await first.waitForTimeout(700);
    await first.click('.butterfly-note__close');
    /* Well inside the collapse, not at its edge. This was 450ms against a
       460ms animation, so whether the click landed before or after the
       teardown was a coin toss — and the bug it is here for is real, so the
       check reported a failure on perhaps two runs in three. Landing it at
       120ms reproduces 4 times in 4 with the guard removed. */
    await first.waitForTimeout(120);
    await first.click('.butterfly');
    /* Past the 700ms fallback AND the animation, so every pending teardown
       has had its chance to clobber the state before it is read. */
    await first.waitForTimeout(1500);
    const mid = await first.evaluate(() => ({
      open: document.querySelector('.butterfly-note').hasAttribute('data-open'),
      expanded: document.querySelector('.butterfly').getAttribute('aria-expanded'),
    }));
    mid.open && mid.expanded === 'true'
      ? ok('a click while the intro is still closing opens the note and keeps it open')
      : bad(`clicked mid-close: open=${mid.open}, aria-expanded=${mid.expanded}`);

    /* Every visit, not once. Dismissing it is for this reading only —
       nothing is remembered, so a reload brings it back. It used to be
       stored in localStorage and shown a single time ever, which meant the
       note the butterfly exists for went unseen by everyone returning. */
    await first.reload();
    await first.waitForSelector('.butterfly');
    for (let t = 0; t < 80; t++) {
      if (await first.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
      await first.waitForTimeout(100);
    }
    await first.waitForTimeout(700);
    const again = await state();
    again.intro && again.visible && again.covers.length === 0
      ? ok('it comes back on the next visit — closing it is for that reading only')
      : bad(`intro did not return: data-intro=${again.intro}, visible=${again.visible}`);
    await ctx.close();
  }

  /* It reacts to being pointed at and to being clicked, and the dark theme
     gives it a lantern glow. All of this is CSS keyed on :hover and on a
     class, which is the kind of thing that keeps working right up until a
     selector is rewritten and nothing anywhere says so. */
  {
    const dark = await browser.newPage({ viewport: { width: 900, height: 1400 }, colorScheme: 'dark' });
    await dark.goto(PAGE);
    await dark.waitForSelector('.butterfly');
    for (let t = 0; t < 70; t++) {
      if (await dark.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
      await dark.waitForTimeout(100);
    }
    const read = () => dark.evaluate(() => {
      const bug = document.querySelector('.butterfly');
      const svg = bug.querySelector('svg');
      return { wing: getComputedStyle(document.querySelector('.butterfly__wing')).animationName,
               wingMs: parseFloat(getComputedStyle(document.querySelector('.butterfly__wing')).animationDuration),
               glow: getComputedStyle(svg).animationName,
               lit: /rgba?\(2[45]\d, 1[0-9]\d/.test(getComputedStyle(svg).filter),
               stirred: bug.classList.contains('is-stirred') };
    });

    const atRest = await read();
    atRest.lit && atRest.glow !== 'none'
      ? ok('dark theme: the butterfly glows, pulsing with its wings')
      : bad(`dark theme glow: gold filter=${atRest.lit}, animation="${atRest.glow}"`);

    /* The glow pinned to the numbers blog.kiarashs.ir serves, not merely to
       "some gold". This is the check that was missing: the first port took
       these from a commit where they were 2px/0.55 and 7px/0.35, the live
       site had since softened them to 1.5px/0.40 and 5px/0.18, and nothing
       here could tell the two apart. Change the blog and this fails — which
       is correct, because then these are out of date and someone has to
       decide, rather than the two quietly drifting apart again. */
    /* Compared as numbers, not as text. A custom property comes back as the
       literal token the author typed, so "0.40" and "0.4" are the same glow
       and different strings. */
    const BLOG_GLOW = [1.5, 251, 191, 36, 0.4, 5, 245, 158, 11, 0.18];
    const declared = await dark.evaluate(() =>
      getComputedStyle(document.querySelector('.butterfly'))
        .getPropertyValue('--butterfly-glow'));
    /* Each drop-shadow is "0 0 <blur> rgba(r, g, b, a)": drop the two zeros. */
    const got = (declared.match(/drop-shadow\(([^)]*\)[^)]*)\)/g) || [])
      .flatMap((d) => (d.match(/[\d.]+/g) || []).map(Number).slice(2));
    const same = got.length === BLOG_GLOW.length &&
                 got.every((n, i) => Math.abs(n - BLOG_GLOW[i]) < 0.005);
    same
      ? ok("the glow is the blog's: 1.5px at 40%, 5px at 18%")
      : bad(`glow drifted from the blog's\n      want ${BLOG_GLOW.join(' ')}\n      got  ${got.join(' ')}`);

    /* The page carries two parallel sets of dark rules — one under
       prefers-color-scheme, one under [data-theme="dark"] for a visitor who
       picked Dark from the toggle — and everything else in this suite reaches
       only the first. Delete the second and nothing anywhere notices. So:
       a light page, told explicitly to be dark, which only the second set
       can satisfy. */
    const picked = await browser.newPage({ viewport: { width: 900, height: 1400 }, colorScheme: 'light' });
    await picked.goto(PAGE);
    await picked.waitForSelector('.butterfly');
    await picked.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    for (let t = 0; t < 70; t++) {
      if (await picked.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
      await picked.waitForTimeout(100);
    }
    const chosen = await picked.evaluate(() => {
      const svg = document.querySelector('.butterfly svg');
      return { lit: /rgba?\(2[45]\d, 1[0-9]\d/.test(getComputedStyle(svg).filter),
               glow: getComputedStyle(svg).animationName };
    });
    await picked.close();
    chosen.lit && chosen.glow !== 'none'
      ? ok('the glow is there for a visitor who picks Dark, not only for a dark system')
      : bad(`[data-theme="dark"] glow: gold filter=${chosen.lit}, animation="${chosen.glow}"`);

    /* The reaction has to be the blog's own beat, not something near it.
       Pinned to the value rather than just "faster than resting", because
       the whole point of this pass was that an invented 0.5s had drifted
       away from what blog.kiarashs.ir actually serves. */
    const BLOG_FLAP = 0.14;
    await dark.hover('.butterfly');
    await dark.waitForTimeout(150);
    const hovered = await read();
    hovered.wing === 'bf-flap' && hovered.wingMs === BLOG_FLAP
      ? ok(`pointing at it flutters its wings at the blog's beat (${BLOG_FLAP}s)`)
      : bad(`hover beat is "${hovered.wing}" at ${hovered.wingMs}s, not bf-flap at ${BLOG_FLAP}s`);
    hovered.glow !== atRest.glow
      ? ok('the glow follows the fluttering wings')
      : bad('the glow ignored the flutter');

    await dark.click('.butterfly');
    await dark.waitForTimeout(150);
    const clicked = await read();
    clicked.stirred && clicked.wing === 'bf-flap' && clicked.wingMs === BLOG_FLAP
      ? ok('clicking flutters it at the same beat and holds it there')
      : bad(`click: is-stirred=${clicked.stirred}, "${clicked.wing}" at ${clicked.wingMs}s`);

    /* The click's reason to exist, separately from hover: it outlives the
       pointer. On a phone there is no hover at all, so without this a tap
       would do nothing to the wings. Move the pointer away and the flutter
       has to carry on — then stop by itself. */
    await dark.mouse.move(5, 5);
    await dark.waitForTimeout(250);
    const held = await read();
    held.stirred && held.wing === 'bf-flap'
      ? ok('the flutter outlives the pointer leaving, so a tap works too')
      : bad(`it stopped as soon as the pointer left: is-stirred=${held.stirred}, "${held.wing}"`);

    await dark.waitForTimeout(900);
    const settled = await read();
    !settled.stirred && settled.wing === atRest.wing
      ? ok('and then settles back to the resting beat on its own')
      : bad(`it did not settle: is-stirred=${settled.stirred}, wings="${settled.wing}"`);
    await dark.close();
  }

  /* Reduced motion covers the stir too. Those rules are more specific than
     the ones the guard already named, so they win unless it names them. */
  {
    const rm = await browser.newPage({ viewport: { width: 900, height: 1400 },
                                       colorScheme: 'dark', reducedMotion: 'reduce' });
    await rm.goto(PAGE);
    await rm.waitForSelector('.butterfly');
    await rm.waitForTimeout(800);
    await rm.hover('.butterfly');
    await rm.click('.butterfly');
    await rm.waitForTimeout(200);
    const still = await rm.evaluate(() => ({
      wing: getComputedStyle(document.querySelector('.butterfly__wing')).animationName,
      glow: getComputedStyle(document.querySelector('.butterfly svg')).animationName,
    }));
    still.wing === 'none' && still.glow === 'none'
      ? ok('reduced motion: hovering and clicking leave its wings still')
      : bad(`reduced motion: wings="${still.wing}", glow="${still.glow}"`);
    await rm.close();
  }

  /* Reduced motion: it is already there, and never flies. */
  {
    const rm = await browser.newPage({ viewport: { width: 900, height: 1400 }, reducedMotion: 'reduce' });
    await rm.goto(PAGE);
    await rm.waitForSelector('.butterfly');
    let flew = false;
    for (let t = 0; t < 30; t++) {
      if (await rm.$eval('.butterfly', (b) => b.dataset.state === 'flying')) flew = true;
      await rm.waitForTimeout(100);
    }
    const at = await rm.$eval('.butterfly', (b) => b.dataset.state);
    at === 'resting' && !flew
      ? ok('reduced motion: butterfly is already resting, no flight')
      : bad(`reduced motion: state=${at}, flew=${flew}`);
    await rm.close();
  }

  /* ------------------------------------------------------------------ *
   * The tap ripple                                                      *
   *                                                                     *
   * Three rings from the point a reader touched. Measured with the note  *
   * dropped through the config, because a click opens the note too and   *
   * the note is far the louder of the two: with it up, 52% of the crop   *
   * differs and the rings cannot be isolated at all.                     *
   * ------------------------------------------------------------------ */
  {
    const NO_NOTE = `(function () {
      var held;
      Object.defineProperty(window, 'LINKTREE_CONFIG', { configurable: true,
        get: function () { return held; },
        set: function (v) { delete v.profile.butterflyNote; held = v; } });
    })();`;

    const rippled = async (opts) => {
      const pg = await browser.newPage({
        viewport: { width: 760, height: 900 },
        colorScheme: opts.scheme || 'dark',
        reducedMotion: opts.reducedMotion,
        deviceScaleFactor: opts.deviceScaleFactor,
      });
      await pg.addInitScript(NO_NOTE);
      await pg.goto(PAGE);
      await pg.waitForSelector('.butterfly');
      for (let t = 0; t < 90; t++) {
        if (await pg.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
        await pg.waitForTimeout(100);
      }
      /* The typed tagline retypes on a setTimeout, which pausing CSS
         animations does not stop, and it sits directly under the name this
         crop is centred on. Left in, it reads as 1.5% of changed frame at
         1900ms, when the rings are long gone. */
      await pg.addStyleTag({ content: '.tagline--typed { visibility: hidden !important; }' });
      await pg.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
      return pg;
    };
    const bugAt = (pg) => pg.evaluate(() => {
      const r = document.querySelector('.butterfly').getBoundingClientRect();
      return { cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2),
               w: Math.round(r.width), h: Math.round(r.height) };
    });

    /* --- it appears, and it goes away again --- */
    {
      const pg = await rippled({});
      const bug = await bugAt(pg);
      await pg.mouse.click(bug.cx, bug.cy);
      const up = await pg.evaluate(() => {
        const l = document.querySelector('.bf-ripple');
        return l ? { rings: l.children.length, hidden: l.getAttribute('aria-hidden'),
                     fixed: getComputedStyle(l).position,
                     through: getComputedStyle(l).pointerEvents } : null;
      });
      up && up.rings === 3 && up.hidden === 'true' && up.fixed === 'fixed' && up.through === 'none'
        ? ok('a tap spreads three rings, out of the flow and out of the way')
        : bad(`tap ripple: ${JSON.stringify(up)}`);

      /* The last ring starts at 820ms and runs 900ms; the layer goes at
         1800. A layer that is never taken out would leave one behind per
         tap, for as long as the page is open. */
      await pg.waitForTimeout(2100);
      const left = await pg.$$eval('.bf-ripple', (n) => n.length);
      left === 0
        ? ok('the rings take their layer out of the document afterwards')
        : bad(`${left} ripple layer(s) left behind 2.1s after the tap`);
      await pg.close();
    }

    /* --- it lands on the tap, not on the butterfly --- */
    {
      const pg = await rippled({});
      const bug = await bugAt(pg);
      /* Off centre, but well inside the butterfly. Its 10px hit pad is a
         pseudo-element in the butterfly's own rotated frame, so a point
         just past the corner of the axis-aligned box is NOT on it — an
         earlier version tapped there and hit the name instead. */
      const tx = bug.cx + Math.round(bug.w / 4);
      const ty = bug.cy + Math.round(bug.h / 4);
      await pg.mouse.click(tx, ty);
      const at = await pg.evaluate(() => {
        const l = document.querySelector('.bf-ripple');
        return l ? { x: Math.round(parseFloat(l.style.left)), y: Math.round(parseFloat(l.style.top)) } : null;
      });
      at && Math.abs(at.x - tx) <= 1 && Math.abs(at.y - ty) <= 1
        ? ok(`the rings spread from the tap itself, not the butterfly's middle`)
        : bad(`tapped ${tx},${ty} but the rings are at ${JSON.stringify(at)} ` +
              `(the butterfly's middle is ${bug.cx},${bug.cy})`);
      await pg.close();
    }

    /* --- a keyboard press has no point, so it uses the butterfly's ---
       This one keeps the note. Without it the butterfly is decoration: an
       aria-hidden span with no tabindex, which is the honest markup for
       something a reader cannot act on, and which nothing can focus. The
       note opening does not matter here — this reads where the layer was
       put, not what the frame looks like. */
    {
      const pg = await browser.newPage({ viewport: { width: 760, height: 900 }, colorScheme: 'dark' });
      await pg.goto(PAGE);
      await pg.waitForSelector('.butterfly');
      for (let t = 0; t < 90; t++) {
        if (await pg.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
        await pg.waitForTimeout(100);
      }
      const bug = await bugAt(pg);
      await pg.evaluate(() => document.querySelector('.butterfly').focus());
      await pg.keyboard.press('Enter');
      const at = await pg.evaluate(() => {
        const l = document.querySelector('.bf-ripple');
        return l ? { x: Math.round(parseFloat(l.style.left)), y: Math.round(parseFloat(l.style.top)) } : null;
      });
      at && Math.abs(at.x - bug.cx) <= 2 && Math.abs(at.y - bug.cy) <= 2
        ? ok('a keyboard press spreads them from the butterfly itself')
        : bad(`Enter put the rings at ${JSON.stringify(at)}, ` +
              `want the butterfly's middle ${bug.cx},${bug.cy}`);
      await pg.close();
    }

    /* --- the ring reads as strongly on one theme as on the other ---
       In plain sRGB the butterfly's gold measures 63 against the light
       backdrop and 61 against the dark one, which says parity and is wrong:
       a channel step near white is worth far less than the same step near
       black. In L* the gold cleared the threshold on 99 pixels of ring in
       light against 931 in dark — it was all but invisible, and nothing
       here could see that. So this is measured where the eye measures. */
    if (PNG) {
      const lin = (c) => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
      const L = (d, i) => {
        const Y = .2126 * lin(d[i]) + .7152 * lin(d[i + 1]) + .0722 * lin(d[i + 2]);
        return Y > .008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
      };
      const strength = async (scheme) => {
        /* At device pixel ratio 2, so the pixel counts mean the same as the
           ones this bar was set from. At 1 they are a quarter of them. */
        const pg = await rippled({ scheme, deviceScaleFactor: 2 });
        const bug = await bugAt(pg);
        const clip = { x: bug.cx - 90, y: bug.cy - 90, width: 180, height: 180 };
        const before = PNG.sync.read(await pg.screenshot({ clip }));
        await pg.mouse.click(bug.cx, bug.cy);
        /* Hold the first ring partway out and still everything else, so the
           reading is the ring and nothing but. */
        await pg.evaluate(() => document.getAnimations().forEach((a) => {
          if (/bf-ring/.test(a.animationName || '')) { a.pause(); a.currentTime = 150; } else a.pause();
        }));
        await pg.waitForTimeout(120);
        const after = PNG.sync.read(await pg.screenshot({ clip }));
        await pg.close();
        let n = 0, sum = 0;
        for (let i = 0; i < before.data.length; i += 4) {
          const d = Math.abs(L(after.data, i) - L(before.data, i));
          if (d > 1) { n++; sum += d; }
        }
        return { px: n, mean: n ? sum / n : 0 };
      };
      const d = await strength('dark');
      const l = await strength('light');
      const ratio = d.mean ? l.mean / d.mean : 0;
      /* About 0.88 as it stands; the gold that was all but invisible reads
         0.38 here, so the bar sits between the two rather than at a round
         number. */
      ratio >= 0.75 && l.px > 600
        ? ok(`the rings read alike on both themes (light ${l.mean.toFixed(1)} L*, dark ${d.mean.toFixed(1)})`)
        : bad(`the ripple is weaker on light: ${l.mean.toFixed(1)} L* over ${l.px}px ` +
              `against dark's ${d.mean.toFixed(1)} over ${d.px}px (ratio ${ratio.toFixed(2)})`);
    }

    /* --- reduced motion: no rings at all --- */
    {
      const pg = await rippled({ reducedMotion: 'reduce' });
      const bug = await bugAt(pg);
      await pg.mouse.click(bug.cx, bug.cy);
      /* Two guards, and they have to be checked apart. The script's own
         `still` flag stops the layer being made at all, and the CSS hides
         one if it exists. Asserting only "no rings on screen" passes with
         the CSS deleted, because the script got there first — which is
         exactly what the first version of this check did. The CSS is not
         dead: `still` is read once at load, so a reader who turns the
         setting on afterwards is left to the stylesheet. */
      const made = await pg.$$eval('.bf-ripple', (n) => n.length);
      const hidden = await pg.evaluate(() => {
        const l = document.createElement('div');
        l.className = 'bf-ripple';
        l.innerHTML = '<i></i><i></i><i></i>';
        document.body.appendChild(l);
        const d = getComputedStyle(l).display;
        l.remove();
        return d;
      });
      made === 0 && hidden === 'none'
        ? ok('reduced motion: no rings made, and the stylesheet hides one anyway')
        : bad(`reduced motion: the script made ${made} layer(s), ` +
              `and the stylesheet gives one display:${hidden} (want none)`);
      await pg.close();
    }

    /* --- a ring near the edge cannot widen the page --- */
    {
      const pg = await browser.newPage({ viewport: { width: 320, height: 800 }, colorScheme: 'dark' });
      await pg.addInitScript(NO_NOTE);
      await pg.goto(PAGE);
      await pg.waitForSelector('.butterfly');
      for (let t = 0; t < 90; t++) {
        if (await pg.$eval('.butterfly', (b) => b.dataset.state === 'resting')) break;
        await pg.waitForTimeout(100);
      }
      /* Tapped hard against the right edge, where the outermost ring is
         84px across and half of it is off-screen. */
      await pg.evaluate(() => {
        const bug = document.querySelector('.butterfly');
        bug.dispatchEvent(new MouseEvent('click', {
          bubbles: true, detail: 1,
          clientX: window.innerWidth - 2, clientY: 200,
        }));
      });
      await pg.waitForTimeout(400);
      const over = await pg.evaluate(() => ({
        w: document.documentElement.scrollWidth,
        c: document.documentElement.clientWidth,
      }));
      over.w <= over.c
        ? ok('320px — a ring at the edge does not widen the page')
        : bad(`a ring at the edge widened the page to ${over.w} in a ${over.c} viewport`);
      await pg.close();
    }
  }

  /* ------------------------------------------------------------------ *
   * The Wi-Fi panel                                                     *
   *                                                                     *
   * Two things are being guarded, and the second matters more than the  *
   * first. One: the code the page draws has to decode to a payload a     *
   * phone will act on -- a QR that scans into the wrong string is        *
   * indistinguishable from one that scans into the right one until       *
   * somebody tries it. Two: the network's details must not reach the     *
   * repository or the page's source, because this page is public and a   *
   * Wi-Fi password cannot be un-published.                               *
   * ------------------------------------------------------------------ */
  {
    const jsQR = (() => { try { const m = require('jsqr'); return m.default || m; } catch (e) { return null; } })();
    if (!PNG || !jsQR) {
      console.log('  ! ' + (!PNG ? 'pngjs' : 'jsqr') + ' not installed, skipping the Wi-Fi panel');
    } else {
      const escFive = (v) => String(v).replace(/([\\;,":])/g, '\\$1');
      const wanted = (n) => {
        let out = 'WIFI:T:' + n.security + ';S:' + escFive(n.ssid) + ';';
        if (n.security !== 'nopass') out += 'P:' + escFive(n.password) + ';';
        if (n.hidden) out += 'H:true;';
        return out + ';';
      };
      const openPanel = async (opts) => {
        const pg = await browser.newPage({
          viewport: { width: (opts && opts.width) || 760, height: 1000 },
          colorScheme: 'dark',
        });
        /* Most of these exercise the form, which only exists when config.js
           carries no network of its own. Saying so here rather than
           inheriting whatever is committed means the checks keep testing
           the path they are named for after the owner fills `network` in --
           or takes it out again. */
        const edit = (opts && opts.config) || 'delete (v.wifi || {}).network';
        await pg.addInitScript(`(function () {
          var held;
          Object.defineProperty(window, 'LINKTREE_CONFIG', { configurable: true,
            get: function () { return held; },
            set: function (v) { ${edit}; held = v; } });
        })();`);
        await pg.goto(PAGE + ((opts && opts.query) || ''));
        await pg.waitForTimeout(1200);
        return pg;
      };
      const fillIn = async (pg, n) => {
        await pg.click('#wifibtn');
        await pg.waitForSelector('#wf-ssid');
        await pg.fill('#wf-ssid', n.ssid);
        if (n.security !== 'nopass') await pg.fill('#wf-pass', n.password);
        await pg.click(`[data-sec="${n.security}"]`);
        if (n.hidden) await pg.check('[data-hidden]');
        await pg.click('[data-make]');
        await pg.waitForSelector('.wf-code');
      };
      const readCode = async (pg) => {
        const img = PNG.sync.read(await pg.locator('.wf-code .qr-tile').screenshot({ scale: 'css' }));
        const got = jsQR(new Uint8ClampedArray(img.data), img.width, img.height);
        return got && got.data;
      };

      /* --- the code says what it is supposed to say --- */
      {
        /* The second case is the one that matters. \ ; , " and : all have
           meaning in the payload and all are legal in an SSID or a WPA
           password; unescaped, a scanner's parser stops early and the code
           reads as a different network, or as nothing. */
        const nets = [
          { ssid: 'Kiarash Home', password: 'correct horse battery', security: 'WPA', hidden: false },
          { ssid: 'Guest;Net,"x":\\', password: 'p;ss:w,o"rd\\', security: 'WPA', hidden: true },
          { ssid: 'خانه کیارش', password: 'گذرواژه۱۲۳', security: 'WPA', hidden: false },
          { ssid: 'Open Cafe', password: '', security: 'nopass', hidden: false },
        ];
        let bad_ = 0;
        for (const n of nets) {
          const pg = await openPanel();
          await fillIn(pg, n);
          const got = await readCode(pg);
          if (got !== wanted(n)) {
            bad_++;
            bad(`the Wi-Fi code for ${JSON.stringify(n.ssid)} decodes to ` +
                `${JSON.stringify(got)}, wanted ${JSON.stringify(wanted(n))}`);
          }
          await pg.close();
        }
        if (!bad_) ok(`the Wi-Fi code decodes to the right payload (${nets.length} networks, ` +
                      `escaping and Persian included)`);
      }

      /* --- an open network must not carry a password field at all --- */
      {
        const pg = await openPanel();
        await fillIn(pg, { ssid: 'Open Cafe', password: '', security: 'nopass', hidden: false });
        const got = await readCode(pg);
        !/;P:/.test(got || 'x') && /T:nopass/.test(got || '')
          ? ok('an open network is published with no password field')
          : bad(`an open network produced ${JSON.stringify(got)}`);
        await pg.close();
      }

      /* --- the details stay on the device --- */
      {
        const secret = 'zQ7-never-published-42';
        const pg = await openPanel();
        await fillIn(pg, { ssid: 'Kiarash Home', password: secret, security: 'WPA', hidden: false });
        /* Not in the rendered document: the code encodes it, but no element
           may carry it as text or as an attribute a reader could copy. */
        const inDom = await pg.evaluate((s) => document.documentElement.outerHTML.indexOf(s) !== -1, secret);
        /* Not in what is committed. config.js may now hold a network on
           purpose -- a hotspot the owner is content to publish -- but a
           password typed into the panel is the other case, the one that
           must not be published, so none of it may reach a file. */
        const onDisk = ['index.html', 'config.js'].some((f) =>
          fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8').indexOf(secret) !== -1);
        !inDom && !onDisk
          ? ok('a network typed into the panel stays there — not in the DOM, not in the repo')
          : bad(`the typed Wi-Fi password leaked: in the DOM ${inDom}, in a committed file ${onDisk}`);
        await pg.close();
      }

      /* --- it is remembered, and it can be forgotten --- */
      {
        const pg = await openPanel();
        await fillIn(pg, { ssid: 'Kiarash Home', password: 'correct horse battery', security: 'WPA', hidden: false });
        await pg.reload();
        await pg.waitForTimeout(1200);
        await pg.click('#wifibtn');
        await pg.waitForTimeout(400);
        const remembered = await pg.$$eval('.wf-code', (n) => n.length) === 1;
        await pg.click('[data-forget]');
        await pg.waitForTimeout(300);
        const backToForm = await pg.$$eval('#wf-ssid', (n) => n.length) === 1;
        const cleared = await pg.evaluate(() => localStorage.getItem('linktree-wifi') === null);
        remembered && backToForm && cleared
          ? ok('the network is remembered across a reload, and Forget clears it')
          : bad(`remembered=${remembered}, back to the form=${backToForm}, storage cleared=${cleared}`);
        await pg.close();
      }

      /* --- a half-filled form cannot make a code ---
         An empty SSID makes a code that scans and then fails to join, which
         is a worse answer than a button that is plainly not ready. */
      {
        const pg = await openPanel();
        await pg.click('#wifibtn');
        await pg.waitForSelector('#wf-ssid');
        const start = await pg.$eval('[data-make]', (b) => b.disabled);
        await pg.fill('#wf-ssid', 'Kiarash Home');
        const ssidOnly = await pg.$eval('[data-make]', (b) => b.disabled);
        await pg.fill('#wf-pass', 'x');
        const both = await pg.$eval('[data-make]', (b) => b.disabled);
        await pg.fill('#wf-pass', '');
        await pg.click('[data-sec="nopass"]');
        const open_ = await pg.$eval('[data-make]', (b) => b.disabled);
        start && ssidOnly && !both && !open_
          ? ok('the button waits for a usable network (and an open one needs no password)')
          : bad(`make button disabled: empty=${start}, ssid only=${ssidOnly}, ` +
                `both=${both} (want false), open with no password=${open_} (want false)`);
        await pg.close();
      }

      /* --- a network committed to config.js --- */
      {
        /* Read from the file rather than restated here: a check that
           carries its own copy of the answer passes after the real one is
           edited, which is the moment it was meant to speak up. */
        const cfg = (() => {
          const held = {};
          const sandbox = { window: held };
          require('vm').runInNewContext(
            fs.readFileSync(path.resolve(__dirname, '..', 'config.js'), 'utf8'), sandbox);
          return (held.LINKTREE_CONFIG || {}).wifi || {};
        })();
        if (!cfg.network || !cfg.network.ssid) {
          ok('config.js carries no network — the panel asks for one instead (checked above)');
        } else {
          const n = cfg.network;
          /* config.js is published whole, so this is deliberate, not a
             leak. What it must not be is wrong: a code built from a stale
             password scans perfectly and then fails to join, which is the
             worst way for this to break. */
          const pg = await openPanel({ config: '0' });   // leave config alone
          await pg.click('#wifibtn');
          await pg.waitForSelector('.wf-code');
          const got = await readCode(pg);
          const state = await pg.evaluate(() => ({
            form: document.querySelectorAll('#wf-ssid').length,
            acts: document.querySelectorAll('.wf-acts').length,
            stored: localStorage.getItem('linktree-wifi'),
            named: (document.querySelector('[data-ssid-text]') || {}).textContent,
          }));
          /* Never print the payload itself: it carries the password, and a
             failing check's output goes to a terminal, a log, or CI. Say
             whether it matched, not what it was. */
          got === wanted(n) && state.form === 0 && state.acts === 0 &&
            state.stored === null && state.named === n.ssid
            ? ok(`the network in config.js opens straight to its code (${JSON.stringify(n.ssid)})`)
            : bad(`config.js network: payload correct ${got === wanted(n)}, ` +
                  `form shown ${state.form}, edit/forget ${state.acts}, ` +
                  `stored ${state.stored}, name row ${JSON.stringify(state.named)}`);
          await pg.close();

          /* A password left at its placeholder makes a code that scans and
             fails, and looks entirely fine while doing it. */
          /PUT-THE-PASSWORD-HERE|REPLACE|CHANGEME|xxxx/i.test(n.password || '') && n.security !== 'nopass'
            ? bad('config.js still has the placeholder in wifi.network.password — the code ' +
                  'scans and then fails to join. Put the real password there, or take ' +
                  '`network` out and let the panel ask for it instead.')
            : ok('the committed network has a real password, not the placeholder');
        }
      }

      /* --- the name and the password are there to be taken away ---
         A code joins a phone. Everything else -- a laptop, a console, a
         guest reading it out -- needs the two strings, so they have to be
         readable and copyable, not just encoded in the picture. */
      {
        const pg = await browser.newPage({
          viewport: { width: 760, height: 1000 },
          permissions: ['clipboard-read', 'clipboard-write'],
        });
        await pg.goto(PAGE);
        await pg.waitForTimeout(1200);
        await pg.click('#wifibtn');
        await pg.waitForSelector('.wf-code');
        const cfgNet = await pg.evaluate(() => (window.LINKTREE_CONFIG.wifi || {}).network);

        const shown = await pg.$eval('[data-ssid-text]', (e) => e.textContent);
        await pg.click('[data-wf-copy="ssid"]');
        await pg.waitForTimeout(250);
        const copiedSsid = await pg.evaluate(() => navigator.clipboard.readText());
        await pg.click('[data-wf-copy="pass"]');
        await pg.waitForTimeout(250);
        const copiedPass = await pg.evaluate(() => navigator.clipboard.readText());
        /* A published password is plain on screen, and there is no eye,
           because there is nothing to hide it from: config.js is in the
           page's source and the code above it encodes the same string.
           Dots there would be a gesture at privacy the page does not have. */
        const masked = await pg.$eval('[data-pass-text]', (e) => e.textContent);
        const eyes = await pg.$$eval('[data-reveal]', (n) => n.length);
        const revealed = masked;

        shown === cfgNet.ssid && copiedSsid === cfgNet.ssid &&
          copiedPass === cfgNet.password && masked === cfgNet.password && eyes === 0
          ? ok('the published name and password are plain on screen, and copy what they show')
          /* Report what matched, never what was on the clipboard. The way
             this check fails is a button copying the wrong field -- so the
             one thing the message must not do is print the field it got,
             which the first run of it did, straight into the terminal. */
          : bad(`name shown ${JSON.stringify(shown)}, name copied its own value ` +
                `${copiedSsid === cfgNet.ssid}, password copied its own value ` +
                `${copiedPass === cfgNet.password}, password shown plainly ` +
                `${masked === cfgNet.password}, eye buttons ${eyes} (want 0)`);
        await pg.close();
      }

      /* --- a password that is NOT published still hides ---
         The other half of the rule above: one typed into this browser is
         nowhere else, so it stays behind the eye until asked for. */
      {
        const pg = await openPanel();     // no network in config
        await fillIn(pg, { ssid: 'Guest', password: 'hunter2hunter2', security: 'WPA', hidden: false });
        const masked = await pg.$eval('[data-pass-text]', (e) => e.textContent);
        await pg.click('[data-reveal]');
        await pg.waitForTimeout(250);
        const revealed = await pg.$eval('[data-pass-text]', (e) => e.textContent);
        /^•+$/.test(masked) && revealed === 'hunter2hunter2'
          ? ok('a password kept on the device stays behind the eye until asked')
          : bad(`device-local password: masked ${JSON.stringify(masked)}, ` +
                `revealed correctly ${revealed === 'hunter2hunter2'}`);
        await pg.close();
      }

      /* --- nothing warm shows before the wallpaper paints ---
         The sheet carries the wallpaper, but not from the first frame: the
         file has to be fetched and decoded, and whatever is under it is
         what a reader sees until then. That used to be the Golden Gate
         mesh, in a palette unrelated to the wallpaper, so the page opened
         on an orange wash and swapped. The sheet is hidden here rather
         than the request blocked, because the suite runs on file:// where
         interception is unreliable -- and hiding it is the same state the
         decode gap produces, held still. */
      {
        const wrong = [];
        /* Both routes to a theme, because they are different selectors and
           a token can be defined on one and missed on the other. The media
           query is what a visitor gets by their system setting; the
           attribute is what the toggle writes. A --wall-base defined only
           for the media query leaves a toggled-to-dark page falling back
           to the :root value, which is the LIGHT one -- a white flash in
           dark mode, worse than the bug being fixed, and invisible to a
           check that only ever emulates the query. */
        const CASES = [['dark', null], ['light', null],
                       ['dark', 'dark'], ['light', 'light']];
        for (const [scheme, attr] of CASES) {
          const how = attr ? `${scheme} by toggle` : `${scheme} by system`;
          const pg = await browser.newPage({ viewport: { width: 390, height: 844 },
                                             colorScheme: attr ? 'light' : scheme, deviceScaleFactor: 2 });
          await pg.goto(PAGE);
          await pg.waitForTimeout(1500);
          if (attr) {
            await pg.evaluate((t) => document.documentElement.setAttribute('data-theme', t), attr);
            await pg.waitForTimeout(400);
          }
          await pg.addStyleTag({ content: '.backdrop__sheet { visibility: hidden !important; }' });
          await pg.waitForTimeout(350);
          const buf = await pg.screenshot({ clip: { x: 0, y: 0, width: 390, height: 110 } });
          const png = PNG.sync.read(buf);
          let n = 0, worst = 0;
          for (let y = 0; y < png.height; y += 2) {
            for (let x = 0; x < png.width; x += 2) {
              const i = (png.width * y + x) << 2;
              /* Red ahead of blue. Every colour this page uses up here is
                 blue-violet, so warmth is the mesh and nothing else. */
              const d = png.data[i] - png.data[i + 2];
              if (d > 6) { n++; if (d > worst) worst = d; }
            }
          }
          if (n > 60) wrong.push(`${how}: ${n} warm pixels behind the wallpaper, peak r-b ${worst}`);
          /* And the tone itself must be the theme's own. A dark page
             falling back to the light base is not warm, so the pixel test
             above cannot see it; this can. */
          const base = await pg.evaluate(() =>
            getComputedStyle(document.querySelector('.backdrop')).backgroundColor);
          const lum = base.match(/\d+/g).slice(0, 3).map(Number).reduce((a, v) => a + v, 0) / 3;
          if (scheme === 'dark' && lum > 90) wrong.push(`${how}: the base behind the wallpaper is ${base}, far too light`);
          if (scheme === 'light' && lum < 120) wrong.push(`${how}: the base behind the wallpaper is ${base}, far too dark`);
          await pg.close();
        }
        wrong.length === 0
          ? ok('nothing warm shows through before the wallpaper paints (4 ways into a theme)')
          : bad(wrong.join('; '));
      }

      /* --- tap outside to close, tap inside to carry on ---
         Both halves matter equally: a dialog that will not dismiss traps
         someone on a phone, and one that dismisses on any tap closes the
         moment a guest touches the code to look closer. */
      {
        const pg = await browser.newPage({ viewport: { width: 760, height: 1000 } });
        await pg.goto(PAGE + '?wifi');
        await pg.waitForTimeout(1400);
        const opened = await pg.evaluate(() => !!document.querySelector('#wifibox[open]'));
        /* The code itself, which is the thing a guest is most likely to
           prod, and which sits in the middle of the panel. */
        await pg.click('#wifibox .qr-tile');
        await pg.waitForTimeout(400);
        const survivedInside = await pg.evaluate(() => !!document.querySelector('#wifibox[open]'));
        await pg.mouse.click(24, 24);
        await pg.waitForTimeout(700);
        const closedOutside = !await pg.evaluate(() => !!document.querySelector('#wifibox[open]'));
        await pg.close();

        /* Esc goes through the same helper, so it is checked with it -- but
           on a page of its own. Reopening the panel here meant clicking the
           toolbar button, which a dialog that failed to close is still
           covering: the click timed out and took the whole suite with it,
           so the one thing this check exists to report never got said. A
           check that throws is worse than one that fails. */
        const esc = await browser.newPage({ viewport: { width: 760, height: 1000 } });
        await esc.goto(PAGE + '?wifi');
        await esc.waitForTimeout(1400);
        await esc.keyboard.press('Escape');
        await esc.waitForTimeout(800);
        const closedByEsc = !await esc.evaluate(() => !!document.querySelector('#wifibox[open]'));
        await esc.close();

        opened && survivedInside && closedOutside && closedByEsc
          ? ok('the Wi-Fi panel closes on a tap outside and on Escape, and stays for a tap inside')
          : bad(`opened ${opened}, survived a tap on the code ${survivedInside}, ` +
                `closed on a tap outside ${closedOutside}, closed on Escape ${closedByEsc}`);
      }

      /* --- the two rows say what they are ---
         A lock could as easily mean "this network is secured" as "this is
         the password", so the words settle it. Inline, because stacking
         them above the values costs 40px on a panel that only just fits. */
      {
        const pg = await browser.newPage({ viewport: { width: 760, height: 1000 } });
        await pg.goto(PAGE + '?wifi');
        await pg.waitForTimeout(1400);
        const r = await pg.evaluate(() => {
          const cfg = (window.LINKTREE_CONFIG.wifi || {});
          const key = (sel) => {
            const k = document.querySelector(sel + ' .wf-key');
            return k ? k.textContent : null;
          };
          const rows = [...document.querySelectorAll('#wifibox .wf-row')]
            .map((x) => Math.round(x.getBoundingClientRect().height));
          return { net: key('.wf-net'), pass: key('.wf-pass'),
                   wantNet: cfg.nameLabel, wantPass: cfg.passLabel, rows };
        });
        /* One line each: a label that pushed its row onto two lines would
           have bought clarity with the height this panel does not have. */
        const oneLine = r.rows.length === 2 && r.rows.every((h) => h <= 56);
        r.net === r.wantNet && r.pass === r.wantPass && oneLine
          ? ok(`the rows are labelled ${JSON.stringify(r.net)} and ${JSON.stringify(r.pass)}, on one line each`)
          : bad(`labels: name ${JSON.stringify(r.net)} (want ${JSON.stringify(r.wantNet)}), ` +
                `password ${JSON.stringify(r.pass)} (want ${JSON.stringify(r.wantPass)}), ` +
                `row heights ${r.rows.join('/')}px`);
        await pg.close();
      }

      /* --- the two values line up, and read as peers ---
         The labels differ in width, so without a shared column the values
         start 6.6px apart and the block looks ragged. The column is
         measured from the labels at render time rather than set in em,
         which is a guess about one language -- so this checks the result,
         not the rule. The two values are also held to the same ink and
         weight: they are peers, both things a guest copies, and the only
         difference left between them is the monospace face that keeps l
         and 1 apart. */
      {
        const wrong = [];
        for (const [width, height] of [[320, 568], [390, 844], [760, 1000]]) {
          const pg = await browser.newPage({ viewport: { width, height } });
          await pg.goto(PAGE + '?wifi');
          await pg.waitForTimeout(1400);
          const r = await pg.evaluate(() => {
            const c = (s) => getComputedStyle(document.querySelector(s));
            const L = (s) => document.querySelector(s).getBoundingClientRect().left;
            /* Where the label's TEXT starts, not where its box does.
               text-align: right moves the words inside a box that stays
               put, so a box measurement reports every label aligned while
               the words are 6.6px apart -- it passed the right-aligned
               layout this is meant to reject. A Range over the text node
               gives the ink. */
            const key = (s) => {
              const n = document.querySelector(s + ' .wf-key').firstChild;
              const rg = document.createRange();
              rg.selectNodeContents(n);
              return rg.getBoundingClientRect().left;
            };
            return { valueGap: Math.abs(L('.wf-net code') - L('.wf-pass code')),
                     /* The labels must stay left-aligned with each other too:
                        right-aligning them would line the words' right edges
                        up and ragged their distance from their own icons,
                        which is the fault this is meant to remove. */
                     keyGap: Math.abs(key('.wf-net') - key('.wf-pass')),
                     sameInk: c('.wf-net code').color === c('.wf-pass code').color,
                     sameWeight: c('.wf-net code').fontWeight === c('.wf-pass code').fontWeight };
          });
          if (r.valueGap > 1) wrong.push(`${width}px: the values start ${r.valueGap.toFixed(1)}px apart`);
          if (r.keyGap > 1) wrong.push(`${width}px: the labels start ${r.keyGap.toFixed(1)}px apart`);
          if (!r.sameInk) wrong.push(`${width}px: the values are different colours`);
          if (!r.sameWeight) wrong.push(`${width}px: the values are different weights`);
          await pg.close();
        }
        wrong.length === 0
          ? ok('the name and password line up in a column, in the same ink and weight')
          : bad(wrong.join('; '));
      }

      /* --- a label must never shout louder than the value it labels ---
         Not a matter of taste: in the light theme --text-faint is DARKER
         than --text-soft, because faint was darkened to clear the 4.5:1
         floor and overshot soft on the way. Anything that reaches for
         "the quietest ink" there gets the second loudest, and the label
         outweighed its own password until this was caught. Measured
         against the row's own background, since which direction counts as
         quiet flips between the two themes. */
      {
        const wrong = [];
        for (const scheme of ['dark', 'light']) {
          const pg = await browser.newPage({ viewport: { width: 760, height: 1000 }, colorScheme: scheme });
          await pg.goto(PAGE + '?wifi');
          await pg.waitForTimeout(1400);
          const rows = await pg.evaluate(() => {
            const lum = (c) => {
              const [r, g, b] = c.match(/\d+/g).slice(0, 3).map(Number).map((v) => {
                v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
              });
              return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            /* The rows are glass over a wallpaper, so the backdrop is read
               off the panel rather than assumed from the theme's name. */
            const back = lum(getComputedStyle(document.querySelector('#wifibox .modal__body')).backgroundColor === 'rgba(0, 0, 0, 0)'
              ? getComputedStyle(document.documentElement).getPropertyValue('--text') && getComputedStyle(document.body).backgroundColor
              : getComputedStyle(document.querySelector('#wifibox .modal__body')).backgroundColor);
            return ['.wf-net', '.wf-pass'].map((sel) => {
              const key = document.querySelector(sel + ' .wf-key');
              const val = document.querySelector(sel + ' code');
              return { row: sel, keyGap: Math.abs(lum(getComputedStyle(key).color) - back),
                       valGap: Math.abs(lum(getComputedStyle(val).color) - back) };
            });
          });
          for (const r of rows) {
            if (r.keyGap >= r.valGap) {
              wrong.push(`${scheme} ${r.row}: the label stands out ${r.keyGap.toFixed(3)} ` +
                         `against the value's ${r.valGap.toFixed(3)}`);
            }
          }
          await pg.close();
        }
        wrong.length === 0
          ? ok('each label is quieter than the value it labels, in both themes')
          : bad(wrong.join('; '));
      }

      /* --- opening a dialog must not raise a tooltip ---
         showModal focuses the first focusable thing, which is the close
         button, and that button carries a tip. Opened from the keyboard or
         on arrival with no pointer interaction at all, that focus really
         does match :focus-visible -- so the tip code is right to show it and
         the fix belongs where the focus lands, not in the tip code. */
      {
        const look = async (q, fn) => {
          const pg = await browser.newPage({ viewport: { width: 760, height: 1000 } });
          await pg.goto(PAGE + q);
          await pg.waitForTimeout(1300);
          if (fn) await fn(pg);
          await pg.waitForTimeout(800);
          const r = await pg.evaluate(() => ({
            tip: document.getElementById('tip').classList.contains('is-visible'),
            onClose: !!(document.activeElement || {}).hasAttribute &&
                     document.activeElement.hasAttribute('data-tip'),
          }));
          await pg.close();
          return r;
        };
        const cases = [
          ['?wifi on arrival', await look('?wifi')],
          ['?emails on arrival', await look('?emails')],
          ['the Wi-Fi button', await look('', (pg) => pg.click('#wifibtn'))],
          ['the emails button from the keyboard', await look('', async (pg) => {
            await pg.focus('[data-open-emails]'); await pg.keyboard.press('Enter');
          })],
        ];
        const noisy = cases.filter(([, r]) => r.tip || r.onClose).map(([w]) => w);
        noisy.length === 0
          ? ok('opening a dialog raises no tooltip, however it was opened (4 ways)')
          : bad('a tooltip appears on opening: ' + noisy.join(', '));
      }

      /* --- ?emails opens the chooser on arrival --- */
      {
        const cases = [['?emails', true], ['?emails=1', true], ['?utm_source=card&emails', true],
                       ['?emailsomething', false], ['', false]];
        const wrong = [];
        for (const [query, want] of cases) {
          const pg = await browser.newPage({ viewport: { width: 760, height: 1000 } });
          await pg.goto(PAGE + query);
          await pg.waitForTimeout(1500);
          const open_ = await pg.evaluate(() => !!document.querySelector('#emailer[open]'));
          if (open_ !== want) wrong.push(`${query || '(none)'} opened=${open_}, wanted ${want}`);
          await pg.close();
        }
        wrong.length === 0
          ? ok('?emails opens the chooser on arrival, and nothing else does')
          : bad('the ?emails link: ' + wrong.join('; '));
      }

      /* --- the panel fits the screen without a scrollbar ---
         A scrollbar inside a dialog this small reads as a mistake, and the
         thing below the fold is the Install button, which nobody then finds.
         Only viewports shorter than a phone held upright are exempt: a QR
         code plus two rows cannot fit 400px of height, and scrolling is the
         honest answer there. */
      {
        const sizes = [[320, 568], [375, 667], [360, 740], [390, 844], [430, 932],
                       [768, 1024], [1280, 720], [1440, 900]];
        const over = [];
        for (const [width, height] of sizes) {
          const pg = await browser.newPage({ viewport: { width, height } });
          await pg.goto(PAGE + '?wifi');
          await pg.waitForTimeout(1500);
          const r = await pg.evaluate(() => {
            const body = document.querySelector('#wifibox .modal__body');
            const tile = document.querySelector('#wifibox .qr-tile');
            return { over: body.scrollHeight - body.clientHeight,
                     qr: Math.round(tile.getBoundingClientRect().width) };
          });
          /* A code too small to point a camera at is not a fix for a
             scrollbar, so the size it shrank to is checked as well. */
          if (r.over > 1 || r.qr < 130) over.push(`${width}x${height}: over by ${r.over}px, code ${r.qr}px`);
          await pg.close();
        }
        over.length === 0
          ? ok(`the panel fits with no scrollbar, at ${sizes.length} screen sizes`)
          : bad('the Wi-Fi panel scrolls at ' + over.join('; '));
      }

      /* --- the Apple configuration profile ---
         A QR code joins once; a profile adds the network to the device's
         own settings so it rejoins by itself. It is a plist, and iOS
         refuses a malformed one outright, so this parses what the page
         actually produced with a real XML parser rather than eyeballing
         the string. */
      {
        const build = async (inject) => {
          const pg = await browser.newPage({ viewport: { width: 760, height: 1000 }, acceptDownloads: true });
          if (inject) await pg.addInitScript(`(function () { var held;
            Object.defineProperty(window, 'LINKTREE_CONFIG', { configurable: true,
              get: function () { return held; }, set: function (v) { ${inject}; held = v; } }); })();`);
          await pg.goto(PAGE);
          await pg.waitForTimeout(1200);
          await pg.click('#wifibtn');
          await pg.waitForSelector('.wf-code');
          const [dl] = await Promise.all([
            pg.waitForEvent('download', { timeout: 20000 }),
            pg.click('[data-profile]'),
          ]);
          const text = fs.readFileSync(await dl.path(), 'utf8');
          /* Parsed in the page, because that is a real XML parser and a
             regex is not: a profile can look right and still be rejected
             for an unescaped & that a regex happily reads past. */
          const parsed = await pg.evaluate((xml) => {
            const doc = new DOMParser().parseFromString(xml, 'application/xml');
            if (doc.querySelector('parsererror')) return { error: doc.querySelector('parsererror').textContent.slice(0, 120) };
            const wifi = [...doc.querySelectorAll('dict')].find((d) =>
              [...d.children].some((n, i) => n.tagName === 'key' && n.textContent === 'PayloadType' &&
                d.children[i + 1] && d.children[i + 1].textContent === 'com.apple.wifi.managed'));
            if (!wifi) return { error: 'no com.apple.wifi.managed payload' };
            const out = {};
            [...wifi.children].forEach((n, i) => {
              if (n.tagName !== 'key') return;
              const v = wifi.children[i + 1];
              out[n.textContent] = v.tagName === 'string' ? v.textContent : v.tagName;
            });
            return { out };
          }, text);
          const name = dl.suggestedFilename();
          await pg.close();
          return { parsed, name };
        };

        const cases = [
          { why: 'the committed network', inject: null, want: (n) => ({ SSID_STR: n.ssid, EncryptionType: 'WPA' }) },
          { why: 'XML metacharacters in both fields',
            inject: 'v.wifi.network = { ssid: "A & B <x>", password: "p&w<d>", security: "WPA", hidden: true }',
            want: () => ({ SSID_STR: 'A & B <x>', Password: 'p&w<d>', HIDDEN_NETWORK: 'true' }) },
          { why: 'an open network',
            inject: 'v.wifi.network = { ssid: "Open Cafe", password: "", security: "nopass", hidden: false }',
            want: () => ({ SSID_STR: 'Open Cafe', EncryptionType: 'None', Password: undefined }) },
          { why: 'WEP', inject: 'v.wifi.network = { ssid: "Old Box", password: "abcde", security: "WEP", hidden: false }',
            want: () => ({ EncryptionType: 'WEP' }) },
        ];
        /* Read once, not once per case: the committed network cannot change
           between them, and four extra page loads is four seconds. */
        const committedNet = (() => {
          const held = {};
          require('vm').runInNewContext(
            fs.readFileSync(path.resolve(__dirname, '..', 'config.js'), 'utf8'), { window: held });
          return ((held.LINKTREE_CONFIG || {}).wifi || {}).network || {};
        })();
        const wrong = [];
        let committed = null;
        for (const c of cases) {
          const { parsed, name } = await build(c.inject);
          if (parsed.error) { wrong.push(`${c.why}: ${parsed.error}`); continue; }
          if (!committed) committed = parsed.out;
          const want = c.want(committedNet);
          for (const [k, v] of Object.entries(want)) {
            if (parsed.out[k] !== v) wrong.push(`${c.why}: ${k} is ${JSON.stringify(parsed.out[k])}, wanted ${JSON.stringify(v)}`);
          }
          if (!/\.mobileconfig$/.test(name)) wrong.push(`${c.why}: downloaded as ${name}`);
        }
        wrong.length === 0
          ? ok('the Apple profile parses as a plist and carries the right network (4 cases)')
          : bad('the Apple profile: ' + wrong.join('; '));
      }

      /* --- the profile can be switched off on its own --- */
      {
        const pg = await openPanel({ config: 'v.wifi.profile = false' });
        await pg.click('#wifibtn');
        await pg.waitForSelector('.wf-code');
        const r = await pg.evaluate(() => ({
          button: document.querySelectorAll('[data-profile]').length,
          code: document.querySelectorAll('.qr-tile svg').length,
        }));
        r.button === 0 && r.code === 1
          ? ok('wifi.profile false drops the profile button and leaves the code')
          : bad(`profile:false left ${r.button} button(s), ${r.code} code(s)`);
        await pg.close();
      }

      /* --- ?wifi opens the code on arrival ---
         This is the link for a printed card or a sign by the door, so what
         matters is that it works with other parameters beside it and that
         it is not matched by a different parameter that merely starts the
         same way. */
      {
        const cases = [
          ['?wifi', true], ['?wifi=1', true], ['?utm_source=card&wifi', true],
          ['?wifibar', false], ['', false],
        ];
        const wrong = [];
        for (const [query, want] of cases) {
          const pg = await openPanel({ query, config: '0' });
          await pg.waitForTimeout(700);
          const open_ = await pg.evaluate(() => !!document.querySelector('#wifibox[open]'));
          if (open_ !== want) wrong.push(`${query || '(none)'} opened=${open_}, wanted ${want}`);
          await pg.close();
        }
        wrong.length === 0
          ? ok('?wifi opens the code on arrival, and nothing else does')
          : bad('the ?wifi link: ' + wrong.join('; '));
      }

      /* --- the switch in config.js --- */
      {
        /* With ?wifi on the address, because a card handed out before the
           feature was switched off is exactly when this has to hold. */
        const pg = await openPanel({ config: 'v.wifi = { enabled: false }', query: '?wifi' });
        await pg.waitForTimeout(700);
        const gone = await pg.evaluate(() => ({
          chip: !document.getElementById('wifibtn'),
          dialog: !document.getElementById('wifibox'),
          opened: !!document.querySelector('#wifibox[open]'),
        }));
        gone.chip && gone.dialog && !gone.opened
          ? ok('wifi.enabled false takes the button, the panel and the ?wifi link away')
          : bad(`enabled:false left chip=${!gone.chip}, dialog=${!gone.dialog}, opened=${gone.opened}`);
        await pg.close();
      }

      /* --- it fits a small phone --- */
      {
        const pg = await openPanel({ width: 320 });
        await fillIn(pg, { ssid: 'Kiarash Home', password: 'correct horse battery', security: 'WPA', hidden: false });
        const fit = await pg.evaluate(() => {
          const d = document.getElementById('wifibox');
          const r = d.getBoundingClientRect();
          return { over: document.documentElement.scrollWidth > document.documentElement.clientWidth,
                   wide: r.width > window.innerWidth, left: Math.round(r.left) };
        });
        !fit.over && !fit.wide && fit.left >= 0
          ? ok('320px — the panel fits, with the code at a scannable size')
          : bad(`320px: page overflow=${fit.over}, panel wider than the screen=${fit.wide}, left=${fit.left}`);
        await pg.close();
      }
    }
  }

  /* Every icon a chip asks for has to be one the page actually has. svg()
     falls back to the generic link glyph for a name it does not know, which
     is right at runtime — a typo in config.js should not break the page —
     but it means a typo is invisible: the chip renders, just with a chain
     link on it. The icon table is a static literal in index.html, so reading
     it as text is safe; the names it is checked against come from the live
     config, because a commented-out block is still text in the file. */
  {
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const table = src.slice(src.indexOf('var ICONS = {'));
    const known = new Set(
      [...table.slice(0, table.indexOf('\n    };')).matchAll(/^\s{6}([A-Za-z_$][\w$]*)\s*:\s*\['[fs]'/gm)]
        .map((m) => m[1]));
    /* Interests, socials AND links. It used to read only the interests,
       which left the pills and the rows unguarded -- and those are where a
       typo is hardest to notice, because a social is one glyph with no
       label beside it. */
    const asked = await page.evaluate(() => {
      const c = window.LINKTREE_CONFIG;
      return [...((c.interests || {}).items || []), ...(c.socials || []), ...(c.links || [])]
        .map((i) => i.icon).filter(Boolean);
    });
    const missing = asked.filter((n) => !known.has(n));
    known.size > 5 && asked.length > 0 && missing.length === 0
      ? ok(`all ${asked.length} icons in use resolve (${known.size} in the table)`)
      : bad(`icons not in the table: ${missing.join(', ') || '(table or config did not parse)'}`);

    /* An icon that ships switched OFF is the one a typo survives in: the
       resolve-check above reads the live config, so a commented-out entry
       is invisible to it, and svg() will not fall back for a known NAME
       with a malformed path -- it renders an empty <svg> and the pill just
       looks blank. GitLab is shipped that way, ready for a URL, so switch
       it on the way a reader would and look for ink. */
    if (PNG) {
      const pg = await browser.newPage({ viewport: { width: 390, height: 844 },
                                         deviceScaleFactor: 3, colorScheme: 'light' });
      await pg.addInitScript(() => {
        let v;
        Object.defineProperty(window, 'LINKTREE_CONFIG', { configurable: true,
          get: () => v,
          set: (x) => {
            if (x && x.socials) x.socials.splice(1, 0,
              { label: 'GitLab', url: 'https://gitlab.com/example', icon: 'gitlab' });
            v = x;
          } });
      });
      await pg.goto(PAGE);
      await pg.waitForTimeout(2400);
      await pg.evaluate(() => document.getAnimations().forEach((a3) => a3.pause()));
      const box = await pg.evaluate(() => {
        const el = [...document.querySelectorAll('.social')]
          .find((e) => /GitLab/i.test(e.getAttribute('aria-label') || ''));
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left), y: Math.round(r.top),
                 width: Math.round(r.width), height: Math.round(r.height) };
      });
      if (!box) {
        bad('the GitLab social did not render at all');
      } else {
        const png = PNG.sync.read(await pg.screenshot({ clip: box }));
        let ink = 0, n = 0;
        for (let i2 = 0; i2 < png.data.length; i2 += 4) {
          n++;
          if (Math.max(png.data[i2], png.data[i2 + 1], png.data[i2 + 2]) < 150) ink++;
        }
        const pct = ink / n * 100;
        /* The tanuki covers 9.5% of its pill. Both failures land well
           under the bar, and they are different faults: a malformed path
           with the name still present reads 0.0% -- an empty <svg> -- and
           dropping the name from the table falls back to the generic
           chain link at 3.2%. Both measured, not guessed. */
        pct > 7
          ? ok(`the GitLab glyph draws (${pct.toFixed(1)}% of its pill is ink)`)
          : bad(`the GitLab glyph is blank or wrong: only ${pct.toFixed(1)}% of its pill is ink`);
      }
      await pg.close();
    }
  }

  /* Both wallpaper checks below sample the GUTTER beside the rows, which is
     exactly where the falling snow is aimed (most of each flake's fall is
     steered into a gutter, because the card masks the rest away). Run them
     between 18 December and 6 January and they measure snow, not wallpaper:
     the texture check read a dark L* spread of 30.2 against its usual 6.3,
     and the drift check 33% against its usual 26-28%. Their subject is the
     artwork, so take the snow out of frame first. */
  const hideSnow = (pg) => pg.evaluate(() => {
    const l = document.querySelector('.snowfall');
    if (l) l.style.display = 'none';
  });
  await hideSnow(page);

  /* The wallpaper drifts, and never shows its own edge doing it. The sheet
     is oversized by --wall-bleed precisely so the travel and scale in the
     keyframes cannot pull a corner into frame; get that margin wrong and the
     seam only appears at one end of a 72-second sweep, which is exactly the
     kind of thing nobody catches by looking. Stepped through the animation
     by hand rather than waited out. */
  {
    const sheet = await page.$('.backdrop__sheet');
    if (!sheet) {
      bad('no .backdrop__sheet — the wallpaper has nothing to drift');
    } else {
      /* Both axes to the SAME currentTime. The quarter-cycle offset lives in
         y's animation-delay, and currentTime is measured before the delay is
         applied — so adding the offset here applies it twice, which parks
         both axes at a turning point and makes the path look as though it
         had dead zones it does not have. An earlier version of this did
         exactly that and reported a 5.9x speed spread; tracking the live,
         unpaused animation gives 7.4 to 11.0 px/s, a 1.5x spread, which is
         just the ratio of the ellipse's two axes. f spans the closed path. */
      const step = (f) => page.evaluate((f) => {
        const all = document.getAnimations();
        const x = all.find((a) => a.animationName === 'wall-pan-x');
        const y = all.find((a) => a.animationName === 'wall-pan-y');
        if (!x || !y) return false;
        const d = x.effect.getTiming().duration;
        x.pause(); y.pause();
        x.currentTime = y.currentTime = 2 * d * f;
        return d;
      }, f);

      const dur = await step(0);
      if (!dur) {
        bad('the wallpaper is not panning (no wall-pan-x / wall-pan-y)');
      } else {
        const frames = [];
        for (let i = 0; i <= 15; i++) {
          await step(i / 16);
          frames.push(await page.evaluate(() => {
            const r = document.querySelector('.backdrop__sheet').getBoundingClientRect();
            return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight];
          }));
        }
        const gaps = frames.filter(([l, t, r, b, w, h]) =>
          l > 0.5 || t > 0.5 || r < w - 0.5 || b < h - 0.5);
        gaps.length === 0
          ? ok(`wallpaper pans without exposing an edge (16 points round the path)`)
          : bad(`the panning wallpaper leaves a gap at ${gaps.length} of 16 points`);

        /* How much of the wallpaper changes in the few seconds a visitor
           actually looks — AT THE WORST POINT ON THE PATH, not an average
           and not one sample.

           Three earlier versions of this asked the wrong question and each
           passed a backdrop that looked static. It measured how far the
           sheet's left EDGE travelled (3px, while a third of the image was
           moving — translate and scale cancel at the boundary). Then it
           measured end of sweep to end of sweep (29%, but nobody watches a
           72 second sweep; that page moved 0.42% in its first five seconds).
           Then it measured a five-second window at ONE phase (26%, sampled
           where the old diagonal happened to be fastest — the same page read
           2.1% near its turning points, which is where a third of visitors
           arrived).

           So: the window, swept round the whole path, worst case wins. */
        if (!PNG) {
          console.log('  ! pngjs not installed, skipping the motion measurement');
        } else {
          await page.addStyleTag({ content:
            '#card,.toolbar,.foot,.source,.butterfly,.butterfly-note{visibility:hidden!important}' });
          const shot = async (f) => { await step(f); await page.waitForTimeout(200);
                                      return PNG.sync.read(await page.screenshot()); };
          const win = 5000 / (2 * dur);          // 5s as a fraction of the full path
          let worst = 101, worstAt = 0, best = 0;
          for (let i = 0; i < 8; i++) {
            const from = i / 8;
            const a = await shot(from), b = await shot(from + win);
            let n = 0;
            for (let k = 0; k < a.data.length; k += 4) {
              if (Math.abs(a.data[k] - b.data[k]) + Math.abs(a.data[k + 1] - b.data[k + 1])
                + Math.abs(a.data[k + 2] - b.data[k + 2]) > 6) n++;
            }
            const pct = n / (a.width * a.height) * 100;
            if (pct < worst) { worst = pct; worstAt = Math.round(from * 100); }
            if (pct > best) best = pct;
          }
          /* Two questions, because one absolute number could not answer
             both — and could not survive a change of wallpaper.

             EVENNESS, worst window over best, is the real test and it is
             artwork-independent. The bug this exists for is dead zones: a
             path where the motion a visitor sees depends on when they
             arrived. Measured on both wallpapers at this size, the ellipse
             reads 0.75 light and 0.70 dark; the same page with the
             quarter-cycle offset removed, so both axes turn together and
             the path is a diagonal again, reads 0.25 in BOTH. The gap is
             wide and sits in the same place whatever is on screen.

             FLOOR, the worst window itself, catches what evenness cannot:
             a path that is perfectly even and barely moves. This one is
             artwork-dependent, and that is the point — it is about what a
             person can see, and a gentler image genuinely shows less. The
             light artwork is the stricter of the two (ellipse worst 11.9%
             against dark's 30.4%), so clearing it here clears it there.

             An absolute bar alone cannot do this job. The old 18 was set
             when the light wallpaper was a tone-mapped copy of the dark
             one; the real light artwork cannot reach it even with a
             perfect path, its BEST window being 15.9%. In the other
             direction a bar low enough for light, 9, lets dark's broken
             diagonal through at 12.5%. Only evenness separates that. */
          const even = best ? worst / best : 0;
          even > 0.5 && worst > 9
            ? ok(`the wallpaper moves wherever you arrive (worst 5s window ${worst.toFixed(0)}%, ` +
                 `${(even * 100).toFixed(0)}% as much as its best, at ${worstAt}% of the path)`)
            : bad(`arriving at ${worstAt}% of the path, ${worst.toFixed(1)}% of the wallpaper moves in 5s ` +
                  `— ${(even * 100).toFixed(0)}% of what it moves at its best (want over 50%, and over 9%)`);
          await page.reload();
          await page.waitForTimeout(2200);
          await hideSnow(page);
        }
      }
    }
  }

  /* The light wallpaper is DERIVED from the dark one, and a derivation can
     flatten the artwork without breaking anything a test would normally
     notice. The first one did: it mapped the dark original into a narrow
     band near white, and near white a given luminance step is worth far
     less to the eye than the same step near black. Both themes measured a
     similar luminance ratio while light plainly read as the weaker image.

     So compare them in CIELAB L*, where the eye actually judges this, on a
     patch of bare wallpaper beside the rows. The absolute numbers depend on
     which part of the artwork the drift has brought into the patch at the
     moment it is sampled -- they are stable to the decimal over repeated
     runs, but they moved when the pan was retuned, so what the bar tests is
     the RATIO. Light against dark: the flattened file read 0.70, the
     current one 1.10. */
  if (PNG) {
    const Lstar = (Y) => Y > 0.008856 ? 116 * Math.pow(Y, 1 / 3) - 16 : 903.3 * Y;
    const texture = async (scheme) => {
      const ctx = await browser.newContext({ viewport: { width: 900, height: 1100 }, colorScheme: scheme });
      const t = await ctx.newPage();
      await t.goto(PAGE);
      await t.waitForTimeout(2800);
      await hideSnow(t);
      const box = await t.evaluate(() => {
        const r = document.querySelectorAll('.link')[2].getBoundingClientRect();
        return { x: Math.round(r.right + 40), y: Math.round(r.y - 60), width: 280, height: 220 };
      });
      const png = PNG.sync.read(await t.screenshot({ clip: box }));
      const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
      const L = [];
      for (let i = 0; i < png.data.length; i += 4)
        L.push(0.2126 * lin(png.data[i]) + 0.7152 * lin(png.data[i + 1]) + 0.0722 * lin(png.data[i + 2]));
      const mean = L.reduce((a, c) => a + c, 0) / L.length;
      const sd = Math.sqrt(L.reduce((a, c) => a + (c - mean) ** 2, 0) / L.length);
      await ctx.close();
      return Lstar(mean + 1.6 * sd) - Lstar(Math.max(mean - 1.6 * sd, 0));
    };
    const lt = await texture('light'), dk = await texture('dark');
    /* 0.8 of dark, which sits between the two files rather than at a round
       number: the flattened one was 0.70 of dark, this one is 1.10. */
    lt >= dk * 0.8
      ? ok(`light wallpaper is as textured as dark (L* spread ${lt.toFixed(1)} vs ${dk.toFixed(1)})`)
      : bad(`the light wallpaper is flat beside the dark one: L* spread ${lt.toFixed(1)} vs ${dk.toFixed(1)}`);
  }

  /* ---- You can see the wallpaper through the light glass ----
     This regressed silently once already, when the supplied light artwork
     replaced a tone-mapped copy of the dark one. The new picture is gentle
     — its green runs 230..255 — and behind a pane it read as nothing, so
     the rows became white cards with shadows. Every check still passed,
     because nothing measured it.

     Two arms, and they fail on different faults.

     EDGES: the wallpaper's own L* spread, with the page stripped to the
     backdrop. Guards --wall-edge, the linear stretch that hardens it. 11.0
     as shipped, 4.3 with the stretch removed.

     THROUGH: what survives inside a link row. Guards the other half — a
     pane gone opaque, or a backdrop-filter silently turned into a no-op,
     neither of which the first arm can see. 6.2 as shipped, 2.8 with the
     stretch removed and near zero if a row stops passing anything.

     Light only: dark's artwork is contrasty, sets --wall-edge to none, and
     its glass is a dark fill, so neither number means the same thing. */
  if (PNG) {
    const Lstar = (Y) => Y > 0.008856 ? 116 * Math.pow(Y, 1 / 3) - 16 : 903.3 * Y;
    const pg = await browser.newPage({ viewport: { width: 900, height: 1400 }, colorScheme: 'light' });
    await pg.goto(PAGE);
    await pg.waitForTimeout(2400);
    await hideSnow(pg);
    await pg.evaluate(() => document.getAnimations().forEach((a) => a.pause()));
    const spread = async (clip) => {
      const png = PNG.sync.read(await pg.screenshot(clip ? { clip } : {}));
      const L = [];
      for (let i2 = 0; i2 < png.data.length; i2 += 4)
        L.push(Lstar(lum([png.data[i2], png.data[i2 + 1], png.data[i2 + 2]])));
      L.sort((a, b) => a - b);
      return L[Math.floor(L.length * 0.95)] - L[Math.floor(L.length * 0.05)];
    };
    const row = await pg.evaluate(() => {
      const r = document.querySelectorAll('.link')[1].getBoundingClientRect();
      return { x: Math.round(r.left) + 6, y: Math.round(r.top) + 6,
               width: Math.round(r.width) - 12, height: Math.round(r.height) - 12 };
    });
    /* The row's own text and icon would otherwise count as structure. */
    await pg.addStyleTag({ content: '.link * { visibility: hidden !important; }' });
    await pg.waitForTimeout(200);
    const through = await spread(row);
    /* Bare wallpaper means BARE. A strip beside the card sits inside its
       28px shadow, and that is what hid a filter clipping the whole
       picture to white while the reading looked healthy. */
    await pg.addStyleTag({ content: 'body > *:not(.backdrop) { visibility: hidden !important; }' });
    await pg.waitForTimeout(250);
    const edges = await spread(null);
    edges > 7 && through > 4
      ? ok(`the light wallpaper shows through the glass (L* spread ${edges.toFixed(1)}, ` +
           `${through.toFixed(1)} of it inside a row)`)
      : bad(`the light wallpaper barely reads through the glass: L* spread ${edges.toFixed(1)} ` +
            `(want over 7) with ${through.toFixed(1)} inside a row (want over 4)`);
    await pg.close();
  }

  /* The two jumps a reader reported, each guarded by the thing that fixes
     it rather than by its symptom. */
  {
    const moved = await page.evaluate(async () => {
      const centre = () => {
        const r = document.querySelector('.backdrop__sheet').getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2];
      };
      const a = centre();
      document.querySelector('#theme').click();
      await new Promise((r) => setTimeout(r, 500));   // the wipe's own length
      const b = centre();
      return Math.hypot(b[0] - a[0], b[1] - a[1]);
    });
    moved < 2
      ? ok(`the wallpaper holds still through the theme wipe (${moved.toFixed(1)}px)`)
      : bad(`the wallpaper travelled ${moved.toFixed(1)}px during the wipe — it will jump when the snapshot is dropped`);
    await page.waitForTimeout(900);

    /* lvh, specifically. vh and dvh both track the viewport as a phone's URL
       bar hides and returns, which resizes a fixed backdrop and rescales a
       `cover` image under it — measured at 10.9% of the pixels on screen.
       Headless has no URL bar, so the behaviour itself cannot be reproduced
       here; what can be checked is that the declaration says lvh. */
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const rule = (src.match(/\.backdrop \{[\s\S]*?\n\}/) || [''])[0];
    const h = (rule.match(/\n\s*height:\s*([^;]+);/) || [])[1];
    h && /lvh/.test(h)
      ? ok(`the backdrop's height is ${h.trim()}, which a URL bar cannot change`)
      : bad(`.backdrop height is "${(h || 'unset').trim()}" — vh, dvh and a bare inset all resize with a phone's URL bar`);
  }

  /* What is on screen BEFORE config.js arrives.

     config.js is fetched, so anything that waits for it cannot be at the
     first paint. It used to carry the wallpaper, and the page therefore
     opened on the drawn mesh fallback — a completely different, pastel
     backdrop — plus the card's empty glass shell. Measured on a throttled
     phone against a gzipping server, that wrong page was up for 535ms.

     So the wallpaper's URLs and `data-wallpaper` are in the static source
     now, and config.js only overrides them. This holds config.js back and
     looks at the page in the gap, which is the one way to see what a
     visitor on a slow connection sees. Blocking it outright would take the
     error fallback instead, which is a different path. */
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const slow = await ctx.newPage();
    await slow.route('**/config.js', async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.continue();
    });
    slow.goto(PAGE).catch(() => {});              // resolves only once config lands
    /* `attached`, not the default `visible`. The sheet is display:none until
       something sets data-wallpaper — so a visibility wait sits here until
       config.js lands, which is the very thing this check is holding back,
       and the check then reports that it could not hold it back. */
    await slow.waitForSelector('.backdrop__sheet', { state: 'attached', timeout: 10000 });
    await slow.waitForTimeout(400);

    const early = await slow.evaluate(() => {
      const root = document.documentElement;
      const sheet = getComputedStyle(document.querySelector('.backdrop__sheet'));
      const blob = document.querySelector('.blob');
      const card = document.getElementById('card');
      return {
        configIn: !!window.LINKTREE_CONFIG,
        wallpaper: sheet.backgroundImage,
        sheetShown: sheet.display !== 'none',
        meshShown: !!blob && getComputedStyle(blob).display !== 'none',
        cardVisible: !!card && Number(getComputedStyle(card).opacity) > 0,
        rendered: !!document.querySelector('.link'),
        attr: root.hasAttribute('data-wallpaper'),
      };
    });

    if (early.configIn || early.rendered) {
      bad('could not hold config.js back — this check proves nothing as written');
    } else {
      const faults = [];
      if (!early.attr || !early.sheetShown) faults.push('the wallpaper layer is not showing');
      if (!/wallpaper/.test(early.wallpaper)) faults.push(`sheet background is ${early.wallpaper}`);
      if (early.meshShown) faults.push('the drawn mesh fallback is on screen');
      if (early.cardVisible) faults.push("the card's empty shell is on screen");
      faults.length === 0
        ? ok('before config.js lands, the page already shows the real wallpaper and no empty card')
        : bad('first paint, before config.js: ' + faults.join('; '));
    }
    await slow.waitForTimeout(2600);
    await slow.close();
    await ctx.close();
  }

  /* The static URLs above duplicate config.js, which is the price of having
     them at the first paint. Nothing stops the two drifting apart, and a
     stale one would show the wrong image for a moment and then swap — so
     compare them. The CSS side has to be read from the file, because by the
     time a page is live config.js has already overridden it; the config side
     has to be read from the live page, because a commented-out block is
     still text in the file. */
  {
    const html = fs.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
    const cssDefaults = {};
    for (const k of ['wallpaper', 'wallpaper-dark']) {
      const m = html.match(new RegExp('\\n\\s*--' + k + ':\\s*url\\("([^"]+)"\\)'));
      if (m) cssDefaults[k] = m[1];
    }
    const fromConfig = await page.evaluate(() => {
      const t = (window.LINKTREE_CONFIG || {}).theme || {};
      return { 'wallpaper': t.wallpaper || null, 'wallpaper-dark': t.wallpaperDark || null };
    });
    const drift = Object.keys(fromConfig).filter(
      (k) => (fromConfig[k] || null) !== (cssDefaults[k] || null));
    drift.length === 0
      ? ok(`the CSS wallpaper defaults match config.js (${cssDefaults.wallpaper}, ${cssDefaults['wallpaper-dark']})`)
      : bad('CSS defaults have drifted from config.js: ' + drift.map(
          (k) => `--${k} is ${cssDefaults[k] || 'unset'} but config says ${fromConfig[k] || 'nothing'}`).join('; '));

    /* And the attribute the CSS is gated on is in the markup, not set late.
       This covers one of the two gaps the mesh could show through -- the
       wait for config.js -- and it used to claim both. It cannot see the
       other, the wait for the SVG to decode, which is a paint timing
       rather than anything in the source, and the mesh was visible there
       for a second or so while this passed. The warm-pixel check above is
       what covers that one. */
    /data-wallpaper/.test((html.match(/<html[^>]*>/) || [''])[0])
      ? ok('data-wallpaper is on <html> in the source, so the wallpaper does not wait for config.js')
      : bad('<html> has no data-wallpaper — the wallpaper waits for config.js again');
  }

  /* Whatever shape the photo is, all of it is on screen.

     The frame was a circle for a long time, and a circle can only show a
     portrait by cropping it. Every attempt to choose what to lose was wrong:
     first the top of the head and the tie, then — once the file was padded
     out to a square — the shoulders, which came out cut off and bordered by
     invented pixels. The frame takes its shape from the photo now, so there
     is nothing to choose and nothing to invent.

     A source the same shape as the shipped one cannot catch a regression
     here, so serve a deliberately different one. */
  {
    /* A real 60x140 PNG. The img carries an onerror that swaps itself for
       the initials, so a source the decoder rejects does not fail this check
       — it removes the element the check is looking for, and the wait times
       out instead. Which is what a hand-written one did. */
    const tall = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAADwAAACMEAIAAAD/xIETAAAAIGNIUk0AAHomAACAhAAA+gAAAIDo' +
      'AAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGYktHRP///////wlY99wAAAAHdElNRQfqDBEJOjUqlW5q' +
      'AAACCklEQVR42u3dwW3DMBBEUS3AqlJUTklJ6cOuSjrmwBr4AwTvVWAEg4m1Xorz8fH5+fNzcdia' +
      'Z17z9dcf4/9b81zv6/uvP8b/t+aW6MKaZ14Sfd7+Q0v0cWue6z0SfdyaW6IL63rmJdHnrXnmLdHn' +
      'rXkuiQ7o6Mh+BJfo43R0REdHdHRkV4dEH2ceHVnzXKZ3AfPoiI6O6OiIjo6suect0ef5zTCioyM6' +
      'OrLmNr0rqI6If4aRvdch0cftebREH6ejIzo6oqMjOjqioyMG/5E965Do49Z1WwkrWAmLWHKM6OjI' +
      '3uuQ6ON0dERHR3R0ZM0zDnQGLKJHzKMj+wyLRB9nehexiB7R0RG/GUYkOqKjI96pFPFOpYhERyzQ' +
      'RPb0TqKP8/UuYqgU0dERHR3R0REdHdkHOiX6OIvokXXp6IQFmsh+MYpEH2d6F7HkGNkX3kj0cRbR' +
      'Izo6oqMjOjqioyM6OmJtN2IeHXGGJeLrXcTJ2YgLbyI6OuLkbMQDS0RHR3R0xCN4xAJNxGUKEWu7' +
      'EYvoER0d0dERHR1Zl45O6OjI3uuQ6ONM7yIWaCJ+M4yYR0d0dERHR3R0REdHdHTETfcR7+uIOAse' +
      'sbYbcdN9RKIjOjpibTdiyTGioyM6OqKjIzo6YtYRceFNRKIjLryJSHRER0e8bTeioyMOdEa8Uyni' +
      'W0fErCNiehcxj478AsZkNDG/NVjYAAAAAElFTkSuQmCC', 'base64');
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const av = await ctx.newPage();
    await av.route('**/avatar.jpg', (r) =>
      r.fulfill({ contentType: 'image/png', body: tall }));
    await av.goto(PAGE);
    await av.waitForSelector('.avatar, .avatar-fallback', { state: 'attached', timeout: 10000 });
    await av.waitForTimeout(1200);
    const shape = await av.evaluate(() => {
      const i = document.querySelector('.avatar');
      if (!i) return null;
      const r = i.getBoundingClientRect();
      const g = document.querySelector('.avatar-ring').getBoundingClientRect();
      return { w: r.width, h: r.height, nw: i.naturalWidth, nh: i.naturalHeight,
               circle: document.documentElement.getAttribute('data-avatar') === 'circle',
               spill: Math.round(Math.max(r.bottom - g.bottom, r.right - g.right,
                                          g.top - r.top, g.left - r.left)) };
    });
    if (!shape) {
      bad('the tall source did not decode — the img fell back to the initials, so this check saw nothing');
    } else {
      /* The 2px border on .avatar is inside its box, so the drawn ratio is a
         fraction off whatever it is meant to be; 3% is loose enough for that
         and far tighter than any crop would be. */
      const want = shape.circle ? 1 : shape.nw / shape.nh;
      const off = Math.abs(shape.w / shape.h - want) / want;
      const size = `${Math.round(shape.w)}x${Math.round(shape.h)}`;
      const asked = shape.circle ? 'a circle, which it was asked for' : 'its own shape';
      off <= 0.03 && shape.spill <= 1
        ? ok(`a ${shape.nw}x${shape.nh} portrait renders ${size} — ${asked}`)
        : bad(`a ${shape.nw}x${shape.nh} portrait renders ${size}` +
              (shape.spill > 1 ? `, ${shape.spill}px outside the ring` : '') +
              ` — ${Math.round(off * 100)}% off the ` +
              (shape.circle ? 'square a circle frame needs' :
               'photo\'s own ratio, so the frame is cropping it; the frame should ' +
               'take its shape from the photo'));
    }
    await av.close();
    await ctx.close();
  }

  /* The check above serves its own photo. This one says the same of the one
     that actually ships, and it is the measurement that matters: the frame
     and the file are set independently, so either could drift. */
  {
    const real = await page.evaluate(() => {
      const i = document.querySelector('.avatar');
      if (!i || !i.naturalWidth) return null;
      const r = i.getBoundingClientRect();
      return { nw: i.naturalWidth, nh: i.naturalHeight, w: r.width, h: r.height,
               circle: document.documentElement.getAttribute('data-avatar') === 'circle' };
    });
    if (!real) {
      bad('could not read the avatar\'s natural size — is it rendering as initials?');
    } else if (real.circle) {
      /* profile.avatarShape is "circle", so cropping is what was asked for.
         Say what it costs rather than calling it a fault. */
      const kept = Math.min(real.nw, real.nh) / Math.max(real.nw, real.nh);
      const off = Math.abs(real.w / real.h - 1);
      off <= 0.03
        ? ok(`the frame is a circle, as configured, showing ${Math.round(kept * 100)}% ` +
             `of the ${real.nw}x${real.nh} photo`)
        : bad(`the frame is configured as a circle but renders ` +
              `${Math.round(real.w)}x${Math.round(real.h)}, which is not square`);
    } else {
      const want = real.nw / real.nh;
      const off = Math.abs(real.w / real.h - want) / want;
      const lost = Math.round(off * 100);
      off <= 0.03
        ? ok(`the shipped photo (${real.nw}x${real.nh}) renders at its own shape, ` +
             'so all of it is on screen')
        : bad(`the shipped photo is ${real.nw}x${real.nh} but renders ` +
              `${Math.round(real.w)}x${Math.round(real.h)} — ${lost}% off, so cover is ` +
              'cropping it');
    }
  }

  /* The halo does not breathe. It used to, for ever, at 4.60 mean channel
     change across the whole avatar — about what the ring's spin does, and
     indistinguishable in a side-by-side of its two phases. If it comes back,
     it should be because someone decided to, not by accident. */
  {
    const haloAnim = await page.evaluate(() => {
      const el = document.querySelector('.avatar-ring');
      return { after: getComputedStyle(el, '::after').animationName,
               running: document.getAnimations()
                 .filter((a) => a.animationName === 'pulse').length };
    });
    haloAnim.after === 'none' && haloAnim.running === 0
      ? ok('the avatar halo is still, not breathing')
      : bad(`the avatar halo is animating again ("${haloAnim.after}", ${haloAnim.running} running)`);
  }

  /* Nothing may move after the hover scale has finished. Chromium composites
     the photo for the length of the transition and demotes it about 30ms
     after transitionend; without will-change the re-rasterisation lands on a
     different sub-pixel offset and the photo and its shadow shift a pixel in
     one frame — which is what you see as the shadow jumping.

     Three things this check has to do that are easy to get wrong. It anchors
     to transitionend reported by the page itself, because the fault lands
     AFTER the animation and a guessed window misses it entirely. It uses CDP
     screencast, because the step is one frame and Playwright's screenshot is
     far too slow to catch it. And it runs in dark, where the fault showed in
     three runs of three; in light it showed in one of three, since whether
     the compositor bothers to demote depends on what else it is holding. */
  if (PNG) {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 1400 }, colorScheme: 'dark' });
    const hv = await ctx.newPage();
    await hv.goto(PAGE);
    await hv.waitForSelector('.avatar', { state: 'attached' });
    await hv.waitForTimeout(6500);
    await hv.evaluate(() => {
      /* The wallpaper drifts and the ring spins; both would swamp a step of
         a couple of hundred pixels. The hover transition is created after
         this, so it still runs. */
      document.getAnimations().forEach((a) => a.pause());
      window.__hoverEnd = [];
      document.querySelector('.avatar').addEventListener('transitionend', (e) =>
        window.__hoverEnd.push(performance.timeOrigin + e.timeStamp));
    });
    await hv.waitForTimeout(400);

    const ring = await hv.evaluate(() => {
      const q = document.querySelector('.avatar-ring').getBoundingClientRect();
      return { x: q.x, y: q.y, w: q.width, h: q.height };
    });
    const M = 16;                       // far enough out to hold the halo and the drop shadow
    const box = { x0: Math.round(ring.x - M), y0: Math.round(ring.y - M),
                  x1: Math.round(ring.x + ring.w + M), y1: Math.round(ring.y + ring.h + M) };

    const cdp = await ctx.newCDPSession(hv);
    const shots = [];
    cdp.on('Page.screencastFrame', async (f) => {
      shots.push({ t: f.metadata.timestamp * 1000, buf: Buffer.from(f.data, 'base64') });
      try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch (e) { /* gone */ }
    });
    await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
    await hv.waitForTimeout(400);
    /* On, off, on again. Whether the compositor demotes depends on what else
       it is holding, so one hover is not enough to rely on: with the fix
       removed, a single hover caught it in two runs out of three. Every
       transitionend is scanned and the worst taken, and a page that is
       behaving gives 0 at all of them. */
    for (const at of [[ring.x + ring.w / 2, ring.y + ring.h / 2],
                      [ring.x + ring.w / 2, ring.y + ring.h + 400],
                      [ring.x + ring.w / 2, ring.y + ring.h / 2]]) {
      await hv.mouse.move(at[0], at[1]);
      await hv.waitForTimeout(1500);
    }
    await cdp.send('Page.stopScreencast');
    const ends = await hv.evaluate(() => window.__hoverEnd);

    let moved = 0, when = 0;
    if (!ends.length) {
      bad('the avatar never ran its hover transition, so the jump could not be measured');
    } else {
      const windows = ends.map((e) => [e + 18, e + 500]);
      for (let k = 1; k < shots.length; k++) {
        const w = windows.find((q) => shots[k].t > q[0] && shots[k].t <= q[1]);
        if (!w) continue;
        const a = PNG.sync.read(shots[k - 1].buf), c = PNG.sync.read(shots[k].buf);
        let n = 0;
        for (let y = box.y0; y < box.y1; y++)
          for (let x = box.x0; x < box.x1; x++) {
            const i = (a.width * y + x) * 4;
            if (Math.max(Math.abs(a.data[i] - c.data[i]),
                         Math.abs(a.data[i + 1] - c.data[i + 1]),
                         Math.abs(a.data[i + 2] - c.data[i + 2])) > 8) n++;
          }
        if (n > moved) { moved = n; when = Math.round(shots[k].t - (w[0] - 18)); }
      }
      /* A settled page gives 0. The fault gives ~1960. 40 is well clear of
         both, and leaves room for a stray antialiased pixel. */
      moved <= 40
        ? ok(`the avatar is still once its hover scale ends (${moved} px moved)`)
        : bad(`the avatar and its shadow snap ${moved}px at +${when}ms, after the hover ` +
              'transition has already ended — the photo needs will-change: transform so ' +
              'the compositor does not demote and re-rasterise it');
    }
    await ctx.close();
  }

  /* Still for a reader who asked for less motion. */
  {
    const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 }, reducedMotion: 'reduce' });
    const rm = await ctx.newPage();
    await rm.goto(PAGE);
    await rm.waitForSelector('.backdrop__sheet');
    await rm.waitForTimeout(500);
    const still = await rm.evaluate(() => {
      /* Both layers. The pan is split across two elements, and a guard that
         names only one leaves half the motion running. */
      const names = ['.backdrop__pan', '.backdrop__sheet']
        .map((q) => getComputedStyle(document.querySelector(q)).animationName);
      return { anim: names.join(' + '),
               running: document.getAnimations()
                 .filter((a) => /^wall-pan-/.test(a.animationName)).length };
    });
    still.anim === 'none + none' && still.running === 0
      ? ok('reduced motion: the wallpaper holds still')
      : bad(`reduced motion: wallpaper animation is "${still.anim}" (${still.running} running)`);
    await ctx.close();
  }

  /* The interest walk plays once and then stops. It used to loop, which was
     worse than no animation: a full pass took nine chips x 1.9s, scrolling
     away restarted it from the first chip, and the eight unlit chips stayed
     dimmed the whole time a visitor was reading them. Sample the lit chip
     while it runs, then confirm nothing moves again. */
  {
    const litIndex = () => page.evaluate(() =>
      [...document.querySelectorAll('.interest')].findIndex((c) => c.classList.contains('is-lit')));
    const rested = () => page.evaluate(() => {
      const s = document.querySelector('.interests');
      return !!s && s.classList.contains('is-rested');
    });

    await page.reload();
    await page.waitForSelector('.interest');
    await page.evaluate(() => document.querySelector('.interests').scrollIntoView({ block: 'center' }));

    const chips = await page.evaluate(() => document.querySelectorAll('.interest').length);
    const seen = new Set();
    for (let t = 0; t < 80; t++) {            // ~9s; the walk lands inside 6s
      const k = await litIndex();
      if (k >= 0) seen.add(k);
      await page.waitForTimeout(100);
    }
    seen.size === chips
      ? ok(`interest walk lit all ${chips} chips`)
      : bad(`interest walk lit ${seen.size} of ${chips} chips`);

    (await rested()) && (await litIndex()) < 0
      ? ok('interest walk came to rest, every chip at full ink')
      : bad('interest walk never came to rest');

    /* Re-entry must not start it again — that restart was what kept the last
       chips from ever lighting. */
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelector('.interests').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(2200);
    const backLit = await litIndex();
    backLit < 0 && (await rested())
      ? ok('interest walk does not restart on re-entry')
      : bad(backLit >= 0 ? 'interest walk restarted on re-entry — it is meant to play once'
                         : 'interest walk lost its rested state on re-entry');
  }

  /* The section is one centred unit: the heading over the middle of its own
     chips, and the chips themselves centred. Either half alone is not the
     invariant — a left-packed list still has a full-width box, so a centred
     heading would sit over its centre and pass while every chip had moved
     away from it. Both are asserted so the pair cannot drift apart.

     The offsets this separates are not subtle: a left-aligned heading sits
     107px off centre at 390 and 176px at 900, against a 6px bar. The 1px
     question of trailing letter-spacing is deliberately not tested here,
     because a Range cannot see it — its own width includes it. */
  for (const w of [390, 900]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 1500 } });
    const al = await ctx.newPage();
    await al.goto(PAGE);
    await al.waitForSelector('.interest', { state: 'attached' });
    await al.waitForTimeout(1200);
    const m = await al.evaluate(() => {
      const sec = document.querySelector('.interests');
      const list = sec.querySelector('ul').getBoundingClientRect();
      const rg = document.createRange();
      rg.selectNodeContents(sec.querySelector('h2'));
      const head = rg.getBoundingClientRect();
      const rows = new Map();
      for (const el of sec.querySelectorAll('.interest')) {
        const q = el.getBoundingClientRect(), k = Math.round(q.top);
        const v = rows.get(k) || { l: Infinity, r: -Infinity };
        v.l = Math.min(v.l, q.left); v.r = Math.max(v.r, q.right);
        rows.set(k, v);
      }
      return {
        headOff: (head.left + head.right) / 2 - (list.left + list.right) / 2,
        rowSkew: [...rows.values()].map((v) =>
          Math.round((v.l - list.left) - (list.right - v.r))),
      };
    });
    await ctx.close();
    const skew = Math.max(...m.rowSkew.map(Math.abs));
    Math.abs(m.headOff) <= 6 && skew <= 2
      ? ok(`${w}px — the free-time heading is centred over its chips, and they are centred too`)
      : bad(`${w}px — ` + (Math.abs(m.headOff) > 6
            ? `the free-time heading sits ${Math.round(m.headOff)}px off the centre of its own chips`
            : `the chips are no longer centred under their heading (a row is ${skew}px lopsided)`));
  }

  /* Reduced motion gets the end state immediately rather than a faster walk. */
  {
    const rm = await browser.newPage({ viewport: { width: 900, height: 1400 }, reducedMotion: 'reduce' });
    await rm.goto(PAGE);
    await rm.waitForSelector('.interest');
    await rm.evaluate(() => document.querySelector('.interests').scrollIntoView({ block: 'center' }));
    let litEver = false;
    for (let t = 0; t < 25; t++) {
      if (await rm.evaluate(() => !!document.querySelector('.interest.is-lit'))) litEver = true;
      await rm.waitForTimeout(100);
    }
    const settled = await rm.evaluate(() =>
      document.querySelector('.interests').classList.contains('is-rested'));
    settled && !litEver
      ? ok('reduced motion: chips rest at full ink, no walk')
      : bad(`reduced motion: rested=${settled}, any chip lit=${litEver}`);
    await rm.close();
  }

  /* Attention dimming. :has() is doing the work, so a browser without it
     silently gets no dimming at all — which is fine, but then this check is
     the only thing that would notice the rule had stopped matching. */
  {
    const opacities = () => page.$$eval('.link', (els) => els.map((e) => +getComputedStyle(e).opacity));
    const rest = await opacities();
    const centre = await page.$$eval('.link', (els) => {
      const r = els[1].getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    });
    await page.mouse.move(centre.x, centre.y);
    await page.waitForTimeout(600);
    const hovered = await opacities();
    await page.mouse.move(4, 4);
    await page.waitForTimeout(600);
    const back = await opacities();

    const dimmed = hovered.filter((v, i) => i !== 1 && v < 0.9).length;
    rest.every((v) => v === 1) && hovered[1] === 1 && dimmed === rest.length - 1
      ? ok(`hovering a row dims the other ${dimmed} (:has)`)
      : bad(`:has dimming wrong — rest ${rest.join(',')} hover ${hovered.join(',')}`);
    back.every((v) => v === 1)
      ? ok('rows come back to full opacity')
      : bad(`rows stayed dim: ${back.join(',')}`);
  }

  /* The theme change runs as a View Transition. Checking that
     startViewTransition was called proves very little — the wipe is CSS, and
     a typo in the pseudo-element selector would leave the browser's default
     cross-fade running with nobody the wiser. So ask the document what is
     actually animating, and on what. */
  {
    await page.addStyleTag({ content: '::view-transition-new(root){animation-duration:3s !important}' });
    await page.evaluate(() => window.scrollTo(0, 0));
    const themeBefore = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await page.click('#theme');
    await page.waitForTimeout(400);
    const wipe = await page.evaluate(() => document.getAnimations()
      .filter((a) => (a.effect && a.effect.pseudoElement) === '::view-transition-new(root)')
      .map((a) => a.animationName + ':' + a.playState));
    wipe.some((a) => a.startsWith('theme-wipe:running'))
      ? ok('theme change runs the view-transition wipe')
      : bad(`theme wipe not running (${wipe.join(', ') || 'no animation on ::view-transition-new(root)'})`);

    await page.waitForTimeout(3200);
    const after = await page.evaluate(() => ({
      theme: document.documentElement.getAttribute('data-theme'),
      leftover: document.documentElement.style.getPropertyValue('--wipe-r'),
    }));
    after.theme !== themeBefore
      ? ok(`theme actually changed (${themeBefore || 'auto'} to ${after.theme || 'auto'})`)
      : bad('theme did not change');
    after.leftover === ''
      ? ok('wipe geometry cleaned off :root afterwards')
      : bad(`--wipe-r left behind: ${after.leftover}`);
  }

  /* The rows must look the same inside the wipe as outside it. A view
     transition paints the document into a snapshot, and a snapshot is its
     own backdrop root — so any backdrop-filter on a row is skipped for the
     duration and snaps back when the transition ends. That flash is what
     made the glass carry no blur; this is the check that keeps it that way,
     by comparing the same rows mid-wipe and after rather than by reading the
     CSS. Playwright's own screenshot does not see the view-transition layer,
     hence CDP. */
  if (PNG) {
    const cdp = await page.context().newCDPSession(page);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.addStyleTag({ content: '::view-transition-new(root){animation-duration:6s !important}' });
    const crop = await page.evaluate(() => {
      /* Start at the second row. A featured row spins a gradient border
         forever, so it differs between any two captures however the glass is
         behaving — it cost 1.01% of "differing" pixels that had nothing to do
         with the transition. Which row is featured is config-driven and there
         may be none, so this skips the first either way rather than looking
         for one. */
      const a = document.querySelectorAll('.link')[1].getBoundingClientRect();
      const z = document.querySelectorAll('.link')[3].getBoundingClientRect();
      return { x: Math.round(a.x), y: Math.round(a.y),
               width: Math.round(a.width), height: Math.round(z.bottom - a.top) };
    });
    const shot = async () => PNG.sync.read(Buffer.from(
      (await cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...crop, scale: 1 } })).data, 'base64'));

    /* Hold the wallpaper still, so the only thing that can differ between
       the two captures is the glass. The page pauses the pan for the length
       of a real wipe anyway; this check stretches the wipe to 6s, which
       outlasts that pause, so without this the captures straddle the moment
       the pan resumes and read 3.54% with nothing wrong.

       This pause used to be load-bearing in a bad way — it was the only
       reason the check passed, and it hid a real jump: the snapshot freezes
       while the live DOM pans on, so the two ended 6.9px apart. That now has
       a check of its own, above, which is why pausing here is honest. */
    const freeze = () => page.evaluate(() => {
      const pan = document.getAnimations().filter((a) => /^wall-pan-/.test(a.animationName));
      pan.forEach((a) => a.pause());
      return pan.map((a) => a.currentTime);
    });
    const rewind = (at) => page.evaluate((at) => {
      document.getAnimations().filter((a) => /^wall-pan-/.test(a.animationName))
        .forEach((a, i) => { a.pause(); a.currentTime = at[i]; });
    }, at);
    const frozenAt = await freeze();

    await page.click('#theme');
    await page.waitForTimeout(4800);          // circle has long since passed the rows
    const inside = await shot();
    /* Wait for the thing itself, not for a length of time. The page clears
       --wipe-r and resumes the pan in the same vt.finished handler, so that
       property going away is the exact moment the wipe is over.

       A fixed 2000ms wait was a race, and it lost about one run in three
       under the load of a full suite: when the transition ran long the
       rewind below landed BEFORE vt.finished, which then resumed the pan,
       and the wallpaper drifted through the final wait. That read 1.47%
       and blamed the glass for it -- while the same build measured 0.00%
       on an idle machine, which is how a timing race looks when you only
       ever see the number. */
    await page.waitForFunction(
      () => !document.documentElement.style.getPropertyValue('--wipe-r'), null,
      { timeout: 15000 });
    /* Resuming the pan undoes the freeze above, so put the wallpaper back
       where it was for the second capture. Not doing this reads 2.78%, all
       of it wallpaper that has moved on. */
    await rewind(frozenAt);
    await page.waitForTimeout(200);
    const outside = await shot();

    let differ = 0;
    for (let i = 0; i < inside.data.length; i += 4) {
      if (Math.abs(inside.data[i]     - outside.data[i])     > 4 ||
          Math.abs(inside.data[i + 1] - outside.data[i + 1]) > 4 ||
          Math.abs(inside.data[i + 2] - outside.data[i + 2]) > 4) differ++;
    }
    const pct = (100 * differ / (inside.data.length / 4)).toFixed(2);
    differ < inside.data.length / 4 * 0.01
      ? ok(`rows render the same inside the wipe and after (${pct}% differ)`)
      : bad(`rows change when the wipe ends (${pct}% of pixels) — a backdrop-filter is being dropped mid-transition`);
  }

  /* Reduced motion must skip the transition, not run a faster one. */
  {
    const rm = await browser.newPage({ viewport: { width: 900, height: 1400 }, reducedMotion: 'reduce' });
    await rm.goto(PAGE);
    await rm.waitForSelector('#theme');
    await rm.waitForTimeout(600);
    const was = await rm.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await rm.click('#theme');
    await rm.waitForTimeout(150);
    const vt = await rm.evaluate(() => document.getAnimations()
      .filter((a) => String(a.effect && a.effect.pseudoElement).indexOf('view-transition') >= 0).length);
    const now = await rm.evaluate(() => document.documentElement.getAttribute('data-theme'));
    vt === 0 && now !== was
      ? ok('reduced motion: theme changes with no transition')
      : bad(`reduced motion: ${vt} transition animation(s), theme ${was} to ${now}`);
    await rm.close();
  }

  /* The source line is a claim about the page, so the link behind it has to
     actually go somewhere. */
  {
    const src = await page.evaluate(() => {
      const a = document.querySelector('.source a');
      return a ? { href: a.href, text: a.textContent.trim() } : null;
    });
    if (!src) {
      ok('no source line configured');
    } else {
      /^https:\/\/[^/]+\.[^/]+/.test(src.href) && !PLACEHOLDERS.some((re) => re.test(src.href))
        ? ok(`source link points at ${src.href}`)
        : bad(`source link is not a real destination: ${src.href}`);
    }
  }

  /* The vCard may only carry destinations the page is actually offering.
     It used to be built from seo.sameAs, which lists canonical profiles
     whether or not they are linked — so commenting a row out of config.js
     left it in people's address books. */
  if (await page.locator('[data-vcard]').count()) {
    const vctx = await browser.newContext({ acceptDownloads: true, viewport: { width: 900, height: 1400 } });
    const vp = await vctx.newPage();
    await vp.goto(PAGE);
    await vp.waitForTimeout(2200);
    const [dl] = await Promise.all([
      vp.waitForEvent('download'),
      vp.click('[data-vcard]'),
    ]);
    const file = path.join(os.tmpdir(), 'checks-contact.vcf');
    await dl.saveAs(file);
    const card = fs.readFileSync(file, 'utf8');
    fs.unlinkSync(file);

    /* Everything the page links to, plus its own canonical URL. */
    const offered = new Set(await vp.evaluate(() => {
      const u = [...document.querySelectorAll('.link__body[href], .social[href]')]
        .map((a) => a.getAttribute('href'));
      const seo = (window.LINKTREE_CONFIG || {}).seo || {};
      if (seo.url) u.push(seo.url);
      return u;
    }));
    const carried = (card.match(/^URL:(.*)$/gm) || []).map((l) => l.slice(4).trim());
    const stray = carried.filter((u) => !offered.has(u));

    carried.length ? ok(`vCard carries ${carried.length} URLs`) : bad('vCard carries no URLs');
    stray.length
      ? bad(`vCard offers links the page does not: ${stray.join(', ')}`)
      : ok('every vCard URL is a link the page actually offers');

    /* Same rule for the inboxes, and in both directions: the chooser is the
       list of addresses on offer, so the card must carry all of them and
       nothing else. Read from the opened popup rather than from config, so
       this measures what a visitor is actually given. */
    const chooser = await vp.evaluate(async () => {
      const btn = document.querySelector('[data-open-emails]');
      if (!btn) return [];
      btn.click();
      await new Promise((r) => setTimeout(r, 700));
      return [...document.querySelectorAll('.mail__addr')].map((e) => e.textContent.trim());
    });
    const inCard = (card.match(/^EMAIL[^:]*:(.*)$/gm) || []).map((l) => l.replace(/^[^:]*:/, '').trim());
    const missing = chooser.filter((a) => !inCard.includes(a));
    const extra = inCard.filter((a) => !chooser.includes(a));

    !chooser.length || (!missing.length && !extra.length)
      ? ok(`vCard carries all ${inCard.length} addresses the chooser offers`)
      : bad(`vCard emails out of step with the chooser —${
          missing.length ? ' missing: ' + missing.join(', ') : ''}${
          extra.length ? ' not on the page: ' + extra.join(', ') : ''}`);
    /* PREF is the inbox a contact app replies to, so exactly one carries it. */
    const prefs = (card.match(/^EMAIL[^:]*TYPE=PREF[^:]*:/gm) || []).length;
    prefs === 1 ? ok('exactly one address marked PREF')
                : bad(`${prefs} addresses marked PREF, expected 1`);
    /* CRLF is not cosmetic — some address books reject LF-only cards. */
    /\r\n/.test(card) && !/[^\r]\n/.test(card)
      ? ok('vCard uses CRLF line endings')
      : bad('vCard has bare LF line endings');
    await vctx.close();
  }

  /* The page renders from JS, so the no-JS path must still reach a link. */
  const fb = await browser.newContext({ javaScriptEnabled: false });
  const fbPage = await fb.newPage();
  await fbPage.goto(PAGE);
  await fbPage.waitForTimeout(500);
  const fbLinks = await fbPage.locator('noscript a[href]').count()
                || await fbPage.locator('a[href]').count();
  fbLinks > 0 ? ok(`no-JS fallback offers ${fbLinks} link${fbLinks === 1 ? '' : 's'}`)
              : bad('no-JS fallback has no links — the page is blank without JavaScript');
  await fb.close();

  /* Feed parsing, against a stub: newest-by-published first, count respected.
     The live feed is not used here — this must pass offline. Skipped when the
     blog block is absent or commented out, which is how you turn it off. */
  if (feed) {
    const stub = `<?xml version="1.0" encoding="utf-8"?>
      <feed xmlns="http://www.w3.org/2005/Atom">
        <entry><title>Older but edited yesterday</title>
          <link href="https://example.com/a"/>
          <published>2020-01-01T00:00:00Z</published><updated>2030-01-01T00:00:00Z</updated></entry>
        <entry><title>Newest post</title>
          <link href="https://example.com/b"/>
          <published>2026-05-05T00:00:00Z</published><updated>2026-05-05T00:00:00Z</updated></entry>
        <entry><title>Middle post</title>
          <link href="https://example.com/c"/>
          <published>2023-03-03T00:00:00Z</published><updated>2023-03-03T00:00:00Z</updated></entry>
      </feed>`;
    const fp = await browser.newPage({ viewport: { width: 900, height: 1700 } });
    await fp.route('**/feed*', (r) => r.fulfill({
      body: stub, contentType: 'application/xml',
      headers: { 'access-control-allow-origin': '*' } }));
    await fp.goto(PAGE);
    await fp.waitForTimeout(3000);
    const titles = await fp.evaluate(() =>
      [...document.querySelectorAll('.post__title')].map((e) => e.textContent));
    titles.length
      ? ok(`feed renders ${titles.length} posts`)
      : bad('feed parsed to nothing');
    titles[0] === 'Newest post'
      ? ok('posts ordered by published date, not last edit')
      : bad(`newest post should lead, got "${titles[0]}"`);
    await fp.close();
  }

  /* Structured data is present and parses. */
  const ld = await page.evaluate(() => {
    const el = document.querySelector('script[type="application/ld+json"]');
    return el ? el.textContent : null;
  });
  try {
    const parsed = JSON.parse(ld);
    parsed && parsed.name ? ok(`JSON-LD Person: ${parsed.name}, ${(parsed.sameAs || []).length} profiles`)
                          : bad('JSON-LD present but has no name');
  } catch (e) { bad('JSON-LD missing or not valid JSON'); }

  const ours = noise.filter((n) => !fromFeed(n));
  ours.length ? bad('console/page errors: ' + ours.map((n) => n.text).join(' | '))
              : ok('no console or page errors');
  await page.close();

  /* ------------------------------------------------------------------ *
   * The availability pill's end date                                    *
   *                                                                     *
   * Four cases, because the interesting ones are the two that must NOT  *
   * hide the pill: no end date at all (it stays until `status` is        *
   * cleared by hand -- the default), and a date in a shape the page does *
   * not understand (ignored, because a pill that vanishes over a typo is *
   * far harder to diagnose than one that lingers a day).                 *
   * ------------------------------------------------------------------ */
  {
    const d = (offsetDays) => {
      const t = new Date(Date.now() + offsetDays * 864e5);
      return t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) +
             '-' + ('0' + t.getDate()).slice(-2);
    };
    const pillWith = async (statusUntil) => {
      const pg = await browser.newPage({ viewport: { width: 900, height: 1400 }, colorScheme: 'dark' });
      await pg.addInitScript(`(function () {
        var held;
        Object.defineProperty(window, 'LINKTREE_CONFIG', {
          configurable: true,
          get: function () { return held; },
          set: function (v) {
            v.profile.status = 'Available for interesting work';
            v.profile.statusUntil = ${JSON.stringify(statusUntil)};
            held = v;
          }
        });
      })();`);
      await pg.goto(PAGE);
      await pg.waitForTimeout(2500);
      const shown = await pg.evaluate(() =>
        [].slice.call(document.querySelectorAll('.badge'))
          .some((b) => /Available for interesting work/.test(b.textContent)));
      await pg.close();
      return shown;
    };

    const cases = [
      ['',               true,  'no end date: the pill stays until `status` is cleared'],
      [d(+30),           true,  'an end date 30 days off: the pill is shown'],
      [d(0),             true,  'the last day itself: the pill is still shown'],
      [d(-1),            false, 'the day after it expired: the pill is gone'],
      /* Today's own year-and-month, which is a PREFIX of today's date and
         therefore sorts strictly below it as a string. That matters: the
         obvious malformed value, "31/03/2027", sorts above today's date and
         so leaves the pill up whether the shape is checked or not -- the
         first version of this case passed with the guard deleted. A
         year-month typo fails closed without the guard, so it tests it. */
      [d(0).slice(0, 7), true,  'a date in the wrong shape is ignored, pill stays'],
    ];
    for (const [until, want, what] of cases) {
      const got = await pillWith(until);
      got === want
        ? ok(`status pill — ${what}`)
        : bad(`status pill — ${what}: statusUntil ${JSON.stringify(until)} ` +
              `${got ? 'showed' : 'hid'} the pill, wanted it ${want ? 'shown' : 'hidden'}`);
    }
  }

  /* ------------------------------------------------------------------ *
   * The social preview card                                             *
   *                                                                     *
   * og.jpg is what Slack, WhatsApp, LinkedIn and X render when the link  *
   * is shared, and it is the one part of this page nobody ever looks at. *
   * The card this replaced had drifted two redesigns behind: a circular  *
   * avatar, the photo with its black letterbox bars still in it, and the *
   * old purple-and-grid wallpaper -- none of which broke a check,        *
   * because nothing checked it. So: render the card again through the    *
   * generator's own code and compare it with the committed file.         *
   * ------------------------------------------------------------------ */
  {
    const cp = require('child_process');
    const os = require('os');
    const fsx = require('fs');
    const og = require('./og.js');
    const tmpPng = path.join(os.tmpdir(), 'og-committed-' + process.pid + '.png');
    const haveMagick = cp.spawnSync('convert', [OG_FILE, tmpPng]).status === 0;

    if (!PNG || !haveMagick) {
      console.log('  ! ' + (!PNG ? 'pngjs' : 'ImageMagick') + ' not available, skipping the preview card');
    } else {
      const pg = await browser.newPage({
        viewport: { width: og.W, height: og.H },
        colorScheme: 'dark',
        reducedMotion: 'reduce',
      });
      await pg.goto(PAGE);
      await pg.waitForSelector('.avatar', { state: 'attached' });
      await pg.waitForTimeout(1200);
      const meta = await pg.evaluate(og.compose);
      await pg.waitForTimeout(600);
      const fresh = PNG.sync.read(await pg.screenshot({ type: 'png' }));
      await pg.close();

      const shipped = PNG.sync.read(fsx.readFileSync(tmpPng));
      fsx.unlinkSync(tmpPng);

      if (shipped.width !== og.W || shipped.height !== og.H) {
        bad(`og.jpg is ${shipped.width}x${shipped.height}, but the page's og:image:width ` +
            `and :height promise ${og.W}x${og.H}`);
      } else {
        /* Mean absolute difference per channel, not an exact match: og.jpg is
           a JPEG and this is a PNG of the same scene, so a few levels of
           codec noise are expected. A card that has fallen behind the page
           is not a few levels out -- the stale one measured 44.4. */
        let sum = 0;
        for (let i = 0; i < fresh.data.length; i += 4)
          sum += Math.abs(fresh.data[i] - shipped.data[i]) +
                 Math.abs(fresh.data[i + 1] - shipped.data[i + 1]) +
                 Math.abs(fresh.data[i + 2] - shipped.data[i + 2]);
        const mad = sum / (fresh.width * fresh.height * 3);
        mad <= 6
          ? ok(`the preview card matches the page (mean difference ${mad.toFixed(1)}/255)`)
          : bad(`og.jpg no longer looks like the page (mean difference ${mad.toFixed(1)}/255) — ` +
                'it is what everyone sees when the link is shared; run `node scripts/og.js`');
      }

      /* The alt text is read aloud in place of the card, and it had fallen
         behind too: it named three roles when config.js listed four. */
      /* From the file, not from `page`: that page is closed by this point,
         and og:image:alt is a static meta tag, so the file is the source. */
      const head = fsx.readFileSync(path.resolve(__dirname, '..', 'index.html'), 'utf8');
      const m = head.match(/<meta property="og:image:alt" content="([^"]*)"/);
      const alt = m ? m[1] : '';
      const missing = meta.roles.filter((r) => !alt.includes(r));
      missing.length === 0
        ? ok(`og:image:alt names all ${meta.roles.length} roles on the card`)
        : bad(`og:image:alt does not mention ${missing.join(', ')} — it describes the card ` +
              'for anyone who cannot see it, so it has to list what the card shows');
    }
  }

  /* ------------------------------------------------------------------ *
   * Snow (config.seasonal)                                              *
   *                                                                     *
   * Every one of these forces the window open or shut rather than       *
   * trusting the calendar: run on 20 December and the page really is    *
   * snowing, run on 20 March and it is not, so a suite that took the    *
   * date as it found it would quietly stop exercising the feature for   *
   * eleven months of the year. The override goes in through the config  *
   * object -- data the page already reads -- so index.html carries no   *
   * hook that exists only for the tests.                                *
   * ------------------------------------------------------------------ */
  const seasonInit = (seasonal) => `
    (function () {
      var held;
      Object.defineProperty(window, 'LINKTREE_CONFIG', {
        configurable: true,
        get: function () { return held; },
        set: function (v) { v.seasonal = ${JSON.stringify(seasonal)}; held = v; }
      });
    })();`;
  const ALWAYS = { enabled: true, from: '01-01', to: '12-31' };

  const snowPage = async (seasonal, opts = {}) => {
    const pg = await browser.newPage({
      viewport: { width: opts.width || 900, height: opts.height || 1400 },
      colorScheme: opts.scheme || 'dark',
      reducedMotion: opts.reducedMotion || 'no-preference',
    });
    await pg.addInitScript(seasonInit(seasonal));
    await pg.goto(PAGE);
    await pg.waitForTimeout(opts.settle == null ? 7000 : opts.settle);
    return pg;
  };
  const snowCounts = (pg) => pg.evaluate(() => ({
    fall: document.querySelectorAll('.snowfall i').length,
    strips: document.querySelectorAll('.frost').length,
    mounds: document.querySelectorAll('.frost i').length,
    rows: document.querySelectorAll('.links > li').length,
  }));

  /* The master switch. */
  {
    const pg = await snowPage({ enabled: false, from: '01-01', to: '12-31' }, { settle: 4000 });
    const c = await snowCounts(pg);
    c.fall === 0 && c.strips === 0
      ? ok('seasonal.enabled false: no snow, even inside the window')
      : bad(`seasonal.enabled false still produced ${c.fall} flakes and ${c.strips} crust strips`);
    await pg.close();
  }

  /* The date gate. A window that excludes today, written so it excludes it
     whatever today is: yesterday to yesterday is a single day in the past. */
  {
    const y = new Date(Date.now() - 864e5);
    const mmdd = ('0' + (y.getMonth() + 1)).slice(-2) + '-' + ('0' + y.getDate()).slice(-2);
    const pg = await snowPage({ enabled: true, from: mmdd, to: mmdd }, { settle: 4000 });
    const c = await snowCounts(pg);
    c.fall === 0 && c.strips === 0
      ? ok(`outside the window (${mmdd} only): no snow`)
      : bad(`a window of ${mmdd} alone still produced ${c.fall} flakes and ${c.strips} crust strips`);
    await pg.close();
  }

  /* Inside the window, both halves are there. */
  {
    const pg = await snowPage(ALWAYS);
    const c = await snowCounts(pg);
    c.fall > 0 && c.strips === c.rows && c.mounds >= c.rows * 4
      ? ok(`snowing: ${c.fall} flakes, and a crust on all ${c.strips} link rows (${c.mounds} mounds)`)
      : bad(`inside the window the snow is incomplete: ${c.fall} flakes, ` +
            `${c.strips} crust strips for ${c.rows} rows, ${c.mounds} mounds`);
    await pg.close();
  }

  /* The one that the whole design rests on: a white flake behind pale body
     text takes dark mode to 1.0:1, so the falling layer is masked out of the
     card and NOTHING of it may paint inside. Compare the card with the layer
     shown and hidden -- but hide the typed tagline first, because it retypes
     itself on a setTimeout that pausing CSS animations does not stop, and it
     alone accounted for every "leaking" pixel the first version of this
     test reported. */
  for (const scheme of ['dark', 'light'])
    for (const width of [390, 900]) {
      if (!PNG) { console.log('  ! pngjs not installed, skipping the mask check'); continue; }
      const pg = await snowPage(ALWAYS, { scheme, width, height: width === 390 ? 844 : 1400 });
      await pg.evaluate(() => {
        document.getAnimations().forEach((a) => a.pause());
        const t = document.querySelector('.tagline--typed');
        if (t) t.style.visibility = 'hidden';
      });
      await pg.waitForTimeout(250);
      const card = await pg.evaluate(() => {
        const q = document.querySelector('.card').getBoundingClientRect();
        return [q.left, q.top, q.width, q.height].map(Math.round);
      });
      const on = PNG.sync.read(await pg.screenshot());
      await pg.evaluate(() => {
        const l = document.querySelector('.snowfall');
        if (l) l.style.visibility = 'hidden';
      });
      await pg.waitForTimeout(250);
      const off = PNG.sync.read(await pg.screenshot());
      const [cx, cy, cw, ch] = card;
      let inside = 0, outside = 0;
      for (let y = 0; y < on.height; y++)
        for (let x = 0; x < on.width; x++) {
          const i = (on.width * y + x) * 4;
          const d = Math.max(Math.abs(on.data[i] - off.data[i]),
                             Math.abs(on.data[i + 1] - off.data[i + 1]),
                             Math.abs(on.data[i + 2] - off.data[i + 2]));
          if (d <= 6) continue;
          if (x >= cx && x < cx + cw && y >= cy && y < cy + ch) inside++; else outside++;
        }
      inside <= 40
        ? ok(`${scheme} ${width}px — no flake paints inside the card (${inside} px; ${outside} outside it)`)
        : bad(`${scheme} ${width}px — ${inside} px of flake paint INSIDE the card: the mask that ` +
              'keeps white snow off pale body text is not cutting the card out of the falling layer');
      await pg.close();
    }

  /* The crust settles on the rim ABOVE the first glyph, so it cannot touch
     text in any theme -- but check the gap rather than assert it. */
  for (const scheme of ['dark', 'light']) {
    const pg = await snowPage(ALWAYS, { scheme });
    const gap = await pg.evaluate(() => {
      let worst = Infinity;
      document.querySelectorAll('.links > li').forEach((li) => {
        const strip = li.querySelector('.frost');
        const text = li.querySelector('.link__label') || li.querySelector('.link__desc');
        if (!strip || !text) return;
        worst = Math.min(worst, text.getBoundingClientRect().top -
                                strip.getBoundingClientRect().bottom);
      });
      return Math.round(worst);
    });
    gap >= 6
      ? ok(`${scheme} — the crust clears the first line of a row by ${gap}px`)
      : bad(`${scheme} — the crust comes within ${gap}px of a row's first line, and white ` +
            'snow over body text is what the whole mask exists to prevent');
    await pg.close();
  }

  /* Reduced motion keeps the crust -- it is the legible, resting state --
     and never starts the fall. */
  {
    const pg = await snowPage(ALWAYS, { reducedMotion: 'reduce', settle: 4000 });
    const c = await snowCounts(pg);
    c.fall === 0 && c.strips === c.rows
      ? ok(`reduced motion: the crust settles on all ${c.strips} rows, nothing falls`)
      : bad(`reduced motion produced ${c.fall} falling flakes (want 0) and ` +
            `${c.strips} crust strips (want ${c.rows})`);
    await pg.close();
  }

  /* It must finish. The page's grammar everywhere else is play once, then
     rest; a flurry that never stops would be the one thing on it that does
     not, and it would keep compositing for as long as the tab is open. */
  {
    const pg = await snowPage(ALWAYS, { settle: 16000 });
    const left = await pg.evaluate(() => document.querySelectorAll('.snowfall').length);
    left === 0
      ? ok('the fall ends and takes its layer out of the document')
      : bad('the falling layer is still in the document 16s in — it never stops');
    await pg.close();
  }

  /* ---- An edited config.js reaches the reader ----
     Everything else in this file runs over file://, where there is no
     cache and no edge in front of it, so none of it can see this. The live
     site is served through Cloudflare, which caches the page for 10 minutes
     and config.js for FOUR HOURS -- twenty-four times longer than the page
     that loads it. Edit the config, reload, and the browser reuses what it
     has without asking the server.

     So this check stands up a server that sends exactly those two headers,
     keeps ONE browser context across the edit so its HTTP cache survives
     the way a reader's does, and asks the only question that matters: after
     an edit, does the next visit show it?

     The served config is held in a variable rather than written to disk, so
     the repository's own config.js is never touched by the test. */
  {
    const http = require('http');
    const real = fs.readFileSync(path.resolve(__dirname, '..', 'config.js'), 'utf8');
    let served = real;
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml',
                    '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
                    '.ico': 'image/x-icon', '.json': 'application/json' };
    const root = path.resolve(__dirname, '..');
    const server = http.createServer((req, res) => {
      const name = decodeURIComponent(req.url.split('?')[0]);
      const rel = name === '/' ? 'index.html' : name.replace(/^\//, '');
      const ext = path.extname(rel);
      const head = (type, age) => ({ 'content-type': type, 'cache-control': 'max-age=' + age });
      if (rel === 'config.js') { res.writeHead(200, head('text/javascript', 14400)); res.end(served); return; }
      const file = path.resolve(root, rel);
      if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404); res.end(); return;
      }
      res.writeHead(200, head(types[ext] || 'application/octet-stream', ext === '.html' ? 600 : 14400));
      res.end(fs.readFileSync(file));
    });
    await new Promise((r) => server.listen(0, r));
    const url = 'http://localhost:' + server.address().port + '/index.html';

    /* One context for both visits: a fresh one each time would start with
       an empty cache and the check would pass without proving anything. */
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const pg = await ctx.newPage();
    const nameOnPage = () => pg.evaluate(() => {
      const h = document.querySelector('.name');
      if (!h) return '';
      const walk = (el) => el.nodeType === 3 ? el.textContent
        : (el.getAttribute && el.getAttribute('aria-hidden') === 'true') ? ''
        : [...el.childNodes].map(walk).join('');
      return walk(h).trim();
    });

    await pg.goto(url);
    await pg.waitForTimeout(2500);
    const before = await nameOnPage();

    /* The edit, as the owner would make it. */
    const marker = 'Edited ' + Date.now().toString(36);
    served = real.replace(/name: "[^"]*"/, 'name: "' + marker + '"');
    const changed = served !== real;

    let navigations = 0;
    pg.on('framenavigated', (f) => { if (f === pg.mainFrame()) navigations++; });
    await pg.goto(url);
    await pg.waitForTimeout(4500);
    const after = await nameOnPage();

    /* And it must settle rather than reload for ever. */
    const settled = navigations;
    await pg.waitForTimeout(3000);
    const looped = navigations - settled;

    changed && after === marker && looped === 0
      ? ok(`an edited config.js reaches the reader past a 4-hour cache (was "${before}", now "${after}")`)
      : bad(!changed ? 'could not edit the served config for the test'
          : looped !== 0 ? `the page reloaded ${looped} more time(s) after catching up — that is a loop`
          : `an edited config.js never reached the reader: still "${after}" (wanted "${marker}")`);

    await ctx.close();
    await new Promise((r) => server.close(r));
  }

  await browser.close();
  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
})();
