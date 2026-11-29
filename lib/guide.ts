/**
 * Umi's guidebook: short answers to "how do I…" for the owner, shown in the
 * admin's guide chat (the bulb). Matching is simple and local: the question's
 * words are compared with each entry's keywords (a "~" marks a weak, generic
 * keyword that counts less). No AI, nothing leaves the page.
 */
export type GuideEntry = {
  id: string;
  q: string;
  keys: string[];
  steps: string[];
  link?: { label: string; href: string };
};

export const GUIDE: GuideEntry[] = [
  {
    id: "add-work",
    q: "How do I add new work?",
    keys: ["~add", "~new", "~work", "~piece", "~upload", "portfolio", "~post"],
    steps: [
      "Go to Work and tap Add new work.",
      "Choose the room it belongs in.",
      "Upload the photo or video and write one sentence of alt text.",
      "Fill in the title and category, then tap Save changes.",
    ],
    link: { label: "Add new work", href: "/admin/work/new" },
  },
  {
    id: "replace",
    q: "How do I replace the sample art?",
    keys: ["replace", "sample", "placeholder", "swap", "change picture", "change image", "own work"],
    steps: [
      "On your Dashboard, find “Replace the sample art”.",
      "Tap Replace next to a piece.",
      "Tap Replace on the picture, choose your file, update the alt text.",
      "Tap Save changes. It leaves your to-do list.",
    ],
    link: { label: "Open the dashboard", href: "/admin" },
  },
  {
    id: "video",
    q: "How do I upload a video (like a UGC reel)?",
    keys: ["video", "reel", "ugc", "mp4", "poster", "tiktok video", "lumiere"],
    steps: [
      "Open the piece in Work (or Add new work in The Screening Room).",
      "Tap Replace and choose your MP4 (up to 80 MB; vertical is best).",
      "Play it to a lovely moment, pause, and tap Use the current frame for the poster.",
      "Add the hook (its first line) as the caption, then Save changes.",
    ],
    link: { label: "Go to Work", href: "/admin/work" },
  },
  {
    id: "order",
    q: "How do I change the order of things?",
    keys: ["order", "reorder", "~move", "~first", "drag", "arrange", "sort"],
    steps: [
      "In Work, Rooms or Testimonials, press and drag the ⋮⋮ handle.",
      "Or tap the ↑ ↓ arrows if dragging is fiddly.",
      "The order there is the order on your site.",
    ],
  },
  {
    id: "home",
    q: "How do I choose what shows on the home page?",
    keys: ["home page", "homepage", "featured", "phones", "frames", "~front"],
    steps: [
      "Open the piece in Work.",
      "Under “Where it shows”, turn on Show on the home page.",
      "The first three of these in each room appear in the phones, frames or browser.",
    ],
  },
  {
    id: "hide",
    q: "Can I hide something without deleting it?",
    keys: ["hide", "unpublish", "~remove", "delete", "invisible", "take down"],
    steps: [
      "Yes. Pieces, rooms, packages and testimonials each have a show/hide switch.",
      "Turn it off and Save. It disappears from the site but stays in your admin.",
      "Delete is at the bottom of each item, and always asks first.",
    ],
  },
  {
    id: "words",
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
    ],
    steps: [
      "Go to Words. Every sentence on the home page is there, top to bottom.",
      "Put stars around a word, like *life*, to make it gold italic.",
      "Tap Preview to check, then Save changes.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
  },
  {
    id: "preview",
    q: "Can I see changes before they go live?",
    keys: ["preview", "~check", "~before", "see changes", "~test"],
    steps: [
      "Make your changes, then tap Preview (next to Save changes).",
      "Your site opens in a new tab with a gold bar: only you see it.",
      "Happy? Go back and tap Save changes.",
    ],
  },
  {
    id: "captions",
    q: "How do I change the “building” captions?",
    keys: ["caption", "assembling", "building", "rebranding", "animation", "scatter"],
    steps: [
      "Go to Words and find “The page assembling itself”.",
      "Edit the line shown while it builds, and the one when it’s done.",
      "Keep them short so they fit on a phone. Save changes.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
  },
  {
    id: "korean",
    q: "How do I write the Korean lines?",
    keys: ["korean", "hangul", "translate", "translation", "language", "korea"],
    steps: [
      "You don’t need to: just write the English.",
      "I translate it into Korean for you, right beside it, and save both together.",
      "Room and package names get their Korean name from the English name.",
      "Prefer your own Korean? Tap “Type the Korean myself”.",
    ],
    link: { label: "Open Words", href: "/admin/content" },
  },
  {
    id: "prices",
    q: "How do I set my prices?",
    keys: ["price", "prices", "package", "packages", "cost", "rate", "pricing", "publish"],
    steps: [
      "Go to Packages and tap Edit on one.",
      "Write the price as you’d say it, like “From $250”.",
      "List what’s included, one item per line.",
      "Turn on Published and tap Save package.",
    ],
    link: { label: "Open Packages", href: "/admin/packages" },
  },
  {
    id: "testimonial",
    q: "How do I add a testimonial?",
    keys: ["testimonial", "review", "quote", "feedback", "client words"],
    steps: [
      "Go to Testimonials and fill in “Add a testimonial”.",
      "Paste their words, their name and (optionally) their business.",
      "Confirm it’s real and shared with permission, then Add testimonial.",
    ],
    link: { label: "Open Testimonials", href: "/admin/testimonials" },
  },
  {
    id: "enquiries",
    q: "How do I reply to an enquiry?",
    keys: ["enquiry", "enquiries", "brief", "reply", "client message", "inbox", "lead", "csv", "spreadsheet"],
    steps: [
      "Easiest: press Reply on the email you received. It goes straight to the client.",
      "Or open it in Enquiries and tap Reply by email.",
      "Then tap Mark as replied. Archive tidies it away.",
      "Download CSV gives you a spreadsheet of them all.",
    ],
    link: { label: "Open Enquiries", href: "/admin/enquiries" },
  },
  {
    id: "email",
    q: "Enquiry emails aren’t reaching me",
    keys: ["email", "not receiving", "notification", "gmail", "app password", "test email", "~inbox"],
    steps: [
      "Your enquiries are always safe in Enquiries, even if an email fails.",
      "On the Dashboard, tap Retry sending if you see a warning.",
      "In Settings, tap Send test email. If the login is refused, the Gmail app password needs redoing.",
    ],
    link: { label: "Open Settings", href: "/admin/settings" },
  },
  {
    id: "socials",
    q: "How do I add my Instagram, TikTok and Etsy?",
    keys: ["instagram", "tiktok", "etsy", "social", "links", "share", "google", "seo"],
    steps: [
      "Go to Settings and paste each full profile address (starting with https://).",
      "In the same place: the title Google shows, and the picture shown when your site is shared.",
      "Tap Save changes.",
    ],
    link: { label: "Open Settings", href: "/admin/settings" },
  },
  {
    id: "look",
    q: "Can I choose dark or light for visitors?",
    keys: ["dark", "light", "theme", "ivory", "cursor", "~look", "colour", "color"],
    steps: [
      "In Settings, choose the first-visit theme: dark, light, or match their phone.",
      "Visitors can always switch it themselves from the menu.",
      "The custom cursor on computers can be turned off there too.",
    ],
  },
  {
    id: "room",
    q: "How do I edit a room?",
    keys: ["room", "rooms", "service", "chips", "tags", "screening", "shopfront", "studio", "library"],
    steps: [
      "Go to Rooms and tap the room.",
      "Edit its headline, description, chips (comma separated) and button.",
      "Turn off “Show this room on the site” to hide it. Save changes.",
    ],
    link: { label: "Open Rooms", href: "/admin/rooms" },
  },
  {
    id: "signin",
    q: "Sign-in, password and my phone",
    keys: ["password", "sign in", "login", "log in", "sign out", "forgot", "~phone", "home screen"],
    steps: [
      "You stay signed in for two weeks on each phone.",
      "Add the admin to your home screen: Share → Add to Home Screen.",
      "Forgot your password? Ask your developer to set a new one.",
    ],
  },
  {
    id: "tour",
    q: "Show me the tour again",
    keys: ["tour", "walkthrough", "~show me", "~again", "replay", "guide me", "~start"],
    steps: ["Tap “Replay the tour” at the top of this chat, and I’ll walk you through everything again."],
  },
];

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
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
