"use client";

export interface DeskStory {
  id: string;
  title: string;
  place: string;
  source: string;
  url: string | null;
  at: string;
}

/** Broadcast open: a short flash, a wipe, then the lower third settles. */
export function LiveDesk({ story }: { story: DeskStory }) {
  const when = new Date(story.at).toLocaleString(undefined, { hour: "2-digit", minute: "2-digit", month: "short", day: "numeric" });
  return (
    <div key={story.id} className="pointer-events-none absolute inset-0 z-10">
      <div className="tv-flash" />
      <div className="tv-sweep" />
      <div className="tv-open absolute inset-x-3 bottom-3">
        <div className="tv-wipe" />
        <div className="tv-lower mt-1 flex items-end justify-between gap-3 rounded-[2px] bg-ink-950/88 px-3 py-2.5 shadow-[0_12px_40px_rgb(0,0,0,0.45)]">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-fog-300">
              <span className="tv-pip" aria-hidden="true" />
              Live · {story.source}
            </p>
            <p className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-fog-50">{story.title}</p>
            <p className="mt-0.5 truncate text-[11px] text-fog-400">
              {story.place} · {when}
            </p>
          </div>
          {story.url && (
            <a href={story.url} target="_blank" rel="noreferrer" className="pointer-events-auto shrink-0 text-[11px] text-signal-300 hover:underline">
              Source
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
