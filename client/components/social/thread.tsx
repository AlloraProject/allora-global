"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { relative } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { socialKeys, useDiscussion } from "@/lib/social";
import { Button, ButtonLink } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { Avatar } from "./avatar";

/** Replies under a discussion, with a composer. Used for meetup chats and group threads. */
export function Thread({ discussionId, placeholder = "Write a reply", emptyText = "No replies yet. Start the conversation." }: { discussionId: string; placeholder?: string; emptyText?: string }) {
  const me = useMe();
  const queryClient = useQueryClient();
  const thread = useDiscussion(discussionId, 8_000);
  const [draft, setDraft] = useState("");
  const send = useMutation({
    mutationFn: () => api(`/api/discussions/${discussionId}/replies`, { method: "POST", body: { body: draft.trim() } }),
    onSuccess: async () => {
      setDraft("");
      await queryClient.invalidateQueries({ queryKey: socialKeys.discussion(discussionId) });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/discussion-replies/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: socialKeys.discussion(discussionId) }),
  });
  const replies = thread.data?.replies ?? [];
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-4">
        {replies.length === 0 && !thread.isLoading && <li className="text-sm text-fog-500">{emptyText}</li>}
        {replies.map((reply) => (
          <li key={reply.id} className="group flex gap-3">
            <Link href={`/app/u/${reply.author.handle}`}>
              <Avatar src={reply.author.portrait} name={reply.author.name} size="md" />
            </Link>
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                <Link href={`/app/u/${reply.author.handle}`} className="font-semibold text-fog-50 hover:underline">
                  {reply.author.name}
                </Link>
                <span className="ml-2 text-xs text-fog-500">{relative(reply.createdAt)}</span>
              </p>
              <p className="mt-0.5 whitespace-pre-line break-words text-sm text-fog-200">{reply.body}</p>
            </div>
            {reply.mine && (
              <button type="button" onClick={() => remove.mutate(reply.id)} className="self-start rounded p-1 text-fog-500 opacity-0 hover:text-bad group-hover:opacity-100" aria-label="Delete reply">
                <Trash2 className="size-3.5" />
              </button>
            )}
          </li>
        ))}
      </ol>
      {me.data?.profile ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim()) send.mutate();
          }}
          className="flex items-end gap-2"
        >
          <Avatar src={me.data.profile.portrait} name={me.data.profile.displayName} size="md" />
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                if (draft.trim()) send.mutate();
              }
            }}
            rows={1}
            maxLength={3000}
            placeholder={placeholder}
            className="field min-h-11 flex-1 resize-none rounded-[14px]"
            aria-label={placeholder}
          />
          <Button type="submit" size="md" loading={send.isPending} disabled={!draft.trim()} icon={<Send className="size-4" />} aria-label="Send" />
        </form>
      ) : (
        <ButtonLink href="/login" size="sm" variant="secondary" className="self-start">
          Sign in to reply
        </ButtonLink>
      )}
      <FormError message={send.error ? errorMessage(send.error) : null} />
    </div>
  );
}
