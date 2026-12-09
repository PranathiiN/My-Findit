import { useQuery } from "@tanstack/react-query";
import { api } from "../services/api";
import type { Category, Location } from "../types";
import { useAuth } from "../features/auth/AuthContext";

export function useCategories() {
  return useQuery({ queryKey: ["categories"], queryFn: () => api<{ data: Category[] }>("/categories").then((r) => r.data), staleTime: 5 * 60_000 });
}
export function useLocations() {
  return useQuery({ queryKey: ["locations"], queryFn: () => api<{ data: Location[] }>("/locations").then((r) => r.data), staleTime: 5 * 60_000 });
}
export function useUnreadCount() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["notifications", "unread"],
    queryFn: () => api<{ data: { count: number } }>("/notifications/unread-count").then((r) => r.data.count),
    enabled: !!user,
    refetchInterval: 30_000,
  });
}
