"use client";

import { usePathname } from "next/navigation";
import { Feed } from "@/components/social/feed";
import { PageHeader } from "@/components/ui/panel";

export default function CommunityPage() {
  const embedded = usePathname().startsWith("/app");
  return (
    <div className={embedded ? "mx-auto flex max-w-3xl flex-col gap-5" : "mx-auto flex max-w-3xl flex-col gap-5 px-4 py-8 md:px-6"}>
      <PageHeader
        eyebrow="Community"
        title="Feed"
        description="Posts from members and from people published on the map. For you is ranked. Latest is chronological. Replies stay on the post."
      />
      <Feed embedded={embedded} />
    </div>
  );
}
