import { ButtonLink } from "@/components/ui/button";
import { LogoMark } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-[80vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <LogoMark className="size-12 opacity-80" />
      <h1 className="text-2xl font-semibold text-fog-50">This page is not part of the graph</h1>
      <p className="max-w-md text-sm text-fog-300">The link may be wrong, or the guild may be visible only to its participants.</p>
      <ButtonLink href="/" variant="secondary">
        Back to Allora Global
      </ButtonLink>
    </main>
  );
}
