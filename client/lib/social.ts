"use client";

import { useQuery } from "@tanstack/react-query";
import type {
  DiscussionDto,
  GroupCardDto,
  GroupDetailDto,
  GroupMemberDto,
  LeaderboardKind,
  LeaderboardRowDto,
  MeetupCardDto,
  MeetupDetailDto,
  MyCallDto,
  NotificationDto,
  OfferDto,
  PersonCardDto,
  ProfileViewDto,
  ProgressDto,
  PublicStatsDto,
  ReplyDto,
  SearchResultDto,
} from "@allora-global/shared/contracts";
import { api } from "./api";

export interface Paged<T> {
  items: T[];
  page: number;
  hasMore: boolean;
}

export function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const socialKeys = {
  people: (params: object) => ["people", params] as const,
  person: (handle: string) => ["person", handle] as const,
  suggested: ["people", "suggested"] as const,
  groups: (params: object) => ["groups", params] as const,
  group: (slug: string) => ["group", slug] as const,
  members: (slug: string, status: string) => ["group", slug, "members", status] as const,
  groupTopics: (slug: string) => ["group", slug, "topics"] as const,
  meetups: (params: object) => ["meetups", params] as const,
  meetup: (id: string) => ["meetup", id] as const,
  discussion: (id: string) => ["discussion", id] as const,
  myCalls: ["predict", "mine"] as const,
  leaderboard: (kind: string, state: string | null) => ["leaderboard", kind, state] as const,
  offers: (params: object) => ["offers", params] as const,
  inbox: ["offers", "inbox"] as const,
  notifications: ["notifications"] as const,
  unread: ["notifications", "unread"] as const,
  progress: ["progress"] as const,
  stats: ["stats", "public"] as const,
  search: (q: string) => ["search", q] as const,
  myTopics: ["me", "discussions"] as const,
};

export function usePeople(params: { q?: string; interest?: string; state?: string; sort?: string; page?: number }) {
  return useQuery({ queryKey: socialKeys.people(params), queryFn: () => api<Paged<PersonCardDto>>(`/api/people${query(params)}`), placeholderData: (previous) => previous });
}

export function useSuggestedPeople(enabled = true) {
  return useQuery({ queryKey: socialKeys.suggested, enabled, queryFn: () => api<{ items: PersonCardDto[] }>("/api/people/suggested"), staleTime: 60_000 });
}

export function usePerson(handle: string) {
  return useQuery({ queryKey: socialKeys.person(handle), queryFn: () => api<ProfileViewDto>(`/api/people/${encodeURIComponent(handle)}`), enabled: Boolean(handle) });
}

export function useConnections(handle: string, direction: "followers" | "following", enabled: boolean) {
  return useQuery({ queryKey: ["person", handle, direction], enabled, queryFn: () => api<{ items: PersonCardDto[] }>(`/api/people/${encodeURIComponent(handle)}/${direction}`) });
}

export function useGroups(params: { q?: string; mode?: string; interest?: string; state?: string; mine?: boolean; sort?: string; page?: number }) {
  return useQuery({ queryKey: socialKeys.groups(params), queryFn: () => api<Paged<GroupCardDto>>(`/api/groups${query(params)}`), placeholderData: (previous) => previous });
}

export function useGroup(slug: string) {
  return useQuery({ queryKey: socialKeys.group(slug), queryFn: () => api<GroupDetailDto>(`/api/groups/${encodeURIComponent(slug)}`), enabled: Boolean(slug) });
}

export function useGroupMembers(slug: string, status: "active" | "pending", enabled = true) {
  return useQuery({ queryKey: socialKeys.members(slug, status), enabled, queryFn: () => api<{ items: GroupMemberDto[] }>(`/api/groups/${encodeURIComponent(slug)}/members?status=${status}`) });
}

export function useGroupTopics(slug: string, enabled = true) {
  return useQuery({ queryKey: socialKeys.groupTopics(slug), enabled, queryFn: () => api<{ items: DiscussionDto[] }>(`/api/groups/${encodeURIComponent(slug)}/discussions`) });
}

export interface MeetupParams {
  q?: string;
  mode?: string;
  interest?: string;
  state?: string;
  group?: string;
  host?: string;
  when?: "upcoming" | "past" | "week" | "callable";
  mine?: "hosting" | "going" | "calls";
  sort?: "soon" | "likely" | "close" | "new";
  page?: number;
  limit?: number;
}

export function useMeetups(params: MeetupParams, options: { enabled?: boolean; refetchInterval?: number } = {}) {
  return useQuery({
    queryKey: socialKeys.meetups(params),
    queryFn: () => api<Paged<MeetupCardDto>>(`/api/meetups${query({ ...params })}`),
    placeholderData: (previous) => previous,
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval,
  });
}

export function useMeetup(id: string) {
  return useQuery({ queryKey: socialKeys.meetup(id), queryFn: () => api<MeetupDetailDto>(`/api/meetups/${encodeURIComponent(id)}`), enabled: Boolean(id), refetchInterval: 15_000 });
}

export function useDiscussion(id: string | null, refetchInterval?: number) {
  return useQuery({
    queryKey: socialKeys.discussion(id ?? ""),
    enabled: Boolean(id),
    queryFn: () => api<{ discussion: DiscussionDto; replies: ReplyDto[] }>(`/api/discussions/${encodeURIComponent(id!)}`),
    refetchInterval,
  });
}

export function useMyCalls(enabled = true) {
  return useQuery({ queryKey: socialKeys.myCalls, enabled, queryFn: () => api<{ items: MyCallDto[] }>("/api/predict/mine") });
}

export function useLeaderboard(kind: LeaderboardKind, state: string | null = null) {
  return useQuery({ queryKey: socialKeys.leaderboard(kind, state), queryFn: () => api<{ items: LeaderboardRowDto[] }>(`/api/leaderboards/${kind}${query({ state })}`), refetchInterval: 30_000 });
}

export function useOfferBoard(params: { kind?: string; mode?: string; interest?: string; state?: string; q?: string; page?: number }) {
  return useQuery({ queryKey: socialKeys.offers(params), queryFn: () => api<Paged<OfferDto>>(`/api/offers${query(params)}`), placeholderData: (previous) => previous });
}

export function useOfferInbox(enabled = true) {
  return useQuery({ queryKey: socialKeys.inbox, enabled, queryFn: () => api<{ incoming: OfferDto[]; outgoing: OfferDto[]; posts: OfferDto[] }>("/api/offers/inbox") });
}

export function useNotifications(enabled = true) {
  return useQuery({ queryKey: socialKeys.notifications, enabled, queryFn: () => api<{ items: NotificationDto[] }>("/api/notifications"), refetchInterval: 30_000 });
}

export function useUnreadCount(enabled = true) {
  return useQuery({ queryKey: socialKeys.unread, enabled, queryFn: () => api<{ count: number }>("/api/notifications/unread"), refetchInterval: 20_000 });
}

export function useProgress(enabled = true) {
  return useQuery({ queryKey: socialKeys.progress, enabled, queryFn: () => api<ProgressDto>("/api/me/progress"), staleTime: 15_000 });
}

export function usePublicStats() {
  return useQuery({ queryKey: socialKeys.stats, queryFn: () => api<PublicStatsDto>("/api/stats/public"), refetchInterval: 30_000 });
}

export function useSearch(q: string) {
  return useQuery({ queryKey: socialKeys.search(q), enabled: q.trim().length >= 2, queryFn: () => api<SearchResultDto>(`/api/search${query({ q })}`), staleTime: 10_000 });
}

export function useMyTopics(enabled = true) {
  return useQuery({ queryKey: socialKeys.myTopics, enabled, queryFn: () => api<{ items: DiscussionDto[] }>("/api/me/discussions") });
}
