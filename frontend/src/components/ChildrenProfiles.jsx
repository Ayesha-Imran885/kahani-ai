import { useEffect, useState } from "react";
import { createChild, deleteChild, listChildren, updateChild } from "../api";

const AVATARS = ["🌟", "🦁", "🐰", "🦄", "🐼", "🚀", "🦊", "🦋"];
const THEMES = ["Honesty", "Sharing", "Kindness", "Courage", "Gratitude", "Cleanliness"];

export default function ChildrenProfiles({
  user,
  onNeedLogin,
  onWriteForChild,
  onViewChildStories,
  onChildrenChanged,
  onBack,
}) {
  const [children, setChildren] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [name, setName] = useState("");
  const [age, setAge] = useState("6");
  const [preferredLang, setPreferredLang] = useState("English");
  const [avatar, setAvatar] = useState("🌟");
  const [favoriteTheme, setFavoriteTheme] = useState("Honesty");

  async function refresh() {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await listChildren();
      const rows = data.children || [];
      setChildren(rows);
      onChildrenChanged?.(rows);
    } catch (err) {
      setError(err.message || "Could not load child profiles.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [user?.id]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setAge("6");
    setPreferredLang("English");
    setAvatar("🌟");
    setFavoriteTheme("Honesty");
  }

  function startEdit(child) {
    setEditingId(child.id);
    setName(child.name);
    setAge(String(child.age));
    setPreferredLang(child.preferred_lang);
    setAvatar(child.avatar || "🌟");
    setFavoriteTheme(child.favorite_theme || "Honesty");
    setNotice("");
    setError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      name: name.trim(),
      age,
      preferred_lang: preferredLang,
      avatar,
      favorite_theme: favoriteTheme,
    };
    try {
      if (editingId) {
        await updateChild(editingId, payload);
        setNotice(`Updated ${payload.name}'s profile!`);
      } else {
        await createChild(payload);
        setNotice(`Added ${payload.name} to your family profiles!`);
      }
      resetForm();
      await refresh();
    } catch (err) {
      setError(err.message || "Failed to save child profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(child) {
    if (!window.confirm(`Remove ${child.name}'s profile? Their stories will stay in your library.`)) {
      return;
    }
    try {
      await deleteChild(child.id);
      setNotice(`Removed ${child.name}'s profile.`);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!user) {
    return (
      <section className="page-shell">
        <div className="wrap">
          <div className="card-panel center-empty">
            <div className="auth-icon">👨‍👩‍👧‍👦</div>
            <h2>Parent Account Required</h2>
            <p>
              Log in or create a free parent account to save your children&apos;s profiles, favorite languages, and personal storybooks.
            </p>
            <div className="row" style={{ justifyContent: "center" }}>
              <button className="btn yellow" onClick={() => onNeedLogin("register")}>
                ⭐ Create Parent Account
              </button>
              <button className="btn green" onClick={() => onNeedLogin("login")}>
                🔓 Log In
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="page-shell">
      <div className="wrap">
        <div className="page-top">
          <button className="pill ghost" onClick={onBack}>
            ← Back Home
          </button>
          <span className="status-chip ok">
            👤 {user.full_name} ({user.email})
          </span>
        </div>

        <div className="card-panel">
          <div className="panel-head">
            <h1 className="panel-title">👨‍👩‍👧‍👦 My Children&apos;s Profiles</h1>
            <p className="panel-sub">
              Save each child&apos;s name, age, language, and favorite lesson in the database for 1-click personalized stories.
            </p>
          </div>

          {notice && <div className="alert-ok">✅ {notice}</div>}
          {error && <div className="alert-err">⚠️ {error}</div>}

          <form className="kid-form" onSubmit={handleSubmit}>
            <h3>{editingId ? "✏️ Edit Child Profile" : "➕ Add a Child Profile"}</h3>

            <div className="form-grid">
              <label className="field">
                <span>Child&apos;s Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Zaara, Ayaan"
                  required
                  maxLength={50}
                />
              </label>

              <label className="field">
                <span>Age</span>
                <select value={age} onChange={(e) => setAge(e.target.value)}>
                  {["3", "4", "5", "6", "7", "8", "9", "10", "11", "12"].map((a) => (
                    <option key={a} value={a}>
                      {a} years old
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Preferred Language</span>
                <select value={preferredLang} onChange={(e) => setPreferredLang(e.target.value)}>
                  <option value="English">English</option>
                  <option value="Urdu">اردو (Urdu Script)</option>
                  <option value="Roman Urdu">Roman Urdu</option>
                </select>
              </label>

              <label className="field">
                <span>Favorite Moral Theme</span>
                <select value={favoriteTheme} onChange={(e) => setFavoriteTheme(e.target.value)}>
                  {THEMES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="field">
              <span>Pick an Avatar</span>
              <div className="avatar-row">
                {AVATARS.map((av) => (
                  <button
                    type="button"
                    key={av}
                    className={`avatar-btn ${avatar === av ? "active" : ""}`}
                    onClick={() => setAvatar(av)}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            <div className="row">
              <button type="submit" className="pill green" disabled={saving}>
                {saving ? "Saving..." : editingId ? "💾 Save Changes" : "➕ Add Child Profile"}
              </button>
              {editingId && (
                <button type="button" className="pill ghost" onClick={resetForm}>
                  Cancel Edit
                </button>
              )}
            </div>
          </form>

          <div className="kids-section">
            <h3>Saved Children ({children.length})</h3>
            {loading ? (
              <div className="loading-box">
                <div className="spinner" />
                <b>Loading children profiles...</b>
              </div>
            ) : children.length === 0 ? (
              <div className="center-empty">
                <p>No child profiles added yet. Add your first child above!</p>
              </div>
            ) : (
              <div className="kids-grid">
                {children.map((child) => (
                  <article key={child.id} className="kid-card">
                    <div className="kid-top">
                      <span className="kid-av">{child.avatar || "🌟"}</span>
                      <div>
                        <h4>{child.name}</h4>
                        <small>
                          Age {child.age} • {child.preferred_lang}
                        </small>
                      </div>
                      <span className="kid-count">{child.story_count} stories</span>
                    </div>
                    <p className="kid-theme">Favorite Lesson: <b>{child.favorite_theme}</b></p>
                    <div className="lib-actions">
                      <button className="pill yellow" onClick={() => onWriteForChild(child)}>
                        ✨ Write Story
                      </button>
                      <button className="pill ghost" onClick={() => onViewChildStories(child)}>
                        📚 Stories
                      </button>
                      <button
                        className="icon-del"
                        onClick={() => startEdit(child)}
                        title="Edit profile"
                        aria-label="Edit profile"
                      >
                        ✏️
                      </button>
                      <button
                        className="icon-del"
                        onClick={() => handleDelete(child)}
                        title="Delete profile"
                        aria-label="Delete profile"
                      >
                        🗑️
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
