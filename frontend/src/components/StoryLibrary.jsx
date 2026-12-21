import { useEffect, useState } from "react";
import { deleteStory, getStoryPdfUrl, listStories } from "../api";

export default function StoryLibrary({
  user = null,
  childrenProfiles = [],
  initialChildFilter = null,
  onOpenStory,
  onCreateNew,
  onBenchmark,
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
          <button className="pill ghost" onClick={onBack}>
            ← Back Home
          </button>
          <div className="row">
            <button className="pill ghost" onClick={() => refresh(childFilter)}>
              🔄 Refresh
            </button>
            <button className="pill yellow" onClick={onCreateNew}>
              + Create Story
            </button>
          </div>
        </div>

        <div className="card-panel">
          <div className="panel-head">
            <h1 className="panel-title">
              📚 {user ? `${user.full_name}'s Storybook Library` : "Guest Storybook Library"}
            </h1>
            <p className="panel-sub">
              {user
                ? "Your family's private saved stories stored in SQLite with illustrations, safety reports, and PDC metrics."
                : "Guest stories are shown here. Log in to save private stories linked to your children's profiles."}
            </p>
          </div>

          {!user && (
            <div className="guest-banner">
              <span>🔐 Want a private family library &amp; saved child profiles?</span>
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
                📚 All Family Stories
              </button>
              {childrenProfiles.map((c) => (
                <button
                  key={c.id}
                  className={`chip ${childFilter === c.id ? "active" : ""}`}
                  onClick={() => setChildFilter(c.id)}
                >
                  {c.avatar || "🌟"} {c.name} ({c.story_count})
                </button>
              ))}
            </div>
          )}

          {error && <div className="alert-err">⚠️ {error}</div>}

          {loading ? (
            <div className="loading-box">
              <div className="spinner" />
              <b>Loading saved stories from SQLite...</b>
            </div>
          ) : stories.length === 0 ? (
            <div className="center-empty">
              <h3>No saved stories yet!</h3>
              <p>Create your first AI storybook and it will automatically be saved here.</p>
              <button className="btn yellow" onClick={onCreateNew}>
                ✨ Create First Story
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
                      <span>📖</span>
                    )}
                    <span className="lib-mode">{st.execution_mode}</span>
                  </div>
                  <div className="lib-body">
                    <h3
                      className={st.language === "Urdu" ? "ur" : ""}
                      dir={st.language === "Urdu" ? "rtl" : "ltr"}
                    >
                      {st.title}
                    </h3>
                    <small className="lib-meta">
                      {st.child_name} (Age {st.age}) • {st.language} • {st.page_count} pages
                    </small>
                    <div className="lib-stats">
                      <span>⏱ {st.metrics?.total_time_sec ?? 0}s</span>
                      <span>🧵 {st.workers_used}w</span>
                      <span>🛡️ {st.safety?.score ?? 100}%</span>
                    </div>
                    <div className="lib-actions">
                      <button className="pill green" onClick={() => onOpenStory(st)}>
                        Read
                      </button>
                      <a
                        className="pill ghost"
                        href={getStoryPdfUrl(st.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        PDF
                      </a>
                      <button className="pill ghost" onClick={() => onBenchmark(st)}>
                        ⚡ PDC
                      </button>
                      <button
                        className="icon-del"
                        onClick={() => handleDelete(st.id)}
                        title="Delete story"
                        aria-label="Delete story"
                      >
                        🗑️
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
