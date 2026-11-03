"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Check, Handshake, MessageCircle, Plus, X } from "lucide-react";
import { Suspense, useState } from "react";
import type { OfferDto, OfferStatus } from "@allora-global/shared/contracts";
import { GUILD_MODES, MODE_LABELS, type GuildMode } from "@allora-global/shared/domain";
import { SCENES, US_STATES } from "@allora-global/shared/social";
import { api, errorMessage } from "@/lib/api";
import { relative } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useOfferBoard, useOfferInbox } from "@/lib/social";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { SkeletonList } from "@/components/ui/feedback";
import { Field, FormError, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { Avatar } from "@/components/social/avatar";
import { OfferCard } from "@/components/social/cards";
import { EmptyArt, PageHero, SearchInput, SectionTitle, Segmented } from "@/components/social/layout";
import { OfferDialog } from "@/components/social/offer-dialog";

type Tab = "board" | "inbox" | "posts";

const STATUS: Record<OfferStatus, { label: string; tone: string }> = {
  open: { label: "Open", tone: "bg-sky-500/15 text-sky-200" },
  accepted: { label: "Accepted", tone: "bg-signal-400/15 text-signal-200" },
  declined: { label: "Declined", tone: "bg-bad/15 text-bad" },
  withdrawn: { label: "Withdrawn", tone: "bg-ink-700 text-fog-300" },
  closed: { label: "Closed", tone: "bg-ink-700 text-fog-300" },
};

function StatusPill({ status }: { status: OfferStatus }) {
  return <span className={clsx("rounded-full px-2.5 py-1 text-[11px] font-semibold", STATUS[status].tone)}>{STATUS[status].label}</span>;
}

function ReplyDialog({ offer, onClose }: { offer: OfferDto | null; onClose: () => void }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const respond = useMutation({
    mutationFn: () => api<{ conversationId: string }>(`/api/offers/${offer!.id}/respond`, { method: "POST", body: { message: message.trim() } }),
    onSuccess: ({ conversationId }) => {
      setMessage("");
      onClose();
      router.push(`/app/messages?c=${conversationId}`);
    },
  });
  return (
    <Dialog
      open={Boolean(offer)}
      onClose={onClose}
      title={offer ? `Reply to ${offer.from.name}` : ""}
      description={offer ? `"${offer.title}". Your message opens a private chat.` : undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={<MessageCircle className="size-4" />} loading={respond.isPending} disabled={!message.trim()} onClick={() => respond.mutate()}>
            Send
          </Button>
        </>
      }
    >
      <Field label="Message">{(a) => <Textarea {...a} rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={offer?.kind === "offer" ? "I'd love this. When works for you?" : "I can help. Here's what I've got…"} />}</Field>
      <FormError message={respond.error ? errorMessage(respond.error) : null} />
    </Dialog>
  );
}

function Board({ onReply, onNew, signedIn }: { onReply: (offer: OfferDto) => void; onNew: () => void; signedIn: boolean }) {
  const [kind, setKind] = useState<"all" | "offer" | "request">("all");
  const [mode, setMode] = useState<GuildMode | null>(null);
  const [state, setState] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const board = useOfferBoard({ kind: kind === "all" ? undefined : kind, mode: mode ?? undefined, state: state || undefined, q: q || undefined, page });
  const queryClient = useQueryClient();
  const toast = useToast();
  const close = useMutation({
    mutationFn: (id: string) => api(`/api/offers/${id}/close`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["offers"] }),
    onError: (error) => toast.push({ tone: "error", title: "Could not close", description: errorMessage(error) }),
  });
  return (
    <div>
      <div className="mb-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="Type"
            value={kind}
            onChange={(value) => { setKind(value); setPage(1); }}
            items={[
              { value: "all", label: "Everything" },
              { value: "offer", label: "Offering" },
              { value: "request", label: "Looking for" },
            ]}
          />
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={q} onChange={(value) => { setQ(value); setPage(1); }} placeholder="Search the board" className="w-64" />
            <select value={state} onChange={(event) => { setState(event.target.value); setPage(1); }} className="field h-11 w-auto rounded-full py-0" aria-label="State">
              <option value="">All states</option>
              {US_STATES.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setMode(null); setPage(1); }} className={clsx("rounded-full border px-3 py-1.5 text-sm", mode === null ? "border-fog-50 bg-fog-50 text-ink-950" : "border-ink-600 text-fog-300 hover:text-fog-50")}>
            All kinds
          </button>
          {GUILD_MODES.map((value) => (
            <button key={value} type="button" onClick={() => { setMode(value); setPage(1); }} className={clsx("rounded-full border px-3 py-1.5 text-sm", mode === value ? "border-fog-50 bg-fog-50 text-ink-950" : "border-ink-600 text-fog-300 hover:text-fog-50")}>
              {MODE_LABELS[value]}
            </button>
          ))}
        </div>
      </div>
      {board.isLoading && <SkeletonList rows={3} />}
      {board.data?.items.length === 0 && <EmptyArt art="ticket" title="Nothing here yet" description="Be the first: offer a skill, or ask for the partner you need." />}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {board.data?.items.map((offer) => (
          <OfferCard
            key={offer.id}
            offer={offer}
            action={
              offer.mine ? (
                <Button size="sm" variant="ghost" loading={close.isPending && close.variables === offer.id} onClick={() => close.mutate(offer.id)}>
                  Close
                </Button>
              ) : !signedIn ? (
                <ButtonLink href="/login?next=/app/offers" size="sm" variant="secondary">
                  Sign in to reply
                </ButtonLink>
              ) : offer.isShowcase ? (
                <button type="button" onClick={onNew} className="text-xs text-signal-300 hover:underline" title="Showcase members don't take replies">
                  Post your own
                </button>
              ) : (
                <Button size="sm" variant="secondary" icon={<MessageCircle className="size-3.5" />} onClick={() => onReply(offer)}>
                  Reply
                </Button>
              )
            }
          />
        ))}
      </div>
      <div className="mt-8 flex justify-center gap-3">
        {page > 1 && (
          <Button variant="secondary" onClick={() => setPage(page - 1)}>
            Previous
          </Button>
        )}
        {board.data?.hasMore && (
          <Button variant="secondary" onClick={() => setPage(page + 1)}>
            More
          </Button>
        )}
      </div>
    </div>
  );
}

function DirectRow({ offer, incoming }: { offer: OfferDto; incoming: boolean }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const router = useRouter();
  const other = incoming ? offer.from : offer.to;
  const answer = useMutation({
    mutationFn: (verb: "accept" | "decline") => api<OfferDto>(`/api/offers/${offer.id}/${verb}`, { method: "POST" }),
    onSuccess: async (result, verb) => {
      await queryClient.invalidateQueries({ queryKey: ["offers"] });
      if (verb === "accept" && result.conversationId) router.push(`/app/messages?c=${result.conversationId}`);
      else toast.push({ tone: "success", title: verb === "accept" ? "Accepted" : "Declined" });
    },
    onError: (error) => toast.push({ tone: "error", title: "Could not answer", description: errorMessage(error) }),
  });
  return (
    <div className="card flex flex-wrap items-start gap-4 p-4">
      {other && (
        <Link href={`/app/u/${other.handle}`}>
          <Avatar src={other.portrait} name={other.name} size="lg" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs text-fog-400">
          {incoming ? (
            <>
              <span className="font-semibold text-fog-100">{offer.from.name}</span> {offer.kind === "offer" ? "offered you" : "asked you for"}
            </>
          ) : (
            <>
              You {offer.kind === "offer" ? "offered" : "asked"} <span className="font-semibold text-fog-100">{other?.name ?? "someone"}</span>
            </>
          )}
          <span className="ml-2 text-fog-500">{relative(offer.createdAt)}</span>
        </p>
        <p className="mt-1 font-display text-lg font-semibold text-fog-50">{offer.title}</p>
        {offer.body && <p className="mt-1 text-sm text-fog-300">{offer.body}</p>}
        <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-fog-400">
          {offer.whenText && <span>{offer.whenText}</span>}
          {offer.price && <span className="text-fog-200">{offer.price}</span>}
          {offer.placeLabel && <span>{offer.placeLabel}</span>}
        </p>
      </div>
      <div className="flex flex-col items-end gap-2">
        <StatusPill status={offer.status} />
        {incoming && offer.status === "open" && (
          <span className="flex gap-2">
            <Button size="sm" variant="signal" icon={<Check className="size-4" />} loading={answer.isPending && answer.variables === "accept"} onClick={() => answer.mutate("accept")}>
              Accept
            </Button>
            <Button size="sm" variant="ghost" icon={<X className="size-4" />} loading={answer.isPending && answer.variables === "decline"} onClick={() => answer.mutate("decline")}>
              Decline
            </Button>
          </span>
        )}
        {offer.conversationId && (
          <ButtonLink href={`/app/messages?c=${offer.conversationId}`} size="sm" variant="secondary" icon={<MessageCircle className="size-3.5" />}>
            Open chat
          </ButtonLink>
        )}
      </div>
    </div>
  );
}

function Inbox() {
  const inbox = useOfferInbox();
  if (inbox.isLoading) return <SkeletonList rows={3} />;
  const incoming = inbox.data?.incoming ?? [];
  const outgoing = inbox.data?.outgoing ?? [];
  return (
    <div className="flex flex-col gap-10">
      <section>
        <SectionTitle title="Sent to you" description="Direct offers and requests from people on the platform." />
        {incoming.length === 0 ? <p className="text-sm text-fog-500">Nothing yet. People can send you offers from your profile.</p> : <div className="flex flex-col gap-3">{incoming.map((offer) => <DirectRow key={offer.id} offer={offer} incoming />)}</div>}
      </section>
      <section>
        <SectionTitle title="You sent" />
        {outgoing.length === 0 ? <p className="text-sm text-fog-500">Open someone&apos;s profile and tap “Make an offer”.</p> : <div className="flex flex-col gap-3">{outgoing.map((offer) => <DirectRow key={offer.id} offer={offer} incoming={false} />)}</div>}
      </section>
    </div>
  );
}

function MyPosts({ onNew }: { onNew: () => void }) {
  const inbox = useOfferInbox();
  const queryClient = useQueryClient();
  const close = useMutation({
    mutationFn: (id: string) => api(`/api/offers/${id}/close`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["offers"] }),
  });
  if (inbox.isLoading) return <SkeletonList rows={3} />;
  const posts = inbox.data?.posts ?? [];
  if (posts.length === 0) return <EmptyArt art="ticket" title="You haven't posted yet" description="Offer a skill or ask for what you need. Replies arrive as private messages." action={<Button onClick={onNew}>Post something</Button>} />;
  return (
    <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
      {posts.map((offer) => (
        <OfferCard
          key={offer.id}
          offer={offer}
          action={
            offer.status === "open" ? (
              <Button size="sm" variant="ghost" loading={close.isPending && close.variables === offer.id} onClick={() => close.mutate(offer.id)}>
                Close
              </Button>
            ) : (
              <StatusPill status={offer.status} />
            )
          }
        />
      ))}
    </div>
  );
}

function Offers() {
  const me = useMe();
  const params = useSearchParams();
  const router = useRouter();
  const signedIn = Boolean(me.data?.profile);
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "board");
  const [composing, setComposing] = useState(params.get("new") === "1");
  const [replyTo, setReplyTo] = useState<OfferDto | null>(null);
  const inbox = useOfferInbox(signedIn);
  const waiting = (inbox.data?.incoming ?? []).filter((offer) => offer.status === "open").length;
  return (
    <div>
      <PageHero
        eyebrow="Offers"
        title={<>Offer what you know. <span className="text-gradient">Ask for what you need.</span></>}
        description="A tennis partner, a guitar lesson, a spare seat in the car, a second pair of eyes on your pitch. Post it, and answers arrive as private messages."
        image={SCENES.build}
        actions={
          signedIn ? (
            <Button size="lg" icon={<Plus className="size-5" />} onClick={() => setComposing(true)}>
              Post an offer or request
            </Button>
          ) : (
            <ButtonLink href="/register" size="lg" icon={<Handshake className="size-5" />}>
              Join to post
            </ButtonLink>
          )
        }
      />
      {signedIn && (
        <div className="mb-6">
          <Segmented
            label="Offers sections"
            value={tab}
            onChange={(value) => { setTab(value); router.replace(value === "board" ? "/app/offers" : `/app/offers?tab=${value}`); }}
            items={[
              { value: "board", label: "Board" },
              { value: "inbox", label: <span className="flex items-center gap-1.5">Inbox {waiting > 0 && <span className="rounded-full bg-ember-400 px-1.5 text-[10px] font-bold text-ink-950">{waiting}</span>}</span> },
              { value: "posts", label: "My posts" },
            ]}
          />
        </div>
      )}
      {tab === "board" && <Board onReply={setReplyTo} onNew={() => setComposing(true)} signedIn={signedIn} />}
      {tab === "inbox" && signedIn && <Inbox />}
      {tab === "posts" && signedIn && <MyPosts onNew={() => setComposing(true)} />}
      <OfferDialog open={composing} onClose={() => setComposing(false)} />
      <ReplyDialog offer={replyTo} onClose={() => setReplyTo(null)} />
    </div>
  );
}

export default function OffersPage() {
  return (
    <Suspense fallback={<SkeletonList rows={3} />}>
      <Offers />
    </Suspense>
  );
}
