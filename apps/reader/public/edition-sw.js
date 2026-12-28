self.addEventListener("push", event => {
  const { edition, locale } = event.data.json();
  const pl = locale === "pl";
  event.waitUntil(self.registration.showNotification(pl ? "Przegląd dnia" : "Daily News Digest", {
    body: pl ? "Nowe podsumowanie jest gotowe." : "Your new briefing is ready.",
    tag: "digest-" + edition,
    data: { edition },
    icon: "/apple-icon",
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL("/", self.location.origin);
  url.searchParams.set("edition", event.notification.data.edition);
  event.waitUntil(self.clients.openWindow(url.href));
});
