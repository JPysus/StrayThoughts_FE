import { useCallback, useEffect, useRef, useState } from "react";
import {
  createPost,
  getPost,
  getPublicFeed,
  getThemes,
  type CreatePostInput,
  type Post,
  type Theme,
} from "./api";
import strayThoughtsIcon from "./stray_thoughts_icon.svg";
type ColorMode = "light" | "dark";
type Page = "feed" | "about";

// const thoughtEmoji = "https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/1f4ad.svg";
const thoughtEmoji = strayThoughtsIcon;
const emojiPattern = /^(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3)$/u;

function useInitialMode(): ColorMode {
  const saved = window.localStorage.getItem("stray-thoughts-mode");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "just now"
    : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function postPalette(theme: Theme | null, mode: ColorMode): React.CSSProperties {
  if (!theme) return {};
  return {
    "--post-bg": mode === "dark" ? theme.darkBg : theme.lightBg,
    "--post-border": mode === "dark" ? theme.darkBorder : theme.lightBorder,
    "--post-text": mode === "dark" ? theme.darkText : theme.lightText,
  } as React.CSSProperties;
}
function decodeHtmlEntities(text: string): string {
  if (!text || !text.includes("&")) return text;

  const textarea = document.createElement("textarea");
  textarea.innerHTML = text;
  return textarea.value;
}

function PostCard({ post, mode, onClick, compact = false }: {
  post: Post;
  mode: ColorMode;
  onClick: () => void;
  compact?: boolean;
}) {
  const decodedTitle = decodeHtmlEntities(post.title);
  const decodedBody = decodeHtmlEntities(post.body);
  const body = compact || decodedBody.length <= 150
    ? decodedBody
    : `${decodedBody.slice(0, 150).trimEnd()}…`;

  return (
    <button
      className={`thought-card ${compact ? "thought-card--compact" : ""}`}
      style={postPalette(post.theme, mode)}
      onClick={onClick}
      type="button"
    >
      <span className="thought-card__emoji" aria-hidden="true">{post.badgeEmoji || "💭"}</span>
      <span className="thought-card__date">{formatDate(post.createdAt)}</span>
      <span className="thought-card__content">
        <span className="thought-card__title">{decodedTitle}</span>
        <span className="thought-card__body">{body}</span>
      </span>
      <span className="thought-card__meta">
        <span>{post.theme?.displayName ?? "a stray thought"}</span>
        <i className="bi bi-arrow-up-right" aria-hidden="true" />
      </span>
    </button>
  );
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
  const [posts, setPosts] = useState<Post[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [feedError, setFeedError] = useState("");
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [themes, setThemes] = useState<Theme[]>([]);
  const [themesError, setThemesError] = useState("");
  const [detail, setDetail] = useState<Post | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const [previewMode, setPreviewMode] = useState<ColorMode>("light");
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [draft, setDraft] = useState<CreatePostInput>({ title: "", body: "", badgeEmoji: "", themeKey: "" });
  const [formError, setFormError] = useState("");
  const [posting, setPosting] = useState(false);
  const [notice, setNotice] = useState("");
  const loadingRef = useRef(false);
  const detailRequestRef = useRef(0);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const toggleMode = useCallback(() => {
    setMode((current) => {
      const next = current === "light" ? "dark" : "light";
      window.localStorage.setItem("stray-thoughts-mode", next);
      return next;
    });
  }, []);

  const loadFeed = useCallback(async (cursor: string | null = null, reset = false) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoadingFeed(true);
    setFeedError("");
    try {
      const pageData = await getPublicFeed(cursor);
      setPosts((current) => reset ? pageData.data : [...current, ...pageData.data]);
      setHasMore(pageData.hasMore);
      setNextCursor(pageData.nextCursor);
    } catch (error) {
      setFeedError(error instanceof Error ? error.message : "The public feed could not be loaded.");
    } finally {
      loadingRef.current = false;
      setLoadingFeed(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed(null, true);
    getThemes().then((items) => {
      setThemes(items);
      if (items.length) setDraft((current) => current.themeKey ? current : { ...current, themeKey: items[0].key });
    }).catch((error: unknown) => {
      setThemesError(error instanceof Error ? error.message : "Themes could not be loaded.");
    });
  }, [loadFeed]);

  useEffect(() => {
    const element = sentinelRef.current;
    if (!element || !hasMore || page !== "feed") return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && nextCursor) void loadFeed(nextCursor);
    }, { rootMargin: "300px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, loadFeed, nextCursor, page]);

  const openPost = useCallback(async (id: string) => {
    const requestId = ++detailRequestRef.current;
    setDetail(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const post = await getPost(id);
      if (requestId === detailRequestRef.current) setDetail(post);
    } catch (error) {
      if (requestId === detailRequestRef.current) {
        setDetailError(error instanceof Error ? error.message : "This thought could not be loaded.");
      }
    } finally {
      if (requestId === detailRequestRef.current) setDetailLoading(false);
    }
  }, []);

  const closeDetail = useCallback(() => {
    detailRequestRef.current += 1;
    setDetail(null);
    setDetailError("");
    setDetailLoading(false);
  }, []);

  const openCreate = () => {
    setDraft({ title: "", body: "", badgeEmoji: "", themeKey: themes[0]?.key ?? "" });
    setFormError("");
    setIsPreview(false);
    setPreviewMode("light");
    setPreviewExpanded(false);
    setCreateOpen(true);
  };

  const selectedTheme = themes.find((theme) => theme.key === draft.themeKey) ?? null;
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
      const created = await createPost({
        title: draft.title.trim(),
        body: draft.body.trim(),
        badgeEmoji: draft.badgeEmoji,
        themeKey: selectedTheme.key,
      });
      setPosts((current) => [{ ...created, theme: created.theme?.lightBg ? created.theme : selectedTheme }, ...current]);
      setCreateOpen(false);
      setNotice("Your thought is out in the world. Thanks for sharing!");
      window.setTimeout(() => setNotice(""), 5000);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Your thought could not be posted.");
    } finally {
      setPosting(false);
    }
  };
const renderMoodSelect = (id: string) => (
  <div className="theme-field">
    <label className="form-label-custom" htmlFor={id}>Pick a mood</label>
    <select
      id={id}
      className="input-custom theme-select"
      value={draft.themeKey}
      onChange={(event) => setDraft({ ...draft, themeKey: event.target.value })}
    >
      <option value="" disabled>Choose a color…</option>
      {themes.map((theme) => (
        <option value={theme.key} key={theme.id}>{theme.displayName}</option>
      ))}
    </select>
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
        </nav>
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
              <span className="feed-heading__note"><span className="online-dot" /> anonymous thoughts </span>
            </div>
          </div>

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
              <PostCard key={post.id} post={post} mode={mode} onClick={() => void openPost(post.id)} />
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
            {detail && <PostCard post={detail} mode={mode} onClick={() => undefined} compact />}
            {detail && <p className="modal-footnote">left here anonymously, with care <span>♡</span></p>}
          </div>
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
              <PostCard post={previewPost} mode={previewMode} onClick={() => undefined} compact />
              <p className="modal-footnote">this is how your thought will appear in the feed <span>♡</span></p>
            </>
          ) : isPreview ? (
            <>
              <div className="modal-heading">
                <div><span className="eyebrow">JUST A LITTLE PREVIEW</span><h2>Looks like a thought.</h2></div>
                <div className="preview-heading-actions">
                  <button className="preview-mode-toggle" 
                  onClick={() => {
                    setPreviewMode((current) => (current === "light" ? "dark" : "light"));
                    toggleMode();
                  }}
                  aria-label={`Use ${previewMode === "light" ? "dark" : "light"} preview`}>
                    <i className={`bi ${previewMode === "light" ? "bi-moon-stars-fill" : "bi-sun-fill"}`} aria-hidden="true" />
                  </button>
                  
                  {/* <button className="mode-toggle" aria-label={`Switch to ${mode === "light" ? "dark" : "light"} mode`} onClick={toggleMode}>
                    <i className={`bi ${mode === "light" ? "bi-moon-stars-fill" : "bi-sun-fill"}`} aria-hidden="true" />
                    <span>{mode === "light" ? "night mode" : "day mode"}</span>
                  </button> */}
                  <button className="icon-button" onClick={() => setIsPreview(false)} aria-label="Back to edit"><i className="bi bi-pencil" /></button>
                </div>
              </div>
              <div className={`preview-card-wrap preview-${previewMode}`}>
                <PostCard post={previewPost} mode={previewMode} onClick={() => setPreviewExpanded(true)} />
              </div>

              <div className="preview-mood-control">
                {renderMoodSelect("preview-post-theme")}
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
                  <span className="eyebrow">{formError ? "ONE LAST CHECK" : "share with care ❣️"}</span>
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
                    <input id="post-emoji" className={`input-custom emoji-input ${!emojiIsValid ? "input-invalid" : ""}`} value={draft.badgeEmoji} maxLength={16} placeholder="✨" onChange={(event) => setDraft({ ...draft, badgeEmoji: event.target.value.trim() })} />
                    {!emojiIsValid && <span className="field-error">Please enter one emoji.</span>}
                  </div>
                  {renderMoodSelect("preview-post-theme")}
                </div>
                {formError && <div className="field-error form-error" role="alert">{formError}</div>}
              </div>
              <div className="modal-footer-custom">
                <button className="button button--text" onClick={() => setCreateOpen(false)}>Cancel</button>
                <button className="button button--primary" disabled={!canPreview} onClick={() => { setFormError(""); setPreviewExpanded(false); setPreviewMode(mode); setIsPreview(true); }}>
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
