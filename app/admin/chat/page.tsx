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

export const viewport: Viewport = { themeColor: "#f6f1e8" };

/**
 * The Umi app: Caitly's personal AI, full screen, with her chat history.
 * Installable (public/umi.webmanifest). Signed-in only, like the admin.
 */
export default async function UmiChatPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  if (!(await auth())?.user) redirect("/admin/login?next=/admin/chat");
  const id = (await searchParams).c;
  const [chats, chat] = await Promise.all([listUmiChats(), id ? getUmiChat(id) : null]);
  return <UmiApp key={chat?.id ?? "new"} chats={chats} chat={chat} />;
}
