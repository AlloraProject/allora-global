import type { ReactNode } from "react";
import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { ModeBanner } from "@/components/site/mode-banner";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ModeBanner />
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
    </>
  );
}
