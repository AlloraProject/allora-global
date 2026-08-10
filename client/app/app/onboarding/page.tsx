"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/ui/panel";
import { ProfileForm } from "@/components/app/profile-form";
import { useMe } from "@/lib/queries";

export default function OnboardingPage() {
  const me = useMe();
  const router = useRouter();
  if (!me.data) return null;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow="Step 1 of 2 · then post an intent"
        title="Set your boundaries and roles"
        description="The formation engine treats these as hard constraints: it never places you in a guild outside your radius, above your risk tier, or with someone you have blocked."
      />
      <ProfileForm me={me.data} submitLabel="Save and continue" onSaved={() => router.replace("/app/intents?new=1")} />
    </div>
  );
}
