"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Chat } from "@/components/social/chat";
import { PageHeader } from "@/components/ui/panel";

export default function MessagesPage() {
  const embedded = usePathname().startsWith("/app");
  const conversation = useSearchParams().get("c");
  return (
    <div className={embedded ? "flex flex-col gap-5" : "mx-auto flex max-w-5xl flex-col gap-5 px-4 py-8 md:px-6"}>
      <PageHeader eyebrow="Community" title="Messages" description="Direct messages between accounts. Unread conversations keep a mark until you open them." />
      <Chat embedded={embedded} initialId={conversation} />
    </div>
  );
}
