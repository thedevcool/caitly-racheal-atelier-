import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getUmiChat, listUmiChats } from "@/app/admin/actions/umiChats";
import { UmiApp } from "@/components/umi/UmiApp";
import "./chat.css";

export const metadata: Metadata = {
  title: { absolute: "Umi" },
  manifest: "/umi.webmanifest",
  appleWebApp: { capable: true, title: "Umi", statusBarStyle: "default" },
  icons: { apple: "/umi/apple-touch-icon.png", icon: "/umi/umi-192.png" },
};

export const viewport: Viewport = {
  // Android: when the keyboard opens, the app shrinks above it (instead of the
  // keyboard covering the message box)
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f2ea" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0c0b" },
  ],
};

/**
 * The Umi app: Caitly's personal AI, full screen, with her chat history.
 * Installable (public/umi.webmanifest). Signed-in only, like the admin.
 */
export default async function UmiChatPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; from?: string; video?: string }>;
}) {
  if (!(await auth())?.user) redirect("/admin/login?next=/admin/chat");
  const q = await searchParams;
  const id = q.c;
  const [chats, chat] = await Promise.all([listUmiChats(), id ? getUmiChat(id) : null]);
  // "Send to Umi" on a finished CaitlyGen video: a new chat that asks to add it
  const video = q.from === "caitlygen" && /^[\w-]{1,80}$/.test(q.video ?? "") ? q.video : null;
  const start =
    video && !chat
      ? `I’ve finished a video in CaitlyGen (video ${video}). Please add it to my portfolio.`
      : undefined;
  return <UmiApp key={chat?.id ?? video ?? "new"} chats={chats} chat={chat} start={start} />;
}
