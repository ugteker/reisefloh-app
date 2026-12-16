"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Download, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { promptInstall, startInstallTracking, useInstall } from "@/lib/pwa/install";

const DISMISS_KEY = "rka-install-toast-closed";

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** Registers the service worker (production only), offers installation, announces updates, and shows an offline banner. */
export function PwaStatus() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const { event: install } = useInstall();
  const inSettings = usePathname() === "/einstellungen";

  useEffect(() => {
    const onPrompt = () => {
      // fades out after 25 s; the offer always remains on the settings page
      if (localStorage.getItem(DISMISS_KEY)) return;
      toast("Als App installieren", {
        id: "install",
        description: "Schützt Ihre Daten vor automatischem Aufräumen und funktioniert auch offline. Später unter Einstellungen → App.",
        duration: 25000,
        closeButton: true,
        action: { label: "Installieren", onClick: () => void promptInstall() },
        onDismiss: () => localStorage.setItem(DISMISS_KEY, "1"),
      });
    };
    const onInstalled = () => toast.dismiss("install");
    startInstallTracking(onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    // asks the browser not to evict the local data when storage runs low
    void navigator.storage?.persist?.();
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").then((reg) => {
      const announce = (worker: ServiceWorker) =>
        toast("Neue Version verfügbar", {
          duration: Infinity,
          action: { label: "Neu laden", onClick: () => worker.postMessage("SKIP_WAITING") },
        });
      if (reg.waiting && navigator.serviceWorker.controller) announce(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w?.addEventListener("statechange", () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) announce(w);
        });
      });
    });
    let reloaded = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController && !reloaded) {
        reloaded = true;
        location.reload();
      }
    });
  }, []);

  // once closed, the offer only stays on the settings page
  const offer = install && inSettings;
  if (online && !offer) return null;
  if (online && install) {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-foreground print:hidden">
        <Download className="size-4" aria-hidden />
        Als App installieren: funktioniert auch ohne Internet.
        <Button size="sm" variant="outline" onClick={() => void promptInstall()}>Installieren</Button>
      </div>
    );
  }
  return (
    <Alert className="mb-4 print:hidden">
      <WifiOff aria-hidden />
      <AlertDescription>
        Offline: Ihre Daten bleiben gespeichert. Neue Strecken können erst mit Internet berechnet werden, tragen Sie die Kilometer sonst von Hand ein.
      </AlertDescription>
    </Alert>
  );
}
