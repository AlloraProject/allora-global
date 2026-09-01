"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { DEMO_PEOPLE, DEMO_POSTS, personById } from "@/lib/demo-field";
import { when } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { Portrait } from "@/components/field/avatar";
import { Button } from "@/components/ui/button";
import { SimulatedTag } from "@/components/ui/badges";
import { Notice } from "@/components/ui/feedback";
import { Field, FormError, Textarea } from "@/components/ui/form";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";

interface MemberPost {
  id: string;
  authorName: string;
  authorHandle: string;
  body: string;
  stateName: string | null;
  createdAt: string;
  isSimulated: false;
}

export default function CommunityPage() {
  const me = useMe();
  const queryClient = useQueryClient();
  const posts = useQuery({
    queryKey: ["community", "posts"],
    queryFn: () => api<{ items: MemberPost[] }>("/api/community/posts"),
  });
  const [body, setBody] = useState("");
  const publish = useMutation({
    mutationFn: () => api<MemberPost>("/api/community/posts", { method: "POST", body: { body } }),
    onSuccess: async () => {
      setBody("");
      await queryClient.invalidateQueries({ queryKey: ["community", "posts"] });
    },
  });
  const board = [...DEMO_PEOPLE].sort((a, b) => b.score - a.score);

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-10 md:px-6">
      <PageHeader
        eyebrow="Sample field"
        title="Feed and sample leaderboard"
        description="The sample posts and the ranking are fixtures. Posts from signed-in people are stored with the account and are labeled as theirs."
      />
      <Notice tone="sim" title="Two kinds of posts">
        Cards with the simulated tag were written for this demo. They are not from real people. A post without that tag was saved by a signed-in account.
      </Notice>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_20rem]">
        <div className="flex flex-col gap-4">
          {me.data && (
            <Panel>
              <PanelHeader title="Write a post" description="Saved to your account. It does not mint anything and it does not share your location." />
              <Field label="Post">
                {(props) => <Textarea {...props} rows={3} maxLength={500} value={body} onChange={(event) => setBody(event.target.value)} />}
              </Field>
              <div className="mt-3 flex items-center gap-3">
                <Button onClick={() => publish.mutate()} loading={publish.isPending} disabled={body.trim().length < 1}>
                  Post
                </Button>
                <FormError message={publish.error ? errorMessage(publish.error) : null} />
              </div>
            </Panel>
          )}
          <ul className="flex flex-col gap-3">
            {posts.data?.items.map((post) => (
              <li key={post.id} className="panel flex gap-3 p-4">
                <Portrait seed={post.authorHandle} />
                <div>
                  <p className="text-sm font-medium text-fog-50">
                    {post.authorName} <span className="text-fog-500">@{post.authorHandle}</span>
                  </p>
                  <p className="mt-1 text-sm text-fog-200">{post.body}</p>
                  <p className="mt-1 text-[11px] text-fog-500">{when(post.createdAt)}{post.stateName ? ` · ${post.stateName}` : ""}</p>
                </div>
              </li>
            ))}
            {DEMO_POSTS.map((post) => {
              const person = personById(post.personId);
              if (!person) return null;
              return (
                <li key={post.id} className="panel flex gap-3 p-4">
                  <Portrait seed={person.id} />
                  <div>
                    <p className="text-sm font-medium text-fog-50">
                      {person.name} <span className="text-fog-500">@{person.handle}</span> <SimulatedTag label="Sample" />
                    </p>
                    <p className="mt-1 text-sm text-fog-200">{post.text}</p>
                    <p className="mt-1 text-[11px] text-fog-500">{person.state} · sample post</p>
                  </div>
                </li>
              );
            })}
          </ul>
          {posts.error && <p className="text-sm text-warn">Account posts could not be loaded. The sample posts above are still fixtures.</p>}
        </div>
        <Panel>
          <PanelHeader title="Sample leaderboard" description="Scores are assigned in the fixture. They are not a reputation system." />
          <ol className="flex flex-col gap-2">
            {board.map((person, index) => (
              <li key={person.id} className="flex items-center gap-3">
                <span className="num w-5 text-xs text-fog-500">{index + 1}</span>
                <Portrait seed={person.id} className="size-8" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-fog-100">{person.name}</p>
                  <p className="text-[11px] text-fog-500">Level {person.level} · {person.skill}</p>
                </div>
                <span className="num text-sm text-signal-300">{person.score}</span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </div>
  );
}
