"use client";

import clsx from "clsx";
import { Bell, Lock, MapPin, Sparkles, User, UserCog } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useMe } from "@/lib/queries";
import { SkeletonList } from "@/components/ui/feedback";
import { AccountSettings } from "@/components/app/settings/account";
import { MatchingSettings } from "@/components/app/settings/matching";
import { LocationSettings, NotificationSettingsPanel, PrivacySettingsPanel } from "@/components/app/settings/preferences";
import { ProfileSettings } from "@/components/app/settings/profile";

const TABS = [
  { value: "profile", label: "Profile", icon: User },
  { value: "account", label: "Account and phone", icon: UserCog },
  { value: "location", label: "Location", icon: MapPin },
  { value: "privacy", label: "Privacy and safety", icon: Lock },
  { value: "notifications", label: "Notifications", icon: Bell },
  { value: "matching", label: "AI matching", icon: Sparkles },
] as const;
type Tab = (typeof TABS)[number]["value"];

function Settings() {
  const me = useMe();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = (TABS.some((t) => t.value === params.get("tab")) ? params.get("tab") : "profile") as Tab;
  if (!me.data?.profile) return <SkeletonList rows={4} />;
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <h1 className="font-display text-3xl font-bold text-fog-50 md:text-4xl">Settings</h1>
        <p className="mt-1 text-fog-400">Your profile, account, privacy and how matching finds you.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <nav aria-label="Settings" className="scrollbar-none flex gap-1 overflow-x-auto lg:flex-col">
          {TABS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => router.replace(`${pathname}?tab=${item.value}`)}
              aria-current={tab === item.value ? "page" : undefined}
              className={clsx(
                "flex shrink-0 items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-left text-sm transition-colors",
                tab === item.value ? "bg-ink-750 font-semibold text-fog-50" : "text-fog-300 hover:bg-ink-850 hover:text-fog-50",
              )}
            >
              <item.icon className="size-4" /> {item.label}
            </button>
          ))}
        </nav>
        <div key={tab} className="min-w-0 animate-rise">
          {tab === "profile" && <ProfileSettings me={me.data} />}
          {tab === "account" && <AccountSettings me={me.data} />}
          {tab === "location" && <LocationSettings me={me.data} />}
          {tab === "privacy" && <PrivacySettingsPanel me={me.data} />}
          {tab === "notifications" && <NotificationSettingsPanel me={me.data} />}
          {tab === "matching" && <MatchingSettings me={me.data} />}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<SkeletonList rows={4} />}>
      <Settings />
    </Suspense>
  );
}
