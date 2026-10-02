"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Send } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { clock } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { Portrait } from "@/components/field/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, ErrorState } from "@/components/ui/feedback";

interface Conversation {
  id: string;
  updatedAt: string;
  unread: boolean;
  other: { handle: string; name: string; portrait: string };
  last: { body: string; createdAt: string; mine: boolean } | null;
}

interface Message {
  id: string;
  body: string;
  createdAt: string;
  mine: boolean;
  senderHandle: string;
  senderName: string;
  portrait: string;
}

export function Chat({ embedded = false, initialId = null }: { embedded?: boolean; initialId?: string | null }) {
  const me = useMe();
  const queryClient = useQueryClient();
  const [active, setActive] = useState<string | null>(initialId);
  useEffect(() => {
    if (initialId) setActive(initialId);
  }, [initialId]);
  const [handle, setHandle] = useState("");
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);

  const inbox = useQuery({
    queryKey: ["conversations"],
    enabled: Boolean(me.data),
    queryFn: () => api<{ items: Conversation[] }>("/api/messages/conversations"),
    refetchInterval: 4_000,
    refetchIntervalInBackground: false,
  });

  const thread = useQuery({
    queryKey: ["messages", active],
    enabled: Boolean(me.data && active),
    queryFn: () => api<{ items: Message[]; nextCursor: string | null }>(`/api/messages/conversations/${active}`),
    refetchInterval: active ? 3_000 : false,
    refetchIntervalInBackground: false,
  });

  const open = useMutation({
    mutationFn: (nextHandle: string) => api<Conversation>("/api/messages/conversations", { method: "POST", body: { handle: nextHandle.replace(/^@/, "") } }),
    onSuccess: async (conversation) => {
      setHandle("");
      setActive(conversation.id);
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  const send = useMutation({
    mutationFn: (body: string) => api<Message>(`/api/messages/conversations/${active}`, { method: "POST", body: { body } }),
    onSuccess: async () => {
      setDraft("");
      await queryClient.invalidateQueries({ queryKey: ["messages", active] });
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
    },
  });

  useEffect(() => {
    if (!active || !me.data) return;
    void api(`/api/messages/conversations/${active}/read`, { method: "POST" }).then(() => queryClient.invalidateQueries({ queryKey: ["conversations"] }));
  }, [active, me.data, queryClient, thread.data?.items.length]);

  useEffect(() => {
    const node = scroller.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [thread.data?.items.length, active]);

  if (me.isLoading) return <p className="text-sm text-fog-400">Opening messages…</p>;
  if (!me.data) {
    return (
      <EmptyState
        title="Sign in to message someone"
        description="Direct messages are between accounts. People on the map can be reached in the replies under their posts."
        action={
          <ButtonLink href={`/login?next=${embedded ? "/app/messages" : "/messages"}`} size="sm">
            Sign in
          </ButtonLink>
        }
      />
    );
  }

  const selected = inbox.data?.items.find((item) => item.id === active) ?? null;

  return (
    <div className="grid h-[min(72dvh,740px)] overflow-hidden rounded-[16px] border border-ink-700 bg-ink-900/50 md:grid-cols-[18rem_minmax(0,1fr)]">
      <section className={`flex min-h-0 flex-col border-ink-800 md:border-r ${active ? "hidden md:flex" : "flex"}`}>
        <form
          className="flex gap-2 border-b border-ink-800 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (handle.trim()) open.mutate(handle.trim());
          }}
        >
          <input className="field" value={handle} onChange={(event) => setHandle(event.target.value)} placeholder="@handle" aria-label="Message a member by handle" />
          <Button size="sm" type="submit" loading={open.isPending} disabled={handle.trim().length < 3}>
            New
          </Button>
        </form>
        {open.isError && <p className="px-3 pt-2 text-xs text-bad">{errorMessage(open.error)}</p>}
        {inbox.isError && (
          <div className="p-3">
            <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} title="Messages could not be loaded" />
          </div>
        )}
        <ul className="min-h-0 flex-1 overflow-auto">
          {inbox.data?.items.length === 0 && <li className="px-4 py-8 text-sm text-fog-500">No conversations yet. Start one with a member&apos;s handle.</li>}
          {inbox.data?.items.map((conversation) => (
            <li key={conversation.id}>
              <button
                type="button"
                onClick={() => setActive(conversation.id)}
                className={`flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-ink-800 ${active === conversation.id ? "bg-ink-800" : ""}`}
              >
                <Portrait src={conversation.other.portrait} name={conversation.other.name} className="size-9" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-fog-50">{conversation.other.name}</span>
                    {conversation.unread && <span className="size-2 shrink-0 rounded-full bg-ember-400" aria-label="Unread" />}
                  </span>
                  <span className="block truncate text-xs text-fog-500">{conversation.last ? conversation.last.body : "No messages yet"}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className={`min-h-0 flex-col ${active ? "flex" : "hidden md:flex"}`}>
        {selected ? (
          <>
            <header className="flex items-center gap-3 border-b border-ink-800 px-3 py-2.5">
              <button type="button" className="rounded-lg p-1.5 text-fog-300 hover:bg-ink-800 md:hidden" aria-label="Back to conversations" onClick={() => setActive(null)}>
                <ArrowLeft className="size-4" />
              </button>
              <Portrait src={selected.other.portrait} name={selected.other.name} className="size-8" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fog-50">{selected.other.name}</p>
                <p className="truncate text-[11px] text-fog-500">@{selected.other.handle}</p>
              </div>
            </header>
            <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto px-3 py-3">
              {thread.data?.items.map((message) => (
                <div key={message.id} className={`flex max-w-[85%] gap-2 ${message.mine ? "self-end flex-row-reverse" : "self-start"}`}>
                  {!message.mine && <Portrait src={message.portrait} name={message.senderName} className="mt-4 size-7" />}
                  <div className={`rounded-[16px] px-3 py-2 text-sm leading-relaxed ${message.mine ? "bg-ember-400 text-ink-950" : "bg-ink-750 text-fog-50"}`}>
                    <p className="whitespace-pre-wrap">{message.body}</p>
                    <p className={`mt-1 text-[10px] ${message.mine ? "text-ink-800" : "text-fog-500"}`}>
                      <time dateTime={message.createdAt}>{clock(message.createdAt)}</time>
                    </p>
                  </div>
                </div>
              ))}
              {thread.data?.items.length === 0 && <p className="m-auto text-sm text-fog-500">Say hello.</p>}
            </div>
            <form
              className="flex items-end gap-2 border-t border-ink-800 p-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (draft.trim()) send.mutate(draft.trim());
              }}
            >
              <textarea
                className="field max-h-32 min-h-10 resize-none"
                rows={1}
                maxLength={2000}
                value={draft}
                placeholder="Message"
                aria-label="Message"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (draft.trim()) send.mutate(draft.trim());
                  }
                }}
              />
              <Button type="submit" size="sm" aria-label="Send" loading={send.isPending} disabled={draft.trim().length < 1} icon={<Send className="size-3.5" />}>
                Send
              </Button>
            </form>
            {send.isError && <p className="px-3 pb-2 text-xs text-bad">{errorMessage(send.error)}</p>}
          </>
        ) : (
          <div className="m-auto max-w-sm px-6 text-center">
            <p className="font-medium text-fog-100">Choose a conversation</p>
            <p className="mt-1 text-sm text-fog-400">
              Or open someone from the <Link href={embedded ? "/app/community" : "/community"} className="text-signal-300 hover:underline">feed</Link> and reply there.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
