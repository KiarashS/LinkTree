#!/usr/bin/env node
/*
 * Regenerates og.jpg — the 1200x630 card Slack, WhatsApp, LinkedIn, Telegram
 * and X render whenever anyone shares the link.
 *
 *   node scripts/og.js
 *
 * It is the one part of the page nobody ever looks at, so it is the part that
 * goes stale. The card this replaced still showed a circular avatar, the
 * photo with its black letterbox bars, and the purple-and-grid wallpaper from
 * two redesigns earlier; its alt text named three roles when config.js had
 * four. None of that broke a check, because nothing checked it.
 *
 * So the card is not drawn from a template of its own. It is built INSIDE
 * index.html, out of the page's own elements and classes, with the page's
 * stylesheet still attached: the wallpaper, the accent gradient, the avatar's
 * frame and radius, the glass pill and every colour come from the live page
 * rather than from a copy of it. Change the palette or the photo and the card
 * follows. Only the landscape arrangement and the type sizes are the
 * generator's own, because a 1200x630 card cannot borrow those from a column
 * 512px wide.
 *
 * Determinism matters as much as fidelity: scripts/checks.js regenerates the
 * card and compares it with the committed file, so the two must agree
 * pixel-for-pixel on an unchanged page. Everything that moves is stopped --
 * the wallpaper's pan, the avatar's ring, the butterfly, the typed tagline --
 * and the wallpaper is parked at the start of its path rather than wherever
 * it had drifted to when the screenshot was taken.
 */
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const PAGE = 'file://' + path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, 'og.jpg');

const W = 1200, H = 630;

/* Built in the page. Keep it in step with the comment above: anything that
   names a colour here rather than a var() is a thing that can go stale. */
function compose() {
  const cfg = window.LINKTREE_CONFIG || {};
  const profile = cfg.profile || {};
  const name = profile.name || '';
  const highlight = profile.nameHighlight === undefined
    ? name.split(' ')[0] : profile.nameHighlight;
  const roles = (Array.isArray(profile.tagline) ? profile.tagline : [profile.tagline || ''])
    .map((r) => String(r).replace(/^(an?|the)\s+/i, ''))
    .filter(Boolean);
  /* The host that is actually being shared, read from og:url rather than
     from footer.linkLabel -- the footer points at the main site, and a card
     for links.kiarashs.ir that reads kiarashs.ir sends people elsewhere. */
  const canonical = document.querySelector('meta[property="og:url"]');
  let site = '';
  try { site = new URL(canonical ? canonical.content : location.href).host; } catch (e) { site = ''; }

  const at = highlight ? name.indexOf(highlight) : -1;
  const nameHtml = at < 0 ? name
    : name.slice(0, at) + '<span class="name__accent">' + highlight + '</span>' +
      name.slice(at + highlight.length);

  const avatar = document.querySelector('.avatar');
  const src = avatar ? avatar.getAttribute('src') : '';

  /* Everything but the wallpaper goes. */
  [].slice.call(document.body.children).forEach((el) => {
    if (!el.classList.contains('backdrop')) el.remove();
  });

  const style = document.createElement('style');
  style.textContent = `
    body { display: block; margin: 0; }
    .og {
      position: fixed; inset: 0; display: flex; align-items: center;
      gap: 56px; padding: 0 72px; box-sizing: border-box;
    }
    .og .avatar-ring { width: 268px; flex: none; }
    .og__text { min-width: 0; }
    /* The page sizes its name off the viewport, for a 512px column. A
       landscape card is more than twice that wide, so the scale is set
       here -- the gradient, weight and tracking still come from .name.
       The full name does not fit one line beside the photo at this size,
       and breaking it after the accented half reads as deliberate. */
    .og .name { font-size: 76px; line-height: 1.06; margin: 0; }
    .og__roles {
      margin: 24px 0 0; font-size: 26px; line-height: 1.34;
      color: var(--text-soft); font-weight: 500;
      /* Four roles wrapped 3 + 1 and left "Blogger" alone on a line.
         Balanced wrapping splits them evenly whatever the count, which an
         arithmetic break at the midpoint would not survive a fifth role. */
      text-wrap: balance;
    }
    .og__roles b { color: var(--text); font-weight: 500; }
    /* The page's pill carries a green "available" dot. On a card that
       cannot expire, that dot would still be claiming availability long
       after the page had stopped -- so the URL pill goes without it. */
    .og .badge { margin-top: 32px; font-size: 24px; padding: 14px 26px; }
  `;
  document.head.appendChild(style);

  const og = document.createElement('div');
  og.className = 'og';
  og.innerHTML =
    '<div class="avatar-ring"><img class="avatar" src="' + src + '" alt=""></div>' +
    '<div class="og__text">' +
      '<h1 class="name">' + nameHtml + '</h1>' +
      '<p class="og__roles">' + roles.map((r) => '<b>' + r + '</b>').join(' &middot; ') + '</p>' +
      (site ? '<span class="badge">' + site + '</span>' : '') +
    '</div>';
  document.body.appendChild(og);

  /* Stop everything, and put the wallpaper back to the start of its path so
     two runs of this script produce the same pixels. */
  document.getAnimations().forEach((a) => {
    try { a.currentTime = 0; a.pause(); } catch (e) { /* finished already */ }
  });

  return { roles, name };
}

/* scripts/checks.js renders the card through these, so that what it compares
   against og.jpg is this generator's output and not a second description of
   it that could drift from it. */
module.exports = { compose, W, H, PAGE, OUT };

if (require.main !== module) return;

(async () => {
  const browser = await chromium.launch(
    process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await browser.newPage({
    viewport: { width: W, height: H },
    colorScheme: 'dark',
    /* Not for the look -- for the stillness. It settles the typed tagline on
       its first phrase and holds the wallpaper, so nothing is caught
       mid-flight. */
    reducedMotion: 'reduce',
    deviceScaleFactor: 2,
  });
  await page.goto(PAGE);
  await page.waitForSelector('.avatar', { state: 'attached' });
  await page.waitForTimeout(1200);

  const meta = await page.evaluate(compose);
  await page.waitForTimeout(600);          /* the avatar re-decodes */

  const buf = await page.screenshot({ type: 'jpeg', quality: 86 });
  await browser.close();

  /* Shot at 2x for crisp type, saved at the size the scrapers want. */
  const sharpOrMagick = require('child_process');
  const tmp = path.join(require('os').tmpdir(), 'og-2x.jpg');
  require('fs').writeFileSync(tmp, buf);
  const r = sharpOrMagick.spawnSync('convert',
    [tmp, '-resize', `${W}x${H}`, '-strip', '-quality', '86', OUT]);
  if (r.status !== 0) {
    require('fs').copyFileSync(tmp, OUT);
    console.log('note: ImageMagick not available, saved at 2x instead');
  }
  require('fs').unlinkSync(tmp);

  const size = require('fs').statSync(OUT).size;
  console.log(`og.jpg  ${W}x${H}  ${(size / 1024).toFixed(0)} KB`);
  console.log(`roles on the card: ${meta.roles.join(', ')}`);
  console.log('If the roles or the name changed, update og:image:alt in index.html.');
})();
