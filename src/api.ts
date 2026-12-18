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
  animationName?: string | null;
  hexColor?: string;
}

export type VoteValue = "up" | "down" | null;

export interface Post {
  id: string;
  title: string;
  body: string;
  badgeEmoji: string;
  createdAt: string;
  theme: Theme | null;
  username?: string | null;
  userId?: string | null;
  commentCount?: number;
  upvoteCount?: number;
  downvoteCount?: number;
  sortVoteCount?: number;
  currentUserVote?: VoteValue;
  isHiddenByUser?: boolean;
}

export interface Comment {
  id: string;
  postId: string;
  parentCommentId: string | null;
  text: string;
  username: string;
  userId: string;
  createdDate: string;
  upvotes: number;
  downvotes: number;
  deleted: boolean;
  currentUserVote?: VoteValue;
}

export interface FeedPage {
  data: Post[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface FeedQuery {
  cursor?: string | null;
  sort?: "new" | "oldest" | "top-voted" | "most-downvoted";
  timeframe?: "day" | "week" | "month" | "year" | "all-time";
  from?: string;
  to?: string;
  pageSize?: number;
}

export interface CreatePostInput {
  title: string;
  body: string;
  badgeEmoji: string;
  themeKey: string;
}

export interface User {
  id: string;
  username: string;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly payload?: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

const API_BASE_URL = (import.meta.env.DEV ? "" : import.meta.env.VITE_API_BASE_URL ?? "https://localhost:7294").replace(/\/+$/, "");
const TOKEN_KEY = "stray-thoughts-session-token";

export function getAccessToken(): string | null {
  return window.sessionStorage.getItem(TOKEN_KEY);
}

export function storeAccessToken(token: string | null): void {
  if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
  else window.sessionStorage.removeItem(TOKEN_KEY);
}

function getErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload !== "object" || payload === null) return fallback;
  if ("errors" in payload && typeof payload.errors === "object" && payload.errors !== null) {
    const errors = Object.values(payload.errors)
      .flatMap((value) => Array.isArray(value) ? value : [value])
      .filter((value): value is string => typeof value === "string");
    if (errors.length) return errors.join(" ");
  }
  for (const key of ["error", "message", "title"]) {
    const value = (payload as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAccessToken();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const text = await response.text();
    let payload: unknown = text;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }
    if (response.status === 401 && token) {
      storeAccessToken(null);
      window.dispatchEvent(new Event("stray-thoughts:auth-expired"));
    }
    throw new ApiError(getErrorMessage(payload, text || `Request failed (${response.status})`), response.status, payload);
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

function normalizeVote(value: unknown): VoteValue {
  if (value === true || value === "up" || value === "upvote" || value === 1) return "up";
  if (value === false || value === "down" || value === "downvote" || value === -1) return "down";
  return null;
}

function normalizePost(value: unknown): Post {
  if (!isRecord(value)) throw new Error("The API returned an invalid post.");
  const raw = value;
  const vote = raw.currentUserVote ?? raw.userVote ?? raw.myVote ??
    (raw.isUpvotedByCurrentUser === true ? "up" : raw.isDownvotedByCurrentUser === true ? "down" : null);
  const rawTheme = raw.theme;
  const theme = isRecord(rawTheme)
    ? {
      id: typeof rawTheme.id === "string" ? rawTheme.id : "",
      key: typeof rawTheme.key === "string" ? rawTheme.key : "",
      displayName: typeof rawTheme.displayName === "string" ? rawTheme.displayName : "",
      lightBg: typeof rawTheme.lightBg === "string" ? rawTheme.lightBg : "",
      lightBorder: typeof rawTheme.lightBorder === "string" ? rawTheme.lightBorder : "",
      lightText: typeof rawTheme.lightText === "string" ? rawTheme.lightText : "",
      darkBg: typeof rawTheme.darkBg === "string" ? rawTheme.darkBg : "",
      darkBorder: typeof rawTheme.darkBorder === "string" ? rawTheme.darkBorder : "",
      darkText: typeof rawTheme.darkText === "string" ? rawTheme.darkText : "",
      animationName: typeof rawTheme.animationName === "string" ? rawTheme.animationName : null,
    }
    : null;
  if (typeof raw.id !== "string" || typeof raw.title !== "string" ||
    typeof raw.body !== "string" || typeof raw.createdAt !== "string") {
    throw new Error("The API returned a post with missing required fields.");
  }
  return {
    id: raw.id,
    title: raw.title,
    body: raw.body,
    badgeEmoji: typeof raw.badgeEmoji === "string" ? raw.badgeEmoji : "",
    createdAt: raw.createdAt,
    theme,
    username: typeof raw.username === "string" ? raw.username : null,
    currentUserVote: normalizeVote(vote),
    userId: typeof raw.userId === "string" ? raw.userId :
      typeof raw.authorId === "string" ? raw.authorId : null,
    commentCount: typeof raw.commentCount === "number" ? raw.commentCount : 0,
    upvoteCount: typeof raw.upvoteCount === "number" ? raw.upvoteCount :
      typeof raw.upvotes === "number" ? raw.upvotes : 0,
    downvoteCount: typeof raw.downvoteCount === "number" ? raw.downvoteCount :
      typeof raw.downvotes === "number" ? raw.downvotes : 0,
    isHiddenByUser: raw.isHiddenByUser === true || raw.userHidden === true ||
      (typeof raw.userHideDatetime === "string" && raw.userHideDatetime.length > 0),
  };
}

function normalizeComment(value: unknown): Comment {
  if (!isRecord(value)) throw new Error("The API returned an invalid comment.");
  const raw = value;
  const vote = raw.currentUserVote ?? raw.userVote ?? raw.myVote ??
    (raw.isUpvotedByCurrentUser === true ? "up" : raw.isDownvotedByCurrentUser === true ? "down" : null);
  if (typeof raw.id !== "string" || typeof raw.text !== "string" ||
    typeof raw.createdDate !== "string") {
    throw new Error("The API returned a comment with missing required fields.");
  }
  return {
    id: raw.id,
    postId: typeof raw.postId === "string" ? raw.postId : "",
    text: raw.text,
    createdDate: raw.createdDate,
    deleted: raw.deleted === true,
    currentUserVote: normalizeVote(vote),
    username: typeof raw.username === "string" ? raw.username : "Anonymous",
    userId: typeof raw.userId === "string" ? raw.userId : "",
    parentCommentId: typeof raw.parentCommentId === "string" ? raw.parentCommentId : null,
    upvotes: typeof raw.upvotes === "number" ? raw.upvotes : 0,
    downvotes: typeof raw.downvotes === "number" ? raw.downvotes : 0,
  };
}

export function getThemes(): Promise<Theme[]> {
  return request<Theme[]>("/api/themes/list");
}

export async function getPublicFeed(query: FeedQuery = {}): Promise<FeedPage> {
  const params = new URLSearchParams({
    pageSize: String(query.pageSize ?? 12),
    sort: query.sort ?? "new",
  });
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.timeframe && (query.sort === "top-voted" || query.sort === "most-downvoted")) {
    params.set("timeframe", query.timeframe);
  }
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  const result = await request<FeedPage>(`/api/posts/public/feed?${params.toString()}`);
  return { ...result, data: result.data.map(normalizePost) };
}

export async function getPost(id: string): Promise<Post> {
  return normalizePost(await request<unknown>(`/api/posts/public/${encodeURIComponent(id)}`));
}

export async function createPost(input: CreatePostInput): Promise<Post> {
  const result = await request<unknown>("/api/posts", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return normalizePost(result);
}

export async function register(username: string, password: string): Promise<void> {
  await request<unknown>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export async function login(username: string, password: string): Promise<User> {
  const response = await request<unknown>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  if (typeof response !== "object" || response === null) throw new Error("The login response is missing an access token.");
  const raw = response as Record<string, unknown>;
  const token = typeof raw.accessToken === "string" ? raw.accessToken :
    typeof raw.token === "string" ? raw.token :
    typeof raw.bearerToken === "string" ? raw.bearerToken : null;
  if (!token) throw new Error("The login response is missing an access token.");
  storeAccessToken(token);
  return getCurrentUser();
}

export async function getCurrentUser(): Promise<User> {
  const response = await request<unknown>("/api/auth/me");
  if (typeof response !== "object" || response === null) throw new Error("The current-user response is invalid.");
  const raw = response as Record<string, unknown>;
  const id = typeof raw.id === "string" ? raw.id : typeof raw.userId === "string" ? raw.userId : "";
  const username = typeof raw.username === "string" ? raw.username : "";
  if (!id || !username) throw new Error("The current-user response is missing an id or username.");
  return { id, username };
}

export async function logout(): Promise<void> {
  storeAccessToken(null);
}

export async function updatePostAppearance(id: string, themeKey: string, badgeEmoji: string): Promise<Post | null> {
  const result = await request<unknown>(`/api/posts/${encodeURIComponent(id)}/appearance`, {
    method: "PUT",
    body: JSON.stringify({ themeKey, badgeEmoji }),
  });
  if (result === undefined || result === null || typeof result !== "object") return null;
  const raw = result as Record<string, unknown>;
  const updated = "post" in raw ? raw.post : result;
  if (typeof updated !== "object" || updated === null || !("id" in updated) || !("title" in updated)) return null;
  return normalizePost(updated);
}

export function setPostHidden(id: string, hidden: boolean): Promise<void> {
  return request<void>(`/api/posts/${encodeURIComponent(id)}/user-${hidden ? "hide" : "restore"}`, { method: "POST" });
}

export async function getComments(postId: string): Promise<Comment[]> {
  const response = await request<unknown>(`/api/posts/${encodeURIComponent(postId)}/comments`);
  const list = Array.isArray(response) ? response :
    typeof response === "object" && response !== null && "data" in response && Array.isArray(response.data)
      ? response.data : null;
  if (!list) throw new Error("The comments response was not a list.");
  return list.map(normalizeComment);
}

export async function createComment(postId: string, text: string, parentCommentId: string | null): Promise<Comment> {
  const result = await request<unknown>(`/api/posts/${encodeURIComponent(postId)}/comments`, {
    method: "POST",
    body: JSON.stringify({ text, parentCommentId }),
  });
  return normalizeComment(result);
}

export function deleteComment(commentId: string): Promise<void> {
  return request<void>(`/api/comments/${encodeURIComponent(commentId)}`, { method: "DELETE" });
}

export function votePost(postId: string, vote: VoteValue): Promise<void> {
  const path = `/api/posts/${encodeURIComponent(postId)}/vote`;
  return vote ? request<void>(path, { method: "PUT", body: JSON.stringify({ isUpvote: vote === "up" }) })
    : request<void>(path, { method: "DELETE" });
}

export function voteComment(commentId: string, vote: VoteValue): Promise<void> {
  const path = `/api/comments/${encodeURIComponent(commentId)}/vote`;
  return vote ? request<void>(path, { method: "PUT", body: JSON.stringify({ isUpvote: vote === "up" }) })
    : request<void>(path, { method: "DELETE" });
}

export async function getCommentedPosts(): Promise<Post[]> {
  const response = await request<unknown>("/api/users/me/commented-posts");
  const list = Array.isArray(response) ? response :
    typeof response === "object" && response !== null && "data" in response && Array.isArray(response.data)
      ? response.data : null;
  if (!list) throw new Error("The commented-posts response was not a list.");
  return list.map(normalizePost);
}

export async function getMyPosts(): Promise<Post[]> {
  const response = await request<unknown>("/api/users/me/posts");
  const list = Array.isArray(response) ? response :
    typeof response === "object" && response !== null && "data" in response && Array.isArray(response.data)
      ? response.data : null;
  if (!list) throw new Error("The response for your posts was not a list.");
  return list.map(normalizePost);
}
