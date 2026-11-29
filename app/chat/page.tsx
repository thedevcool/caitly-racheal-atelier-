import { redirect } from "next/navigation";

/** The Umi app's short address */
export default function ChatShortcut() {
  redirect("/admin/chat");
}
