/**
 * The guided tour Umi gives the owner: it starts in the admin, walks the
 * public site the way a client sees it, then comes back and visits every
 * admin screen, ending at the bulb (which replays it).
 *
 * A step with `path` navigates there first; one with `via` follows the first
 * link matching that selector on the current page (used to open a real piece);
 * one with neither stays on the current page. `target` is a list of selectors
 * tried in order; the first that exists is spotlighted (none: Umi just talks).
 * `optional` steps are skipped when their target isn't on the page (a hidden
 * room, no sample art left...).
 *
 * Tapping moves the tour on by itself: tapping a link that leads to the next
 * step's page (a menu item, a piece to open) goes there and carries on, and a
 * step's `tap` selector names anything else that should (the bulb at the end).
 */
export type TourStep = {
  id: string;
  path?: string;
  via?: string;
  target?: string[];
  optional?: boolean;
  tap?: string;
  title: string;
  text: string;
};

export const TOUR: TourStep[] = [
  {
    id: "hello",
    path: "/admin",
    title: "Hi Caitly, I’m Umi 우미",
    text: "I’ll show you around your atelier: first what your clients see, then where you change all of it. It takes about three minutes. You can stop any time.",
  },
  {
    id: "site",
    path: "/",
    title: "This is your website",
    text: "Exactly what clients see. Notice how the page builds itself in front of them, piece by piece, like you’re designing it live. It does that on every visit.",
  },
  {
    id: "headline",
    target: [".hero h1"],
    title: "Your headline",
    text: "Your big welcome line. A word between stars, like *life*, turns gold and italic. You change it in Words.",
  },
  {
    id: "ctas",
    target: [".hero .ctas"],
    title: "The two buttons",
    text: "One takes visitors to your brief form, the other straight to your work. Their labels are in Words too.",
  },
  {
    id: "nav",
    target: [".hero .nav-buttons", ".hero .nav-right", ".nav"],
    title: "Menu, light or dark, pause",
    text: "Visitors open your rooms from here, switch between the dark and ivory looks, and can pause the motion.",
  },
  {
    id: "rooms",
    target: ["#screening", "main .band.room", "main section[id]"],
    title: "Your four rooms",
    text: "One room per service, each with its own headline, chips and buttons. This one is the Screening Room, for your UGC and AI video ads.",
  },
  {
    id: "phones",
    target: [".phones"],
    optional: true,
    title: "Your reels play here",
    text: "The first three Screening Room pieces set to “Show on the home page” play in these phones. Visitors tap one to watch it full screen.",
  },
  {
    id: "frames",
    target: [".frames"],
    optional: true,
    title: "The Shopfront",
    text: "Your Etsy designs hang here like framed prints. Tap one to see it large, with its details and link.",
  },
  {
    id: "studio",
    target: [".browser"],
    optional: true,
    title: "The Studio",
    text: "Your websites, browsing themselves inside a little window. Its menu and tour cards come from your first Studio piece.",
  },
  {
    id: "library",
    target: [".ink-stage", "#library"],
    optional: true,
    title: "The Library",
    text: "The quiet room for your research work, ending in the ink painting. The red seal is added by the site.",
  },
  {
    id: "form",
    target: ["#commission"],
    title: "Where briefs come in",
    text: "Clients send you a brief here. You get an email straight away, and it’s saved in Enquiries so it’s never lost.",
  },
  {
    id: "footer",
    target: [".footer"],
    title: "The footer",
    text: "Your Instagram, TikTok and Etsy links (set them in Settings) and your tagline (in Words).",
  },
  {
    id: "room-page",
    path: "/work/screening",
    target: [".room-gallery", "main"],
    optional: true,
    title: "Each room has its own page",
    text: "It shows all of that room’s work, not just a few. Filter buttons appear for each category. Visitors tap a piece to open it large.",
  },
  {
    id: "admin",
    path: "/admin",
    target: [".a-cards"],
    title: "Back in your admin",
    text: "At a glance: new enquiries, sample art left to replace, prices still in draft, and testimonials showing.",
  },
  {
    id: "umi-app",
    target: [".a-umi-app"],
    optional: true,
    title: "Your Umi app",
    text: "Umi has its own app: chat or talk about anything, show me pictures, keep all your chats, and jump to My Portfolio or CaitlyGen. Tap here any time to open it and put it on your phone.",
  },
  {
    id: "checklist",
    target: [".a-checklist"],
    optional: true,
    title: "Your to-do list",
    text: "These still show studio sample art. Later, tap Replace on each to upload your own work.",
  },
  {
    id: "menu",
    target: [".a-nav"],
    title: "Your menu",
    text: "It takes you everywhere (on a phone, swipe it sideways). Tap Work to carry on.",
  },
  {
    id: "work",
    path: "/admin/work",
    target: [".a-head .a-btn", ".a-head"],
    title: "Work",
    text: "Every piece on your site, grouped by room. Add new work starts a new piece.",
  },
  {
    id: "work-list",
    target: [".a-main .a-panel"],
    title: "Order and open",
    text: "Drag a piece by its handle (or use the arrows) to change its order on the site. Now tap a piece to open it.",
  },
  {
    id: "piece-media",
    via: ".a-row-link",
    target: ["#media", ".a-fieldset"],
    title: "The picture or video",
    text: "Tap Replace to upload from your phone. Add one sentence of alt text describing it. For videos, pick a poster frame too.",
  },
  {
    id: "piece-details",
    target: [".a-fieldset:has([name='title'])"],
    title: "The details",
    text: "Which room it’s in, its title, its category (that makes the filter buttons) and, for reels, the hook caption.",
  },
  {
    id: "piece-where",
    target: [".a-fieldset:has([name='featured'])"],
    title: "Where it shows",
    text: "Hide it without deleting, put it on the home page, or give it a case-study page of its own.",
  },
  {
    id: "save",
    target: [".a-savebar"],
    title: "Nothing changes until you save",
    text: "Tap Save changes and it’s live on your site straight away.",
  },
  {
    id: "words",
    path: "/admin/content",
    target: [".a-field:has([name='heroHeadline'])", ".a-fieldset"],
    title: "Words",
    text: "Every sentence on the home page lives here, from the headline to the footer.",
  },
  {
    id: "write-with-umi",
    target: [".a-umi-write"],
    optional: true,
    title: "Stuck for words?",
    text: "Tap ✦ Write with Umi beside a text box and I’ll write options in your brand’s voice. Tap Apply on the one you love.",
  },
  {
    id: "korean",
    target: [".a-kofield"],
    optional: true,
    title: "Korean writes itself",
    text: "Just write the English and I’ll put it into Korean for you, right beside it. Prefer to write the Korean yourself? Tap “Type the Korean myself”.",
  },
  {
    id: "preview",
    target: [".a-savebar"],
    title: "Preview first",
    text: "Preview opens your site with your changes, just for you, before anything goes live.",
  },
  {
    id: "captions",
    target: [".a-fieldset:has([name='assembleWorking'])"],
    optional: true,
    title: "The building captions",
    text: "The two short lines shown while a page builds itself. Make them yours.",
  },
  {
    id: "rooms-admin",
    path: "/admin/rooms",
    target: [".a-main .a-panel", ".a-main ul", ".a-main"],
    title: "Rooms",
    text: "Reorder your rooms, edit each one’s headline, description and chips, or hide a room.",
  },
  {
    id: "packages",
    path: "/admin/packages",
    target: [".a-main .a-panel", ".a-main ul", ".a-main"],
    title: "Your prices",
    text: "Packages stay hidden as drafts until you set a real price and turn on Published.",
  },
  {
    id: "testimonials",
    path: "/admin/testimonials",
    target: [".a-add", ".a-main .a-panel", ".a-main"],
    title: "Testimonials",
    text: "Real client words only. The section stays hidden on your site until you add the first one.",
  },
  {
    id: "enquiries",
    path: "/admin/enquiries",
    target: [".a-tabs", ".a-head"],
    title: "Enquiries",
    text: "Every brief, newest first. Filter by status, search, download a spreadsheet, or open one to reply.",
  },
  {
    id: "settings",
    path: "/admin/settings",
    target: [".a-field:has([name='notifyEmail'])", ".a-fieldset"],
    title: "Settings",
    text: "Where enquiry emails go, confirmation emails for clients, your social links, and how your site looks when shared.",
  },
  {
    id: "test-email",
    target: [".a-panel:has(#test-email)"],
    optional: true,
    title: "Check your email works",
    text: "Send yourself a test email any time. If it arrives, briefs will reach you.",
  },
  {
    id: "bulb",
    target: ["[data-tour-bulb]"],
    tap: "[data-tour-bulb]",
    title: "That’s everything!",
    text: "Tap this bulb any time. Ask me how to do something, or just tell me what to change and I’ll prepare it for you to apply. 화이팅!",
  },
];

/* State lives in sessionStorage (per tab), so it never shows to visitors. */
const KEY = "atelier-tour";
const DONE = "atelier-tour-done";
export const TOUR_EVENT = "atelier-tour";

/** `t`: a guidebook entry's "Show me how" walkthrough (lib/guide.ts); none means the full tour. */
export type TourState = {
  i: number;
  paths: Record<number, string>;
  min?: boolean;
  t?: string;
  /** when it started: a new start restarts the tour even if one is showing */
  s?: number;
};

export function readTour(): TourState | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) || "null");
    return s && typeof s.i === "number" ? s : null;
  } catch {
    return null;
  }
}

export function writeTour(s: TourState | null) {
  try {
    if (s) sessionStorage.setItem(KEY, JSON.stringify(s));
    else sessionStorage.removeItem(KEY);
  } catch {}
  dispatchEvent(new Event(TOUR_EVENT));
}

/** Start the full tour, or one guidebook entry's "Show me how" walkthrough. */
export function startTour(guideId?: string) {
  writeTour({ i: 0, paths: {}, s: Date.now(), ...(guideId ? { t: guideId } : {}) });
}

/** Stop a "Show me how" walkthrough (the full tour's done-flag is left alone). */
export function stopTour() {
  writeTour(null);
}

export function endTour() {
  try {
    localStorage.setItem(DONE, "1");
  } catch {}
  writeTour(null);
}

export function tourDone() {
  try {
    return localStorage.getItem(DONE) === "1";
  } catch {
    return true;
  }
}
