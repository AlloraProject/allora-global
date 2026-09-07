"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, MessageCircle, Trash2 } from "lucide-react";
import { PORTRAIT_FILES, portraitUrl } from "@allora-global/shared/field";
import { api, errorMessage } from "@/lib/api";
import { relative } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { Portrait } from "@/components/field/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { Field, Textarea } from "@/components/ui/form";
import { Tabs } from "@/components/ui/tabs";

export interface FeedItem {
  id: string;
  authorName: string;
  authorHandle: string;
  portrait: string;
  body: string;
  stateName: string | null;
  city: string | null;
  createdAt: string;
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  mine: boolean;
}

interface FeedPage {
  sort: "top" | "latest";
  items: FeedItem[];
  nextCursor: string | null;
}

interface CommentItem {
  id: string;
  authorName: string;
  authorHandle: string;
  portrait: string;
  body: string;
  createdAt: string;
  mine: boolean;
}

export function Feed({ embedded = false }: { embedded?: boolean }) {
  const me = useMe();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<"top" | "latest">("top");
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [pages, setPages] = useState<FeedItem[]>([]);
  const [body, setBody] = useState("");
  const [picking, setPicking] = useState(false);
  const feed = useQuery({
    queryKey: ["feed", sort, cursor ?? ""],
    queryFn: () => {
      const params = new URLSearchParams({ sort, limit: "12" });
      if (cursor) params.set("cursor", cursor);
      return api<FeedPage>(`/api/community/feed?${params.toString()}`);
    },
  });

  const items = cursor ? [...pages, ...(feed.data?.items ?? [])] : (feed.data?.items ?? []);

  const publish = useMutation({
    mutationFn: () => api<FeedItem>("/api/community/posts", { method: "POST", body: { body } }),
    onSuccess: async () => {
      setBody("");
      setCursor(undefined);
      setPages([]);
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });

  const choosePortrait = useMutation({
    mutationFn: (file: string) => api<{ portrait: string }>("/api/me/portrait", { method: "PUT", body: { file } }),
    onSuccess: async () => {
      setPicking(false);
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });

  const viewerPortrait = me.data?.profile?.portrait;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          label="Feed"
          value={sort}
          onChange={(value) => {
            setSort(value);
            setCursor(undefined);
            setPages([]);
          }}
          items={[
            { value: "top", label: "For you" },
            { value: "latest", label: "Latest" },
          ]}
        />
        <Link href={embedded ? "/app/messages" : "/messages"} className="text-sm text-signal-300 hover:underline">
          Messages
        </Link>
      </div>
      <p className="text-xs text-fog-500">
        {sort === "top" ? "For you ranks the last three weeks by replies and likes, with newer posts weighted higher." : "Latest is the feed in the order it was written."}
      </p>
      {me.data ? (
        <section className="social-card panel p-4">
          <div className="flex gap-3">
            <button type="button" className="shrink-0 rounded-full" onClick={() => setPicking(true)} aria-label="Choose your portrait">
              <Portrait src={viewerPortrait ?? ""} name={me.data.profile?.displayName ?? me.data.user.name} />
            </button>
            <div className="min-w-0 flex-1">
              <Field label="Post">
                {(props) => (
                  <Textarea
                    {...props}
                    rows={3}
                    maxLength={2000}
                    value={body}
                    placeholder="What are you gathering, and what do you still need?"
                    onChange={(event) => setBody(event.target.value)}
                  />
                )}
              </Field>
              <div className="mt-3 flex items-center gap-3">
                <Button onClick={() => publish.mutate()} loading={publish.isPending} disabled={body.trim().length < 1}>
                  Post
                </Button>
                <span className="num text-[11px] text-fog-500">{body.trim().length}/2000</span>
                {publish.isError && <span className="text-xs text-bad">{errorMessage(publish.error)}</span>}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="panel flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-fog-300">Sign in to post, reply, and keep a portrait.</p>
          <ButtonLink href="/login?next=/community" size="sm">
            Sign in
          </ButtonLink>
        </section>
      )}
      {feed.isError && <ErrorState error={feed.error} onRetry={() => void feed.refetch()} title="The feed could not be loaded" />}
      {feed.isLoading && <p className="text-sm text-fog-400">Loading the feed…</p>}
      {!feed.isLoading && items.length === 0 && (
        <EmptyState title="Nothing here yet" description="The first posts are introductions from people on the map. Yours will sit with them." />
      )}
      <ul className="flex flex-col gap-3">
        {items.map((post, index) => (
          <FeedCard key={post.id} post={post} index={index} signedIn={Boolean(me.data)} />
        ))}
      </ul>
      {feed.data?.nextCursor && (
        <Button
          variant="secondary"
          onClick={() => {
            setPages(items);
            setCursor(feed.data?.nextCursor ?? undefined);
          }}
          loading={feed.isFetching && Boolean(cursor)}
        >
          More posts
        </Button>
      )}
      <Dialog open={picking} onClose={() => setPicking(false)} title="Choose a portrait" description="These are photographs from the portrait library. Pick the one you want on your posts.">
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {PORTRAIT_FILES.map((file) => (
            <button key={file} type="button" className="overflow-hidden rounded-full ring-1 ring-white/10 hover:ring-signal-300" onClick={() => choosePortrait.mutate(file)}>
              <img src={portraitUrl(file)} alt="" className="size-full aspect-square object-cover" />
            </button>
          ))}
        </div>
        {choosePortrait.isError && <p className="mt-3 text-xs text-bad">{errorMessage(choosePortrait.error)}</p>}
      </Dialog>
    </div>
  );
}

function FeedCard({ post, index, signedIn }: { post: FeedItem; index: number; signedIn: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const where = [post.city, post.stateName].filter(Boolean).join(", ");
  const like = useMutation({
    mutationFn: () => api<{ liked: boolean; likeCount: number }>(`/api/community/posts/${post.id}/likes`, { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["feed"] }),
  });
  const remove = useMutation({
    mutationFn: () => api(`/api/community/posts/${post.id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["feed"] }),
  });
  const comments = useQuery({
    queryKey: ["comments", post.id],
    enabled: open,
    queryFn: () => api<{ items: CommentItem[] }>(`/api/community/posts/${post.id}/comments`),
  });
  const reply = useMutation({
    mutationFn: () => api<CommentItem>(`/api/community/posts/${post.id}/comments`, { method: "POST", body: { body: draft } }),
    onSuccess: async () => {
      setDraft("");
      await queryClient.invalidateQueries({ queryKey: ["comments", post.id] });
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });
  const removeComment = useMutation({
    mutationFn: (id: string) => api(`/api/community/comments/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["comments", post.id] });
      await queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
  });

  return (
    <li id={`post-${post.id}`} className="social-card panel p-4" style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
      <div className="flex gap-3">
        <Portrait src={post.portrait} name={post.authorName} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-sm font-medium text-fog-50">
              {post.authorName} <span className="font-normal text-fog-500">@{post.authorHandle}</span>
            </p>
            <time className="shrink-0 text-[11px] text-fog-500" dateTime={post.createdAt}>
              {relative(post.createdAt)}
            </time>
          </div>
          {where && <p className="text-[11px] text-fog-500">{where}</p>}
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-fog-100">{post.body}</p>
          <div className="mt-3 flex items-center gap-1">
            <button
              type="button"
              aria-pressed={post.likedByMe}
              disabled={!signedIn || like.isPending}
              onClick={() => like.mutate()}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${post.likedByMe ? "bg-ember-400/15 text-ember-200" : "text-fog-400 hover:bg-ink-800 hover:text-fog-100"}`}
            >
              <Heart className={`size-3.5 ${post.likedByMe ? "fill-current" : ""}`} />
              <span className="num">{post.likeCount}</span>
              <span className="sr-only">likes</span>
            </button>
            <button type="button" onClick={() => setOpen((value) => !value)} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs text-fog-400 hover:bg-ink-800 hover:text-fog-100" aria-expanded={open}>
              <MessageCircle className="size-3.5" />
              <span className="num">{post.commentCount}</span>
              <span className="sr-only">replies</span>
            </button>
            <button
              type="button"
              className="rounded-full px-2.5 py-1 text-xs text-fog-400 hover:bg-ink-800 hover:text-fog-100"
              onClick={() => void navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#post-${post.id}`)}
            >
              Copy link
            </button>
            {post.mine && (
              <button type="button" className="ml-auto rounded-full p-1.5 text-fog-500 hover:bg-ink-800 hover:text-bad" aria-label="Delete post" onClick={() => remove.mutate()}>
                <Trash2 className="size-3.5" />
              </button>
            )}
          </div>
          {like.isError && <p className="mt-2 text-xs text-bad">{errorMessage(like.error)}</p>}
          {open && (
            <div className="mt-3 border-t border-ink-750 pt-3">
              {comments.isLoading && <p className="text-xs text-fog-500">Loading replies…</p>}
              <ul className="flex flex-col gap-3">
                {comments.data?.items.map((comment) => (
                  <li key={comment.id} className="flex gap-2">
                    <Portrait src={comment.portrait} name={comment.authorName} className="size-7" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-fog-300">
                        <span className="font-medium text-fog-100">{comment.authorName}</span> @{comment.authorHandle}
                        <span className="text-fog-500"> · {relative(comment.createdAt)}</span>
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm text-fog-100">{comment.body}</p>
                    </div>
                    {comment.mine && (
                      <button type="button" aria-label="Delete reply" className="text-fog-500 hover:text-bad" onClick={() => removeComment.mutate(comment.id)}>
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {signedIn ? (
                <form
                  className="mt-3 flex gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (draft.trim()) reply.mutate();
                  }}
                >
                  <input className="field" maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Write a reply" aria-label="Reply" />
                  <Button size="sm" type="submit" loading={reply.isPending} disabled={draft.trim().length < 1}>
                    Reply
                  </Button>
                </form>
              ) : (
                <p className="mt-3 text-xs text-fog-500">Sign in to reply.</p>
              )}
              {reply.isError && <p className="mt-2 text-xs text-bad">{errorMessage(reply.error)}</p>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
