import { useEffect, useState } from "react";
import { makeStory } from "../api";

const LESSON_PRESETS = [
  ["⭐", "Honesty"],
  ["🤝", "Sharing"],
  ["🙏", "Gratitude"],
  ["🦁", "Courage"],
  ["💛", "Kindness"],
  ["🧼", "Cleanliness"],
  ["🌱", "Helping Nature"],
  ["📚", "Curiosity"],
];

const MODES = [
  {
    id: "sequential",
    badge: "V1 • Baseline",
    title: "Sequential",
    desc: "1 thread generates illustrations one page after another.",
  },
  {
    id: "parallel",
    badge: "V2 • ThreadPool",
    title: "Parallel Workers",
    desc: "Python ThreadPoolExecutor assigns pages concurrently across workers.",
  },
  {
    id: "parallel_cached",
    badge: "V3 • Recommended",
    title: "Parallel + Cache + Retry",
    desc: "Concurrent workers + SQLite image cache + automatic fault tolerance.",
  },
];

const PIPELINE_STAGES = [
  "Writing child-safe story pages (Gemini AI)...",
  "Running multilingual Child-Safety Filter...",
  "Dispatching page illustration tasks to workers...",
  "Synchronizing illustrations & assembling Flipbook...",
];

export default function CreateStory({
  initialTopic = "Honesty",
  initialChild = null,
  user = null,
  childrenProfiles = [],
  health,
  onStoryReady,
  onOpenKids,
  onBack,
}) {
  const [selectedChildId, setSelectedChildId] = useState(initialChild?.id || null);
  const [name, setName] = useState(initialChild?.name || "Zaara");
  const [age, setAge] = useState(initialChild?.age ? String(initialChild.age) : "6");
  const [topic, setTopic] = useState(initialChild?.favorite_theme || initialTopic || "Honesty");
  const [lang, setLang] = useState(initialChild?.preferred_lang || "English");
  const [pages, setPages] = useState(4);
  const [mode, setMode] = useState("parallel_cached");
  const [workers, setWorkers] = useState(4);

  const [loading, setLoading] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialChild) {
      setSelectedChildId(initialChild.id);
      setName(initialChild.name);
      setAge(String(initialChild.age || "6"));
      setLang(initialChild.preferred_lang || "English");
      setTopic(initialChild.favorite_theme || initialTopic || "Honesty");
    } else if (initialTopic) {
      setTopic(initialTopic);
    }
  }, [initialChild?.id, initialTopic]);

  useEffect(() => {
    if (!loading) {
      setStageIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setStageIdx((i) => (i < PIPELINE_STAGES.length - 1 ? i + 1 : i));
    }, 1800);
    return () => clearInterval(timer);
  }, [loading]);

  function pickChild(child) {
    if (!child) {
      setSelectedChildId(null);
      return;
    }
    setSelectedChildId(child.id);
    setName(child.name);
    setAge(String(child.age || "6"));
    setLang(child.preferred_lang || "English");
    if (child.favorite_theme) setTopic(child.favorite_theme);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!topic.trim()) {
      setError("Please choose or enter a moral lesson.");
      return;
    }
    setLoading(true);
    try {
      const story = await makeStory({
        child_id: selectedChildId,
        name: name.trim() || "Zaara",
        age,
        topic: topic.trim(),
        lang,
        pages: Number(pages),
        mode,
        workers: mode === "sequential" ? 1 : Number(workers),
      });
      onStoryReady(story);
    } catch (err) {
      setError(
        err.message ||
          "Could not reach the Python FastAPI backend. Make sure uvicorn is running on port 4000."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="page-shell">
      <div className="wrap">
        <div className="page-top">
          <button className="pill ghost" onClick={onBack}>
            ← Back Home
          </button>
          <span className={`status-chip ${health?.status === "online" ? "ok" : "warn"}`}>
            {health?.status === "online"
              ? `Python FastAPI Online • ${health.ai ? "Gemini AI Active" : "Demo Mode"} • ${health.cpu_cores} Cores`
              : "Backend Offline — Start FastAPI on port 4000"}
          </span>
        </div>

        <div className="card-panel">
          <div className="panel-head">
            <h1 className="panel-title">✨ Create a Personalized Storybook</h1>
            <p className="panel-sub">
              Customize your child&apos;s story and choose a Parallel &amp; Distributed Computing execution mode.
            </p>
          </div>

          {user && (
            <div className="child-picker-bar">
              <div className="pdc-box-head" style={{ marginBottom: 10 }}>
                <b>👨‍👩‍👧 Select Child Profile (Optional)</b>
                <button type="button" className="link-inline" onClick={onOpenKids}>
                  + Manage My Kids
                </button>
              </div>
              {childrenProfiles.length === 0 ? (
                <small style={{ color: "var(--soft)" }}>
                  No child profiles saved yet — add one in <b>My Kids</b> for 1-click auto-fill!
                </small>
              ) : (
                <div className="chip-row">
                  <button
                    type="button"
                    className={`chip ${selectedChildId === null ? "active" : ""}`}
                    onClick={() => pickChild(null)}
                  >
                    ✏️ Custom
                  </button>
                  {childrenProfiles.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      className={`chip ${selectedChildId === c.id ? "active" : ""}`}
                      onClick={() => pickChild(c)}
                    >
                      {c.avatar || "🌟"} {c.name} (Age {c.age})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <form className="story-form" onSubmit={handleSubmit}>
            <div className="form-grid">
              <label className="field">
                <span>Child&apos;s Name</span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Zaara, Ayaan, Ali"
                  maxLength={50}
                  required
                />
              </label>

              <label className="field">
                <span>Child&apos;s Age</span>
                <select value={age} onChange={(e) => setAge(e.target.value)}>
                  {["3", "4", "5", "6", "7", "8", "9", "10", "11", "12"].map((a) => (
                    <option key={a} value={a}>
                      {a} years old
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Story Language</span>
                <select value={lang} onChange={(e) => setLang(e.target.value)}>
                  <option value="English">English</option>
                  <option value="Urdu">اردو (Urdu Script)</option>
                  <option value="Roman Urdu">Roman Urdu</option>
                </select>
              </label>

              <label className="field">
                <span>Number of Pages ({pages})</span>
                <div className="range-row">
                  <input
                    type="range"
                    min={3}
                    max={6}
                    value={pages}
                    onChange={(e) => setPages(Number(e.target.value))}
                  />
                  <b>{pages} pages</b>
                </div>
              </label>
            </div>

            <div className="field">
              <span>Moral Lesson / Theme</span>
              <div className="chip-row">
                {LESSON_PRESETS.map(([emoji, label]) => (
                  <button
                    type="button"
                    key={label}
                    className={`chip ${topic.toLowerCase() === label.toLowerCase() ? "active" : ""}`}
                    onClick={() => setTopic(label)}
                  >
                    {emoji} {label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Or type your own moral lesson (e.g., Telling the truth, Respecting elders)"
                maxLength={100}
              />
            </div>

            <div className="pdc-box">
              <div className="pdc-box-head">
                <h3>⚡ PDC Execution Engine Settings</h3>
                <small>Choose how Python generates the {pages} page illustrations</small>
              </div>

              <div className="mode-grid">
                {MODES.map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    className={`mode-card ${mode === m.id ? "selected" : ""}`}
                    onClick={() => setMode(m.id)}
                  >
                    <span className="mode-badge">{m.badge}</span>
                    <b>{m.title}</b>
                    <small>{m.desc}</small>
                  </button>
                ))}
              </div>

              {mode !== "sequential" && (
                <div className="worker-picker">
                  <span>ThreadPoolExecutor Workers:</span>
                  <div className="seg">
                    {[2, 3, 4, 6].map((w) => (
                      <button
                        type="button"
                        key={w}
                        aria-pressed={workers === w}
                        onClick={() => setWorkers(w)}
                      >
                        {w} Workers
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {error && <div className="alert-err">⚠️ {error}</div>}

            {loading ? (
              <div className="loading-box">
                <div className="spinner" />
                <div>
                  <b>Generating your magical storybook...</b>
                  <p>{PIPELINE_STAGES[stageIdx]}</p>
                  <div className="stage-dots">
                    {PIPELINE_STAGES.map((_, idx) => (
                      <span key={idx} className={idx <= stageIdx ? "done" : ""} />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="form-actions">
                <button type="submit" className="btn yellow glow">
                  🪄 Generate Storybook
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  );
}
