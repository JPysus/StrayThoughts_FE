import type { CSSProperties } from "react";
import type { Post, Theme, VoteValue } from "../api";
import { ThemeAnimation } from "./ThemeAnimation";

type ColorMode = "light" | "dark";
type VoteDirection = Exclude<VoteValue, null>;

export function formatPostDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "just now"
    : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function postPalette(theme: Theme | null, mode: ColorMode): CSSProperties {
  if (!theme) return {};
  return {
    "--post-bg": mode === "dark" ? theme.darkBg : theme.lightBg,
    "--post-border": mode === "dark" ? theme.darkBorder : theme.lightBorder,
    "--post-text": mode === "dark" ? theme.darkText : theme.lightText,
  } as CSSProperties;
}

function decodeHtmlEntities(text: string): string {
  if (!text || !text.includes("&")) return text;
  const textarea = document.createElement("textarea");
  textarea.innerHTML = text;
  return textarea.value;
}

export default function ThoughtCard({ post, mode, onOpen, onVote, onComments, compact = false, openable = true }: {
  post: Post;
  mode: ColorMode;
  onOpen: () => void;
  onVote?: (direction: VoteDirection) => void;
  onComments?: () => void;
  compact?: boolean;
  openable?: boolean;
}) {
  const title = decodeHtmlEntities(post.title);
  const decodedBody = decodeHtmlEntities(post.body);
  const body = compact || decodedBody.length <= 150
    ? decodedBody
    : `${decodedBody.slice(0, 150).trimEnd()}…`;
  const score = (post.upvoteCount ?? 0) - (post.downvoteCount ?? 0);
  const content = (
    <>
      <span className="thought-card__emoji" aria-hidden="true">{post.badgeEmoji || "💭"}</span>
      <span className="thought-card__header">
        {post.username && <span className="thought-card__username">@{post.username}</span>}
        <time className="thought-card__date" dateTime={post.createdAt}>{formatPostDate(post.createdAt)}</time>
      </span>
      <span className="thought-card__content">
        <span className="thought-card__title">{title}</span>
        <span className="thought-card__body">{body}</span>
      </span>
    </>
  );

  return (
    <article className={`thought-card ${compact ? "thought-card--compact" : ""}`} style={postPalette(post.theme, mode)}>
      <ThemeAnimation theme={post.theme} mode={mode} />
      {openable
        ? <button className="thought-card__open" onClick={onOpen} type="button" aria-label={`Read post: ${title}`}>{content}</button>
        : <div className="thought-card__open">{content}</div>}
      <div className="thought-card__meta">
        <span className="thought-card__theme">{post.theme?.displayName ?? "a stray thought"}</span>
        <div className="thought-card__counts">
          <button
            type="button"
            className={post.currentUserVote === "up" ? "is-selected" : ""}
            aria-label={`Upvote post; score ${score}`}
            aria-pressed={post.currentUserVote === "up"}
            disabled={!onVote}
            onClick={() => onVote?.("up")}
          >
            <i className="bi bi-arrow-up" aria-hidden="true" /><span>{score}</span>
          </button>
          <button
            type="button"
            className={`thought-card__downvote ${post.currentUserVote === "down" ? "is-selected" : ""}`}
            aria-label="Downvote post"
            aria-pressed={post.currentUserVote === "down"}
            disabled={!onVote}
            onClick={() => onVote?.("down")}
          >
            <i className="bi bi-arrow-down" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="thought-card__comments"
            aria-label={`${post.commentCount ?? 0} comments`}
            disabled={!onComments}
            onClick={() => onComments?.()}
          >
            <i className="bi bi-chat-left-text" aria-hidden="true" /><span>{post.commentCount ?? 0}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
