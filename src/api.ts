export interface Theme {
  id: string;
  key: string;
  displayName: string;
  lightBg: string;
  lightBorder: string;
  lightText: string;
  darkBg: string;
  darkBorder: string;
  darkText: string;
  hexColor?: string;
}

export interface Post {
  id: string;
  title: string;
  body: string;
  badgeEmoji: string;
  createdAt: string;
  theme: Theme | null;
}

export interface FeedPage {
  data: Post[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface CreatePostInput {
  title: string;
  body: string;
  badgeEmoji: string;
  themeKey: string;
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? "" : "https://localhost:7294")).replace(/\/+$/, "");
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    let message = text || `Request failed (${response.status})`;
    if (text) {
      try {
        const payload: unknown = JSON.parse(text);
        if (typeof payload === "object" && payload !== null && "errors" in payload) {
          const errors = Object.values((payload as { errors: Record<string, unknown> }).errors)
            .flatMap((value) => Array.isArray(value) ? value : [value])
            .filter((value): value is string => typeof value === "string");
          if (errors.length) message = errors.join(" ");
        } else if (typeof payload === "object" && payload !== null && "error" in payload &&
          typeof (payload as { error: unknown }).error === "string") {
          message = (payload as { error: string }).error;
        } else if (typeof payload === "object" && payload !== null && "title" in payload &&
          typeof (payload as { title: unknown }).title === "string") {
          message = (payload as { title: string }).title;
        }
      } catch {
        // Keep the response text when the server does not return JSON.
      }
    }
    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function getThemes(): Promise<Theme[]> {
  return request<Theme[]>("/api/themes/list");
}

export function getPublicFeed(cursor?: string | null): Promise<FeedPage> {
  const params = new URLSearchParams({ pageSize: "12" });
  if (cursor) params.set("cursor", cursor);
  return request<FeedPage>(`/api/posts/public/feed?${params.toString()}`);
}

export function getPost(id: string): Promise<Post> {
  return request<Post>(`/api/posts/public/${encodeURIComponent(id)}`);
}

export function createPost(input: CreatePostInput): Promise<Post> {
  return request<Post>("/api/posts", {
    method: "POST",
    body: JSON.stringify(input),
  });
}
