"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { loginSchema, registerSchema } from "@allora-global/shared/contracts";
import { authClient } from "@/lib/auth-client";
import { keys } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, PasswordInput } from "@/components/ui/form";
import { LogoMark } from "@/components/brand/logo";

/** Only same-site paths are honoured for post-login redirects (no open redirects). */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/app";
  return value;
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [values, setValues] = useState({ name: "", email: "", password: "", confirmPassword: "" });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) => setValues((v) => ({ ...v, [key]: e.target.value }));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const parsed = mode === "register" ? registerSchema.safeParse(values) : loginSchema.safeParse(values);
    const errs: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) errs[String(issue.path[0])] ??= issue.message;
    }
    if (mode === "register" && values.password !== values.confirmPassword) {
      errs.confirmPassword = "Those passwords do not match";
    }
    if (!parsed.success || errs.confirmPassword) {
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setPending(true);
    const result =
      mode === "register"
        ? await authClient.signUp.email({ name: values.name.trim(), email: values.email.trim(), password: values.password })
        : await authClient.signIn.email({ email: values.email.trim(), password: values.password });
    setPending(false);
    if (result.error) {
      const status = result.error.status;
      setFormError(
        status === 429
          ? "Too many attempts. Wait a minute and try again."
          : mode === "login" && (status === 401 || status === 400)
            ? "That email and password do not match an account."
            : (result.error.message ?? "Something went wrong. Try again."),
      );
      return;
    }
    await queryClient.invalidateQueries({ queryKey: keys.me });
    router.replace(mode === "register" ? "/app/onboarding" : safeNext(params.get("next")));
    router.refresh();
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 py-14">
      <div className="panel p-7 animate-rise">
        <LogoMark className="mb-5 size-9" />
        <h1 className="font-display text-3xl font-bold text-fog-50">{mode === "register" ? "Create your account" : "Welcome back"}</h1>
        <p className="mt-2 text-sm text-fog-300">
          {mode === "register" ? "Free, and it takes a minute. Find plans that are about to happen near you, or host your own." : "Sign in to see your plans, groups and calls."}
        </p>
        <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
          {mode === "register" && (
            <Field label="Name" error={fieldErrors.name}>
              {(p) => <Input {...p} autoComplete="name" value={values.name} onChange={set("name")} />}
            </Field>
          )}
          <Field label="Email" error={fieldErrors.email}>
            {(p) => <Input {...p} type="email" autoComplete="email" value={values.email} onChange={set("email")} />}
          </Field>
          <Field label="Password" error={fieldErrors.password} hint={mode === "register" ? "At least 8 characters with a letter and a number." : undefined}>
            {(p) => <PasswordInput {...p} autoComplete={mode === "register" ? "new-password" : "current-password"} value={values.password} onChange={set("password")} />}
          </Field>
          {mode === "register" && (
            <Field label="Confirm password" error={fieldErrors.confirmPassword}>
              {(p) => <PasswordInput {...p} autoComplete="new-password" value={values.confirmPassword} onChange={set("confirmPassword")} />}
            </Field>
          )}
          <FormError message={formError} />
          <Button type="submit" loading={pending} size="lg">
            {mode === "register" ? "Create account" : "Sign in"}
          </Button>
        </form>
        <p className="mt-5 text-center text-sm text-fog-400">
          {mode === "register" ? (
            <>
              Already have an account?{" "}
              <Link href="/login" className="link">
                Sign in
              </Link>
            </>
          ) : (
            <>
              New here?{" "}
              <Link href="/register" className="link">
                Create an account
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
