"use client";
import { useState } from "react";
import { useLocalize } from "./reader-locale-provider";
import type { Channel } from "@/lib/today-sources";
import type { SourceDiscoveryProposal } from "@/lib/source-discovery";
import { readerFeedForCategory, READER_FEEDS } from "@/lib/feed-categories";

const endpoint = "/api/today/sources";
const btn = "rounded-lg border bg-background px-3 py-2 text-sm hover:bg-muted";
type State = Pick<Channel, "selectionMode" | "enabled" | "muted">;
type Change = { id: string; before: State; after: State };
export function TodaySources() {
  const l = useLocalize();
  const [open, setOpen] = useState(false);
  const [sources, setSources] = useState<Channel[]>([]);
  const [text, setText] = useState(""),
    [section, setSection] = useState("");
  const [url, setUrl] = useState(""),
    [proposal, setProposal] = useState<SourceDiscoveryProposal>();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [undo, setUndo] = useState<Change>();
  async function request(body?: object) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (body) {
        const r = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!r.ok) throw Error();
        if ("action" in body && body.action === "discover") {
          setProposal(await r.json());
          return;
        }
        if ("before" in body) {
          const { id, before, after } = body as Change;
          setUndo({ id, before: after, after: before });
        }
        if ("action" in body && body.action === "confirm") {
          setText(proposal?.name ?? "");
          setSection("");
          setProposal(undefined);
          setUrl("");
        }
        setMessage(l("Zapisano. Zmiana od następnego pobrania.", "Saved for the next fetch."));
      }
      const response = await fetch(endpoint);
      if (!response.ok) throw Error();
      setSources(await response.json());
    } catch {
      setMessage(
        l(
          "Nie udało się potwierdzić kanału lub jego stanu. Otwórz panel ponownie.",
          "Cannot verify channel or state. Reopen this panel.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={open ? "w-full" : ""}>
      <button
        className={btn}
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open) void request();
        }}
      >
        {l("Moje źródła", "My sources")}
      </button>
      {open && (
        <fieldset disabled={busy} className="mt-3 grid min-w-0 gap-3 rounded-xl border p-3 text-sm">
          <p>
            {l(
              "Zmiany są wspólne dla operatorów i dotyczą kolejnego pobrania. Oceny są prywatne.",
              "Changes affect all operators starting with the next fetch. Feedback is private.",
            )}
          </p>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void request({ action: "discover", url });
            }}
          >
            <input
              className="min-w-0 flex-1 rounded border p-2"
              type="url"
              required
              placeholder={l("Adres strony lub artykułu", "Site or article URL")}
              value={url}
              onChange={(e) => {
                setProposal(undefined);
                setUrl(e.target.value);
              }}
            />
            <button className={btn}>{l("Sprawdź RSS", "Check RSS")}</button>
          </form>
          {proposal && (
            <div className="grid gap-2 break-all">
              <strong>
                {proposal.name} · {proposal.language}
              </strong>
              {proposal.feedUrl}
              {proposal.headlines?.map((t) => <p key={t}>{t}</p>)}
              {proposal.alreadyExists ? (
                <button
                  className={btn}
                  onClick={() => setText(sources.find((s) => s.url === proposal.feedUrl)?.name ?? proposal.name)}
                >
                  {l("Pokaż istniejące", "Show existing")}
                </button>
              ) : (
                <button
                  className={btn}
                  onClick={() => request({ action: "confirm", input: { ...proposal, rawUrl: url } })}
                >
                  {l("Dodaj wyłączone", "Add disabled")}
                </button>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              className="min-w-0 flex-1 rounded border p-2"
              placeholder={l("Szukaj źródła", "Find a source")}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <select
              className={btn}
              aria-label={l("Dział", "Section")}
              value={section}
              onChange={(e) => setSection(e.target.value)}
            >
              {READER_FEEDS.map((f) => (
                <option key={f.id} value={f.id === "all" ? "" : f.id}>
                  {l(f.label, f.id)}
                </option>
              ))}
            </select>
          </div>
          <div role="status">
            {busy ? l("Wczytuję…", "Loading…") : message}{" "}
            {undo && (
              <button className={btn} onClick={() => request(undo)}>
                {l("Cofnij", "Undo")}
              </button>
            )}
          </div>
          <div className="max-h-96 overflow-auto">
            {sources
              .filter(
                (s) =>
                  (!section || readerFeedForCategory(s.category) === section) &&
                  s.name.toLowerCase().includes(text.toLowerCase()),
              )
              .map((s) => {
                const before = { selectionMode: s.selectionMode, enabled: s.enabled, muted: s.muted };
                const change = (patch: Partial<State>) => request({ id: s.id, before, after: { ...before, ...patch } });
                return (
                  <details key={s.id} className="border-t py-2">
                    <summary className="cursor-pointer py-1">
                      {s.suggestion ? "★ " : ""}
                      {s.name} ·{" "}
                      {s.selectionMode === "blocked"
                        ? l("Zablokowane", "Blocked")
                        : s.selectionMode === "always_on"
                          ? l("Przypięte", "Pinned")
                          : "Auto"}{" "}
                      · {s.enabled ? l("Włączone", "Enabled") : l("Wyłączone", "Disabled")}
                    </summary>
                    <p>
                      {s.runs < 3
                        ? l("Zbieram dane", "Collecting data")
                        : l(
                            "Tematy / potwierdzenia / ponowne wystąpienia / błędy",
                            "Stories / confirmations / repeats / errors",
                          ) +
                          " " +
                          [s.unique, s.confirm, s.repeat, s.errors].join(" / ")}{" "}
                      · {l("Ostatni sukces", "Last success")} {s.last?.slice(0, 10) ?? "—"}
                    </p>
                    {s.examples.map((t) => (
                      <p key={t}>· {t}</p>
                    ))}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {s.suggestion && (
                        <>
                          <p className="w-full">
                            {s.suggestion.action === "add"
                              ? l("Propozycja włączenia", "Consider enabling")
                              : l("Propozycja wstrzymania", "Consider pausing")}{" "}
                            · {s.suggestion.reasons.join(", ")}
                          </p>
                          <button className={btn} onClick={() => change({ enabled: s.suggestion?.action === "add" })}>
                            {l("Zastosuj", "Apply")}
                          </button>
                          <button
                            className={btn}
                            onClick={() => request({ action: "dismiss", id: s.suggestion?.decisionId })}
                          >
                            {l("Pomiń", "Skip")}
                          </button>
                          <button className={btn} onClick={() => change({ muted: true })}>
                            {l("Nie proponuj ponownie", "Never suggest again")}
                          </button>
                        </>
                      )}
                      {s.muted && (
                        <button className={btn} onClick={() => change({ muted: false })}>
                          {l("Przywróć propozycje", "Restore suggestions")}
                        </button>
                      )}
                      <button
                        className={btn}
                        onClick={() =>
                          change({ enabled: !s.enabled, selectionMode: s.enabled ? "blocked" : "always_on" })
                        }
                      >
                        {s.enabled ? l("Zablokuj", "Block") : l("Włącz i przypnij", "Enable and pin")}
                      </button>
                      {s.selectionMode !== "auto" && (
                        <button className={btn} onClick={() => change({ selectionMode: "auto" })}>
                          {l("Zezwól na automatyczny dobór", "Allow automatic selection")}
                        </button>
                      )}
                    </div>
                  </details>
                );
              })}
          </div>
        </fieldset>
      )}
    </div>
  );
}
