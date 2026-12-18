import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  createPost,
  getAccessToken,
  getCommentedPosts,
  getCurrentUser,
  getMyPosts,
  getPost,
  getPublicFeed,
  getThemes,
  login,
  logout,
  register,
  votePost,
  type CreatePostInput,
  type FeedQuery,
  type Post,
  type Theme,
  type User,
  type VoteValue,
} from "./api";
import strayThoughtsIcon from "./stray_thoughts_icon.svg";
import AuthDialog from "./components/AuthDialog";
import PostDetails from "./components/PostDetails";
import ThoughtCard from "./components/ThoughtCard";
import { normalizeAnimationName, supportedThemeAnimations } from "./components/ThemeAnimation";
const EmojiPicker = lazy(() => import("emoji-picker-react").then((module) => ({ default: module.default })));
type ColorMode = "light" | "dark";
type Page = "feed" | "about" | "commented" | "my-posts";

// const thoughtEmoji = "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/1f4ad.svg";
const thoughtEmoji = strayThoughtsIcon;
const emojiPattern = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)$/u;

function useInitialMode(): ColorMode {
  const saved = window.localStorage.getItem("stray-thoughts-mode");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function Modal({ title, onClose, children, className = "" }: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop-custom" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className={`modal-panel ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        {children}
      </section>
    </div>
  );
}

function App() {
  const [mode, setMode] = useState<ColorMode>(useInitialMode);
  const [page, setPage] = useState<Page>("feed");
  const [user, setUser] = useState<User | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [feedError, setFeedError] = useState("");
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [themesError, setThemesError] = useState("");
  const [authOpen, setAuthOpen] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [commentedPosts, setCommentedPosts] = useState<Post[]>([]);
  const [commentedLoading, setCommentedLoading] = useState(false);
  const [commentedError, setCommentedError] = useState("");
  const [myPosts, setMyPosts] = useState<Post[]>([]);
  const [myPostsLoading, setMyPostsLoading] = useState(false);
  const [myPostsError, setMyPostsError] = useState("");
  const [sort, setSort] = useState<FeedQuery["sort"]>("new");
  const [timeframe, setTimeframe] = useState<NonNullable<FeedQuery["timeframe"]>>("week");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [detail, setDetail] = useState<Post | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [themeAnimationFilter, setThemeAnimationFilter] = useState<"static" | "animated">("static");
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [draft, setDraft] = useState<CreatePostInput>({ title: "", body: "", badgeEmoji: "", themeKey: "" });
  const [formError, setFormError] = useState("");
  const [posting, setPosting] = useState(false);
  const [notice, setNotice] = useState("");
  const loadingRef = useRef(false);
  const feedRequestRef = useRef(0);
  const detailRequestRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!emojiPickerOpen) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && emojiPickerRef.current?.contains(event.target)) return;
      setEmojiPickerOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [emojiPickerOpen]);

  const toggleMode = useCallback(() => {
    setMode((current) => {
      const next = current === "light" ? "dark" : "light";
      window.localStorage.setItem("stray-thoughts-mode", next);
      return next;
    });
  }, []);

  const enrichPost = useCallback((post: Post): Post => {
    if (!post.theme) return post;
    const listedTheme = themes.find((theme) => theme.key === post.theme?.key);
    if (!listedTheme?.animationName || post.theme.animationName) return post;
    return { ...post, theme: { ...post.theme, animationName: listedTheme.animationName } };
  }, [themes]);

  const loadFeed = useCallback(async (cursor: string | null = null, reset = false) => {
    if (!reset && loadingRef.current) return;
    const requestId = reset ? ++feedRequestRef.current : feedRequestRef.current;
    loadingRef.current = true;
    setLoadingFeed(true);
    setFeedError("");
    try {
      const query: FeedQuery = { cursor, sort, timeframe, from: from || undefined, to: to || undefined, pageSize: 12 };
      const pageData = await getPublicFeed(query);
      if (requestId !== feedRequestRef.current) return;
      const data = pageData.data.map(enrichPost);
      setPosts((current) => reset ? data : [...current, ...data]);
      setHasMore(pageData.hasMore);
      setNextCursor(pageData.nextCursor);
    } catch (error) {
      if (requestId !== feedRequestRef.current) return;
      if (cursor && error instanceof ApiError && error.status === 400) {
        try {
          const refreshed = await getPublicFeed({ sort, timeframe, from: from || undefined, to: to || undefined, pageSize: 12 });
          if (requestId !== feedRequestRef.current) return;
          setPosts(refreshed.data.map(enrichPost));
          setHasMore(refreshed.hasMore);
          setNextCursor(refreshed.nextCursor);
        } catch (refreshError) {
          setFeedError(refreshError instanceof Error ? refreshError.message : "The public feed could not be loaded.");
        }
      } else {
        setFeedError(error instanceof Error ? error.message : "The public feed could not be loaded.");
      }
    } finally {
      if (requestId === feedRequestRef.current) {
        loadingRef.current = false;
        setLoadingFeed(false);
      }
    }
  }, [enrichPost, from, sort, timeframe, to]);

  useEffect(() => {
    void loadFeed(null, true);
  }, [loadFeed]);

  useEffect(() => {
    let active = true;
    getThemes().then((items) => {
      if (!active) return;
      setThemes(items);
      if (items.length) setDraft((current) => current.themeKey ? current : { ...current, themeKey: items[0].key });
      setThemesError("");
    }).catch((error: unknown) => {
      if (active) setThemesError(error instanceof Error ? error.message : "Themes could not be loaded.");
    });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (!getAccessToken()) return;
    getCurrentUser().then(setUser).catch((error: unknown) => {
      setUser(null);
      if (!(error instanceof ApiError && error.status === 401)) {
        setNotice(error instanceof Error ? error.message : "Your session could not be restored.");
      }
    });
  }, []);

  useEffect(() => {
    const expireSession = () => {
      setUser(null);
      setAuthOpen(false);
      setNotice("Your session expired. Log in again to continue.");
    };
    window.addEventListener("stray-thoughts:auth-expired", expireSession);
    return () => window.removeEventListener("stray-thoughts:auth-expired", expireSession);
  }, []);

  useEffect(() => {
    const element = sentinelRef.current;
    if (!element || !hasMore || page !== "feed") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && nextCursor) void loadFeed(nextCursor);
    }, { rootMargin: "300px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, loadFeed, nextCursor, page]);

  const openPost = useCallback(async (id: string, knownPost?: Post) => {
    const requestId = ++detailRequestRef.current;
    setDetail(knownPost ?? null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const post = enrichPost(await getPost(id));
      if (requestId === detailRequestRef.current) setDetail(post);
    } catch (error) {
      if (requestId === detailRequestRef.current && !knownPost) {
        setDetailError(error instanceof Error ? error.message : "This thought could not be loaded.");
      }
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  }, [enrichPost]);

  const closeDetail = useCallback(() => {
    detailRequestRef.current += 1;
    setDetail(null);
    setDetailError("");
    setDetailLoading(false);
  }, []);

  const updatePost = useCallback((updated: Post) => {
    setDetail(updated);
    setPosts((current) => {
      if (updated.isHiddenByUser) return current.filter((post) => post.id !== updated.id);
      const exists = current.some((post) => post.id === updated.id);
      return exists ? current.map((post) => post.id === updated.id ? updated : post) : [updated, ...current];
    });
    setCommentedPosts((current) => current.map((post) => post.id === updated.id ? updated : post));
    setMyPosts((current) => current.map((post) => post.id === updated.id ? updated : post));
  }, []);

  const handleAuth = async (formMode: "login" | "register", username: string, password: string) => {
    setAuthBusy(true);
    setAuthError("");
    try {
      if (formMode === "register") await register(username, password);
      setUser(await login(username, password));
      setAuthOpen(false);
      setNotice(formMode === "register" ? "Your account is ready. Welcome!" : `Welcome back, ${username}!`);
      window.setTimeout(() => setNotice(""), 5000);
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Authentication failed.");
    } finally { setAuthBusy(false); }
  };

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setMyPosts([]);
    setCommentedPosts([]);
    setPage("feed");
    setNotice("You’ve logged out. You can still browse and post anonymously.");
    window.setTimeout(() => setNotice(""), 5000);
  };

  const loadCommentedPosts = async () => {
    if (!user) { setAuthOpen(true); return; }
    setPage("commented");
    setCommentedLoading(true);
    setCommentedError("");
    try {
      const partialPosts = await getCommentedPosts();
      const completePosts = await Promise.all(partialPosts.map((post) => getPost(post.id)));
      setCommentedPosts(completePosts.map(enrichPost));
    }
    catch (error) { setCommentedError(error instanceof Error ? error.message : "Your commented posts could not be loaded."); }
    finally { setCommentedLoading(false); }
  };

  const loadMyPosts = async () => {
    if (!user) { setAuthOpen(true); return; }
    setPage("my-posts");
    setMyPostsLoading(true);
    setMyPostsError("");
    try {
      const posts = await getMyPosts();
      setMyPosts(posts.map((post) => ({ ...enrichPost(post), userId: post.userId ?? user.id })));
    }
    catch (error) { setMyPostsError(error instanceof Error ? error.message : "Your posts could not be loaded."); }
    finally { setMyPostsLoading(false); }
  };

  const changeFeedVote = async (post: Post, direction: "up" | "down") => {
    if (!user) { setAuthOpen(true); return; }
    const next: VoteValue = post.currentUserVote === direction ? null : direction;
    const upvoteCount = Math.max(0, (post.upvoteCount ?? 0) + (next === "up" ? 1 : 0) - (post.currentUserVote === "up" ? 1 : 0));
    const downvoteCount = Math.max(0, (post.downvoteCount ?? 0) + (next === "down" ? 1 : 0) - (post.currentUserVote === "down" ? 1 : 0));
    try {
      await votePost(post.id, next);
      const updated = { ...post, currentUserVote: next, upvoteCount, downvoteCount };
      setPosts((current) => current.map((item) => item.id === post.id ? updated : item));
      setMyPosts((current) => current.map((item) => item.id === post.id ? updated : item));
      setCommentedPosts((current) => current.map((item) => item.id === post.id ? updated : item));
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          const refreshed = await getPost(post.id);
          setPosts((current) => current.map((item) => item.id === post.id ? refreshed : item));
          setMyPosts((current) => current.map((item) => item.id === post.id ? refreshed : item));
          setCommentedPosts((current) => current.map((item) => item.id === post.id ? refreshed : item));
          setNotice("Vote status refreshed. This thought may be hidden.");
        } catch {
          setNotice("This thought can’t be voted on right now. It may be hidden.");
        }
      } else {
        setNotice(error instanceof Error ? error.message : "Your vote could not be saved.");
      }
    }
  };

  const openCreate = () => {
    setDraft({ title: "", body: "", badgeEmoji: "", themeKey: availableThemes[0]?.key ?? "" });
    setFormError("");
    setIsPreview(false);
    setThemeAnimationFilter("static");
    setEmojiPickerOpen(false);
    setPreviewExpanded(false);
    setCreateOpen(true);
  };

  const availableThemes = useMemo(() => themes.filter((theme) => {
    const name = normalizeAnimationName(theme.animationName);
    const isSupported = supportedThemeAnimations.includes(name as (typeof supportedThemeAnimations)[number]);
    return themeAnimationFilter === "animated" ? Boolean(user) && isSupported : !name;
  }), [themeAnimationFilter, themes, user]);
  useEffect(() => {
    setDraft((current) => {
      if (availableThemes.some((theme) => theme.key === current.themeKey)) return current;
      return { ...current, themeKey: availableThemes[0]?.key ?? "" };
    });
  }, [availableThemes]);

  const selectedTheme = availableThemes.find((theme) => theme.key === draft.themeKey) ?? null;
  const emojiIsValid = draft.badgeEmoji === "" || emojiPattern.test(draft.badgeEmoji);
  const canPreview = draft.title.trim().length > 0 &&
    draft.title.length <= 30 &&
    draft.body.trim().length > 0 &&
    draft.body.length <= 1000 &&
    emojiIsValid &&
    Boolean(selectedTheme);

  const previewPost: Post = {
    id: "preview",
    title: draft.title.trim(),
    body: draft.body.trim(),
    badgeEmoji: draft.badgeEmoji,
    createdAt: new Date().toISOString(),
    theme: selectedTheme,
  };

  const submitPost = async () => {
    if (!canPreview || !selectedTheme) {
      setFormError("Please check the required fields and choose a theme.");
      return;
    }
    setPosting(true);
    setFormError("");
    try {
      await createPost({
        title: draft.title.trim(),
        body: draft.body.trim(),
        badgeEmoji: draft.badgeEmoji,
        themeKey: selectedTheme.key,
      });
      setCreateOpen(false);
      setNotice("Your thought is out in the world. Thanks for sharing!");
      window.setTimeout(() => setNotice(""), 5000);
      void loadFeed(null, true);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Your thought could not be posted.");
    } finally {
      setPosting(false);
    }
  };
const animatedThemeAuthError = !user && themeAnimationFilter === "animated";
const renderThemeControls = (id: string) => (
  <div className="theme-selection-row">
    <div className="theme-field">
      <label className="form-label-custom" htmlFor={`${id}-animation-filter`}>Theme animation</label>
      <select
        id={`${id}-animation-filter`}
        className="input-custom"
        value={themeAnimationFilter}
        onChange={(event) => setThemeAnimationFilter(event.target.value as "static" | "animated")}
      >
        <option value="static">Non-animated</option>
        <option value="animated">Animated</option>
      </select>
    </div>
    <div className="theme-field">
      <label className="form-label-custom" htmlFor={id}>Pick a mood</label>
      <select
        id={id}
        className="input-custom theme-select"
        value={draft.themeKey}
        disabled={animatedThemeAuthError || availableThemes.length === 0}
        aria-describedby={animatedThemeAuthError ? `${id}-animated-auth-error` : undefined}
        onChange={(event) => setDraft({ ...draft, themeKey: event.target.value })}
      >
        <option value="" disabled>{animatedThemeAuthError ? "Sign in to choose" : "Choose a color…"}</option>
        {availableThemes.map((theme) => (
          <option value={theme.key} key={theme.id}>{theme.displayName}</option>
        ))}
      </select>
      {animatedThemeAuthError
        ? <span id={`${id}-animated-auth-error`} className="field-error theme-access-error" role="status">Animated themes are for logged in users only.</span>
        : availableThemes.length === 0 && <span className="field-error">No themes match this filter.</span>}
    </div>
  </div>
);
  return (
    <div className={`app-shell theme-${mode}`}>
      <header className="site-header">
        <a className="brand" href="#" onClick={(event) => { event.preventDefault(); setPage("feed"); }}>
          <span className="brand__mark"><img src={thoughtEmoji} alt="" /></span>
          <span className="brand__copy">
            <span className="brand__name">stray thoughts<span className="brand__dot">.</span></span>
            <span className="brand__tagline">tiny space to share ideas</span>
          </span>
        </a>
        <nav className="header-nav" aria-label="Main navigation">
          <button className={`nav-link ${page === "feed" ? "is-active" : ""}`} onClick={() => setPage("feed")}>the feed</button>
          <button className={`nav-link ${page === "about" ? "is-active" : ""}`} onClick={() => setPage("about")}>about</button>
          {user && <button className={`nav-link ${page === "my-posts" ? "is-active" : ""}`} onClick={() => void loadMyPosts()}>my posts</button>}
          {user && <button className={`nav-link ${page === "commented" ? "is-active" : ""}`} onClick={() => void loadCommentedPosts()}>my comments</button>}
        </nav>
        <div className="account-actions">
          {user ? (
            <>
              <span className="account-username"><i className="bi bi-person-circle" /> {user.username}</span>
              <button className="account-button" onClick={() => void handleLogout()}>Log out</button>
            </>
          ) : (
            <button className="account-button" onClick={() => { setAuthError(""); setAuthOpen(true); }}>Log in</button>
          )}
        </div>
        <button className="mode-toggle" aria-label={`Switch to ${mode === "light" ? "dark" : "light"} mode`} onClick={toggleMode}>
          <i className={`bi ${mode === "light" ? "bi-moon-stars-fill" : "bi-sun-fill"}`} aria-hidden="true" />
          <span>{mode === "light" ? "night mode" : "day mode"}</span>
        </button>
      </header>

      {page === "feed" ? (
        <main className="main-content">
          <section className="hero">
            <div className="hero__copy">
              <span className="eyebrow"><span className="eyebrow__sparkle">🏠</span> FLEETING IDEAS, SHARE IT</span>
              <h1>A home for your<br /><span>stray thoughts.</span></h1>
              <p>Little things, big feelings, odd observations.<br className="desktop-break" /> Let it out! :D</p>
              <span className="eyebrow"> <i className="bi bi-arrow-up-right" aria-hidden="true"></i> Click a post to see the full-size version.</span>
            </div>
            <div className="hero-doodle" aria-hidden="true">
              <span className="doodle-spark doodle-spark--one">✳</span>
              <span className="doodle-spark doodle-spark--two">✦</span>
              <div className="doodle-cloud"><img src={thoughtEmoji} alt="" /></div>
              {/* <span className="doodle-caption">it’s okay, let it out!</span> */}
              <span className="doodle-caption">what is it? I wanna hear!</span> 
            </div>
          </section>

          <div className="feed-heading">
            <div>
              <span className="eyebrow">A GENTLE SCROLL</span>
              <h2>Fresh from the brain <span>🧠</span></h2>
              <span className="feed-heading__note"><span className="online-dot" /> anonymous thoughts </span>
            </div>
          </div>

          <section className="feed-filters" aria-label="Feed filters">
            <label>Sort by
              <select value={sort} onChange={(event) => setSort(event.target.value as FeedQuery["sort"])}>
                <option value="new">New</option>
                <option value="oldest">Oldest</option>
                <option value="top-voted">Top Voted</option>
                <option value="most-downvoted">Most Downvoted</option>
              </select>
            </label>
            {(sort === "top-voted" || sort === "most-downvoted") && (
              <label>Timeframe
                <select value={timeframe} onChange={(event) => setTimeframe(event.target.value as NonNullable<FeedQuery["timeframe"]>)}>
                  <option value="day">Today</option>
                  <option value="week">This week</option>
                  <option value="month">This month</option>
                  <option value="year">This year</option>
                  <option value="all-time">All time</option>
                </select>
              </label>
            )}
            <label>From
              <input aria-label="From date" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
            </label>
            <label>To
              <input aria-label="To date" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
            </label>
          </section>

          {feedError && (
            <div className="alert-card" role="alert">
              <i className="bi bi-cloud-slash" aria-hidden="true" />
              <div><strong>Hmm, the thoughts aren’t loading.</strong><p>{feedError}</p></div>
              <button className="button button--small" onClick={() => void loadFeed(null, true)}>Try again</button>
            </div>
          )}

          {!feedError && posts.length === 0 && !loadingFeed && (
            <div className="empty-state">
              <span>🫧</span>
              <h3>It’s a little quiet in here.</h3>
              <p>Be the first to leave a thought for someone to find.</p>
              <button className="button button--primary" onClick={openCreate}>Share a thought <i className="bi bi-arrow-up-right" /></button>
            </div>
          )}

          <section className="thought-grid" aria-label="Public thoughts">
            {posts.map((post) => (
              <div className="post-card-wrap" key={post.id}>
                <ThoughtCard
                  post={post}
                  mode={mode}
                  onOpen={() => void openPost(post.id)}
                  onVote={(direction) => void changeFeedVote(post, direction)}
                  onComments={() => void openPost(post.id)}
                />
              </div>
            ))}
            {loadingFeed && Array.from({ length: posts.length ? 3 : 6 }, (_, index) => (
              <div className="thought-skeleton" key={`skeleton-${index}`} aria-hidden="true">
                <span /><div /><div /><div />
              </div>
            ))}
          </section>
          <div ref={sentinelRef} className="feed-sentinel" />
          {hasMore && !loadingFeed && (
            <div className="load-more-wrap">
              <button className="button button--outline" onClick={() => nextCursor && void loadFeed(nextCursor)}>
                Show me more <i className="bi bi-arrow-down" aria-hidden="true" />
              </button>
            </div>
          )}
        </main>
      ) : page === "commented" ? (
        <main className="main-content commented-page">
          <div className="feed-heading">
            <div><span className="eyebrow">YOUR LITTLE TRAIL</span><h2>Posts you’ve commented on</h2></div>
            <button className="button button--outline" onClick={() => setPage("feed")}>Back to the feed</button>
          </div>
          {commentedError && <div className="alert-card" role="alert"><i className="bi bi-exclamation-circle" />{commentedError}</div>}
          {commentedLoading && <div className="modal-loading"><span className="spinner-border" /> Finding your posts…</div>}
          {!commentedLoading && !commentedError && commentedPosts.length === 0 && <div className="empty-state"><span>💬</span><h3>No comment threads yet.</h3><p>When you join a conversation, you’ll find it here.</p></div>}
          <section className="thought-grid" aria-label="Posts you commented on">
            {commentedPosts.map((post) => (
              <div className="post-card-wrap" key={post.id}>
                <ThoughtCard post={post} mode={mode} onOpen={() => void openPost(post.id, post)} onVote={(direction) => void changeFeedVote(post, direction)} onComments={() => void openPost(post.id, post)} />
              </div>
            ))}
          </section>
        </main>
      ) : page === "my-posts" ? (
        <main className="main-content my-posts-page">
          <div className="feed-heading">
            <div><span className="eyebrow">YOUR LITTLE CORNER</span><h2>Posts you’ve shared</h2></div>
            <button className="button button--outline" onClick={() => setPage("feed")}>Back to the feed</button>
          </div>
          {myPostsError && <div className="alert-card" role="alert"><i className="bi bi-exclamation-circle" />{myPostsError}</div>}
          {myPostsLoading && <div className="modal-loading"><span className="spinner-border" /> Finding your posts…</div>}
          {!myPostsLoading && !myPostsError && myPosts.length === 0 && <div className="empty-state"><span>💭</span><h3>No thoughts shared yet.</h3><p>Your posts will show up here when you share them.</p></div>}
          <section className="thought-grid" aria-label="Your posts">
            {myPosts.map((post) => (
              <div className="post-card-wrap" key={post.id}>
                <ThoughtCard post={post} mode={mode} onOpen={() => void openPost(post.id, post)} onVote={(direction) => void changeFeedVote(post, direction)} onComments={() => void openPost(post.id, post)} />
              </div>
            ))}
          </section>
        </main>
      ) : (
        <main className="about-page">
          <div className="about-card">
            <span className="eyebrow"> - John Michael De Borja</span>
            <h2>So like... what's this project about?</h2>
            <p>
              Honestly? because I wanted to make a mini pet project with assistance of AI. Just so I can say "LOOK I'VE DONE THE THING". This project turned out alot more interesting than I initially anticipated.
            </p>
            <p>
              Even the AI generated content for this <i>About</i> page that I prompted to just be placeholder turned out to be a freaking banger. Unbelievable. Check it out below.
            </p>
            <br/>
            <p>
              and hey, thanks for taking the time to visit this website. if you feel like it maybe leave some of your thoughts here about this project? Maybe you have some colors you'd like to see here? some more sparkles with post like selectable animations? let me know!
            </p>
            <br/>
            <br/>
            <h2>Please be kind!</h2>
            <p>Like don't put anything alerting here! You can check the Admin Side of this project with the button below to see how I manage the content being posted here.</p>
            <a className="button button--primary" target="_blank" href={import.meta.env.VITE_API_BASE_URL}>Stray Thoughts Admin Side <i className="bi bi-arrow-up-right" /></a>
            
            <div className="about-divider"><span>✦</span></div>
            <p>Beneath this sentence are the banger AI generated placeholder it made. I just thought it was too cool to delete. copilot got that shakespeare in it.</p>
            
            <span className="eyebrow"><span className="eyebrow__sparkle">✳</span> A NOTE FROM US</span>
            <h1>Hi, thought-haver.</h1>
            <p className="about-intro">This little corner of the internet is for the thoughts that don’t always have somewhere to go.</p>
            <h2>Why are we here?</h2>
            <p>Because brains are busy places. Sometimes you just need to put a thought down, without attaching your name or figuring out what to do with it next. Here, you can share a tiny win, a weird question, a passing feeling, or absolutely anything in between.</p>
            <h2>A small promise</h2>
            <p>Thoughts are shared publicly and anonymously. Please be kind to the humans behind them (and to yourself). This is a place to let things out, not to take things out on someone else.</p>
          </div>
          {/* <p className="about-signoff">made for the things that wander through your mind <span>♡</span></p> */}
        </main>
      )}

      <div className="floating-actions">
        <button className="floating-button floating-button--about" onClick={() => setPage(page === "about" ? "feed" : "about")} aria-label="About Stray Thoughts">
          <i className="bi bi-question-lg" aria-hidden="true" />
          <span>about</span>
        </button>
        <button className="floating-button floating-button--create" onClick={openCreate} aria-label="Create a post">
          <i className="bi bi-plus-lg" aria-hidden="true" />
          <span>leave a thought</span>
        </button>
      </div>
      <footer className="site-footer"><span>i really appreciate you took the time to read these! thanks! :D</span></footer>

      {notice && <div className="toast-note" role="status"><i className="bi bi-check-circle-fill" /> {notice}</div>}

      {(detailLoading || detail || detailError) && (
        <Modal title="Thought details" onClose={closeDetail}>
          <div className="modal-heading">
            <div><span className="eyebrow">A STRAY THOUGHT</span><h2>Take a closer look</h2></div>
            <button className="icon-button" onClick={closeDetail} aria-label="Close"><i className="bi bi-x-lg" /></button>
          </div>
          <div className="modal-body">
            {detailLoading && <div className="modal-loading"><span className="spinner-border" /> <span>Finding that thought…</span></div>}
            {detailError && <div className="alert-card alert-card--modal" role="alert"><i className="bi bi-exclamation-circle" /> <span>{detailError}</span></div>}
            {detail && <PostDetails post={detail} mode={mode} user={user} themes={themes} onPostChange={updatePost} onAuthRequired={() => { setAuthError(""); setAuthOpen(true); }} />}
          </div>
        </Modal>
      )}

      {authOpen && (
        <Modal title="Account" onClose={() => setAuthOpen(false)} className="auth-modal">
          <AuthDialog onSubmit={handleAuth} onClose={() => setAuthOpen(false)} busy={authBusy} error={authError} />
        </Modal>
      )}

      {createOpen && (
        <Modal title={previewExpanded ? "Preview your thought" : isPreview ? "Preview your thought" : "Leave a thought"} onClose={() => { setCreateOpen(false); setPreviewExpanded(false); }} className="create-modal">
          {previewExpanded ? (
            <>
              <div className="modal-heading">
                <div><span className="eyebrow">JUST A LITTLE PREVIEW</span><h2>Your thought, up close</h2></div>
                <button className="icon-button" onClick={() => setPreviewExpanded(false)} aria-label="Back to preview"><i className="bi bi-arrow-left" /></button>
              </div>
              <ThoughtCard post={previewPost} mode={mode} onOpen={() => undefined} compact openable={false} />
              <p className="modal-footnote">this is how your thought will appear in the feed <span>♡</span></p>
            </>
          ) : isPreview ? (
            <>
              <div className="modal-heading">
                <div><span className="eyebrow">JUST A LITTLE PREVIEW</span><h2>Looks like a thought.</h2></div>
                <div className="preview-heading-actions">
                  <button className="preview-mode-toggle" 
                  onClick={toggleMode}
                  aria-label={`Switch to ${mode === "light" ? "dark" : "light"} mode`}>
                    <i className={`bi ${mode === "light" ? "bi-moon-stars-fill" : "bi-sun-fill"}`} aria-hidden="true" />
                  </button>
                  
                  {/* <button className="mode-toggle" aria-label={`Switch to ${mode === "light" ? "dark" : "light"} mode`} onClick={toggleMode}>
                    <i className={`bi ${mode === "light" ? "bi-moon-stars-fill" : "bi-sun-fill"}`} aria-hidden="true" />
                    <span>{mode === "light" ? "night mode" : "day mode"}</span>
                  </button> */}
                  <button className="icon-button" onClick={() => setIsPreview(false)} aria-label="Back to edit"><i className="bi bi-pencil" /></button>
                </div>
              </div>
              <div className={`preview-card-wrap preview-${mode}`}>
                <ThoughtCard post={previewPost} mode={mode} onOpen={() => setPreviewExpanded(true)} />
              </div>

              <div className="preview-mood-control">
                {renderThemeControls("preview-post-theme")}
                {themesError && (
                  <div className="field-error theme-error">
                    {themesError}{" "}
                    <button
                      type="button"
                      onClick={() => getThemes().then((items) => { setThemes(items); setThemesError(""); }).catch((error: unknown) => setThemesError(error instanceof Error ? error.message : "Themes could not be loaded."))}
                    >
                      Try again
                    </button>
                  </div>
                )}
              </div>

              <p className="preview-instruction"><i className="bi bi-cursor" aria-hidden="true" /> Click your thought to see the full-size version.</p>
              {formError && <div className="field-error form-error" role="alert">{formError}</div>}
              <div className="modal-footer-custom preview-footer">
                <button className="button button--text" onClick={() => setIsPreview(false)}>Back to edit</button>
                <button className="button button--primary" disabled={posting || !canPreview} onClick={() => void submitPost()}>
                  {posting ? <><span className="spinner-border spinner-border-sm" /> Posting…</> : <>Post this thought <i className="bi bi-send" aria-hidden="true" /></>}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="modal-heading">
                <div>
                  <span className="eyebrow">{formError ? "ONE LAST CHECK" : "CREATE A THOUGHT"}</span>
                  <h2>{formError ? "Let’s get it just right" : "What’s on your mind?"}</h2>
                </div>
                <button className="icon-button" onClick={() => setCreateOpen(false)} aria-label="Close"><i className="bi bi-x-lg" /></button>
              </div>
              <div className="modal-body-content">
                <label className="form-label-custom" htmlFor="post-title">Title <span>{draft.title.length}/30</span></label>
                <input id="post-title" className="input-custom" maxLength={30} value={draft.title} placeholder="Give it a name…" onChange={(event) => setDraft({ ...draft, title: event.target.value })} />

                <label className="form-label-custom" htmlFor="post-body">The thought itself <span>{draft.body.length}/1000</span></label>
                <textarea id="post-body" className="input-custom textarea-custom" maxLength={1000} value={draft.body} placeholder="Tell me what you're thinking…" onChange={(event) => setDraft({ ...draft, body: event.target.value })} />

                <div className="form-row-custom">
                  <div className="emoji-field">
                    <label className="form-label-custom" htmlFor="post-emoji">Add an emoji <span>optional</span></label>
                    <div className="emoji-picker-control" ref={emojiPickerRef}>
                      <input id="post-emoji" className={`input-custom emoji-input ${!emojiIsValid ? "input-invalid" : ""}`} value={draft.badgeEmoji} readOnly placeholder="✨" onFocus={() => setEmojiPickerOpen(true)} onClick={() => setEmojiPickerOpen(true)} />
                      <button
                        type="button"
                        className="emoji-picker-trigger"
                        aria-label="Choose an emoji"
                        aria-expanded={emojiPickerOpen}
                        onClick={() => setEmojiPickerOpen((open) => !open)}
                      >
                        <i className="bi bi-emoji-smile" aria-hidden="true" />
                      </button>
                      {emojiPickerOpen && (
                        <div className="emoji-picker-popover">
                          <Suspense fallback={<div className="emoji-picker-loading">Loading emoji…</div>}>
                            <EmojiPicker
                              width="100%"
                              height={340}
                              theme={mode}
                              skinTonesDisabled
                              autoFocusSearch={false}
                              previewConfig={{ showPreview: false }}
                              className="thought-emoji-picker"
                              onEmojiClick={(selection) => {
                                setDraft((current) => ({ ...current, badgeEmoji: selection.emoji }));
                                setEmojiPickerOpen(false);
                              }}
                            />
                          </Suspense>
                        </div>
                      )}
                    </div>
                    {!emojiIsValid && <span className="field-error">Please enter one emoji.</span>}
                  </div>
                  {renderThemeControls("preview-post-theme")}
                </div>
                {formError && <div className="field-error form-error" role="alert">{formError}</div>}
              </div>
              <div className="modal-footer-custom">
                <button className="button button--text" onClick={() => setCreateOpen(false)}>Cancel</button>
                <button className="button button--primary" disabled={!canPreview} onClick={() => { setFormError(""); setPreviewExpanded(false); setIsPreview(true); }}>
                  Preview <i className="bi bi-arrow-right" aria-hidden="true" />
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}

export default App;
