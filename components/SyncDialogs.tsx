"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { MessageCircle, ScanLine, Smartphone } from "lucide-react";
import { QrScanner } from "@/components/QrScanner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { importAll, type ExportDepth } from "@/lib/backup/backup";
import { normalizeCode } from "@/lib/sync/crypto";
import { receiveData, type Phase } from "@/lib/sync/rtc";
import { cancelSend, getSendState, getServerSendState, startSend, subscribeSend } from "@/lib/sync/sendSession";

const phaseText: Record<Phase, string> = {
  waiting: "Warte auf das andere Gerät …",
  connecting: "Verbinde …",
  transferring: "Übertrage Daten …",
  done: "Fertig.",
};

function useAbort() {
  const ref = useRef<AbortController>(null);
  useEffect(() => () => ref.current?.abort(), []);
  return () => {
    ref.current?.abort();
    ref.current = new AbortController();
    return ref.current.signal;
  };
}

export function SendDialog({ open, onOpenChange, depth }: { open: boolean; onOpenChange: (o: boolean) => void; depth: ExportDepth }) {
  const { code, phase, error, active } = useSyncExternalStore(subscribeSend, getSendState, getServerSendState);
  const [qr, setQr] = useState("");
  useEffect(() => {
    if (!code) return;
    let live = true;
    import("qrcode")
      .then((m) => m.toDataURL(`${window.location.origin}/uebertragen#${code}`, { margin: 1, width: 384 }))
      .then((url) => live && setQr(url))
      .catch(() => undefined);
    return () => { live = false; };
  }, [code]);
  useEffect(() => {
    if (open) startSend(depth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Auf anderes Gerät senden</DialogTitle>
          <DialogDescription>Scannen Sie den QR-Code mit dem Handy oder geben Sie auf dem anderen Gerät unter Einstellungen → Daten → „Empfangen“ diesen Code ein.</DialogDescription>
        </DialogHeader>
        <p className="text-center font-mono text-3xl font-semibold tracking-widest" aria-live="polite">{code}</p>
        {qr && !error && (
          // eslint-disable-next-line @next/next/no-img-element -- data URL
          <img src={qr} alt="QR-Code zum Öffnen auf dem anderen Gerät" width={192} height={192} className="mx-auto rounded-md border" />
        )}
        {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : <p className="text-center text-sm text-muted-foreground">{phaseText[phase]}</p>}
        {active && <p className="text-center text-xs text-muted-foreground">Sie können diesen Dialog schließen, z. B. um den Link per WhatsApp zu senden. Die Übertragung läuft bis zu 5 Minuten weiter, solange die App geöffnet bleibt. Wird die App geschlossen, bricht sie ab.</p>}
        <DialogFooter>
          {code && !error && phase !== "done" && (
            <Button
              variant="outline"
              onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(`Reisefloh-Daten übertragen (Code ${code}): ${window.location.origin}/uebertragen#${code}`)}`, "_blank", "noopener,noreferrer")}
            >
              <MessageCircle aria-hidden /> Per WhatsApp senden
            </Button>
          )}
          {active && <Button variant="outline" onClick={() => { cancelSend(); onOpenChange(false); }}>Abbrechen</Button>}
          <Button variant="outline" onClick={() => onOpenChange(false)}>{active ? "Im Hintergrund weiter" : "Schließen"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ReceiveDialog({ open, onOpenChange, onImported, initialCode = "" }: { open: boolean; onOpenChange: (o: boolean) => void; onImported: () => void | Promise<void>; initialCode?: string }) {
  const [input, setInput] = useState(initialCode);
  const [phase, setPhase] = useState<Phase>();
  const [error, setError] = useState("");
  const [payload, setPayload] = useState<string>();
  const [scanning, setScanning] = useState(false);
  const abort = useAbort();
  const code = normalizeCode(input);

  function close(o: boolean) {
    if (!o) { abort(); setPhase(undefined); setPayload(undefined); setError(""); setInput(""); setScanning(false); }
    onOpenChange(o);
  }

  async function connect(c = code) {
    const signal = abort();
    setError("");
    setScanning(false);
    setPhase("connecting");
    try {
      setPayload(await receiveData(c!, setPhase, signal));
    } catch (e) {
      if (!signal.aborted) setError(e instanceof Error ? e.message : "Übertragung fehlgeschlagen.");
      setPhase(undefined);
    }
  }

  function scanned(text: string) {
    const c = normalizeCode(text.includes("#") ? text.slice(text.indexOf("#") + 1) : text);
    if (!c) return setError("Das ist kein Reisefloh-Code.");
    setInput(c);
    connect(c);
  }

  async function apply() {
    try {
      await importAll(payload!);
      toast.success("Daten übernommen.");
      close(false);
      onImported();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Übernehmen fehlgeschlagen.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Von anderem Gerät empfangen</DialogTitle>
          <DialogDescription>Starten Sie auf dem anderen Gerät „Auf anderes Gerät senden“ und geben Sie den angezeigten Code ein. Beide Geräte sollten im selben WLAN sein.</DialogDescription>
        </DialogHeader>
        {payload ? (
          <Alert><AlertDescription>Daten empfangen. Beim Übernehmen werden die entsprechenden Daten auf diesem Gerät ersetzt.</AlertDescription></Alert>
        ) : scanning ? (
          <QrScanner onScan={scanned} />
        ) : (
          <div className="flex gap-2">
            <Input aria-label="Code" className="text-center font-mono text-xl tracking-widest" placeholder="XXXXX-XXXXX" autoCapitalize="characters" autoComplete="off" value={input} onChange={(e) => setInput(e.target.value)} disabled={!!phase} />
            <Button variant="outline" size="icon" className="size-9 shrink-0 self-center" aria-label="QR-Code scannen" title="QR-Code scannen" disabled={!!phase} onClick={() => setScanning(true)}><ScanLine aria-hidden /></Button>
          </div>
        )}
        {phase && !payload && <p className="text-center text-sm text-muted-foreground">{phaseText[phase]}</p>}
        {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
        <DialogFooter>
          <Button variant="outline" onClick={() => (scanning ? setScanning(false) : close(false))}>{scanning ? "Zurück" : "Abbrechen"}</Button>
          {payload ? <Button onClick={apply}>Übernehmen</Button> : !scanning && <Button disabled={!code || !!phase} onClick={() => connect()}><Smartphone className="size-4" aria-hidden />Verbinden</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
