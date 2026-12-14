"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { db } from "@/lib/db/db";

// Returning users skip the public landing page; everyone else (and crawlers) stays on it.
export function HomeRedirect() {
  const router = useRouter();
  useEffect(() => {
    // /?start shows the landing page to returning users too (linked from Hilfe and Einstellungen)
    if (new URLSearchParams(window.location.search).has("start")) return;
    db.profile.get("profile").then((p) => {
      if (p?.setupComplete) router.replace("/zyklus");
    });
  }, [router]);
  return null;
}
