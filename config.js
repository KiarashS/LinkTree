/* ------------------------------------------------------------------
 * config.js — this is the ONLY file you need to edit.
 *
 * Change your name, tagline, avatar and links below, then reload the
 * page. Everything else (layout, animation, theming) takes care of
 * itself.
 *
 * Available `icon` values:
 *   github, gitlab, linkedin, x, facebook, instagram, youtube, telegram,
 *   whatsapp, medium, devto, dribbble, mastodon, scholar, academic,
 *   donate, coffee, arxiv, researchgate, mail, globe, blog, rss, docs,
 *   resume, calendar, music, store, chat, star, home, link
 * Anything unrecognised falls back to a generic link icon.
 * ------------------------------------------------------------------ */

window.LINKTREE_CONFIG = {
  /* ---------------------------------------------------------------- */
  profile: {
    name: "Kiarash Soleimanzadeh",
    // The part of your name that gets the animated gradient treatment.
    // Must appear in `name` above. Omit it and the first word is used;
    // set it to "" to render the whole name plain.
    nameHighlight: "Kiarash",
    handle: "@KiarashS",

    // A butterfly flies in and settles on the last letter of `nameHighlight`
    // above — the "h" that ends "Kiarash" — then basks there. With no
    // highlight it goes to the end of the whole name. Set to false for none.
    // The note is what it says when a visitor taps or focuses it; drop
    // `butterflyNote` and the butterfly is decoration, hidden from screen
    // readers rather than offered as a button that does nothing.
    butterfly: true,
    butterflyNote: {
      title: "Why a butterfly?",
      text:
        "My mother's name, Parvaneh, means butterfly in Persian. Everything good in me " +
        "began with her, and on my darkest days, she is still the light I look for. " +
        // A non-breaking space, so the closing sentence never starts with
        // "This" stranded at the end of a line.
        "This\u00a0is her, resting on my name.",
    },

    // A single string shows as static text. A LIST types itself out one
    // phrase at a time, holds, backspaces and moves to the next, forever.
    // Each phrase carries its own article, so the vowel-sound cases read
    // correctly ("an ML/AI Enthusiast", not "a").
    tagline: [
      "a Researcher",
      "an ML/AI Enthusiast",
      "a Senior Software Engineer",
      "a Blogger",
    ],
    // Any image URL. This one is pulled straight from your GitHub avatar.
    avatar: "avatar.jpg",
    // "rectangle" (the default) or "circle".
    //
    // A rectangle frame takes its shape from the photo, so all of the photo
    // is on screen whatever shape it is. A circle has a shape of its own and
    // crops the photo to a square to fit it: for the 214x324 portrait that
    // ships here, that is rows 55 to 269 of 324 — the top of the head and
    // the tie both fall outside it. Choose "circle" only with a photo that
    // is already square, or one with room to spare at the top and bottom.
    avatarShape: "rectangle",
    // Shown while the avatar loads, or if it fails to load.
    initials: "K",
    // Small pill under your name. Set to "" to hide.
    status: "Available for interesting work",
    // Optional end date for that pill, "YYYY-MM-DD", the last day included.
    // After it the pill simply is not there — an availability notice is the
    // kind of thing that goes on being shown months after it stopped being
    // true, and you are the last person to notice, because you never read
    // your own page.
    //
    // Leave it "" (or delete the line) and the pill stays until you clear
    // `status` above by hand. That is the default.
    //
    //   statusUntil: "2027-03-31",   // gone from 1 April
    //   statusUntil: "",             // stays until you turn it off
    //
    // A date that is not in that exact shape is ignored and the pill stays,
    // because a pill that vanishes over a typo is very hard to diagnose.
    statusUntil: "",
    location: "",
  },

  /* Pacing for the typed tagline above. All times are milliseconds.
     `smartBackspace` keeps the shared opening of two consecutive phrases
     instead of deleting and retyping it. */
  typing: {
    // Static lead-in shown before the typed phrase, in a muted colour.
    // Set to "" for none. Only applies when `tagline` is a list.
    prefix: "I'm ",
    typeSpeed: 90,
    backSpeed: 45,
    holdDelay: 1800,     // pause once a phrase is fully typed
    startDelay: 500,
    cursor: "|",
    smartBackspace: true,
    loop: true,
  },

  /* Accent colours for the glow, gradients and highlights.
     Try: ["#7c5cff", "#22d3ee"] violet→cyan  ·  ["#f97316", "#ec4899"] orange→pink
          ["#22c55e", "#06b6d4"] green→teal   ·  ["#6366f1", "#a855f7"] indigo→purple */
  theme: {
    accentFrom: "#7c5cff",
    accentTo: "#22d3ee",
    // Starting mode for a first-time visitor: "auto" follows their system
    // setting. The toggle cycles System -> Light -> Dark, and whatever they
    // pick is remembered — including "auto", so they can hand control back.
    default: "auto",

    // Optional photographic wallpaper. Without one, the page draws its own
    // (a Golden Gate palette — see "The wallpaper" in the README).
    //
    // Use an image you have the right to publish. A macOS wallpaper is
    // licensed for use on a Mac, not for redistribution from a web server,
    // so that file should not be committed to this repo.
    //
    // A photo behind 13px body text is where this page's contrast gets
    // spent: `wallpaperScrim` (0-1) is the veil over it. Run
    // `node scripts/checks.js` after changing either.
    wallpaper: "wallpaper.svg",
    wallpaperDark: "wallpaper-night.svg",   // falls back to `wallpaper`
    // wallpaperScrim: 0.56,   // overrides BOTH themes; the built-in
                            // defaults are per-theme (light 0.56, dark 0.34)
                            // because light needs far more veil than dark.
  },

  /* ---------------------------------------------------------------- */
  /* Snow, for the weeks around Christmas. Two separate switches, so    */
  /* the answer to "is it on?" is never buried in a date comparison:    */
  /*                                                                    */
  /*   enabled  the master switch. false turns it off outright, on       */
  /*            every day of the year. Delete the block for the same.    */
  /*   from/to  the window it may run in, "MM-DD". The window may wrap   */
  /*            the new year, as this one does. Both ends included.      */
  /*                                                                    */
  /* Flakes never cross the card: the falling layer is masked out of it  */
  /* exactly, because a white flake behind pale text takes dark mode to  */
  /* 1.0:1 — see "Snow" in the README for the measurement. What you see  */
  /* over the card is the crust settling along each row's top rim, which */
  /* sits above the text and cannot touch it. The fall runs once and     */
  /* then removes itself, like everything else that moves on this page.  */
  seasonal: {
    enabled: false,
    from: "12-18",
    to: "01-06",
  },

  /* ---------------------------------------------------------------- */
  /* The main stack of buttons. Order here is the order on the page.   */
  /* `featured: true` gives a link the animated gradient border.       */
  /* `copy: "..."` adds a small copy-to-clipboard button on the right. */
  links: [
    {
      label: "Website",
      description: "Home base — about me, writing and projects",
      url: "https://kiarashs.ir/",
      // "home" matches the house your own site uses; "globe" is the alternative.
      icon: "home",
      featured: false,
    },
    {
      label: "Profile",
      description: "Research interests, education and publications",
      url: "https://profile.kiarashs.ir/",
      icon: "academic",
    },
    {
      label: "Blog",
      description: "Writing on ML/AI, engineering and ideas",
      url: "https://kiarashs.ir/blog",
      icon: "blog",
    },
    /*{
      label: "Google Scholar",
      description: "Papers, citations and co-authors",
      url: "https://go.kiarashs.ir/scholar",
      icon: "scholar",
    },*/
    {
      label: "GitHub",
      description: "Open-source work and side projects",
      url: "https://go.kiarashs.ir/github",
      icon: "github",
    },
    {
      label: "Directory",
      description: "An index of the sites and resources I maintain",
      url: "https://directory.kiarashs.ir/",
      icon: "docs",
    },
    {
      label: "Save my contact",
      description: "Downloads a vCard with my details",
      // Built from this config at click time — no second copy to maintain.
      action: "vcard",
      icon: "contact",
    },
    {
      label: "Emails",
      description: "Four inboxes — pick whichever fits",
      // `action: "emails"` opens the email chooser below instead of
      // navigating anywhere. No `url` needed.
      action: "emails",
      icon: "mail",
    },
    /*{
      label: "Buy Me a Coffee",
      description: "Support my work if something here helped you",
      url: "https://go.kiarashs.ir/donate",
      // "coffee" is the cup; "donate" is a heart, if you'd rather have that.
      icon: "coffee",
    },*/
  ],

  /* ---------------------------------------------------------------- */
  /* The email chooser. Any link or social with `action: "emails"`      */
  /* opens this list in a popup. Add or remove rows freely — one        */
  /* address works just as well as five.                                */
  /*                                                                    */
  /*   primary: true  → highlighted row, shown with a gradient icon     */
  /*   note           → the small grey line under the address           */
  /*                                                                    */
  /* Addresses are split into `user` + `domain` and joined at render     */
  /* time, so no plain user@domain string sits in the source for a       */
  /* harvester to regex out. `address: "..."` still works if you would   */
  /* rather not bother.                                                  */
  emailer: {
    title: "Say hello",
    subtitle: "Tap an address to copy it, or open it in your mail app.",
    addresses: [
      {
        label: "Work",
        user: "kiarash.smz", domain: "gmail.com",
        note: "The one I read first",
        primary: false,
      },
      {
        label: "Work",
        user: "kiarash.s", domain: "hotmail.com",
        note: "Teams, Outlook and Microsoft services",
      },
      {
        label: "Personal",
        user: "kiarash.sz", domain: "icloud.com",
        note: "For Apple services",
      },
      {
        label: "Personal",
        user: "hello", domain: "kiarashs.ir",
        note: "Anything to do with kiarashs.ir",
      },
    ],
  },

  /* ---------------------------------------------------------------- */
  /* Small round icon buttons under your name. Keep this list short.   */
  socials: [
    { label: "GitHub", url: "https://go.kiarashs.ir/github", icon: "github" },
    // GitLab, ready to switch on: put your profile URL in and delete the
    // slashes. It is off rather than live because there is nothing to point
    // it at yet -- go.kiarashs.ir/gitlab resolves to Rebrandly's broken-link
    // page, not a profile, the same as the facebook and whatsapp ones below.
    /*{ label: "GitLab", url: "https://gitlab.com/YOUR-USERNAME", icon: "gitlab" },*/
    /*{ label: "LinkedIn", url: "https://go.kiarashs.ir/linkedin", icon: "linkedin" },*/
    /*{ label: "X", url: "https://go.kiarashs.ir/twitter", icon: "x" },
    { label: "YouTube", url: "https://go.kiarashs.ir/youtube", icon: "youtube" },*/
    // Facebook and WhatsApp rows removed: the facebook shortlink resolves to
    // facebook.com with no profile path, and no whatsapp shortlink exists.
    // The `facebook` and `whatsapp` icons are still in the set when you have
    // real targets for them.
    { label: "Email", action: "emails", icon: "mail" },
  ],

  /* ---------------------------------------------------------------- */
  /* What you do when you are not working. The chips light up one at a    */
  /* time, in order, so the eye is walked through them instead of being   */
  /* handed a wall of tags. Remove the block to drop the section.         */
  /*                                                                      */
  /* Icons: tennis, walking, cooking, gaming, watch, cycling, book,       */
  /* swimming, music — plus anything else in the list at the top.         */
  interests: {
    heading: "My Free Time:",
    items: [
      { label: "Tennis",   icon: "tennis" },
      { label: "Walking",  icon: "walking" },
      { label: "Cooking",  icon: "cooking" },
      { label: "Gaming",   icon: "gaming" },
      { label: "Swimming", icon: "swimming" },
      { label: "Music",    icon: "music" },
      { label: "Cycling",  icon: "cycling" },
      { label: "Reading",  icon: "book" },
      { label: "Collecting Watches", icon: "watch" },
    ],
  },

  /* ---------------------------------------------------------------- */
  /* The newest posts, read live from the blog's feed. Atom or RSS both   */
  /* work. Remove `feed` to drop the section. Any failure (feed down,     */
  /* CORS, bad XML) leaves it out silently rather than showing an error.  */
  /*blog: {
    feed: "https://blog.kiarashs.ir/feed.xml",
    heading: "Latest writing",
    count: 3,
  },*/

  /* ---------------------------------------------------------------- */
  /* Wi-Fi sharing. A guest points a camera at a code and joins,         */
  /* instead of you reading a password out letter by letter. Both iOS    */
  /* and Android read the format from the camera app, no app needed.     */
  /*                                                                     */
  /* READ THIS BEFORE YOU FILL IN `network`. Everything in this file is  */
  /* published: this page is public, so the password below is readable   */
  /* by anyone who finds the site, and stays readable in this            */
  /* repository's history even after you change it here. Anyone with it  */
  /* who is within radio range can join. That is a reasonable trade for  */
  /* a phone hotspot or a guest network you are happy to hand out; it is */
  /* not one for a home or office network. Change the password here when */
  /* you change it on the router, or the code will quietly stop working. */
  /*                                                                     */
  /* Leave `network` out entirely and the panel asks for the details     */
  /* instead and keeps them in that browser alone, so they are never     */
  /* published -- the right choice for a network you cannot share.       */
  /*                                                                     */
  /* `enabled: false` removes the button, the panel and the ?wifi link   */
  /* completely. Adding `?wifi` to the page's address opens the code     */
  /* straight away, which is what to put on a printed card or a sign.    */
  wifi: {
    enabled: true,
    network: {
      ssid: "Kiarash-WiFi",
      // Published with the page, and still readable in this repository's
      // history after you change it here. Change it whenever you change it
      // on the hotspot, or the code scans and then fails to join.
      password: "dF4YhE3H8t3",
      // "WPA" covers WPA, WPA2 and WPA3. Also "WEP", or "nopass" for an
      // open network, which ignores the password above.
      security: "WPA",
      hidden: false,
    },
    setupTitle: "Share your Wi-Fi",
    setupSub: "Guests scan a code instead of typing a password.",
    // First person, like "My Free Time:" and "Share your Wi-Fi" above it.
    // Every heading on this page speaks as you rather than about you, and
    // the name a guest needs is on the Network row under the code anyway,
    // in the form a device actually matches.
    readyTitle: "My Portable Wi-Fi",
    nameLabel: "Network",
    passLabel: "Password",
    readySub: "Scan to join. No typing.",
    // The Apple configuration profile button. `profile: false` removes it;
    // the code, the name and the password are unaffected.
    profile: true,
    profileLabel: "Install on iPhone, iPad or Mac",
    profileHint: "Adds the network to Settings, so the device rejoins on its own.",
    privacy: "Kept in this browser only. It is never uploaded, and never part of this page.",
    iosHint: "Open Camera and point it at the code.",
    androidHint: "Camera or Google Lens, then tap.",
    codeLabel: "Wi-Fi QR code",
  },

  /* ---------------------------------------------------------------- */
  /* The QR panel behind the toolbar button. `image` is a file in this   */
  /* repo; regenerate it if `url` ever changes.                          */
  qr: {
    title: "Scan to open",
    subtitle: "Point a camera at the code.",
    image: "qr.svg",
    url: "https://links.kiarashs.ir/",
  },

  /* ---------------------------------------------------------------- */
  /* Structured data, so search engines can tie your profiles together.  */
  /* `sameAs` wants canonical destinations, not redirectors — these are  */
  /* where the go.kiarashs.ir shortlinks actually land.                  */
  seo: {
    url: "https://links.kiarashs.ir/",
    jobTitle: "Researcher, Senior Software Engineer",
    sameAs: [
      "https://github.com/KiarashS",
      "https://scholar.google.com/citations?hl=en&user=PlzgVJMAAAAJ",
      "https://linkedin.com/in/thekiarash",
      "https://twitter.com/ItIsKiarash",
      "https://www.youtube.com/c/KiarashS",
      "https://kiarashs.ir/",
    ],
  },

  /* ---------------------------------------------------------------- */
  /* A quiet line under the footer. The page is its own portfolio piece, so
     the claims next to the link are the point — they are checkable in one
     tap, which is the only reason they are worth making. Set `url` to "" to
     drop the whole line. */
  source: {
    label: "View source",
    url: "https://github.com/KiarashS/LinkTree",
    note: "No frameworks · no build step · works without JavaScript",
  },

  footer: {
    text: "Made with Love",
    // Shown next to the year. Set to "" to hide the link.
    linkLabel: "kiarashs.ir",
    linkUrl: "https://www.kiarashs.ir/",
  },
};
