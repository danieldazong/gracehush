import { useEffect, useState } from "react";

const TOAST_MS = 2500;

export type SayToast = (message: string, tone?: "done" | "note") => void;

// A screen's floating line (components/Toast.tsx): `toast` is what the Toast takes, and `say` shows a line, which leaves by itself. Its words
// stay while it fades.
export function useToast() {
  const [toast, setToast] = useState<{ message: string; tone: "done" | "note"; visible: boolean }>({
    message: "",
    tone: "done",
    visible: false,
  });
  useEffect(() => {
    if (!toast.visible) return undefined;
    const timer = setTimeout(() => setToast((shown) => ({ ...shown, visible: false })), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);
  const say: SayToast = (message, tone = "done") => setToast({ message, tone, visible: true });
  return { toast, say };
}
