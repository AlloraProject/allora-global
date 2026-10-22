"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useMe } from "@/lib/queries";
import { BrandLoader } from "@/components/brand/loader";

function Me() {
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  useEffect(() => {
    const handle = me.data?.profile?.handle;
    if (handle) router.replace(`/app/u/${handle}${params.get("tab") ? `?tab=${params.get("tab")}` : ""}`);
  }, [me.data, params, router]);
  return <BrandLoader label="Opening your profile" />;
}

export default function MePage() {
  return (
    <Suspense fallback={<BrandLoader label="Opening your profile" />}>
      <Me />
    </Suspense>
  );
}
