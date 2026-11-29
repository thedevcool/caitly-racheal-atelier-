import type { TourStep } from "./tour";

/**
 * Umi's guidebook: short answers to "how do I…" for the owner, shown in the
 * admin's guide chat (the bulb). Every answer can:
 * - "Take me there": open the right admin screen (`link`), and
 * - "Show me how": Umi walks her through that one task on the real screen
 *   with the spotlight (`how`, the same step format as the main tour).
 * Matching typed questions is simple and local: the question's words are
 * compared with each entry's keywords (a "~" marks a weak, generic keyword
 * that counts less). No AI, nothing leaves the page.
 */
export type GuideEntry = {
  id: string;
  cat: GuideCat;
  q: string;
  keys: string[];
  steps: string[];
  link?: { label: string; href: string };
  how?: TourStep[];
};

export const CATS = [
  { id: "umi", label: "Umi can do it" },
  { id: "work", label: "Your work" },
  { id: "words", label: "Words" },
  { id: "rooms", label: "Rooms" },
  { id: "prices", label: "Prices" },
  { id: "clients", label: "Testimonials" },
  { id: "enquiries", label: "Enquiries" },
  { id: "settings", label: "Settings" },
  { id: "help", label: "Help" },
] as const;
export type GuideCat = (typeof CATS)[number]["id"];

/* Selectors Umi points at (kept here so the walkthroughs read clearly) */
const field = (name: string) => `.a-field:has([name='${name}'])`;
const toggle = (name: string) => `.a-toggle:has([name='${name}'])`;
const set = (name: string) => `.a-fieldset:has([name='${name}'])`;
const media = (name: string) => `.a-media:has([name='${name}Id'])`;
const SAVE = ".a-savebar";
const savedStep = (text = "Tap Save changes and it’s live on your site straight away."): TourStep => ({
  id: "save",
  target: [SAVE],
  title: "Then save",
  text,
});
const openPiece: TourStep = {
  id: "open",
  path: "/admin/work",
  target: [".a-row-link", ".a-main .a-panel"],
  title: "Pick the piece",
  text: "Tap any piece to open it. (I’ll open the first one if you tap Next.)",
};
const inPiece = (step: Omit<TourStep, "via">): TourStep => ({ via: ".a-row-link", ...step });

export const GUIDE: GuideEntry[] = [
  // ---------- Umi can do it ----------
  {
    id: "umi-do",
    cat: "umi",
    q: "Can Umi change things for me?",
    keys: ["for me", "do it", "can you change", "change it for me", "do this", "umi change", "you do"],
    steps: [
      "Yes! Open the bulb and tell me what you’d like, like “Change my headline to Beauty that moves” or “Hide the marbled prints for now”.",
      "I do it straight away, and show you the before and after, with a live snap of that part of your site (tap Open it to see the page).",
      "Check it, then tell me: “perfect”, or what to tweak (“shorter”, “warmer”, “try another”). I’ll change it again.",
      "Changed your mind? Tap Undo on the card, or just say “put it back”.",
      "I never delete anything. When you use ✦ Write with Umi, I give you options and you tap Apply on the one you love.",
    ],
    link: { label: "Your dashboard", href: "/admin" },
    how: [
      {
        id: "bulb",
        path: "/admin",
        target: ["[data-tour-bulb]"],
        tap: "[data-tour-bulb]",
        title: "Just ask me",
        text: "Tap the bulb and tell me what to change, in your own words. I’ll do it and show you a snap to check.",
      },
    ],
  },
  {
    id: "umi-write",
    cat: "umi",
    q: "Can Umi write for me?",
    keys: [
      "write for me",
      "rewrite",
      "wording",
      "write with umi",
      "tagline",
      "caption ideas",
      "help me write",
      "options",
    ],
    steps: [
      "Tap ✦ Write with Umi beside any text box, or ask me in the chat, like “Write three options for my Studio description”.",
      "I write options in your brand’s voice: warm, luxurious, with a touch of Korean elegance.",
      "Tap Preview to see one on your site, then Apply on the one you love.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "write",
        path: "/admin/content",
        target: [".a-umi-write"],
        tap: ".a-umi-write",
        title: "✦ Write with Umi",
        text: "Beside every text box. Tap it and I’ll write a few options for that line, ready to apply.",
      },
    ],
  },
  {
    id: "umi-upload",
    cat: "umi",
    q: "Can Umi describe my pictures?",
    keys: ["describe", "alt text", "describe my picture", "fill in", "title for", "name my"],
    steps: [
      "Upload a picture (or choose a poster for a video) in Work.",
      "I look at it, write the alt text for you, and suggest a title, category and hook.",
      "Check them, tap Use these, then Save changes.",
    ],
    link: { label: "Add new work", href: "/admin/work/new" },
    how: [
      {
        id: "upload",
        path: "/admin/work/new",
        target: [".a-media"],
        title: "Upload, and I’ll describe it",
        text: "Choose a picture here. I’ll write its alt text and suggest a title, category and hook for you to check.",
      },
      savedStep("Check what I wrote, change anything you like, then tap Add to the site."),
    ],
  },
  {
    id: "umi-app",
    cat: "umi",
    q: "How do I get the Umi app?",
    keys: [
      "umi app",
      "install",
      "home screen",
      "download",
      "app",
      "my chats",
      "chat history",
      "caitlygen",
      "tools",
    ],
    steps: [
      "On your Dashboard, tap ✦ Umi app (or open your site address with /chat).",
      "Tap ☰, then Get the Umi app. On Android it installs in one tap; on iPhone, tap Share, then Add to Home Screen.",
      "In the app, ☰ shows all your chats so you can go back to them, and Tools opens My Portfolio or CaitlyGen.",
      "You can talk to me about anything there: your portfolio, CaitlyGen ideas, scripts, captions, your brand.",
      "To see the welcome cards again, tap Tools, then Watch the intro.",
    ],
    link: { label: "Open the Umi app", href: "/admin/chat" },
    how: [
      {
        id: "button",
        path: "/admin",
        target: [".a-umi-app"],
        tap: ".a-umi-app",
        title: "The Umi app",
        text: "Tap ✦ Umi app to open it. Inside, ☰ shows your chats and Get the Umi app puts it on your phone.",
      },
    ],
  },
  {
    id: "umi-show",
    cat: "umi",
    q: "Can I show Umi a picture?",
    keys: [
      "show umi a picture",
      "send a picture",
      "share a photo",
      "upload a picture",
      "screenshot",
      "look at this",
      "what do you think of",
      "image button",
      "photo",
    ],
    steps: [
      "In the Umi app, tap the picture button beside the message box.",
      "Pick up to 4 photos or videos: your work, a screenshot, a design, a product.",
      "Ask me about it (or just send it), and we can talk about it: feedback, ideas, captions, a UGC script.",
      "Want it on your site? Say so, for example “add this to my portfolio” or “use this as my hero picture”, and I’ll put it there and show you a snap.",
    ],
    link: { label: "Open the Umi app", href: "/admin/chat" },
    how: [
      {
        id: "picture",
        path: "/admin/chat",
        target: ["[aria-label='Add a picture']", ".sg-ask"],
        title: "Show me a picture",
        text: "Tap here and pick any picture. Then ask me about it, and we’ll talk it through.",
      },
    ],
  },
  {
    id: "umi-add-work",
    cat: "umi",
    q: "Can Umi add new work to my portfolio?",
    keys: [
      "umi add",
      "can umi add",
      "add these",
      "add this for me",
      "add them for me",
      "upload for me",
      "put this on my site",
      "put these on my site",
      "add this reel",
    ],
    steps: [
      "Tap the picture button beside the message box (in the Umi app, or in this chat) and pick up to 4 photos or videos.",
      "Tell me what to do, for example “add these to my Shopfront” or “add this reel to the Screening Room, on the home page”.",
      "I write a title, category and hook from what I see, add each new piece, and show you a snap of the room.",
      "Changed your mind? Tap Undo and the piece is removed again. You can edit any piece later in Work.",
      "I can also put a photo in place of an existing piece, or as your hero, commission or sharing picture.",
    ],
    link: { label: "Open the Umi app", href: "/admin/chat" },
    how: [
      {
        id: "share",
        path: "/admin/chat",
        target: ["[aria-label='Add a picture']", ".sg-ask"],
        title: "Share your work with me",
        text: "Tap here and pick up to 4 photos or videos. Tell me where they go, and I’ll add them and show you a snap.",
      },
    ],
  },
  {
    id: "umi-caitlygen",
    cat: "umi",
    q: "Can Umi work with CaitlyGen?",
    keys: [
      "caitlygen",
      "send to caitlygen",
      "ugc studio",
      "draft in caitlygen",
      "my videos",
      "video is ready",
    ],
    steps: [
      "Plan an ad idea with me in the Umi app, then say “send it to CaitlyGen”. It arrives there as a “✦ From Umi” draft, with our plan beside it.",
      "You finish it in CaitlyGen: the script, the voice and the video are always yours to start (I never spend anything there).",
      "When a video is ready, I tell you here. Tap Add it to my portfolio, and I bring it in as a new piece in your Screening Room, with a snap to check.",
      "In CaitlyGen, “Send to Umi” on a finished video does the same. Ask me about your videos any time: what worked, your playbook, ideas for the next one.",
    ],
    link: { label: "Open the Umi app", href: "/admin/chat" },
    how: [
      {
        id: "ask",
        path: "/admin/chat",
        target: [".sg-ask"],
        title: "Plan it with me",
        text: "Tell me your idea, we shape it together, then say “send it to CaitlyGen”. I’ll send it as a draft for you to finish there.",
      },
    ],
  },
  {
    id: "umi-alerts",
    cat: "umi",
    q: "Can Umi tell me when it has replied?",
    keys: [
      "notification",
      "notifications",
      "alert",
      "alerts",
      "notify me",
      "tell me when",
      "ping me",
      "reply while away",
    ],
    steps: [
      "In the Umi app, tap Tools, then Notifications.",
      "Allow notifications when your phone asks.",
      "Now ask me something and leave the app: when my answer is ready, your phone shows “Umi replied”. Tap it to open the chat.",
      "My answer is saved even if you closed the app, so it’s always waiting for you.",
      "On iPhone, put Umi on your Home Screen first (☰, then Get the Umi app) and open it from there.",
    ],
    link: { label: "Open the Umi app", href: "/admin/chat" },
    how: [
      {
        id: "tools",
        path: "/admin/chat",
        target: [".ua-tools-btn"],
        title: "Turn on notifications",
        text: "Tap Tools, then Notifications, and allow them. I’ll tell you when I’ve replied while you were away.",
      },
    ],
  },
  {
    id: "umi-research",
    cat: "umi",
    q: "Can Umi search the web and do research?",
    keys: [
      "search",
      "research",
      "look up",
      "google",
      "trends",
      "competitors",
      "find out",
      "latest",
      "news",
      "sources",
    ],
    steps: [
      "Yes! Just ask, like “Research what UGC creators charge for 30-second ads” or “What’s trending on TikTok for skincare this month?”.",
      "I search the web, read the best pages, and give you a clear summary, with the sources listed under my answer (tap one to read it).",
      "This uses Claude, so it works while the Claude credits last.",
    ],
    link: { label: "Open the Umi app", href: "/admin/chat" },
    how: [
      {
        id: "ask",
        path: "/admin/chat",
        target: [".sg-ask"],
        title: "Ask me to research",
        text: "Tell me what to look into. I search, read, and summarise it, with sources under my answer.",
      },
    ],
  },
  {
    id: "umi-enhance",
    cat: "umi",
    q: "Can Umi enhance my photos?",
    keys: [
      "enhance",
      "improve my photo",
      "brighten",
      "fix my photo",
      "edit my photo",
      "make it brighter",
      "warmer",
      "sharper",
      "retouch",
      "remove the background",
      "remove background",
      "cut out",
      "upscale",
      "bigger and sharper",
    ],
    steps: [
      "Share the photo with the picture button and say what you’d like: “enhance this”, “make it brighter”, “warmer”, “crisper”, or “soft for a portrait”.",
      "I adjust the light, colour, clarity and size, and show you before and after.",
      "Love it? Ask me to put it on your site, like “use the enhanced one as my hero”. Your original is kept as it was.",
      "Need the background gone, or a small photo made big and sharp? Say “remove the background” or “make it bigger and sharper”. Your CaitlyGen studio does it (5 to 60 seconds), and I show you before and after.",
      "Backgrounds can be see-through (for cut-outs and products), white, or any colour you like.",
    ],
    link: { label: "Open the Umi app", href: "/admin/chat" },
    how: [
      {
        id: "share",
        path: "/admin/chat",
        target: ["[aria-label='Add a picture']", ".sg-ask"],
        title: "Share the photo",
        text: "Tap here, pick the photo, and tell me how you’d like it: brighter, warmer, crisper or softer.",
      },
    ],
  },
  {
    id: "umi-voice",
    cat: "umi",
    q: "Can I talk to Umi instead of typing?",
    keys: [
      "talk to umi",
      "voice",
      "speak",
      "microphone",
      "mic",
      "voice chat",
      "say it",
      "dictate",
      "hands free",
      "listen",
    ],
    steps: [
      "In the Umi app, tap the microphone and just talk: your words appear in the box. Tap it again (or pause) to finish, then send.",
      "For a real conversation, tap the voice chat button (the little sound waves) when the box is empty.",
      "I listen, answer out loud in a calm voice, then listen again. Tap me to finish talking or to interrupt me.",
      "Everything we say is written into the chat too, so it’s saved in your history.",
      "The first time, allow the microphone when your phone asks.",
    ],
    link: { label: "Open the Umi app", href: "/admin/chat" },
    how: [
      {
        id: "mic",
        path: "/admin/chat",
        target: ["[aria-label='Speak instead of typing']", ".sg-ask"],
        optional: true,
        title: "Talk instead of typing",
        text: "Tap the microphone and talk. Your words appear in the box, ready to send.",
      },
      {
        id: "voice-chat",
        target: ["[aria-label='Voice chat with Umi']", ".sg-ask"],
        title: "Voice chat",
        text: "Tap the sound waves for a real conversation: I listen, answer out loud in a calm voice, and listen again.",
      },
    ],
  },
  {
    id: "umi-picture",
    cat: "umi",
    q: "Can Umi make pictures for me?",
    keys: [
      "make a picture",
      "make an image",
      "generate",
      "paint",
      "draw",
      "new picture",
      "ai image",
      "background picture",
      "hero picture",
    ],
    steps: [
      "Yes! Ask me in the chat, like “Make a new hero picture: champagne silk in morning light”.",
      "I art-direct it in your brand’s style and paint it (this can take a minute).",
      "I put it in place and show you a snap beside the picture it replaced. Love it? Done. Not quite? Ask for another. Undo puts the old one back.",
      "Want a graphic instead, like a pattern, a soft background or an ornament? Ask me to draw it, and I draw it myself (no lettering).",
      "I can make pictures for the hero, the commission section, the picture shown when your site is shared, your pieces, and new pieces.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "bulb",
        path: "/admin/content",
        target: ["[data-tour-bulb]"],
        tap: "[data-tour-bulb]",
        title: "Ask me for a picture",
        text: "Tap the bulb and describe it, like “a new hero picture: ivory silk with soft gold light”. I’ll paint it for you to see first.",
      },
    ],
  },
  {
    id: "umi-reply",
    cat: "umi",
    q: "Can Umi help me reply to an enquiry?",
    keys: ["reply to", "draft a reply", "write a reply", "answer the client", "respond to", "email back"],
    steps: [
      "Open the enquiry and tap Draft a reply in “Reply with Umi”.",
      "I sum up what they want and write a reply in your voice, suggesting a package if one fits.",
      "Edit anything, then tap Open in my email to send it yourself. I never send emails.",
      "I use Claude for this, which doesn’t learn from your clients’ messages.",
    ],
    link: { label: "Open Enquiries", href: "/admin/enquiries" },
    how: [
      {
        id: "list",
        path: "/admin/enquiries",
        target: [".a-inbox", ".a-main"],
        title: "Open an enquiry",
        text: "Tap a brief to open it.",
      },
      {
        id: "reply",
        via: ".a-inbox a",
        target: [".a-umi-reply", ".a-quick"],
        title: "Reply with Umi",
        text: "Tap Draft a reply. I’ll write it in your voice; you check it and send it from your own email.",
      },
    ],
  },
  {
    id: "umi-brand",
    cat: "umi",
    q: "Can Umi help with my brand?",
    keys: ["brand", "branding", "tone", "voice", "marketing", "ideas", "describe my service", "bio"],
    steps: [
      "Ask me anything about your site and brand: taglines, how to describe a service, what to put in a package, captions, your Google description.",
      "I know your whole site, so I can suggest wording that fits, and put it in place when you tap Apply.",
      "I won’t invent prices, clients or results: those always come from you.",
    ],
    link: { label: "Your dashboard", href: "/admin" },
    how: [
      {
        id: "bulb",
        path: "/admin",
        target: ["[data-tour-bulb]"],
        tap: "[data-tour-bulb]",
        title: "Talk to me",
        text: "Tap the bulb and ask, like “How should I describe my UGC packages?” or “Give me a new tagline”.",
      },
    ],
  },

  // ---------- Your work ----------
  {
    id: "add-work",
    cat: "work",
    q: "How do I add new work?",
    keys: ["~add", "~new", "~work", "~piece", "~upload", "portfolio", "~post"],
    steps: [
      "Go to Work and tap Add new work.",
      "Choose the room it belongs in.",
      "Upload the photo or video and write one sentence of alt text.",
      "Fill in the title and category, then tap Save changes.",
    ],
    link: { label: "Add new work", href: "/admin/work/new" },
    how: [
      {
        id: "start",
        path: "/admin/work",
        target: [".a-head .a-btn"],
        tap: ".a-head .a-btn",
        title: "Add new work",
        text: "Everything starts here. Tap Add new work.",
      },
      {
        id: "room",
        path: "/admin/work/new",
        target: [field("roomId")],
        title: "Choose its room",
        text: "Which service is it? The Screening Room for reels, the Shopfront for Etsy designs, and so on.",
      },
      {
        id: "file",
        target: [".a-media"],
        title: "Upload it",
        text: "Tap to choose a photo or video from your phone, then write one sentence of alt text describing it.",
      },
      {
        id: "details",
        target: [field("title")],
        title: "Name it",
        text: "Give it a title and a category (like UGC or Printable). The category makes the filter buttons.",
      },
      savedStep(),
    ],
  },
  {
    id: "replace",
    cat: "work",
    q: "How do I replace the sample art?",
    keys: ["replace", "sample", "placeholder", "swap", "change picture", "change image", "own work"],
    steps: [
      "On your Dashboard, find “Replace the sample art”.",
      "Tap Replace next to a piece.",
      "Tap Replace on the picture, choose your file, update the alt text.",
      "Tap Save changes. It leaves your to-do list.",
    ],
    link: { label: "Open the dashboard", href: "/admin" },
    how: [
      {
        id: "list",
        path: "/admin",
        target: [".a-checklist", ".a-cards"],
        title: "Your to-do list",
        text: "Every piece still showing sample art is listed here. Tap Replace on one.",
      },
      {
        id: "media",
        via: ".a-checklist .a-btn",
        target: [".a-media"],
        title: "Swap the picture",
        text: "Tap Replace, choose your own photo or video, and update the alt text to describe it.",
      },
      {
        id: "title",
        target: [field("title")],
        title: "Rename it",
        text: "Give it your own title and category.",
      },
      savedStep("Tap Save changes. The piece leaves your to-do list and your work is live."),
    ],
  },
  {
    id: "video",
    cat: "work",
    q: "How do I upload a video (like a UGC reel)?",
    keys: ["video", "reel", "ugc", "mp4", "poster", "tiktok video", "lumiere"],
    steps: [
      "Open the piece in Work (or Add new work in The Screening Room).",
      "Tap Replace and choose your MP4 (up to 80 MB; vertical is best).",
      "Play it to a lovely moment, pause, and tap Use the current frame for the poster.",
      "Add the hook (its first line) as the caption, then Save changes.",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
    how: [
      openPiece,
      inPiece({
        id: "media",
        target: [".a-media"],
        title: "Choose the video",
        text: "Tap Replace and pick your MP4 (up to 80 MB). Vertical 9:16 looks best in the phones.",
      }),
      {
        id: "poster",
        target: [".a-poster", ".a-media"],
        title: "Pick a poster",
        text: "Once it’s uploaded, play it to a lovely moment, pause, and tap Use the current frame. That still shows before it plays.",
      },
      {
        id: "hook",
        target: [field("hook")],
        title: "Add the hook",
        text: "The ad’s first line, like “I stopped using foundation.” It’s shown as the reel’s caption.",
      },
      savedStep(),
    ],
  },
  {
    id: "order",
    cat: "work",
    q: "How do I change the order of things?",
    keys: ["order", "reorder", "~move", "~first", "drag", "arrange", "sort"],
    steps: [
      "In Work, Rooms or Testimonials, press and drag the ⋮⋮ handle.",
      "Or tap the ↑ ↓ arrows if dragging is fiddly.",
      "The order there is the order on your site.",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
    how: [
      {
        id: "handle",
        path: "/admin/work",
        target: [".a-handle", ".a-sortable"],
        title: "Press and drag",
        text: "Hold this handle and drag the piece up or down. It saves by itself.",
      },
      {
        id: "list",
        target: [".a-sortable", ".a-main .a-panel"],
        title: "Or use the arrows",
        text: "The ↑ ↓ arrows move a piece one place at a time. The order here is the order on your site.",
      },
    ],
  },
  {
    id: "home",
    cat: "work",
    q: "How do I choose what shows on the home page?",
    keys: ["home page", "homepage", "featured", "phones", "frames", "~front"],
    steps: [
      "Open the piece in Work.",
      "Under “Where it shows”, turn on Show on the home page.",
      "The first three of these in each room appear in the phones, frames or browser.",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
    how: [
      openPiece,
      inPiece({
        id: "featured",
        target: [toggle("featured")],
        title: "Show on the home page",
        text: "Turn this on. The first three pieces with it on in each room play in the phones, hang in the frames, or fill the browser.",
      }),
      savedStep(),
    ],
  },
  {
    id: "case-study",
    cat: "work",
    q: "How do I give a piece its own page?",
    keys: ["case study", "own page", "page for", "story", "write up"],
    steps: [
      "Open the piece in Work.",
      "Write its story in Description.",
      "Under “Where it shows”, turn on Give it a case-study page, then Save changes.",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
    how: [
      openPiece,
      inPiece({
        id: "desc",
        target: [field("description")],
        title: "Tell its story",
        text: "Write a few lines about the brief, what you made and how it did.",
      }),
      {
        id: "toggle",
        target: [toggle("showCaseStudy")],
        title: "Give it a page",
        text: "Turn this on, and the piece gets a page of its own on your site.",
      },
      savedStep(),
    ],
  },
  {
    id: "piece-link",
    cat: "work",
    q: "How do I link a piece to Etsy or a website?",
    keys: ["link", "etsy listing", "url", "website link", "shop link", "buy"],
    steps: [
      "Open the piece in Work.",
      "Paste the full address (starting with https://) into Link.",
      "Tap Save changes. Visitors see it when they open the piece.",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
    how: [
      openPiece,
      inPiece({
        id: "url",
        target: [field("externalUrl")],
        title: "Paste the link",
        text: "The Etsy listing, the live website, the brand’s page: the full address, starting with https://.",
      }),
      {
        id: "client",
        target: [field("client")],
        title: "Name the client (optional)",
        text: "Only if they’re happy to be named.",
      },
      savedStep(),
    ],
  },
  {
    id: "studio",
    cat: "work",
    q: "How do I change the Studio’s little website?",
    keys: ["browser", "mockup", "studio window", "tour cards", "travel site"],
    steps: [
      "Open your first Studio piece in Work.",
      "Open “Studio browser mockup” near the bottom.",
      "Edit the menu line and the three cards, then Save changes.",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
    how: [
      {
        id: "open",
        path: "/admin/work",
        target: ["[data-room='studio'] .a-row-link", ".a-main .a-panel"],
        title: "Open a Studio piece",
        text: "Find The Studio in the list and tap its first piece.",
      },
      {
        id: "mockup",
        via: "[data-room='studio'] .a-row-link",
        target: [".a-details"],
        title: "The browser window",
        text: "Open “Studio browser mockup”: the menu line and three cards shown inside the little website on your home page.",
      },
      savedStep(),
    ],
  },
  {
    id: "hide",
    cat: "work",
    q: "Can I hide something without deleting it?",
    keys: ["hide", "unpublish", "~remove", "invisible", "take down"],
    steps: [
      "Yes. Pieces, rooms, packages and testimonials each have a show/hide switch.",
      "Turn it off and Save. It disappears from the site but stays in your admin.",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
    how: [
      openPiece,
      inPiece({
        id: "visible",
        target: [toggle("visible")],
        title: "Show on the site",
        text: "Turn this off to hide the piece. It stays safe here, ready to show again any time.",
      }),
      savedStep(),
    ],
  },
  {
    id: "delete",
    cat: "work",
    q: "How do I delete a piece?",
    keys: ["delete", "remove for good", "get rid", "trash", "bin"],
    steps: [
      "Open the piece in Work.",
      "Scroll to the very bottom and tap Delete this piece.",
      "It asks first, and it can’t be undone. (To just hide it, turn off Show on the site.)",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
    how: [
      openPiece,
      inPiece({
        id: "danger",
        target: [".a-danger-zone"],
        title: "Delete this piece",
        text: "At the very bottom. It asks you first, and it can’t be undone. To keep it but hide it, turn off Show on the site instead.",
      }),
    ],
  },

  // ---------- Words ----------
  {
    id: "words",
    cat: "words",
    q: "How do I change the words on my site?",
    keys: [
      "words",
      "text",
      "headline",
      "~write",
      "intro",
      "~copy",
      "sentence",
      "~edit text",
      "italic",
      "gold",
      "stars",
      "statement",
    ],
    steps: [
      "Go to Words. Every sentence on the home page is there, top to bottom.",
      "Put stars around a word, like *life*, to make it gold italic.",
      "Tap Preview to check, then Save changes.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "headline",
        path: "/admin/content",
        target: [field("heroHeadline")],
        title: "Your headline",
        text: "Change it here. Put stars around a word, like *life*, to make it gold italic.",
      },
      {
        id: "statement",
        target: [field("statement")],
        title: "Every sentence is here",
        text: "Scroll down: the statement, the commission section and the footer are all on this page.",
      },
      {
        id: "save",
        target: [SAVE],
        title: "Preview, then save",
        text: "Preview shows your changes privately first. Save changes puts them live.",
      },
    ],
  },
  {
    id: "buttons",
    cat: "words",
    q: "How do I change the button labels?",
    keys: ["button", "buttons", "label", "call to action", "cta", "commission a piece"],
    steps: [
      "Go to Words.",
      "The two welcome buttons are under Hero; the form’s button is under Commission.",
      "Each room’s own button is in Rooms. Save changes when you’re done.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "hero",
        path: "/admin/content",
        target: [field("heroCtaPrimary")],
        title: "The welcome buttons",
        text: "These two labels sit under your headline. Keep them short.",
      },
      {
        id: "contact",
        target: [field("contactButton")],
        title: "The form’s button",
        text: "The button clients press to send their brief.",
      },
      savedStep(),
    ],
  },
  {
    id: "hero-picture",
    cat: "words",
    q: "How do I change the big picture at the top?",
    keys: ["hero image", "big picture", "top picture", "silk", "background", "banner"],
    steps: [
      "Go to Words.",
      "Under Hero, tap Replace on the picture and choose yours (a wide, calm image works best).",
      "Update the alt text, then Save changes.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "hero",
        path: "/admin/content",
        target: [media("heroImage")],
        title: "The welcome picture",
        text: "Tap Replace and choose a wide, calm image. Your words sit on top of it, so softer pictures read best.",
      },
      {
        id: "contact",
        target: [media("contactImage")],
        title: "The form’s picture",
        text: "The picture behind your commission form changes the same way.",
      },
      savedStep(),
    ],
  },
  {
    id: "preview",
    cat: "words",
    q: "Can I see changes before they go live?",
    keys: ["preview", "~check", "~before", "see changes", "~test"],
    steps: [
      "Make your changes, then tap Preview (next to Save changes).",
      "Your site opens in a new tab with a gold bar: only you see it.",
      "Happy? Go back and tap Save changes.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "preview",
        path: "/admin/content",
        target: [SAVE],
        title: "Preview",
        text: "After a change, tap Preview: your site opens in a new tab with your changes, just for you.",
      },
    ],
  },
  {
    id: "korean",
    cat: "words",
    q: "How do I write the Korean lines?",
    keys: ["korean", "hangul", "translate", "translation", "language", "korea"],
    steps: [
      "You don’t need to: just write the English.",
      "I translate it into Korean for you, right beside it, and save both together.",
      "Room and package names get their Korean name from the English name.",
      "Prefer your own Korean? Tap “Type the Korean myself”.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "line",
        path: "/admin/content",
        target: [".a-kofield"],
        title: "Write the English",
        text: "Type the English here and the Korean appears beside it, ready to save.",
      },
      {
        id: "manual",
        target: [".a-kofield .a-ko-switch"],
        title: "Or write it yourself",
        text: "Tap “Type the Korean myself” whenever you’d like your own words.",
      },
      savedStep(),
    ],
  },
  {
    id: "captions",
    cat: "words",
    q: "How do I change the “building” captions?",
    keys: ["caption", "assembling", "building", "rebranding", "animation", "scatter"],
    steps: [
      "Go to Words and find “The page assembling itself”.",
      "Edit the line shown while it builds, and the one when it’s done.",
      "Keep them short so they fit on a phone. Save changes.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "captions",
        path: "/admin/content",
        target: [set("assembleWorking")],
        title: "The building captions",
        text: "The first shows while a page builds itself; the second when it’s done. Keep them short.",
      },
      savedStep(),
    ],
  },
  {
    id: "footer",
    cat: "words",
    q: "How do I change the footer and small print?",
    keys: ["footer", "small print", "bottom", "tagline", "copyright"],
    steps: [
      "Go to Words and scroll to Footer.",
      "Change the tagline, and clear the small print once all sample art is replaced.",
      "Tap Save changes.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
    how: [
      {
        id: "tagline",
        path: "/admin/content",
        target: [set("footerTagline")],
        title: "The footer",
        text: "Your tagline and the small print under it. Clear the small print once your own work has replaced the samples.",
      },
      savedStep(),
    ],
  },

  // ---------- Rooms ----------
  {
    id: "room",
    cat: "rooms",
    q: "How do I edit a room?",
    keys: ["room", "rooms", "service", "chips", "tags", "screening", "shopfront", "studio", "library"],
    steps: [
      "Go to Rooms and tap the room.",
      "Edit its headline, description, chips (comma separated) and button.",
      "Tap Save changes.",
    ],
    link: { label: "Open Rooms", href: "/admin/rooms" },
    how: [
      {
        id: "list",
        path: "/admin/rooms",
        target: [".a-row-link", ".a-main .a-panel"],
        title: "Pick a room",
        text: "Tap a room to edit it. (Drag the handles to change their order on the home page.)",
      },
      {
        id: "headline",
        via: ".a-row-link",
        target: [field("headline")],
        title: "Its headline",
        text: "Stars work here too, for a gold italic word.",
      },
      {
        id: "chips",
        target: [field("chips")],
        title: "Its chips",
        text: "The little tags under the description. Separate them with commas.",
      },
      savedStep(),
    ],
  },
  {
    id: "hide-room",
    cat: "rooms",
    q: "Can I hide a whole room?",
    keys: ["hide room", "hide a room", "remove room", "service off", "pause service"],
    steps: [
      "Go to Rooms and tap the room.",
      "Turn off “Show this room on the site” at the bottom, then Save changes.",
      "At least one room always stays on.",
    ],
    link: { label: "Open Rooms", href: "/admin/rooms" },
    how: [
      {
        id: "list",
        path: "/admin/rooms",
        target: [".a-row-link", ".a-main .a-panel"],
        title: "Pick the room",
        text: "Tap the room you’d like to rest for a while.",
      },
      {
        id: "visible",
        via: ".a-row-link",
        target: [toggle("visible")],
        title: "Show this room on the site",
        text: "Turn it off and the room, its menu item and its form option disappear. Everything stays here for later.",
      },
      savedStep(),
    ],
  },

  // ---------- Prices ----------
  {
    id: "prices",
    cat: "prices",
    q: "How do I set my prices?",
    keys: ["price", "prices", "package", "packages", "cost", "rate", "pricing", "publish"],
    steps: [
      "Go to Packages and tap Edit on one.",
      "Write the price as you’d say it, like “From $250”.",
      "List what’s included, one item per line.",
      "Turn on Published and tap Save package.",
    ],
    link: { label: "Open Packages", href: "/admin/packages" },
    how: [
      {
        id: "edit",
        path: "/admin/packages",
        target: [".a-row-stack .a-btn.ghost", ".a-main .a-panel"],
        tap: ".a-row-stack .a-btn.ghost",
        title: "Tap Edit",
        text: "Each package starts as a hidden draft. Tap Edit on one.",
      },
      {
        id: "price",
        target: [`.a-editing ${field("priceFrom")}`],
        title: "Your price",
        text: "Write it as you’d say it: “From $250” or “From ₦150,000”.",
      },
      {
        id: "items",
        target: [`.a-editing ${field("items")}`],
        title: "What’s included",
        text: "One item per line.",
      },
      {
        id: "publish",
        target: [`.a-editing ${toggle("visible")}`],
        title: "Publish it",
        text: "Turn on Published, then tap Save package. It appears on your site straight away.",
      },
    ],
  },
  {
    id: "add-package",
    cat: "prices",
    q: "How do I add a new package?",
    keys: ["new package", "add package", "another package", "offer", "bundle"],
    steps: [
      "Go to Packages and tap Add a package at the bottom.",
      "Name it, choose its room, write the price and what’s included.",
      "Turn on Published and tap Add package.",
    ],
    link: { label: "Open Packages", href: "/admin/packages" },
    how: [
      {
        id: "add",
        path: "/admin/packages",
        target: [".a-add .a-btn"],
        tap: ".a-add .a-btn",
        title: "Add a package",
        text: "Tap Add a package.",
      },
      {
        id: "form",
        target: [".a-add form"],
        title: "Fill it in",
        text: "Its name, room, price (“From $250”) and what’s included, one per line. Turn on Published, then Add package.",
      },
    ],
  },

  // ---------- Testimonials ----------
  {
    id: "testimonial",
    cat: "clients",
    q: "How do I add a testimonial?",
    keys: ["testimonial", "review", "quote", "feedback", "client words"],
    steps: [
      "Go to Testimonials and tap Add a testimonial.",
      "Paste their words, their name and (optionally) their business.",
      "Confirm it’s real and shared with permission, then Add testimonial.",
    ],
    link: { label: "Open Testimonials", href: "/admin/testimonials" },
    how: [
      {
        id: "add",
        path: "/admin/testimonials",
        target: [".a-add .a-btn"],
        tap: ".a-add .a-btn",
        title: "Add a testimonial",
        text: "Tap Add a testimonial.",
      },
      {
        id: "quote",
        target: [`.a-add ${field("quote")}`],
        title: "Their words",
        text: "Paste what they said (no quotation marks needed), then their name and business.",
      },
      {
        id: "confirm",
        target: [`.a-add ${toggle("confirm")}`],
        title: "Real words only",
        text: "Confirm it’s real and shared with their permission, then tap Add testimonial.",
      },
    ],
  },

  // ---------- Enquiries ----------
  {
    id: "enquiries",
    cat: "enquiries",
    q: "How do I reply to an enquiry?",
    keys: ["enquiry", "enquiries", "brief", "reply", "client message", "inbox", "lead"],
    steps: [
      "Easiest: press Reply on the email you received. It goes straight to the client.",
      "Or open it in Enquiries and tap Reply by email.",
      "Then tap Mark as replied. Archive tidies it away.",
    ],
    link: { label: "Open Enquiries", href: "/admin/enquiries" },
    how: [
      {
        id: "list",
        path: "/admin/enquiries",
        target: [".a-inbox", ".a-main"],
        title: "Your briefs",
        text: "Newest first; new ones have a gold edge. Tap one to open it.",
      },
      {
        id: "reply",
        via: ".a-inbox a",
        target: [".a-quick .a-btn.primary", ".a-quick"],
        title: "Reply by email",
        text: "Opens your email app with their address, a greeting and their brief filled in.",
      },
      {
        id: "status",
        target: [".a-quick"],
        title: "Keep it tidy",
        text: "Tap Mark as replied once you’ve answered. Archive tidies it away (you can move it back).",
      },
    ],
  },
  {
    id: "csv",
    cat: "enquiries",
    q: "Can I download my enquiries as a spreadsheet?",
    keys: ["csv", "spreadsheet", "excel", "export", "download", "sheets"],
    steps: [
      "Go to Enquiries.",
      "Tap Download CSV. It opens in Excel, Numbers or Google Sheets.",
      "Choose a tab first (like Replied) to download just those.",
    ],
    link: { label: "Open Enquiries", href: "/admin/enquiries" },
    how: [
      {
        id: "tabs",
        path: "/admin/enquiries",
        target: [".a-tabs"],
        title: "Choose which",
        text: "All, New, Read, Replied or Archived. The download follows the tab you’re on.",
      },
      {
        id: "csv",
        target: [".a-head .a-btn"],
        title: "Download CSV",
        text: "A spreadsheet of them, ready for Excel, Numbers or Google Sheets.",
      },
    ],
  },
  {
    id: "find",
    cat: "enquiries",
    q: "How do I find an old enquiry?",
    keys: ["find", "search", "old enquiry", "look for", "archived"],
    steps: [
      "Go to Enquiries and type a name, email or word from their message into Search.",
      "Archived ones are under the Archived tab.",
    ],
    link: { label: "Open Enquiries", href: "/admin/enquiries" },
    how: [
      {
        id: "search",
        path: "/admin/enquiries",
        target: [".a-search"],
        title: "Search",
        text: "A name, an email, or any word from their message.",
      },
      {
        id: "tabs",
        target: [".a-tabs"],
        title: "Archived ones",
        text: "Tidied-away enquiries live under Archived.",
      },
    ],
  },

  // ---------- Settings ----------
  {
    id: "email",
    cat: "settings",
    q: "Enquiry emails aren’t reaching me",
    keys: ["email", "not receiving", "notification", "gmail", "app password", "test email", "~inbox"],
    steps: [
      "Your enquiries are always safe in Enquiries, even if an email fails.",
      "On the Dashboard, tap Retry sending if you see a warning.",
      "In Settings, tap Send test email. If the login is refused, the Gmail app password needs redoing.",
    ],
    link: { label: "Open Settings", href: "/admin/settings" },
    how: [
      {
        id: "notify",
        path: "/admin/settings",
        target: [field("notifyEmail")],
        title: "Where they go",
        text: "Empty means your Gmail. Type another address to send them there instead.",
      },
      {
        id: "test",
        target: [".a-panel:has(#test-email)"],
        title: "Send a test",
        text: "Tap Send test email. If it arrives, briefs reach you too. If the login is refused, the Gmail app password needs redoing.",
      },
    ],
  },
  {
    id: "thanks-email",
    cat: "settings",
    q: "Can clients get a thank-you email?",
    keys: ["thank you email", "confirmation", "auto reply", "autoreply", "receipt"],
    steps: [
      "Go to Settings.",
      "Turn on “Send visitors a short confirmation email”, then Save changes.",
      "They’ll get a 감사합니다 note saying you’ll reply within two working days.",
    ],
    link: { label: "Open Settings", href: "/admin/settings" },
    how: [
      {
        id: "toggle",
        path: "/admin/settings",
        target: [toggle("confirmVisitor")],
        title: "A thank-you note",
        text: "Turn this on and everyone who sends a brief gets a short 감사합니다 note: you’ll reply within two working days.",
      },
      savedStep(),
    ],
  },
  {
    id: "socials",
    cat: "settings",
    q: "How do I add my Instagram, TikTok and Etsy?",
    keys: ["instagram", "tiktok", "etsy", "social", "links"],
    steps: [
      "Go to Settings and paste each full profile address (starting with https://).",
      "Tap Save changes. They appear in your footer.",
    ],
    link: { label: "Open Settings", href: "/admin/settings" },
    how: [
      {
        id: "links",
        path: "/admin/settings",
        target: [set("instagram")],
        title: "Your profiles",
        text: "Paste each full address, starting with https://. Leave one empty to hide it.",
      },
      savedStep(),
    ],
  },
  {
    id: "google",
    cat: "settings",
    q: "How do I change what Google and WhatsApp show?",
    keys: ["google", "seo", "search", "share", "sharing", "whatsapp", "preview image", "og"],
    steps: [
      "Go to Settings, Search and sharing.",
      "Change the title and description Google shows.",
      "Replace the sharing picture (1200 × 630 works best), then Save changes.",
    ],
    link: { label: "Open Settings", href: "/admin/settings" },
    how: [
      {
        id: "title",
        path: "/admin/settings",
        target: [field("seoTitle")],
        title: "What Google shows",
        text: "Your site’s title and short description in search results.",
      },
      {
        id: "image",
        target: [media("ogImage"), set("seoTitle")],
        title: "The sharing picture",
        text: "Shown when your site is shared on WhatsApp or Instagram. 1200 × 630 works best.",
      },
      savedStep(),
    ],
  },
  {
    id: "look",
    cat: "settings",
    q: "Can I choose dark or light for visitors?",
    keys: ["dark", "light", "theme", "ivory", "cursor", "~look", "colour", "color"],
    steps: [
      "In Settings, choose the first-visit theme: dark (the default), light, or match their phone.",
      "Visitors can always switch it themselves from the menu.",
      "The custom cursor on computers can be turned off there too.",
    ],
    link: { label: "Open Settings", href: "/admin/settings" },
    how: [
      {
        id: "theme",
        path: "/admin/settings",
        target: [field("defaultTheme")],
        title: "First-visit look",
        text: "Dark is the original design and the default. Visitors can always switch.",
      },
      {
        id: "cursor",
        target: [toggle("cursorEnabled")],
        title: "The custom cursor",
        text: "The ivory dot and ring that follow the mouse on computers. Never shown on phones.",
      },
      savedStep(),
    ],
  },

  // ---------- Help ----------
  {
    id: "view-site",
    cat: "help",
    q: "How do I see my site like a visitor?",
    keys: ["view site", "see my site", "visitor", "live site", "open site"],
    steps: [
      "Tap View site ↗ at the top of your admin (on a computer), or open your site address.",
      "To see the page build itself again, open it in a private window.",
    ],
    link: { label: "Open your site", href: "/" },
    how: [
      {
        id: "view",
        path: "/admin",
        target: [".a-top-actions > .a-link:first-child", ".a-top"],
        title: "View site",
        text: "On a computer, View site ↗ up here opens your site in a new tab. On a phone, just open your site’s address in Safari or Chrome.",
      },
    ],
  },
  {
    id: "signin",
    cat: "help",
    q: "Sign-in, password and my phone",
    keys: ["password", "sign in", "login", "log in", "sign out", "forgot", "~phone", "home screen"],
    steps: [
      "You stay signed in for two weeks on each phone.",
      "Add the admin to your home screen: Share → Add to Home Screen.",
      "Forgot your password? Ask your developer to set a new one.",
    ],
    link: { label: "Your dashboard", href: "/admin" },
    how: [
      {
        id: "signout",
        path: "/admin",
        target: [".a-top form button", ".a-top"],
        title: "Signing out",
        text: "Sign out is up here. You stay signed in for two weeks otherwise. Tip: add this page to your home screen (Share → Add to Home Screen).",
      },
    ],
  },
  {
    id: "tour",
    cat: "help",
    q: "Show me the whole tour again",
    keys: ["tour", "walkthrough", "~show me", "~again", "replay", "guide me", "~start"],
    steps: ["Tap “Replay the tour” at the top of this chat, and I’ll walk you through everything again."],
    link: { label: "Your dashboard", href: "/admin" },
  },
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The best entry for a typed question, or null when nothing fits. */
export function answer(question: string): GuideEntry | null {
  const q = ` ${norm(question)} `;
  if (!q.trim()) return null;
  let best: GuideEntry | null = null;
  let top = 0;
  for (const e of GUIDE) {
    let score = 0;
    for (const k of e.keys) {
      const weak = k.startsWith("~");
      const key = norm(k);
      if (q.includes(` ${key} `)) score += weak ? 1 : key.includes(" ") ? 4 : 3;
      else if (!weak && key.length > 3 && q.includes(key)) score += 2; // plurals and the like
    }
    if (score > top) {
      top = score;
      best = e;
    }
  }
  return best;
}
