import { toast } from "sonner";
import { exportAll, type ExportDepth } from "@/lib/backup/backup";
import { newCode } from "./crypto";
import { sendData, type Phase } from "./rtc";

export type SendState = { code: string; phase: Phase; error: string; active: boolean };

const idle: SendState = { code: "", phase: "waiting", error: "", active: false };
let state = idle;
let ctrl: AbortController | undefined;
const listeners = new Set<() => void>();

function set(next: Partial<SendState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export const subscribeSend = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};
export const getSendState = () => state;
export const getServerSendState = () => idle;

/** Starts a send session that outlives the dialog; it ends on completion, error, timeout or cancel. */
export function startSend(depth: ExportDepth) {
  if (state.active) return;
  const code = newCode();
  const c = new AbortController();
  ctrl = c;
  set({ code, phase: "waiting", error: "", active: true });
  exportAll(depth)
    .then((payload) => sendData(code, payload, (phase) => ctrl === c && set({ phase }), c.signal))
    .then(() => {
      if (ctrl !== c) return;
      set({ phase: "done", active: false });
      toast.success("Übertragung abgeschlossen. Das andere Gerät hat die Daten erhalten.");
    })
    .catch((e) => {
      if (ctrl !== c || c.signal.aborted) return;
      const error = e instanceof Error ? e.message : "Übertragung fehlgeschlagen.";
      set({ error, active: false });
      toast.error(error);
    });
}

export function cancelSend() {
  if (!state.active) return;
  ctrl?.abort();
  ctrl = undefined;
  set({ ...idle });
}
