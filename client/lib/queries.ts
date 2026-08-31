"use client";

import { useQuery } from "@tanstack/react-query";
import type {
  ActivityDto,
  BenchmarkDto,
  GuildDetailDto,
  GuildSummaryDto,
  IntentDto,
  MeDto,
  NetworkInferenceDto,
  NetworkStatusDto,
  OperationDto,
  Page,
  PublicConfigDto,
  ReputationDto,
  RoleDto,
  TemplateDto,
  TerritoryDto,
  TopicDto,
  WalletDto,
} from "@allora-global/shared/contracts";
import { api, ApiError } from "./api";

export const keys = {
  config: ["config"] as const,
  me: ["me"] as const,
  territory: ["territory"] as const,
  templates: ["templates"] as const,
  roles: ["roles"] as const,
  intents: ["intents"] as const,
  guilds: (view: string) => ["guilds", view] as const,
  guild: (id: string) => ["guild", id] as const,
  topic: (scope: string) => ["topic", scope] as const,
  networkStatus: ["network", "status"] as const,
  networkInference: (topicId: number | null) => ["network", "inference", topicId] as const,
  benchmark: ["benchmark"] as const,
  wallet: ["wallet"] as const,
  operations: ["operations"] as const,
  activity: ["activity"] as const,
  reputation: ["reputation"] as const,
};

export function useConfig() {
  return useQuery({ queryKey: keys.config, queryFn: () => api<PublicConfigDto>("/api/config/public"), staleTime: 5 * 60_000 });
}

/** The signed-in account; resolves to null (not an error) when signed out. */
export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return await api<MeDto>("/api/me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 30_000,
  });
}

export function useTerritory() {
  return useQuery({ queryKey: keys.territory, queryFn: () => api<TerritoryDto>("/api/territory"), refetchInterval: 30_000 });
}

export function useTemplates() {
  return useQuery({ queryKey: keys.templates, queryFn: () => api<TemplateDto[]>("/api/templates"), staleTime: 10 * 60_000 });
}

export function useRoles() {
  return useQuery({ queryKey: keys.roles, queryFn: () => api<RoleDto[]>("/api/roles"), staleTime: 10 * 60_000 });
}

export function useIntents() {
  return useQuery({ queryKey: keys.intents, queryFn: () => api<IntentDto[]>("/api/intents") });
}

export function useGuilds(view: "invitations" | "forming" | "active" | "past" | "all") {
  return useQuery({ queryKey: keys.guilds(view), queryFn: () => api<GuildSummaryDto[]>(`/api/guilds?view=${view}`), refetchInterval: 10_000 });
}

export function useGuild(id: string) {
  return useQuery({
    queryKey: keys.guild(id),
    queryFn: () => api<GuildDetailDto>(`/api/guilds/${id}`),
    refetchInterval: (query) => {
      const g = query.state.data;
      if (!g) return false;
      const live = ["evaluating", "open", "formed"].includes(g.status) || g.outcome?.status === "provisional" || g.vault?.state === "submitted";
      return live ? 4_000 : false;
    },
  });
}

export function useTopic(scope: "all" | "participant" | "simulated") {
  return useQuery({ queryKey: keys.topic(scope), queryFn: () => api<TopicDto>(`/api/topics/formation?scope=${scope}`), refetchInterval: 15_000 });
}

export function useNetworkStatus() {
  return useQuery({ queryKey: keys.networkStatus, queryFn: () => api<NetworkStatusDto>("/api/network/status"), refetchInterval: 15_000 });
}

export function useNetworkInference(topicId: number | null) {
  return useQuery({
    queryKey: keys.networkInference(topicId),
    queryFn: () => api<NetworkInferenceDto>(`/api/network/inference${topicId ? `?topicId=${topicId}` : ""}`),
    refetchInterval: 30_000,
  });
}

export function useBenchmark() {
  return useQuery({ queryKey: keys.benchmark, queryFn: () => api<BenchmarkDto>("/api/research/benchmark"), staleTime: Infinity });
}

export function useWallet() {
  return useQuery({ queryKey: keys.wallet, queryFn: () => api<WalletDto>("/api/wallet") });
}

export function useOperations() {
  return useQuery({
    queryKey: keys.operations,
    queryFn: () => api<Page<OperationDto>>("/api/operations?limit=30"),
    refetchInterval: (query) => (query.state.data?.items.some((o) => ["prepared", "awaiting_signature", "submitted"].includes(o.status)) ? 4_000 : false),
  });
}

export function useActivity() {
  return useQuery({ queryKey: keys.activity, queryFn: () => api<Page<ActivityDto>>("/api/activity?limit=40"), refetchInterval: 20_000 });
}

export function useReputation() {
  return useQuery({ queryKey: keys.reputation, queryFn: () => api<ReputationDto[]>("/api/me/reputation") });
}
