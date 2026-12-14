"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { db } from "@/lib/db/db";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Primary call to action; returning users (setup done) go to their dashboard instead of the setup. */
export function StartLink() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    db.profile.get("profile").then((p) => setDone(!!p?.setupComplete));
  }, []);
  return (
    <Link href={done ? "/zyklus" : "/einrichtung"} className={cn(buttonVariants({ size: "lg" }), "w-full sm:w-auto sm:px-10")}>
      {done ? "Zum Durchgang" : "Los geht’s"}
    </Link>
  );
}
