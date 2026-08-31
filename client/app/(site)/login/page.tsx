import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthForm } from "@/components/site/auth-form";
import { BrandLoader } from "@/components/brand/loader";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <Suspense fallback={<BrandLoader label="Loading" />}>
      <AuthForm mode="login" />
    </Suspense>
  );
}
