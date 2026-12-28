"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocalize } from "./reader-locale-provider";

type Preview = { header?: ReactNode; main: HTMLElement; expires: number };
const RecentPages = createContext<Map<string, Preview> | null>(null);
const lifetimeMs = 60_000;
const maxPages = 5;

export function RecentPagesProvider({ account, locale, children }: {
  account?: string;
  locale: string;
  children: ReactNode;
}) {
  const pages = useMemo(() => account ? new Map<string, Preview>() : null, [account, locale]);
  const path = usePathname();
  useLayoutEffect(() => {
    if (path === "/login") pages?.clear();
  }, [pages, path]);
  useLayoutEffect(() => {
    if (!pages) return;
    const clear = () => pages.clear();
    window.addEventListener("pagehide", clear);
    return () => {
      clear();
      window.removeEventListener("pagehide", clear);
    };
  }, [pages]);
  return <RecentPages.Provider value={pages}>{children}</RecentPages.Provider>;
}

function usePageKey() {
  const path = usePathname();
  const search = useSearchParams();
  return path + "?" + search.toString();
}

export function RecentPage({ header, children }: { header?: ReactNode; children: ReactNode }) {
  const pages = useContext(RecentPages);
  const container = useRef<HTMLDivElement>(null);
  const key = usePageKey();
  const current = useRef({ key, header });
  useLayoutEffect(() => {
    current.current = { key, header };
  }, [key, header]);

  useLayoutEffect(() => {
    const main = container.current?.querySelector("main");
    if (!pages || !main) return;
    return () => {
      const { key, header } = current.current;
      pages.delete(key);
      if (document.visibilityState === "hidden") return;

      // Copy the rendered view without re-running effects such as visit tracking.
      const copy = main.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("script, iframe, input[type=hidden], input[type=password], dialog").forEach(node => node.remove());
      copy.querySelectorAll("form").forEach(form => form.reset());
      if (pages.size >= maxPages) pages.delete(pages.keys().next().value!);
      const expires = Date.now() + lifetimeMs;
      pages.set(key, { header, main: copy, expires });
      window.setTimeout(() => {
        if (pages.get(key)?.expires === expires) pages.delete(key);
      }, lifetimeMs);
    };
  }, [pages]);

  return (
    <>
      {header}
      <div className="contents" ref={container}>{children}</div>
    </>
  );
}

// Next still fetches the page normally. Only its loading fallback uses the preview.
export function RecentPreview({ children }: { children: ReactNode }) {
  const pages = useContext(RecentPages);
  const key = usePageKey();
  const l = useLocalize();
  const [preview, setPreview] = useState<Preview>();
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const saved = pages?.get(key);
    setPreview(saved && saved.expires > Date.now() ? saved : undefined);
  }, [key, pages]);
  useLayoutEffect(() => {
    if (preview && container.current) container.current.replaceChildren(preview.main);
  }, [preview]);

  if (!preview) return children;
  return (
    <>
      {preview.header}
      <div role="status" className="fixed inset-x-0 top-0 z-[60] h-0.5 animate-pulse bg-primary">
        <span className="sr-only">{l("Odświeżanie…", "Refreshing…")}</span>
      </div>
      <div className="contents" inert aria-busy="true" ref={container} data-reader-preview="" />
    </>
  );
}
