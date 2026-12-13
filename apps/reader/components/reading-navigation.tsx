"use client";

import { Dialog } from "@base-ui/react/dialog";
import { ArrowLeft, ListTree, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocalize } from "./reader-locale-provider";

type Topic = { id: string; title: string };

export function ReadingNavigation({ topics, watch, contents, onContents, children }: {
  topics: Topic[];
  watch: boolean;
  contents: boolean;
  onContents: (open: boolean) => void;
  children: ReactNode;
}) {
  const l = useLocalize();
  const scroller = useRef<HTMLDivElement>(null);
  const progress = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const destination = useRef(watch ? "brief-watchlist-heading" : "");
  const current = useRef("");
  const [active, setActive] = useState("");
  const wasOpen = useRef(false);

  useLayoutEffect(() => {
    const view = scroller.current!;
    const bar = progress.current!;
    const headings = Array.from(view.querySelectorAll<HTMLElement>("h2[id]"));
    const measure = () => {
      const range = view.scrollHeight - view.clientHeight;
      bar.hidden = range <= 1;
      const ratio = range > 0 ? Math.max(0, Math.min(1, view.scrollTop / range)) : 0;
      bar.style.transform = "scaleX(" + (range - view.scrollTop < 1 ? 1 : ratio) + ")";
      if (range > 0 && range - view.scrollTop < 1) {
        current.current = headings.at(-1)?.id ?? "";
        return;
      }
      const top = view.getBoundingClientRect().top + 8;
      current.current = "";
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top - parseFloat(getComputedStyle(heading).scrollMarginTop) > top) break;
        current.current = heading.id;
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    observer.observe(view.firstElementChild!);
    view.addEventListener("scroll", measure, { passive: true });
    measure();
    return () => {
      observer.disconnect();
      view.removeEventListener("scroll", measure);
    };
  }, []);

  useLayoutEffect(() => {
    if (contents) {
      wasOpen.current = true;
      const frame = requestAnimationFrame(() =>
        document.querySelector('[role="dialog"] [aria-current="location"]')?.scrollIntoView({ block: "nearest" }));
      return () => cancelAnimationFrame(frame);
    }
    const target = destination.current && document.getElementById(destination.current);
    if (!target && wasOpen.current) trigger.current?.focus({ preventScroll: true });
    wasOpen.current = false;
    if (!target) return;
    destination.current = "";
    target.scrollIntoView({ block: "start" });
    target.focus({ preventScroll: true });
  }, [contents]);

  const back = l("Wróć do wydania", "Back to edition");
  const index = l("Spis tematów", "Topics");
  return (
    <>
      <div className="@container relative shrink-0 border-b">
        <div className="flex items-center justify-between gap-2 px-3 text-sm font-semibold text-primary">
          <Dialog.Close aria-label={back} className="flex min-h-12 items-center gap-1 text-left">
            <ArrowLeft className="size-5 shrink-0" aria-hidden="true" />
            <span className="@max-[21rem]:hidden">{back}</span>
            <span className="@min-[21rem]:hidden">{l("Wróć", "Back")}</span>
          </Dialog.Close>
          {topics.length > 0 && (
            <Dialog.Root open={contents} onOpenChange={onContents}>
              <button ref={trigger} aria-haspopup="dialog" aria-expanded={contents} aria-label={index}
                onClick={() => { setActive(current.current); onContents(true); }} className="flex min-h-12 items-center gap-1">
                <ListTree className="size-5 shrink-0" aria-hidden="true" />
                <span className="@max-[21rem]:hidden">{index}</span>
                <span className="@min-[21rem]:hidden">{l("Spis", "Topics")}</span>
              </button>
              <Dialog.Portal>
                <Dialog.Backdrop forceRender className="fixed inset-0 z-50 bg-black/45" />
                <Dialog.Popup finalFocus={false} className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] max-w-lg flex-col rounded-t-2xl bg-background text-foreground shadow-xl outline-none">
                  <div className="flex items-center justify-between border-b px-4 py-2">
                    <Dialog.Title className="text-lg font-semibold">{index}</Dialog.Title>
                    <Dialog.Close className="grid size-11 shrink-0 place-items-center" aria-label={l("Zamknij spis", "Close topics")}>
                      <X className="size-5" />
                    </Dialog.Close>
                  </div>
                  <div className="overflow-y-auto overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom))]">
                    {topics.map(({ id, title }) => (
                      <button key={id} aria-current={active === id ? "location" : undefined}
                        className="block min-h-11 w-full border-b px-4 py-3 text-left text-[0.9375rem] [overflow-wrap:anywhere] aria-current:bg-muted aria-current:font-semibold aria-current:text-primary"
                        onClick={() => { destination.current = id; onContents(false); }}>
                        {title}
                      </button>
                    ))}
                  </div>
                </Dialog.Popup>
              </Dialog.Portal>
            </Dialog.Root>
          )}
        </div>
        <div hidden aria-hidden="true" ref={progress} className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary" />
      </div>
      <div ref={scroller} className="overflow-y-auto overscroll-contain">
        <div className="px-[min(1rem,16px)] pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">{children}</div>
      </div>
    </>
  );
}
