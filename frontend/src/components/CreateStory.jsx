import { useEffect, useState } from "react";
import { makeStory, resendVerificationCode, verifyEmailCode } from "../api";
import {
  ActivityIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChildAvatarBadge,
  LESSON_ICONS,
  LockIcon,
  ShieldIcon,
  SparklesIcon,
  StarIcon,
  UsersIcon,
  WandIcon,
} from "./Icons";

const MODES = [
  {
    id: "sequential",
    badge: "V1 · Baseline",
    title: "Sequential",
    desc: "1 thread generates illustrations one page after another.",
  },
  {
    id: "parallel",
    badge: "V2 · ThreadPool",
    title: "Parallel Workers",
    desc: "Python ThreadPoolExecutor assigns pages concurrently across workers.",
  },
  {
    id: "parallel_cached",
    badge: "V3 · Fastest",
    title: "Parallel + Cache + Retry",
    desc: "Concurrent workers + SQLite image cache + fault-tolerance fallback.",
  },
];

const LESSON_PRESETS = [
  "Honesty",
  "Sharing",
  "Gratitude",
  "Courage",
  "Kindness",
  "Cleanliness",
  "Helping Nature",
  "Curiosity",
];

const PIPELINE_STAGES = [
  "Checking story safety and child age suitability...",
  "Writing your child's personalized story...",
  "Painting unique illustrations for every page...",
  "Binding your interactive storybook...",
];

const MAX_TOPIC_CHARS = 60;

export default function CreateStory({
  initialTopic = "Honesty",
  initialChild = null,
  user = null,
  childrenProfiles = [],
  onUserUpdated,
  onNeedLogin,
  onStoryReady,
  onOpenKids,
  onBack,
}) {
  const defaultChild = initialChild || childrenProfiles[0] || null;
  const [selectedChildId, setSelectedChildId] = useState(defaultChild?.id || null);
  const [topic, setTopic] = useState(
    (initialChild?.favorite_theme || initialTopic || "Honesty").slice(0, MAX_TOPIC_CHARS)
  );
  const [lang, setLang] = useState(defaultChild?.preferred_lang || "English");
  const [pages, setPages] = useState(6);
  const [mode, setMode] = useState("parallel_cached");
  const [workers, setWorkers] = useState(6);

  const [loading, setLoading] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [error, setError] = useState("");

  // Inline email verification state if parent hasn't verified yet
  const [verifyCode, setVerifyCode] = useState("");
  const [demoCode, setDemoCode] = useState("");
  const [verifyMsg, setVerifyMsg] = useState("");
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (initialChild) {
      setSelectedChildId(initialChild.id);
      setLang(initialChild.preferred_lang || "English");
      if (initialChild.favorite_theme) setTopic(initialChild.favorite_theme.slice(0, MAX_TOPIC_CHARS));
    } else if (!selectedChildId && childrenProfiles.length > 0) {
      setSelectedChildId(childrenProfiles[0].id);
      setLang(childrenProfiles[0].preferred_lang || "English");
    }
  }, [initialChild?.id, childrenProfiles.length]);

  useEffect(() => {
    if (initialTopic && !initialChild) setTopic(initialTopic.slice(0, MAX_TOPIC_CHARS));
  }, [initialTopic]);

  useEffect(() => {
    if (!loading) {
      setStageIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setStageIdx((i) => (i < PIPELINE_STAGES.length - 1 ? i + 1 : i));
    }, 1700);
    return () => clearInterval(timer);
  }, [loading]);

  function pickChild(child) {
    setSelectedChildId(child.id);
    setLang(child.preferred_lang || "English");
    if (child.favorite_theme) setTopic(child.favorite_theme.slice(0, MAX_TOPIC_CHARS));
  }

  async function handleSendVerifyCode() {
    setError("");
    setVerifyMsg("");
    try {
      const res = await resendVerificationCode();
      if (res.demo_verification_code) setDemoCode(res.demo_verification_code);
      setVerifyMsg("Verification code generated. Enter it below to unlock story creation.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleVerifyEmail(e) {
    e.preventDefault();
    setVerifying(true);
    setError("");
    try {
      const res = await verifyEmailCode(verifyCode);
      onUserUpdated?.(res.user);
      setVerifyMsg("Email verified!");
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (loading) return; // Prevent double-clicks
    setError("");
    const cleanTopic = topic.trim();
    if (!cleanTopic) {
      setError("Please choose or enter a moral lesson.");
      return;
    }
    if (!selectedChildId) {
      setError("Please select a child profile first.");
      return;
    }
    setLoading(true);
    try {
      const story = await makeStory({
        child_id: Number(selectedChildId),
        topic: cleanTopic.slice(0, MAX_TOPIC_CHARS),
        lang,
        pages: Number(pages),
        mode,
        workers: mode === "sequential" ? 1 : Number(workers),
      });
      onStoryReady(story);
    } catch (err) {
      setError(err.message || "Could not create your storybook right now.");
    } finally {
      setLoading(false);
    }
  }

  // Gate 1: Parent Login Required (redirects straight back here after login!)
  if (!user) {
    return (
      <section className="page-shell">
        <div className="wrap narrow-wrap">
          <div className="page-top">
            <button className="pill ghost ic-btn" onClick={onBack}>
              <ChevronLeftIcon size={18} /> Back Home
            </button>
          </div>
          <div className="card-panel center-empty">
            <span className="emblem-circle">
              <LockIcon size={32} />
            </span>
            <h2>Parent Sign In Required (18+)</h2>
            <p>
              Only verified parents or guardians (18+) can generate personalized stories. Sign in and you will return right back to this page.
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

  // Gate 2: Email Verification Required
  if (!user.email_verified) {
    return (
      <section className="page-shell">
        <div className="wrap narrow-wrap">
          <div className="page-top">
            <button className="pill ghost ic-btn" onClick={onBack}>
              <ChevronLeftIcon size={18} /> Back Home
            </button>
          </div>
          <div className="card-panel auth-card" style={{ maxWidth: 520, margin: "0 auto" }}>
            <span className="emblem-circle">
              <ShieldIcon size={32} />
            </span>
            <h2>Verify Your Email First</h2>
            <p className="panel-sub">
              Please verify <b>{user.email}</b> before generating stories.
            </p>
            {verifyMsg && <div className="alert-ok">{verifyMsg}</div>}
            {demoCode && (
              <div className="verify-code-box">
                <small>Verification Code:</small>
                <b>{demoCode}</b>
              </div>
            )}
            <form className="story-form" onSubmit={handleVerifyEmail}>
              <label className="field">
                <span>6-Digit Verification Code</span>
                <input
                  type="text"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="Enter code"
                  maxLength={8}
                  required
                />
              </label>
              {error && <div className="alert-err">{error}</div>}
              <button type="submit" className="btn yellow ic-btn" disabled={verifying}>
                <CheckIcon size={18} /> {verifying ? "Verifying..." : "Verify Email"}
              </button>
              <button type="button" className="link-inline" onClick={handleSendVerifyCode}>
                Send / Resend Verification Code
              </button>
            </form>
          </div>
        </div>
      </section>
    );
  }

  // Gate 3: At Least One Child Profile Required
  if (childrenProfiles.length === 0) {
    return (
      <section className="page-shell">
        <div className="wrap narrow-wrap">
          <div className="page-top">
            <button className="pill ghost ic-btn" onClick={onBack}>
              <ChevronLeftIcon size={18} /> Back Home
            </button>
          </div>
          <div className="card-panel center-empty">
            <span className="emblem-circle">
              <UsersIcon size={32} />
            </span>
            <h2>Add Your First Child Profile</h2>
            <p>
              To keep stories strictly age-appropriate, please add at least one child profile (name, age, and interests) before creating a storybook.
            </p>
            <button className="btn yellow ic-btn" onClick={onOpenKids}>
              <UsersIcon size={18} /> Add Child Profile
            </button>
          </div>
        </div>
      </section>
    );
  }

  const dailyLimit = user.daily_story_limit ?? 2;
  const usedToday = user.stories_today ?? 0;
  const remaining = Math.max(0, dailyLimit - usedToday);
  const quotaReached = user.role !== "admin" && remaining === 0;
  const activeChild = childrenProfiles.find((c) => c.id === selectedChildId) || childrenProfiles[0];

  return (
    <section className="page-shell">
      <div className="wrap narrow-wrap">
        <div className="page-top">
          <button className="pill ghost ic-btn" onClick={onBack}>
            <ChevronLeftIcon size={18} /> Back Home
          </button>
          <span className={`status-chip ${quotaReached ? "warn" : "ok"}`}>
            {user.role === "admin"
              ? "Admin Access"
              : `Stories remaining today: ${remaining} of ${dailyLimit}`}
          </span>
        </div>

        <div className="card-panel">
          <div className="panel-head">
            <h1 className="panel-title ic-head">
              <SparklesIcon size={28} /> Create a Personalized Storybook
            </h1>
            <p className="panel-sub">
              Every story is checked for child safety and tailored to your child&apos;s exact age.
            </p>
          </div>

          <div className="child-picker-bar">
            <div className="pdc-box-head" style={{ marginBottom: 10 }}>
              <b>Who is this story for?</b>
              <button type="button" className="link-inline" onClick={onOpenKids}>
                Manage My Kids
              </button>
            </div>
            <div className="chip-row">
              {childrenProfiles.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  className={`chip chip-av ${activeChild?.id === c.id ? "active" : ""}`}
                  onClick={() => pickChild(c)}
                  disabled={loading}
                >
                  <ChildAvatarBadge avatarId={c.avatar} size={22} />
                  <span>
                    {c.name} (Age {c.age})
                  </span>
                </button>
              ))}
            </div>
          </div>

          <form className="story-form" onSubmit={handleSubmit}>
            <div className="form-grid">
              <label className="field">
                <span>Story Language</span>
                <select value={lang} onChange={(e) => setLang(e.target.value)} disabled={loading}>
                  <option value="English">English</option>
                  <option value="Urdu">اردو (Urdu)</option>
                  <option value="Roman Urdu">Roman Urdu</option>
                </select>
              </label>

              <label className="field">
                <span>Story Length (3–12 Pages)</span>
                <div className="range-row">
                  <input
                    type="range"
                    min={3}
                    max={12}
                    value={pages}
                    onChange={(e) => setPages(Number(e.target.value))}
                    disabled={loading}
                  />
                  <b>{pages} pages</b>
                </div>
              </label>
            </div>

            <div className="field">
              <span>Choose a Ready Theme or Type Your Own ({topic.length}/{MAX_TOPIC_CHARS})</span>
              <div className="chip-row">
                {LESSON_PRESETS.map((label) => {
                  const IconComp = LESSON_ICONS[label] || StarIcon;
                  return (
                    <button
                      type="button"
                      key={label}
                      className={`chip ic-btn ${topic.toLowerCase() === label.toLowerCase() ? "active" : ""}`}
                      onClick={() => setTopic(label)}
                      disabled={loading}
                    >
                      <IconComp size={15} /> {label}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value.slice(0, MAX_TOPIC_CHARS))}
                placeholder="Type a safe moral theme (max 60 characters)"
                maxLength={MAX_TOPIC_CHARS}
                disabled={loading}
                required
              />
            </div>

            {/* Visible PDC Execution Engine Box (easy to demo Sequential vs Parallel to Sir!) */}
            <div className="pdc-box">
              <div className="pdc-box-head">
                <h3 className="ic-head">
                  <ActivityIcon size={19} /> PDC Execution Engine
                </h3>
                <small>Choose Sequential (V1) vs. Parallel ThreadPoolExecutor (V2/V3)</small>
              </div>

              <div className="mode-grid">
                {MODES.map((m) => (
                  <button
                    type="button"
                    key={m.id}
                    className={`mode-card ${mode === m.id ? "selected" : ""}`}
                    onClick={() => setMode(m.id)}
                    disabled={loading}
                  >
                    <span className="mode-badge">{m.badge}</span>
                    <b>{m.title}</b>
                    <small>{m.desc}</small>
                  </button>
                ))}
              </div>

              {mode !== "sequential" && (
                <div className="worker-picker">
                  <span>Worker Threads (N):</span>
                  <div className="seg">
                    {[2, 4, 6, 8, 12].map((w) => (
                      <button
                        type="button"
                        key={w}
                        aria-pressed={workers === w}
                        onClick={() => setWorkers(w)}
                        disabled={loading}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {quotaReached && (
              <div className="alert-err">
                You have used your daily free limit ({usedToday}/{dailyLimit} stories today). Please come back tomorrow!
              </div>
            )}

            {error && <div className="alert-err">{error}</div>}

            {loading ? (
              <div className="loading-box">
                <div className="spinner" />
                <div>
                  <b>Creating {activeChild?.name}&apos;s storybook...</b>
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
                <button
                  type="submit"
                  className="btn yellow glow ic-btn"
                  disabled={loading || quotaReached}
                >
                  <WandIcon size={20} /> Create Storybook for {activeChild?.name}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  );
}
