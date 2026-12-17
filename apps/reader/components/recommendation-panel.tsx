"use client";

import { Dialog } from "@base-ui/react/dialog";
import { SlidersHorizontal, X } from "lucide-react";
import { useRef, useState } from "react";
import { useLocalize } from "./reader-locale-provider";

type Choice = "more" | "less";
type Props = {
  sources: Map<string, string>;
  votes: Record<string, string>;
  pending: boolean;
  message: string;
  onVote: (reason: string, value: Choice, sourceId?: string) => void;
};

export function Recommendations({ sources, votes, pending, message, onVote }: Props) {
  const l = useLocalize();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const title = l("Dostosuj rekomendacje", "Adjust recommendations");

  function choice(reason: string, value: Choice, text: string, sourceId?: string) {
    const active = votes[sourceId ?? reason] === value;
    return (
      <button
        type="button"
        aria-label={sourceId ? text + " · " + sources.get(sourceId) : undefined}
        aria-pressed={active}
        aria-disabled={pending}
        onClick={() => { if (!pending) onVote(reason, value, sourceId); }}
        className="min-h-11 min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-disabled:opacity-70"
      >
        {text}
      </button>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <button ref={trigger} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}
        className="flex min-h-11 justify-self-start items-center gap-1.5 rounded-lg text-[0.8125rem] font-medium text-primary hover:bg-muted">
        <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
        {title}
      </button>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/45" />
        <Dialog.Popup finalFocus={trigger}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] max-w-lg flex-col rounded-t-2xl bg-background shadow-xl outline-none [overflow-wrap:anywhere] motion-safe:transition-transform data-[ending-style]:translate-y-full data-[starting-style]:translate-y-full">
          <div className="flex items-center gap-2 border-b py-2 pl-4 pr-2">
            <Dialog.Title className="mr-auto text-lg font-semibold leading-tight">{title}</Dialog.Title>
            <Dialog.Close className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-muted" aria-label={l("Zamknij", "Close")}>
              <X className="size-5" />
            </Dialog.Close>
          </div>
          <div className="grid grid-cols-1 gap-5 overflow-y-auto overscroll-contain p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
            <Dialog.Description className="text-sm text-muted-foreground">
              {l("Dotknij ponownie, aby cofnąć wybór.", "Select again to undo.")}
            </Dialog.Description>
            <div className="grid grid-cols-1 gap-2">
              {choice("topic", "more", l("Więcej podobnych tematów", "More similar topics"))}
              {choice("topic", "less", l("Mniej podobnych tematów", "Fewer similar topics"))}
            </div>
            {[...sources].map(([id, name]) => (
              <div key={id}>
                <h3 className="mb-2 text-sm font-semibold">{name}</h3>
                <div className="flex flex-wrap gap-2">
                  {choice("source", "more", l("Częściej", "More often"), id)}
                  {choice("source", "less", l("Rzadziej", "Less often"), id)}
                </div>
              </div>
            ))}
            <div className="grid grid-cols-1 gap-2 border-t pt-4">
              {choice("repetitive", "less", l("To powtórka", "Repetitive story"))}
              {choice("quality", "less", l("Materiał niskiej jakości", "Low-quality material"))}
            </div>
          </div>
          {message && <p role="status" className="border-t px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-sm">{message}</p>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
