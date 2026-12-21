import { useEffect, useState } from "react";
import { createChild, deleteChild, listChildren, updateChild } from "../api";
import {
  BookIcon,
  CHILD_AVATARS,
  ChevronLeftIcon,
  ChildAvatarBadge,
  EditIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
} from "./Icons";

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
  const [maxChildren, setMaxChildren] = useState(4);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [name, setName] = useState("");
  const [age, setAge] = useState("6");
  const [preferredLang, setPreferredLang] = useState("English");
  const [avatar, setAvatar] = useState("star");
  const [favoriteTheme, setFavoriteTheme] = useState("Honesty");
  const [interests, setInterests] = useState("");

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
      if (data.max_children) setMaxChildren(data.max_children);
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
    setAvatar("star");
    setFavoriteTheme("Honesty");
    setInterests("");
  }

  function startEdit(child) {
    setEditingId(child.id);
    setName(child.name);
    setAge(String(child.age));
    setPreferredLang(child.preferred_lang);
    setAvatar(CHILD_AVATARS.some((a) => a.id === child.avatar) ? child.avatar : "star");
    setFavoriteTheme(child.favorite_theme || "Honesty");
    setInterests(child.interests || "");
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
      interests: interests.trim(),
    };
    try {
      if (editingId) {
        await updateChild(editingId, payload);
        setNotice(`Updated ${payload.name}'s profile.`);
      } else {
        await createChild(payload);
        setNotice(`Added ${payload.name} to your family profiles.`);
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
        <div className="wrap narrow-wrap">
          <div className="card-panel center-empty">
            <span className="emblem-circle">
              <UsersIcon size={34} />
            </span>
            <h2>Parent Account Required (18+)</h2>
            <p>
              Sign in or create a parent/guardian account to save your children&apos;s profiles (name, age, interests) and generate personalized storybooks.
            </p>
            <div className="row" style={{ justifyContent: "center" }}>
              <button className="btn yellow" onClick={() => onNeedLogin("register")}>
                Create Parent Account
              </button>
              <button className="btn green" onClick={() => onNeedLogin("login")}>
                Log In
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const atLimit = !editingId && user.role !== "admin" && children.length >= maxChildren;

  return (
    <section className="page-shell">
      <div className="wrap">
        <div className="page-top">
          <button className="pill ghost ic-btn" onClick={onBack}>
            <ChevronLeftIcon size={18} /> Back Home
          </button>
          <span className="status-chip ok ic-btn">
            <UserIcon size={16} /> {user.full_name} · {children.length}/{maxChildren} profiles
          </span>
        </div>

        <div className="card-panel">
          <div className="panel-head">
            <h1 className="panel-title ic-head">
              <UsersIcon size={28} /> My Children&apos;s Profiles
            </h1>
            <p className="panel-sub">
              Add up to {maxChildren} child profiles (name, age, language, and interests). At least one child profile is required before creating stories.
            </p>
          </div>

          {notice && <div className="alert-ok">{notice}</div>}
          {error && <div className="alert-err">{error}</div>}

          {atLimit ? (
            <div className="guest-banner">
              <span>
                You have reached the maximum of {maxChildren} child profiles for this account. Edit or remove a profile to add another.
              </span>
            </div>
          ) : (
            <form className="kid-form" onSubmit={handleSubmit}>
              <h3 className="ic-head">
                {editingId ? <EditIcon size={18} /> : <PlusIcon size={18} />}
                {editingId ? "Edit Child Profile" : "Add a Child Profile"}
              </h3>

              <div className="form-grid">
                <label className="field">
                  <span>Child&apos;s Name</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Zaara, Ayaan"
                    required
                    maxLength={40}
                  />
                </label>

                <label className="field">
                  <span>Age (3–12)</span>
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
                    <option value="Urdu">اردو (Urdu)</option>
                    <option value="Roman Urdu">Roman Urdu</option>
                  </select>
                </label>

                <label className="field">
                  <span>Favorite Moral Lesson</span>
                  <select value={favoriteTheme} onChange={(e) => setFavoriteTheme(e.target.value)}>
                    {THEMES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="field">
                <span>Child&apos;s Interests / Favorite Things (Optional, {interests.length}/80)</span>
                <input
                  type="text"
                  value={interests}
                  onChange={(e) => setInterests(e.target.value)}
                  placeholder="e.g., butterflies, painting, kittens, stars, cricket"
                  maxLength={80}
                />
              </label>

              <div className="field">
                <span>Choose a Profile Badge</span>
                <div className="avatar-row">
                  {CHILD_AVATARS.map((av) => {
                    const IconComp = av.Icon;
                    return (
                      <button
                        type="button"
                        key={av.id}
                        className={`avatar-btn ${avatar === av.id ? "active" : ""}`}
                        onClick={() => setAvatar(av.id)}
                        title={av.label}
                        style={{ color: av.fg }}
                      >
                        <IconComp size={24} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="row">
                <button type="submit" className="pill green ic-btn" disabled={saving}>
                  <PlusIcon size={16} />
                  {saving ? "Saving..." : editingId ? "Save Changes" : "Add Child Profile"}
                </button>
                {editingId && (
                  <button type="button" className="pill ghost" onClick={resetForm}>
                    Cancel Edit
                  </button>
                )}
              </div>
            </form>
          )}

          <div className="kids-section">
            <h3>Saved Children ({children.length} / {maxChildren})</h3>
            {loading ? (
              <div className="loading-box">
                <div className="spinner" />
                <b>Loading child profiles...</b>
              </div>
            ) : children.length === 0 ? (
              <div className="center-empty">
                <p>No child profiles added yet. Add your first child above to unlock story creation.</p>
              </div>
            ) : (
              <div className="kids-grid">
                {children.map((child) => (
                  <article key={child.id} className="kid-card">
                    <div className="kid-top">
                      <ChildAvatarBadge avatarId={child.avatar} size={52} />
                      <div>
                        <h4>{child.name}</h4>
                        <small>
                          Age {child.age} · {child.preferred_lang}
                        </small>
                      </div>
                      <span className="kid-count">{child.story_count} stories</span>
                    </div>
                    <p className="kid-theme">
                      Favorite Lesson: <b>{child.favorite_theme}</b>
                      {child.interests ? ` · Loves: ${child.interests}` : ""}
                    </p>
                    <div className="lib-actions">
                      <button className="pill yellow ic-btn" onClick={() => onWriteForChild(child)}>
                        <SparklesIcon size={15} /> Write Story
                      </button>
                      <button className="pill ghost ic-btn" onClick={() => onViewChildStories(child)}>
                        <BookIcon size={15} /> Stories
                      </button>
                      <button
                        className="icon-del"
                        onClick={() => startEdit(child)}
                        title="Edit profile"
                        aria-label="Edit profile"
                      >
                        <EditIcon size={17} />
                      </button>
                      <button
                        className="icon-del"
                        onClick={() => handleDelete(child)}
                        title="Delete profile"
                        aria-label="Delete profile"
                      >
                        <TrashIcon size={17} />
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
