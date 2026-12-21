import { useEffect, useState } from "react";
import { deleteStory, getStoryPdfUrl, listStories } from "../api";
import {
  BookIcon,
  ChevronLeftIcon,
  ChildAvatarBadge,
  DownloadIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  SparklesIcon,
  TrashIcon,
} from "./Icons";

export default function StoryLibrary({
  user = null,
  childrenProfiles = [],
  initialChildFilter = null,
  onOpenStory,
  onCreateNew,
  onNeedLogin,
  onBack,
}) {
  const [childFilter, setChildFilter] = useState(initialChildFilter);
  const [stories, setStories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setChildFilter(initialChildFilter);
  }, [initialChildFilter]);

  async function refresh(activeChild = childFilter) {
    if (!user) {
      setStories([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await listStories(activeChild);
      setStories(data.stories || []);
    } catch (err) {
      setError(err.message || "Could not load saved stories.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh(childFilter);
  }, [user?.id, childFilter]);

  async function handleDelete(id) {
    if (!window.confirm("Delete this saved story?")) return;
    try {
      await deleteStory(id);
      setStories((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <section className="page-shell">
      <div className="wrap">
        <div className="page-top">
          <button className="pill ghost ic-btn" onClick={onBack}>
            <ChevronLeftIcon size={18} /> Back Home
          </button>
          <div className="row">
            <button className="pill ghost ic-btn" onClick={() => refresh(childFilter)}>
              <RefreshIcon size={16} /> Refresh
            </button>
            <button className="pill yellow ic-btn" onClick={onCreateNew}>
              <PlusIcon size={17} /> Create Story
            </button>
          </div>
        </div>

        <div className="card-panel">
          <div className="panel-head">
            <h1 className="panel-title ic-head">
              <BookIcon size={28} />{" "}
              {user ? `${user.full_name}'s Storybook Library` : "Storybook Library"}
            </h1>
            <p className="panel-sub">
              {user
                ? "Read your family's saved storybooks anytime or download them as printable PDFs."
                : "Sign in to keep a private family library organized for each child."}
            </p>
          </div>

          {!user && (
            <div className="guest-banner">
              <span className="ic-btn">
                <LockIcon size={18} /> Want a private family library and saved child profiles?
              </span>
              <button className="pill green" onClick={() => onNeedLogin("register")}>
                Create Parent Account
              </button>
            </div>
          )}

          {user && childrenProfiles.length > 0 && (
            <div className="chip-row" style={{ marginBottom: 18 }}>
              <button
                className={`chip ${childFilter === null ? "active" : ""}`}
                onClick={() => setChildFilter(null)}
              >
                All Family Stories
              </button>
              {childrenProfiles.map((c) => (
                <button
                  key={c.id}
                  className={`chip chip-av ${childFilter === c.id ? "active" : ""}`}
                  onClick={() => setChildFilter(c.id)}
                >
                  <ChildAvatarBadge avatarId={c.avatar} size={22} />
                  <span>
                    {c.name} ({c.story_count})
                  </span>
                </button>
              ))}
            </div>
          )}

          {error && <div className="alert-err">{error}</div>}

          {loading ? (
            <div className="loading-box">
              <div className="spinner" />
              <b>Loading your storybooks...</b>
            </div>
          ) : stories.length === 0 ? (
            <div className="center-empty">
              <BookIcon size={44} />
              <h3>No saved stories yet</h3>
              <p>Create your first personalized storybook and it will appear right here.</p>
              <button className="btn yellow ic-btn" onClick={onCreateNew}>
                <SparklesIcon size={18} /> Create First Story
              </button>
            </div>
          ) : (
            <div className="lib-grid">
              {stories.map((st) => (
                <article key={st.id} className="lib-card">
                  <div className="lib-cover">
                    {st.coverUrl ? (
                      <img src={st.coverUrl} alt={st.title} loading="lazy" />
                    ) : (
                      <BookIcon size={42} />
                    )}
                    <span className="lib-mode">{st.language}</span>
                  </div>
                  <div className="lib-body">
                    <h3
                      className={st.language === "Urdu" ? "ur" : ""}
                      dir={st.language === "Urdu" ? "rtl" : "ltr"}
                    >
                      {st.title}
                    </h3>
                    <small className="lib-meta">
                      For {st.child_name} (Age {st.age}) · {st.topic} · {st.page_count} pages
                    </small>
                    <div className="lib-actions">
                      <button className="pill green" onClick={() => onOpenStory(st)}>
                        Read Story
                      </button>
                      <a
                        className="pill ghost ic-btn"
                        href={getStoryPdfUrl(st.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <DownloadIcon size={15} /> PDF
                      </a>
                      <button
                        className="icon-del"
                        onClick={() => handleDelete(st.id)}
                        title="Delete story"
                        aria-label="Delete story"
                      >
                        <TrashIcon size={17} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
