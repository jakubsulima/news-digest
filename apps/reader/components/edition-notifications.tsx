"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { useLocalize } from "./reader-locale-provider";
import { Button } from "./ui/button";

async function sync(action: "status" | "enable" | "disable", subscription: PushSubscription) {
  const response = await fetch("/api/edition-push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...subscription.toJSON() }),
  });
  if (!response.ok) throw Error();
  return (await response.json()).ok === true;
}

export function EditionNotifications({ publicKey }: { publicKey?: string }) {
  const l = useLocalize();
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const [state, setState] = useState<"loading" | "install" | "unsupported" | "denied" | "off" | "on" | "error">("loading");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!publicKey) return;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (ios && !matchMedia("(display-mode: standalone)").matches) return setState("install");
    if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window))
      return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    let active = true;
    async function check() {
      await navigator.serviceWorker.register("/edition-sw.js");
      registration.current = await navigator.serviceWorker.ready;
      const subscription = await registration.current.pushManager.getSubscription();
      const enabled = subscription && await sync("status", subscription);
      if (active) setState(enabled ? "on" : "off");
    }
    void check().catch(() => { if (active) setState("error"); });
    return () => { active = false; };
  }, [publicKey]);

  async function toggle() {
    if (!registration.current || !publicKey) return;
    setPending(true);
    try {
      const manager = registration.current.pushManager;
      if (state === "on") {
        const subscription = await manager.getSubscription();
        if (subscription) {
          await sync("disable", subscription);
          await subscription.unsubscribe();
        }
        setState("off");
      } else {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") return setState(permission === "denied" ? "denied" : "off");
        const subscription = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
        if (!await sync("enable", subscription)) {
          await subscription.unsubscribe();
          throw Error();
        }
        setState("on");
      }
    } catch {
      setState("error");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="rounded-2xl border bg-card p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
      <div>
        <h2 className="flex items-center gap-2 font-semibold"><Bell className="size-4" aria-hidden />
          {l("Nowe podsumowania", "New briefings")}
        </h2>
        <p role="status" className="mt-1 text-sm leading-6 text-muted-foreground">
          {!publicKey ? l("Powiadomienia wymagają konfiguracji serwera.", "Notifications need server configuration.")
            : state === "install" ? l("W Safari wybierz Udostępnij → Do ekranu początkowego. Otwórz czytnik z ikony i wróć do ustawień.", "In Safari, choose Share → Add to Home Screen. Open the app from its icon and return to Settings.")
            : state === "unsupported" ? l("Ta przeglądarka nie obsługuje powiadomień.", "This browser does not support push notifications.")
            : state === "denied" ? l("Zezwól na powiadomienia w ustawieniach urządzenia.", "Allow notifications in device settings.")
            : state === "error" ? l("Nie udało się potwierdzić ustawień. Odśwież stronę i spróbuj ponownie.", "Could not confirm settings. Reload and retry.")
            : state === "loading" ? l("Sprawdzam dostępność…", "Checking availability…")
            : state === "on" ? l("Powiadomienia na tym urządzeniu są włączone.", "Notifications are on for this device.")
            : l("Daj znać na tym urządzeniu, gdy podsumowanie AI będzie gotowe.", "Notify this device when the AI briefing is ready.")}
        </p>
      </div>
      {publicKey && (state === "off" || state === "on") && (
        <Button className="mt-3 min-h-11 sm:mt-0" variant="outline" disabled={pending} onClick={toggle}>
          {state === "on" ? l("Wyłącz powiadomienia", "Disable notifications") : l("Włącz powiadomienia", "Enable notifications")}
        </Button>
      )}
    </section>
  );
}
