"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Phone, Wallet } from "lucide-react";
import { useState } from "react";
import type { MeDto } from "@allora-global/shared/contracts";
import { api, errorMessage } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { shortAddress } from "@/lib/format";
import { keys } from "@/lib/queries";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

export function AccountSettings({ me }: { me: MeDto }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const profile = me.profile!;
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [code, setCode] = useState("");
  const [shownCode, setShownCode] = useState<string | null>(null);
  const [passwords, setPasswords] = useState({ current: "", next: "" });

  const send = useMutation({
    mutationFn: () => api<{ delivery: string; code: string | null }>("/api/me/phone", { method: "POST", body: { phone } }),
    onSuccess: async (result) => {
      setShownCode(result.code);
      await queryClient.invalidateQueries({ queryKey: keys.me });
    },
  });
  const verify = useMutation({
    mutationFn: () => api("/api/me/phone/verify", { method: "POST", body: { code } }),
    onSuccess: async () => {
      setShownCode(null);
      setCode("");
      await queryClient.invalidateQueries({ queryKey: keys.me });
      toast.push({ tone: "success", title: "Phone verified" });
    },
  });
  const remove = useMutation({
    mutationFn: () => api("/api/me/phone", { method: "DELETE" }),
    onSuccess: async () => {
      setPhone("");
      await queryClient.invalidateQueries({ queryKey: keys.me });
    },
  });
  const changePassword = useMutation({
    mutationFn: async () => {
      const result = await authClient.changePassword({ currentPassword: passwords.current, newPassword: passwords.next, revokeOtherSessions: true });
      if (result.error) throw new Error(result.error.message ?? "Could not change the password");
    },
    onSuccess: () => {
      setPasswords({ current: "", next: "" });
      toast.push({ tone: "success", title: "Password changed", description: "Other sessions were signed out." });
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <section className="card flex flex-col gap-3 p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">Account</h2>
        <p className="text-sm text-fog-300">
          Signed in as <span className="text-fog-50">{me.user.email}</span> since {new Date(me.user.createdAt).toLocaleDateString()}.
        </p>
      </section>

      <section className="card flex flex-col gap-4 p-5">
        <div className="flex items-center gap-2">
          <Phone className="size-5 text-signal-300" />
          <h2 className="font-display text-lg font-semibold text-fog-50">Phone</h2>
          {profile.phoneVerified && (
            <span className="ml-2 flex items-center gap-1 rounded-full bg-ok/15 px-2 py-0.5 text-xs text-ok">
              <CheckCircle2 className="size-3.5" /> Verified
            </span>
          )}
        </div>
        <p className="text-sm text-fog-400">Used for meetup reminders and account recovery. Hidden from others unless you choose to show it in Privacy.</p>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Number (international format)" className="min-w-64 flex-1">
            {(a) => <Input {...a} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+1 415 555 0123" />}
          </Field>
          <Button variant="secondary" onClick={() => send.mutate()} loading={send.isPending} disabled={phone.trim().length < 8}>
            {profile.phone && !profile.phoneVerified ? "Send a new code" : "Send code"}
          </Button>
          {profile.phone && (
            <Button variant="ghost" onClick={() => remove.mutate()} loading={remove.isPending}>
              Remove
            </Button>
          )}
        </div>
        {shownCode && (
          <div className="rounded-[12px] border border-ember-500/40 bg-ember-500/10 p-3 text-sm text-ember-100">
            No SMS provider is connected in this deployment, so your code is shown here: <span className="num font-bold tracking-widest text-ember-200">{shownCode}</span>
          </div>
        )}
        {profile.phone && !profile.phoneVerified && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="6-digit code" className="w-48">
              {(a) => <Input {...a} value={code} inputMode="numeric" maxLength={6} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />}
            </Field>
            <Button onClick={() => verify.mutate()} loading={verify.isPending} disabled={code.length !== 6}>
              Verify
            </Button>
          </div>
        )}
        <FormError message={send.error ? errorMessage(send.error) : verify.error ? errorMessage(verify.error) : remove.error ? errorMessage(remove.error) : null} />
      </section>

      <section className="card flex flex-col gap-4 p-5">
        <div className="flex items-center gap-2">
          <Wallet className="size-5 text-pulse-300" />
          <h2 className="font-display text-lg font-semibold text-fog-50">Allora wallet</h2>
        </div>
        {me.wallet ? (
          <p className="text-sm text-fog-300">
            Linked <span className="num text-pulse-300">{shortAddress(me.wallet.address, 12, 6)}</span> with {me.wallet.provider}, verified by signature.
          </p>
        ) : (
          <p className="text-sm text-fog-300">Link a Keplr or Leap wallet to join paid plans, make deposits and pay inference fees on the Allora Network.</p>
        )}
        <ButtonLink href="/app/wallet" variant="pulse" size="sm" className="self-start">
          {me.wallet ? "Manage wallet" : "Connect a wallet"}
        </ButtonLink>
      </section>

      <section className="card flex flex-col gap-4 p-5">
        <div className="flex items-center gap-2">
          <KeyRound className="size-5 text-ember-300" />
          <h2 className="font-display text-lg font-semibold text-fog-50">Password</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Current password">{(a) => <Input {...a} type="password" autoComplete="current-password" value={passwords.current} onChange={(e) => setPasswords({ ...passwords, current: e.target.value })} />}</Field>
          <Field label="New password" hint="At least 10 characters with a letter and a number.">
            {(a) => <Input {...a} type="password" autoComplete="new-password" value={passwords.next} onChange={(e) => setPasswords({ ...passwords, next: e.target.value })} />}
          </Field>
        </div>
        <FormError message={changePassword.error ? errorMessage(changePassword.error) : null} />
        <Button variant="secondary" className="self-start" onClick={() => changePassword.mutate()} loading={changePassword.isPending} disabled={passwords.current.length < 1 || passwords.next.length < 10}>
          Change password
        </Button>
      </section>
    </div>
  );
}
