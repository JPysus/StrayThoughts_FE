import { useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  createComment,
  deleteComment,
  getComments,
  getPost,
  setPostHidden,
  updatePostAppearance,
  voteComment,
  votePost,
  type Comment,
  type Post,
  type Theme,
  type User,
  type VoteValue,
} from "../api";
import { decodeHtmlEntities } from "../lib/decodeHtmlEntities";
import ThoughtCard from "./ThoughtCard";

type CommentSort = "top" | "newest" | "controversial";

function adjustVote(count: number, previous: VoteValue | undefined, next: VoteValue, direction: "up" | "down"): number {
  const after = next === direction ? 1 : 0;
  const before = previous === direction ? 1 : 0;
  return Math.max(0, count + after - before);
}

export default function PostDetails({ post: initialPost, mode, user, themes, onPostChange, onAuthRequired }: {
  post: Post;
  mode: "light" | "dark";
  user: User | null;
  themes: Theme[];
  onPostChange: (post: Post) => void;
  onAuthRequired: () => void;
}) {
  const [post, setPost] = useState(initialPost);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentsError, setCommentsError] = useState("");
  const [commentSort, setCommentSort] = useState<CommentSort>("top");
  const [text, setText] = useState("");
  const [replyParent, setReplyParent] = useState<string | null>(null);
  const [expandedReplies, setExpandedReplies] = useState<Record<string, boolean>>({});
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [appearanceTheme, setAppearanceTheme] = useState(post.theme?.key ?? "");
  const [appearanceEmoji, setAppearanceEmoji] = useState(post.badgeEmoji);
  const [appearanceBusy, setAppearanceBusy] = useState(false);
  const commentsSectionRef = useRef<HTMLElement>(null);
  const isOwner = Boolean(user && post.userId && user.id === post.userId);

  useEffect(() => {
    setPost(initialPost);
  }, [initialPost]);

  useEffect(() => {
    let active = true;
    setCommentsLoading(true);
    setCommentsError("");
    getComments(initialPost.id).then((items) => {
      if (active) setComments(items);
    }).catch((error: unknown) => {
      if (active) setCommentsError(error instanceof Error ? error.message : "Comments could not be loaded.");
    }).finally(() => {
      if (active) setCommentsLoading(false);
    });
    return () => { active = false; };
  }, [initialPost.id]);

  const originalComments = useMemo(() => comments.filter((comment) => !comment.parentCommentId).sort((a, b) => {
    if (commentSort === "newest") return new Date(b.createdDate).getTime() - new Date(a.createdDate).getTime();
    if (commentSort === "controversial") return b.downvotes - a.downvotes;
    return (b.upvotes - b.downvotes) - (a.upvotes - a.downvotes);
  }), [comments, commentSort]);
  const repliesByParent = useMemo(() => {
    const result = new Map<string, Comment[]>();
    comments.filter((comment) => comment.parentCommentId).forEach((comment) => {
      const current = result.get(comment.parentCommentId!) ?? [];
      current.push(comment);
      result.set(comment.parentCommentId!, current);
    });
    result.forEach((items) => items.sort((a, b) => new Date(a.createdDate).getTime() - new Date(b.createdDate).getTime()));
    return result;
  }, [comments]);

  const reloadComments = async () => {
    const refreshed = await getComments(post.id);
    setComments(refreshed);
    return refreshed;
  };

  const changePostVote = async (direction: "up" | "down") => {
    if (!user) { onAuthRequired(); return; }
    const next: VoteValue = post.currentUserVote === direction ? null : direction;
    setActionError("");
    try {
      await votePost(post.id, next);
      const updated = {
        ...post,
        currentUserVote: next,
        upvoteCount: adjustVote(post.upvoteCount ?? 0, post.currentUserVote, next, "up"),
        downvoteCount: adjustVote(post.downvoteCount ?? 0, post.currentUserVote, next, "down"),
      };
      setPost(updated);
      onPostChange(updated);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          const refreshed = await getPost(post.id);
          setPost(refreshed);
          onPostChange(refreshed);
        } catch {
          setActionError("This thought can’t be voted on right now. It may be hidden.");
        }
      } else setActionError(error instanceof Error ? error.message : "Your vote could not be saved.");
    }
  };

  const changeCommentVote = async (comment: Comment, direction: "up" | "down") => {
    if (!user) { onAuthRequired(); return; }
    if (comment.deleted) return;
    const next: VoteValue = comment.currentUserVote === direction ? null : direction;
    try {
      await voteComment(comment.id, next);
      setComments((current) => current.map((item) => item.id === comment.id ? {
        ...item,
        currentUserVote: next,
        upvotes: adjustVote(item.upvotes, item.currentUserVote, next, "up"),
        downvotes: adjustVote(item.downvotes, item.currentUserVote, next, "down"),
      } : item));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try { await reloadComments(); } catch { setCommentsError("This comment is no longer available for voting."); }
      } else setActionError(error instanceof Error ? error.message : "Your vote could not be saved.");
    }
  };

  const submitComment = async () => {
    if (!user) { onAuthRequired(); return; }
    const trimmed = text.trim();
    if (!trimmed) return;
    setBusy(true);
    setActionError("");
    try {
      await createComment(post.id, trimmed, replyParent);
      setText("");
      setReplyParent(null);
      const refreshed = await reloadComments();
      const updated = { ...post, commentCount: refreshed.length };
      setPost(updated);
      onPostChange(updated);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Your comment could not be added.");
    } finally { setBusy(false); }
  };

  const removeComment = async (commentId: string) => {
    if (!window.confirm("Delete this comment? This action is irreversible.")) return;
    setBusy(true);
    setActionError("");
    try {
      await deleteComment(commentId);
      const refreshed = await reloadComments();
      const updated = { ...post, commentCount: refreshed.length };
      setPost(updated);
      onPostChange(updated);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The comment could not be deleted.");
    } finally { setBusy(false); }
  };

  const toggleHidden = async () => {
    setBusy(true);
    setActionError("");
    try {
      await setPostHidden(post.id, !post.isHiddenByUser);
      const updated = { ...post, isHiddenByUser: !post.isHiddenByUser };
      setPost(updated);
      onPostChange(updated);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The visibility setting could not be updated.");
    } finally { setBusy(false); }
  };

  const saveAppearance = async () => {
    const selected = themes.find((theme) => theme.key === appearanceTheme);
    if (!selected) { setActionError("Choose an active theme."); return; }
    setAppearanceBusy(true);
    setActionError("");
    try {
      const updated = await updatePostAppearance(post.id, selected.key, appearanceEmoji);
      const next = updated
        ? {
          ...post,
          ...updated,
          theme: updated.theme?.lightBg
            ? { ...updated.theme, animationName: updated.theme.animationName ?? selected.animationName }
            : selected,
          badgeEmoji: updated.badgeEmoji ?? appearanceEmoji,
        }
        : { ...post, theme: selected, badgeEmoji: appearanceEmoji };
      setPost(next);
      onPostChange(next);
      setAppearanceOpen(false);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The appearance could not be updated.");
    } finally { setAppearanceBusy(false); }
  };

  const renderComment = (comment: Comment, reply = false) => (
    <article key={comment.id} className={`comment-item ${reply ? "comment-item--reply" : ""}`}>
      <div className="comment-topline">
        <strong>{comment.username}</strong><time>{new Date(comment.createdDate).toLocaleString()}</time>
      </div>
      <p className={comment.deleted ? "comment-deleted" : ""}>{comment.deleted ? "This comment has been deleted." : decodeHtmlEntities(comment.text)}</p>
      <div className="comment-actions">
        {!comment.deleted && (
          <>
            <button className={comment.currentUserVote === "up" ? "is-selected" : ""} onClick={() => void changeCommentVote(comment, "up")} aria-label={`Upvote comment; score ${comment.upvotes - comment.downvotes}`} aria-pressed={comment.currentUserVote === "up"}><i className="bi bi-arrow-up" /> {comment.upvotes - comment.downvotes}</button>
            <button className={comment.currentUserVote === "down" ? "is-selected" : ""} onClick={() => void changeCommentVote(comment, "down")} aria-label="Downvote comment" aria-pressed={comment.currentUserVote === "down"}><i className="bi bi-arrow-down" /></button>
            {!reply && <button onClick={() => { setReplyParent(comment.id); setText(""); }}>Reply</button>}
            {user?.id === comment.userId && <button disabled={busy} onClick={() => void removeComment(comment.id)}>Delete</button>}
          </>
        )}
      </div>
      {!reply && (repliesByParent.get(comment.id)?.length ?? 0) > 0 && (
        <button className="reply-toggle" onClick={() => setExpandedReplies((current) => ({ ...current, [comment.id]: !current[comment.id] }))}>
          {expandedReplies[comment.id] ? "Hide" : "Show"} {repliesByParent.get(comment.id)!.length} {repliesByParent.get(comment.id)!.length === 1 ? "reply" : "replies"}
        </button>
      )}
      {!reply && expandedReplies[comment.id] && (
        <div className="comment-replies">{(repliesByParent.get(comment.id) ?? []).map((replyComment) => renderComment(replyComment, true))}</div>
      )}
    </article>
  );

  return (
    <div className="post-details-content">
      <ThoughtCard
        post={post}
        mode={mode}
        compact
        openable={false}
        onOpen={() => undefined}
        onVote={(direction) => void changePostVote(direction)}
        onComments={() => commentsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
      />
      {isOwner && (
        <div className="post-owner-toolbar">
          <div className="owner-actions">
            <button onClick={() => setAppearanceOpen((open) => !open)}><i className="bi bi-palette" /> Appearance</button>
            <button disabled={busy} onClick={() => void toggleHidden()}><i className={`bi ${post.isHiddenByUser ? "bi-eye" : "bi-eye-slash"}`} /> {post.isHiddenByUser ? "Restore" : "Hide"}</button>
          </div>
        </div>
      )}
      {appearanceOpen && isOwner && (
        <div className="appearance-editor">
          <label className="form-label-custom" htmlFor="appearance-theme">Theme</label>
          <select id="appearance-theme" className="input-custom" value={appearanceTheme} onChange={(event) => setAppearanceTheme(event.target.value)}>
            {themes.map((theme) => <option value={theme.key} key={theme.id}>{theme.displayName}</option>)}
          </select>
          <label className="form-label-custom" htmlFor="appearance-emoji">Badge emoji</label>
          <input id="appearance-emoji" className="input-custom" value={appearanceEmoji} maxLength={16} onChange={(event) => setAppearanceEmoji(event.target.value.trim())} />
          <button className="button button--primary" disabled={appearanceBusy} onClick={() => void saveAppearance()}>{appearanceBusy ? "Saving…" : "Save appearance"}</button>
        </div>
      )}
      {actionError && <p className="field-error form-error" role="alert">{actionError}</p>}

      <section className="comments-section" ref={commentsSectionRef}>
        <div className="comments-heading">
          <h3>Thoughts on this <span>{comments.length}</span></h3>
          <select aria-label="Sort comments" value={commentSort} onChange={(event) => setCommentSort(event.target.value as CommentSort)}>
            <option value="top">Top-voted</option>
            <option value="newest">Newest</option>
            <option value="controversial">Most downvoted</option>
          </select>
        </div>
        {commentsLoading && <div className="modal-loading"><span className="spinner-border" /> Loading comments…</div>}
        {commentsError && <div className="comments-error" role="alert">{commentsError} <button onClick={() => { setCommentsError(""); setCommentsLoading(true); void getComments(post.id).then(setComments).catch((error: unknown) => setCommentsError(error instanceof Error ? error.message : "Comments could not be loaded.")).finally(() => setCommentsLoading(false)); }}>Try again</button></div>}
        {!commentsLoading && !commentsError && originalComments.length === 0 && <p className="comments-empty">No comments yet. You could start the conversation.</p>}
        <div className="comment-list">{originalComments.map((comment) => renderComment(comment))}</div>
        <div className="comment-composer">
          {replyParent && <div className="replying-to">Replying to a comment <button onClick={() => setReplyParent(null)}>Cancel reply</button></div>}
          <textarea className="input-custom textarea-custom" value={text} maxLength={1000} placeholder={user ? "Add to the conversation…" : "Log in to leave a comment…"} onChange={(event) => setText(event.target.value)} disabled={!user} />
          <button className="button button--primary" disabled={busy || !text.trim()} onClick={() => void submitComment()}>
            {busy ? "Sending…" : replyParent ? "Reply" : "Comment"} <i className="bi bi-send" />
          </button>
          {!user && <button className="button button--text" onClick={onAuthRequired}>Log in</button>}
        </div>
      </section>
    </div>
  );
}
