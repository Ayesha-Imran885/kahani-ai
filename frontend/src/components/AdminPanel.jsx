import { useEffect, useState } from "react";
import {
  adminDeleteChild,
  adminDeleteReport,
  adminDeleteStory,
  adminDeleteUser,
  adminUpdateChild,
  adminUpdateReport,
  adminUpdateUser,
  clearImageCache,
  downloadDatabaseFile,
  getAdminOverview,
  getStoryPdfUrl,
  loginUser,
  runBenchmark,
} from "../api";
import {
  ActivityIcon,
  BookIcon,
  CheckIcon,
  ChevronLeftIcon,
  DatabaseIcon,
  DownloadIcon,
  EditIcon,
  LockIcon,
  RefreshIcon,
  ShieldIcon,
  TrashIcon,
  UsersIcon,
} from "./Icons";

export default function AdminPanel({ user, onAdminLoggedIn, onOpenStory, onBack }) {
  const [tab, setTab] = useState("users"); // users | children | stories | reports | pdc
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Admin login form state (when visitor isn't signed in as admin)
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  // Inline edit modals/rows
  const [editingUser, setEditingUser] = useState(null);
  const [editingChild, setEditingChild] = useState(null);

  // PDC Benchmark state inside Admin
  const [benchTopic, setBenchTopic] = useState("Honesty");
  const [benchPages, setBenchPages] = useState(4);
  const [benchWorkers, setBenchWorkers] = useState(4);
  const [benchRunning, setBenchRunning] = useState(false);
  const [benchResult, setBenchResult] = useState(null);

  const isAdmin = user?.role === "admin";

  async function refresh() {
    if (!isAdmin) return;
    setLoading(true);
    setError("");
    try {
      const overview = await getAdminOverview();
      setData(overview);
      if (!benchResult && overview.benchmarks?.length > 0) {
        setBenchResult(overview.benchmarks[0]);
      }
    } catch (err) {
      setError(err.message || "Could not load admin dashboard.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [isAdmin, user?.id]);

  async function handleAdminLogin(e) {
    e.preventDefault();
    setLoggingIn(true);
    setError("");
    try {
      const res = await loginUser({ email: email.trim(), password });
      if (res.user?.role !== "admin") {
        setError("This account does not have administrator privileges.");
        return;
      }
      onAdminLoggedIn(res.user);
    } catch (err) {
      setError(err.message || "Admin login failed.");
    } finally {
      setLoggingIn(false);
    }
  }

  async function saveUserEdit(e) {
    e.preventDefault();
    if (!editingUser) return;
    setError("");
    setNotice("");
    try {
      await adminUpdateUser(editingUser.id, {
        full_name: editingUser.full_name,
        email_verified: Boolean(editingUser.email_verified),
        daily_story_limit: Number(editingUser.daily_story_limit),
        is_active: Boolean(editingUser.is_active),
        role: editingUser.role,
      });
      setEditingUser(null);
      setNotice("User updated successfully.");
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteUser(u) {
    if (!window.confirm(`Permanently delete user ${u.email} and all their child profiles?`)) return;
    try {
      await adminDeleteUser(u.id);
      setNotice(`Deleted account ${u.email}.`);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveChildEdit(e) {
    e.preventDefault();
    if (!editingChild) return;
    setError("");
    setNotice("");
    try {
      await adminUpdateChild(editingChild.id, {
        name: editingChild.name,
        age: String(editingChild.age),
        preferred_lang: editingChild.preferred_lang,
        avatar: editingChild.avatar || "star",
        favorite_theme: editingChild.favorite_theme,
        interests: editingChild.interests || "",
      });
      setEditingChild(null);
      setNotice("Child profile updated.");
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteChild(c) {
    if (!window.confirm(`Delete child profile "${c.name}"?`)) return;
    try {
      await adminDeleteChild(c.id);
      setNotice(`Deleted child profile "${c.name}".`);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDeleteStory(st) {
    if (!window.confirm(`Delete story "${st.title}"?`)) return;
    try {
      await adminDeleteStory(st.id);
      setNotice(`Deleted story "${st.title}".`);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleReportAction(rep, action) {
    try {
      if (action === "resolve") {
        await adminUpdateReport(rep.id, "resolved");
        setNotice(`Marked report #${rep.id} as resolved.`);
      } else if (action === "delete_story") {
        if (!window.confirm(`Delete reported story "${rep.story_title}"?`)) return;
        await adminDeleteStory(rep.story_id);
        setNotice(`Deleted reported story #${rep.story_id}.`);
      } else if (action === "delete_report") {
        await adminDeleteReport(rep.id);
        setNotice(`Removed report #${rep.id}.`);
      }
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDownloadDb() {
    setError("");
    try {
      await downloadDatabaseFile();
      setNotice("Downloaded real SQLite file (kahani.db). You can open it in DB Browser for SQLite.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRunBench() {
    setBenchRunning(true);
    setError("");
    try {
      const res = await runBenchmark({
        topic: benchTopic,
        page_count: Number(benchPages),
        workers: Number(benchWorkers),
      });
      setBenchResult(res);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBenchRunning(false);
    }
  }

  async function handleClearCache() {
    try {
      const r = await clearImageCache();
      setNotice(`Cleared ${r.removed_entries} cached images.`);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!isAdmin) {
    return (
      <section className="page-shell">
        <div className="wrap auth-wrap">
          <div className="page-top">
            <button className="pill ghost ic-btn" onClick={onBack}>
              <ChevronLeftIcon size={18} /> Back to Site
            </button>
          </div>
          <div className="card-panel auth-card">
            <span className="emblem-circle">
              <LockIcon size={30} />
            </span>
            <h1 className="panel-title">Admin Console</h1>
            <p className="panel-sub">
              Restricted area. Sign in with an administrator account to manage users, children, stories, reports, and database backups.
            </p>
            <form className="story-form" onSubmit={handleAdminLogin}>
              <label className="field">
                <span>Admin Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@kahani.ai"
                  required
                />
              </label>
              <label className="field">
                <span>Admin Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  required
                />
              </label>
              {error && <div className="alert-err">{error}</div>}
              <button type="submit" className="btn yellow" disabled={loggingIn}>
                {loggingIn ? "Verifying..." : "Sign In to Admin Panel"}
              </button>
            </form>
          </div>
        </div>
      </section>
    );
  }

  const stats = data?.stats || {};

  return (
    <section className="page-shell">
      <div className="wrap">
        <div className="page-top">
          <button className="pill ghost ic-btn" onClick={onBack}>
            <ChevronLeftIcon size={18} /> Back to Website
          </button>
          <div className="row">
            <button className="pill green ic-btn" onClick={handleDownloadDb}>
              <DownloadIcon size={16} /> Download Real kahani.db
            </button>
            <button className="pill ghost ic-btn" onClick={refresh} disabled={loading}>
              <RefreshIcon size={16} /> Refresh
            </button>
          </div>
        </div>

        <div className="card-panel">
          <div className="panel-head">
            <h1 className="panel-title ic-head">
              <ShieldIcon size={28} /> Kahani AI — Admin Panel
            </h1>
            <p className="panel-sub">
              Manage all registered parents, child profiles, stories, content reports, SQLite database file, and PDC benchmarks.
            </p>
          </div>

          {data && (
            <div className="db-meta-bar">
              <span>
                <b>SQLite File:</b> <code>{data.database_path}</code>
              </span>
              <span>
                <b>Open Reports:</b> <b>{stats.open_reports ?? 0}</b>
              </span>
            </div>
          )}

          <div className="kpi-grid">
            <div className="kpi">
              <small>Registered Accounts</small>
              <b>{stats.registered_parents ?? 0}</b>
            </div>
            <div className="kpi">
              <small>Child Profiles</small>
              <b>{stats.child_profiles ?? 0}</b>
            </div>
            <div className="kpi">
              <small>Stories Created</small>
              <b>{stats.saved_stories ?? 0}</b>
            </div>
            <div className="kpi accent2">
              <small>Open Reports</small>
              <b>{stats.open_reports ?? 0}</b>
            </div>
            <div className="kpi accent">
              <small>Cached Images</small>
              <b>{stats.cached_images ?? 0}</b>
            </div>
          </div>

          {notice && <div className="alert-ok">{notice}</div>}
          {error && <div className="alert-err">{error}</div>}

          <div className="chip-row" style={{ marginBottom: 18 }}>
            {[
              ["users", `Users (${data?.users?.length ?? 0})`, UsersIcon],
              ["children", `Child Profiles (${data?.children?.length ?? 0})`, UsersIcon],
              ["stories", `Stories (${data?.stories?.length ?? 0})`, BookIcon],
              ["reports", `Reports (${data?.reports?.length ?? 0})`, ShieldIcon],
              ["pdc", "PDC Benchmark", ActivityIcon],
            ].map(([id, label, Icon]) => (
              <button
                key={id}
                className={`chip ic-btn ${tab === id ? "active" : ""}`}
                onClick={() => setTab(id)}
              >
                <Icon size={15} /> {label}
              </button>
            ))}
          </div>

          {/* EDIT USER INLINE PANEL */}
          {editingUser && (
            <form className="kid-form" onSubmit={saveUserEdit}>
              <h3>Edit Account: {editingUser.email}</h3>
              <div className="form-grid">
                <label className="field">
                  <span>Full Name</span>
                  <input
                    value={editingUser.full_name}
                    onChange={(e) => setEditingUser({ ...editingUser, full_name: e.target.value })}
                    required
                  />
                </label>
                <label className="field">
                  <span>Daily Story Limit</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={editingUser.daily_story_limit}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, daily_story_limit: e.target.value })
                    }
                  />
                </label>
                <label className="field">
                  <span>Email Verified</span>
                  <select
                    value={editingUser.email_verified ? "1" : "0"}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, email_verified: e.target.value === "1" })
                    }
                  >
                    <option value="1">Verified</option>
                    <option value="0">Not Verified</option>
                  </select>
                </label>
                <label className="field">
                  <span>Account Status</span>
                  <select
                    value={editingUser.is_active ? "1" : "0"}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, is_active: e.target.value === "1" })
                    }
                  >
                    <option value="1">Active</option>
                    <option value="0">Suspended</option>
                  </select>
                </label>
              </div>
              <div className="row">
                <button type="submit" className="pill green">Save User</button>
                <button type="button" className="pill ghost" onClick={() => setEditingUser(null)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* EDIT CHILD INLINE PANEL */}
          {editingChild && (
            <form className="kid-form" onSubmit={saveChildEdit}>
              <h3>Edit Child Profile #{editingChild.id}</h3>
              <div className="form-grid">
                <label className="field">
                  <span>Child Name</span>
                  <input
                    value={editingChild.name}
                    onChange={(e) => setEditingChild({ ...editingChild, name: e.target.value })}
                    required
                  />
                </label>
                <label className="field">
                  <span>Age (3-12)</span>
                  <input
                    type="number"
                    min={3}
                    max={12}
                    value={editingChild.age}
                    onChange={(e) => setEditingChild({ ...editingChild, age: e.target.value })}
                    required
                  />
                </label>
                <label className="field">
                  <span>Language</span>
                  <select
                    value={editingChild.preferred_lang}
                    onChange={(e) =>
                      setEditingChild({ ...editingChild, preferred_lang: e.target.value })
                    }
                  >
                    <option value="English">English</option>
                    <option value="Urdu">Urdu</option>
                    <option value="Roman Urdu">Roman Urdu</option>
                  </select>
                </label>
                <label className="field">
                  <span>Favorite Theme</span>
                  <input
                    value={editingChild.favorite_theme}
                    onChange={(e) =>
                      setEditingChild({ ...editingChild, favorite_theme: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="row">
                <button type="submit" className="pill green">Save Child</button>
                <button type="button" className="pill ghost" onClick={() => setEditingChild(null)}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* TAB 1: USERS */}
          {tab === "users" && (
            <div className="table-scroll">
              <table className="bench-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Birth Yr</th>
                    <th>Verified</th>
                    <th>Today / Limit</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.users || []).map((u) => (
                    <tr key={u.id}>
                      <td>{u.id}</td>
                      <td>{u.full_name}</td>
                      <td>{u.email}</td>
                      <td>{u.role}</td>
                      <td>{u.birth_year}</td>
                      <td>{u.email_verified ? "Yes" : "Pending"}</td>
                      <td>
                        {u.stories_today} / {u.daily_story_limit}
                      </td>
                      <td>{u.is_active ? "Active" : "Suspended"}</td>
                      <td>
                        <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                          <button
                            className="icon-del"
                            onClick={() => setEditingUser({ ...u })}
                            title="Edit user"
                          >
                            <EditIcon size={16} />
                          </button>
                          {u.id !== user.id && (
                            <button
                              className="icon-del"
                              onClick={() => handleDeleteUser(u)}
                              title="Delete user"
                            >
                              <TrashIcon size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 2: CHILDREN */}
          {tab === "children" && (
            <div className="table-scroll">
              <table className="bench-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Parent Email</th>
                    <th>Child Name</th>
                    <th>Age</th>
                    <th>Language</th>
                    <th>Theme / Interests</th>
                    <th>Stories</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.children || []).map((c) => (
                    <tr key={c.id}>
                      <td>{c.id}</td>
                      <td>{c.parent_email || `User #${c.user_id}`}</td>
                      <td>{c.name}</td>
                      <td>{c.age}</td>
                      <td>{c.preferred_lang}</td>
                      <td>
                        {c.favorite_theme}
                        {c.interests ? ` · ${c.interests}` : ""}
                      </td>
                      <td>{c.story_count}</td>
                      <td>
                        <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                          <button
                            className="icon-del"
                            onClick={() => setEditingChild({ ...c })}
                            title="Edit child"
                          >
                            <EditIcon size={16} />
                          </button>
                          <button
                            className="icon-del"
                            onClick={() => handleDeleteChild(c)}
                            title="Delete child"
                          >
                            <TrashIcon size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: STORIES */}
          {tab === "stories" && (
            <div className="table-scroll">
              <table className="bench-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Title</th>
                    <th>Parent</th>
                    <th>Child (Age)</th>
                    <th>Lang</th>
                    <th>Safety</th>
                    <th>Time</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.stories || []).map((st) => (
                    <tr key={st.id}>
                      <td>{st.id}</td>
                      <td>{st.title}</td>
                      <td>{st.owner_email || "Guest/Legacy"}</td>
                      <td>
                        {st.child_name} ({st.age})
                      </td>
                      <td>{st.language}</td>
                      <td>{st.safety?.score ?? 100}/100</td>
                      <td>{st.metrics?.total_time_sec ?? 0}s</td>
                      <td>
                        <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                          <button className="pill ghost" style={{ minHeight: 32, padding: "2px 10px", fontSize: 13 }} onClick={() => onOpenStory(st)}>
                            Read
                          </button>
                          <a
                            className="pill ghost"
                            style={{ minHeight: 32, padding: "2px 10px", fontSize: 13 }}
                            href={getStoryPdfUrl(st.id)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            PDF
                          </a>
                          <button
                            className="icon-del"
                            onClick={() => handleDeleteStory(st)}
                            title="Delete story"
                          >
                            <TrashIcon size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 4: CONTENT REPORTS */}
          {tab === "reports" && (
            <div className="table-scroll">
              {(data?.reports || []).length === 0 ? (
                <div className="center-empty">
                  <p>No user reports submitted yet.</p>
                </div>
              ) : (
                <table className="bench-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Story</th>
                      <th>Reported By</th>
                      <th>Reason</th>
                      <th>Details</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.reports || []).map((rep) => (
                      <tr key={rep.id}>
                        <td>{rep.id}</td>
                        <td>{rep.story_title || `Story #${rep.story_id}`}</td>
                        <td>{rep.reporter_email || `User #${rep.user_id}`}</td>
                        <td>{rep.reason}</td>
                        <td>{rep.details || "—"}</td>
                        <td>{rep.status}</td>
                        <td>
                          <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                            {rep.status !== "resolved" && (
                              <button
                                className="icon-del"
                                onClick={() => handleReportAction(rep, "resolve")}
                                title="Mark resolved"
                              >
                                <CheckIcon size={16} />
                              </button>
                            )}
                            <button
                              className="icon-del"
                              onClick={() => handleReportAction(rep, "delete_story")}
                              title="Delete reported story"
                            >
                              <TrashIcon size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* TAB 5: PDC BENCHMARK (Admin-only) */}
          {tab === "pdc" && (
            <div>
              <div className="bench-controls">
                <label className="field">
                  <span>Theme</span>
                  <input value={benchTopic} onChange={(e) => setBenchTopic(e.target.value)} maxLength={60} />
                </label>
                <label className="field">
                  <span>Pages</span>
                  <select value={benchPages} onChange={(e) => setBenchPages(Number(e.target.value))}>
                    <option value={3}>3 Pages</option>
                    <option value={4}>4 Pages</option>
                    <option value={6}>6 Pages</option>
                    <option value={8}>8 Pages</option>
                    <option value={12}>12 Pages</option>
                  </select>
                </label>
                <label className="field">
                  <span>Workers</span>
                  <select value={benchWorkers} onChange={(e) => setBenchWorkers(Number(e.target.value))}>
                    <option value={2}>2 Workers</option>
                    <option value={4}>4 Workers</option>
                    <option value={6}>6 Workers</option>
                    <option value={8}>8 Workers</option>
                    <option value={12}>12 Workers</option>
                  </select>
                </label>
                <button className="btn yellow" onClick={handleRunBench} disabled={benchRunning}>
                  {benchRunning ? "Running..." : "Run V1 vs V2 vs V3"}
                </button>
                <button className="pill ghost" onClick={handleClearCache}>
                  Clear Cache
                </button>
              </div>

              {benchResult?.summary && (
                <div className="kpi-grid">
                  <div className="kpi">
                    <small>V1 Sequential</small>
                    <b>{benchResult.summary.sequential_time_sec}s</b>
                  </div>
                  <div className="kpi">
                    <small>V2 Parallel</small>
                    <b>{benchResult.summary.parallel_time_sec}s</b>
                  </div>
                  <div className="kpi">
                    <small>V3 Cached</small>
                    <b>{benchResult.summary.parallel_cached_time_sec}s</b>
                  </div>
                  <div className="kpi accent">
                    <small>Speedup</small>
                    <b>{benchResult.summary.image_speedup}x</b>
                  </div>
                  <div className="kpi accent2">
                    <small>Amdahl Max (N={benchResult.amdahl.workers})</small>
                    <b>{benchResult.amdahl.theoretical_speedup_n_workers}x</b>
                  </div>
                </div>
              )}

              {(data?.benchmarks || []).length > 0 && (
                <div className="table-scroll">
                  <table className="bench-table">
                    <thead>
                      <tr>
                        <th>Topic</th>
                        <th>Pages</th>
                        <th>Workers</th>
                        <th>V1 Seq</th>
                        <th>V2 Par</th>
                        <th>V3 Cache</th>
                        <th>Speedup</th>
                        <th>Efficiency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data?.benchmarks || []).map((b, i) => (
                        <tr key={b.id || i} onClick={() => setBenchResult(b)} className="clickable-row">
                          <td>{b.topic}</td>
                          <td>{b.page_count}</td>
                          <td>{b.workers}</td>
                          <td>{b.summary.sequential_time_sec}s</td>
                          <td>{b.summary.parallel_time_sec}s</td>
                          <td>{b.summary.parallel_cached_time_sec}s</td>
                          <td><b>{b.summary.image_speedup}x</b></td>
                          <td>{b.summary.efficiency_percent}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
