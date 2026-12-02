"use client";

import { useEffect, useState } from "react";
import { deletePush, savePush } from "../actions";

const toKey = (b64: string) => {
  const raw = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export default function Push({ publicKey }: { publicKey: string }) {
  const [sub, setSub] = useState<PushSubscription | null | undefined>(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    const supported = "serviceWorker" in navigator && "PushManager" in window;
    (supported
      ? navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((r) => r.pushManager.getSubscription())
      : Promise.resolve(null)
    ).then(setSub, () => setSub(null));
  }, []);

  async function enable() {
    setError("");
    try {
      const reg = await navigator.serviceWorker.ready;
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) });
      await savePush(JSON.parse(JSON.stringify(s)));
      setSub(s);
    } catch {
      setError("No se pudo activar. Revisa que las notificaciones estén permitidas para Flux.");
    }
  }

  async function disable() {
    if (!sub) return;
    await deletePush(sub.endpoint);
    await sub.unsubscribe();
    setSub(null);
  }

  if (sub === undefined) return null;
  return (
    <>
      <button onClick={sub ? disable : enable} className="w-full rounded-xl border border-line py-2.5">
        {sub ? "Desactivar notificaciones en este teléfono" : "Activar notificaciones"}
      </button>
      {error && <p className="text-sm text-accent">{error}</p>}
    </>
  );
}
