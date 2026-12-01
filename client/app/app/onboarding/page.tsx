"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, CalendarPlus, Compass, PartyPopper, Target } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BANNERS, SCENES } from "@allora-global/shared/social";
import { api, errorMessage } from "@/lib/api";
import { keys, useMe } from "@/lib/queries";
import { Wordmark } from "@/components/brand/logo";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { PlaceForm } from "@/components/app/place-form";
import { ImagePicker } from "@/components/social/image-picker";
import { InterestPicker } from "@/components/social/interests";
import { Avatar } from "@/components/social/avatar";
import { imageSrc } from "@allora-global/shared/social";
import { PORTRAIT_FILES, portraitUrl } from "@allora-global/shared/field";

const STEPS = ["You", "Interests", "Location", "Ready"] as const;

export default function OnboardingPage() {
  const me = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState({ displayName: "", handle: "", headline: "", avatarKey: null as string | null, bannerKey: null as string | null, interests: [] as string[], ageConfirmed: false });
  useEffect(() => {
    if (!me.data) return;
    const profile = me.data.profile;
    setForm((current) =>
      current.displayName
        ? current
        : {
            displayName: profile?.displayName ?? me.data!.user.name,
            handle: profile?.handle ?? me.data!.user.email.split("@")[0]!.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 24),
            headline: profile?.headline ?? "",
            avatarKey: profile?.avatarKey ?? PORTRAIT_FILES[Math.floor(Math.random() * PORTRAIT_FILES.length)]!,
            bannerKey: profile?.bannerKey ?? BANNERS[Math.floor(Math.random() * BANNERS.length)]!.key,
            interests: profile?.interests ?? [],
            ageConfirmed: profile?.ageConfirmed ?? false,
          },
    );
  }, [me.data]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  const save = useMutation({
    mutationFn: () => api("/api/me/identity", { method: "PUT", body: { ...form, ageConfirmed: true } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.me });
      setStep(2);
    },
  });

  const avatar = form.avatarKey ? (imageSrc(form.avatarKey) ?? portraitUrl(form.avatarKey)) : null;
  const canNext = step === 0 ? form.displayName.trim().length >= 2 && /^[a-z0-9_]{3,24}$/.test(form.handle) && form.ageConfirmed : step === 1 ? form.interests.length >= 3 : true;

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <div className="relative hidden overflow-hidden lg:block">
        <img src={[SCENES.hero, SCENES.play, SCENES.city, SCENES.social][step]} alt="" className="absolute inset-0 size-full object-cover transition-opacity duration-700" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/40 to-transparent" />
        <div className="absolute bottom-10 left-10 right-10">
          <p className="font-display text-4xl font-bold leading-tight text-white">{["Plans that actually happen.", "Find your people by what you love.", "Meet people near you, not just online.", "Call it, show up, level up."][step]}</p>
          <p className="mt-3 max-w-md text-fog-200">Every meetup shows its live chance of happening, forecast on the Allora Network.</p>
        </div>
      </div>
      <div className="flex flex-col px-5 py-8 md:px-12">
        <Wordmark />
        <ol className="mt-8 flex gap-2" aria-label="Progress">
          {STEPS.map((label, index) => (
            <li key={label} className="flex-1">
              <div className={`h-1.5 rounded-full ${index <= step ? "bg-gradient-to-r from-signal-400 to-sky-400" : "bg-ink-700"}`} />
              <p className={`mt-1.5 text-xs ${index === step ? "text-fog-50" : "text-fog-500"}`}>{label}</p>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex-1">
          <AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.25 }}>
              {step === 0 && (
                <div className="flex flex-col gap-5">
                  <div>
                    <h1 className="font-display text-3xl font-bold text-fog-50">Welcome. Who are you?</h1>
                    <p className="mt-2 text-fog-300">This is your public profile. You can change everything later.</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <Avatar src={avatar} name={form.displayName || "You"} size="xl" ring />
                    <div>
                      <p className="font-semibold text-fog-50">{form.displayName || "Your name"}</p>
                      <p className="text-sm text-fog-400">@{form.handle || "handle"}</p>
                      <p className="text-sm text-fog-300">{form.headline || "Your one-line intro"}</p>
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Name">{(a) => <Input {...a} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />}</Field>
                    <Field label="Handle" hint="Lowercase letters, numbers and underscores.">
                      {(a) => <Input {...a} value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} />}
                    </Field>
                  </div>
                  <Field label="One-line intro">{(a) => <Input {...a} value={form.headline} maxLength={100} onChange={(e) => setForm({ ...form, headline: e.target.value })} placeholder="Weekend climber, weekday coder" />}</Field>
                  <ImagePicker kind="avatar" value={form.avatarKey} onChange={(avatarKey) => setForm({ ...form, avatarKey })} label="Photo: upload yours or pick one" />
                  <label className="flex items-start gap-2 text-sm text-fog-200">
                    <input type="checkbox" checked={form.ageConfirmed} onChange={(e) => setForm({ ...form, ageConfirmed: e.target.checked })} className="mt-0.5 accent-signal-400" />
                    I&apos;m 18 or older.
                  </label>
                </div>
              )}
              {step === 1 && (
                <div className="flex flex-col gap-5">
                  <div>
                    <h1 className="font-display text-3xl font-bold text-fog-50">What do you love doing?</h1>
                    <p className="mt-2 text-fog-300">Pick at least three. We use them to suggest people, groups and meetups.</p>
                  </div>
                  <InterestPicker value={form.interests} onChange={(interests) => setForm({ ...form, interests })} />
                  <FormError message={save.error ? errorMessage(save.error) : null} />
                </div>
              )}
              {step === 2 && (
                <div className="flex flex-col gap-5">
                  <div>
                    <h1 className="font-display text-3xl font-bold text-fog-50">Where are you?</h1>
                    <p className="mt-2 text-fog-300">
                      Type or pick your state and city, or fill them in from this device. It finds plans and people near you. Others see your city at most, never your street. You can skip
                      this.
                    </p>
                  </div>
                  <div className="card p-5">
                    <PlaceForm place={me.data?.profile?.place ?? null} />
                  </div>
                </div>
              )}
              {step === 3 && (
                <div className="flex flex-col items-start gap-5">
                  <span className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-signal-400 to-pulse-400 text-ink-950">
                    <PartyPopper className="size-8" />
                  </span>
                  <div>
                    <h1 className="font-display text-3xl font-bold text-fog-50">You&apos;re in, {form.displayName.split(" ")[0]}.</h1>
                    <p className="mt-2 text-fog-300">You earned your first badges. Here are three good first moves:</p>
                  </div>
                  <div className="grid w-full gap-3">
                    <ButtonLink href="/app/explore" size="lg" variant="secondary" icon={<Compass className="size-5" />} className="justify-start">
                      Explore meetups and groups near you
                    </ButtonLink>
                    <ButtonLink href="/app/predict" size="lg" variant="secondary" icon={<Target className="size-5" />} className="justify-start">
                      Make your first call: will a plan happen?
                    </ButtonLink>
                    <ButtonLink href="/app/meetups/new" size="lg" variant="secondary" icon={<CalendarPlus className="size-5" />} className="justify-start">
                      Host something yourself
                    </ButtonLink>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <div className="mt-8 flex items-center justify-between gap-3">
          {step > 0 && step < 3 ? (
            <Button variant="ghost" onClick={() => setStep(step - 1)} icon={<ArrowLeft className="size-4" />}>
              Back
            </Button>
          ) : (
            <span />
          )}
          {step === 0 && (
            <Button size="lg" onClick={() => setStep(1)} disabled={!canNext} icon={<ArrowRight className="size-4" />}>
              Continue
            </Button>
          )}
          {step === 1 && (
            <Button size="lg" onClick={() => save.mutate()} loading={save.isPending} disabled={!canNext}>
              Save and continue
            </Button>
          )}
          {step === 2 && (
            <Button size="lg" onClick={() => setStep(3)} icon={<ArrowRight className="size-4" />}>
              {me.data?.profile?.place ? "Continue" : "Skip for now"}
            </Button>
          )}
          {step === 3 && (
            <Button size="lg" onClick={() => router.push("/app")} icon={<ArrowRight className="size-4" />}>
              Go to my home
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
