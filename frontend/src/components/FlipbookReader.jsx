import { useEffect, useRef, useState } from "react";
import { fetchTtsAudioBlob, getStoryPdfUrl } from "../api";

export default function FlipbookReader({ story, onBack, onBenchmark, onCreateNew }) {
  const [pageIdx, setPageIdx] = useState(0);
  const [dir, setDir] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [ttsNotice, setTtsNotice] = useState("");
  const [showSafety, setShowSafety] = useState(false);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);

  const pages = story?.pages || [];
  const current = pages[pageIdx] || {};
  const isUrdu = story?.language === "Urdu";
  const metrics = story?.metrics || {};
  const safety = story?.safety || {};

  function stopSpeech() {
    try {
      window.speechSynthesis?.cancel();
    } catch {}
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {}
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setSpeaking(false);
    setLoadingAudio(false);
  }

  useEffect(() => {
    setPageIdx(0);
    setTtsNotice("");
    stopSpeech();
    return () => stopSpeech();
  }, [story?.id]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") go(pageIdx + 1);
      if (e.key === "ArrowLeft") go(pageIdx - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pageIdx, pages.length]);

  function go(next) {
    if (next < 0 || next >= pages.length) return;
    stopSpeech();
    setDir(next > pageIdx ? 1 : -1);
    setPageIdx(next);
  }

  async function speakPage() {
    if (speaking || loadingAudio) {
      stopSpeech();
      return;
    }
    const text = (current.text || "").trim();
    if (!text) return;

    setTtsNotice("");
    stopSpeech();

    // Use backend Neural/Google MP3 TTS for Urdu (solves missing ur-PK browser voice!)
    // and as primary natural voice for Roman Urdu / English, with Web Speech API fallback.
    const ttsLang = isUrdu ? "ur" : "en";
    if (isUrdu) {
      setLoadingAudio(true);
      try {
        const blob = await fetchTtsAudioBlob(text, ttsLang);
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onplay = () => {
          setLoadingAudio(false);
          setSpeaking(true);
        };
        audio.onended = () => stopSpeech();
        audio.onerror = () => {
          stopSpeech();
          setTtsNotice("Could not play Urdu audio clip.");
        };
        await audio.play();
        return;
      } catch {
        setLoadingAudio(false);
        setTtsNotice("Urdu server audio unavailable — trying browser voice fallback.");
      }
    }

    // Browser Web Speech API (instant for English; fallback for Urdu)
    if (!("speechSynthesis" in window)) {
      setTtsNotice("Speech playback is not supported in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = isUrdu ? "ur-PK" : "en-US";
    utter.rate = 0.88;
    const voices = window.speechSynthesis.getVoices() || [];
    const matching = voices.find((v) =>
      v.lang.toLowerCase().startsWith(isUrdu ? "ur" : "en")
    );
    if (matching) utter.voice = matching;
    utter.onstart = () => setSpeaking(true);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utter);
  }

  if (!story) {
    return (
      <section className="page-shell">
        <div className="wrap card-panel center-empty">
          <h2>No story opened yet</h2>
          <p>Create a new storybook or open one from your saved library.</p>
          <button className="btn yellow" onClick={onCreateNew}>
            ✨ Create a Story
          </button>
        </div>
      </section>
    );
  }

  const maxOffset = Math.max(
    metrics.image_gen_time_sec || 0.01,
    ...pages.map((p) => p.end_offset_sec || 0.01)
  );

  return (
    <section className="page-shell">
      <div className="wrap">
        <div className="page-top">
          <div className="row">
            <button className="pill ghost" onClick={onBack}>
              ← Library / Home
            </button>
            <button className="pill yellow" onClick={onCreateNew}>
              + New Story
            </button>
          </div>
          <div className="row">
            {story.id && (
              <a
                className="pill green"
                href={getStoryPdfUrl(story.id)}
                target="_blank"
                rel="noreferrer"
              >
                📄 Download PDF
              </a>
            )}
            <button className="pill ghost" onClick={() => onBenchmark(story)}>
              ⚡ Run PDC Benchmark
            </button>
          </div>
        </div>

        <div className="reader-head card-panel">
          <div className="reader-title-row">
            <div>
              <span className="story-meta-pill">
                {story.language} • For {story.child_name} (Age {story.age}) • {story.topic}
              </span>
              <h1 className={`reader-title ${isUrdu ? "ur" : ""}`} dir={isUrdu ? "rtl" : "ltr"}>
                {story.title}
              </h1>
              <p className={`reader-moral ${isUrdu ? "ur" : ""}`} dir={isUrdu ? "rtl" : "ltr"}>
                🌟 {story.moral}
              </p>
            </div>
            <button
              className="safety-badge"
              onClick={() => setShowSafety((v) => !v)}
              title="Click to inspect Child-Safety Filter report"
            >
              🛡️ Safe {safety.score ?? 100}/100
              <small>{showSafety ? "Hide report ▲" : "View checks ▼"}</small>
            </button>
          </div>

          {showSafety && (
            <div className="safety-drawer">
              <b>{safety.method || "Child-Safety Filter"}</b>
              <div className="chip-row">
                {(safety.checks || []).map((c) => (
                  <span key={c} className="safe-check">
                    ✓ {c}
                  </span>
                ))}
              </div>
              <small>
                Pages scanned: {safety.checked_pages ?? pages.length} • Flags found:{" "}
                {safety.flags_found ?? 0} • Story Provider: {metrics.story_provider || story.story_provider}
              </small>
            </div>
          )}

          {/* Flipbook Stage */}
          <div className="flip-stage">
            <div key={`${story.id}-${pageIdx}`} className={`flip-card ${dir > 0 ? "fwd" : "bwd"}`}>
              <div className="flip-art">
                {current.imageUrl ? (
                  <img src={current.imageUrl} alt={current.imagePrompt || `Page ${pageIdx + 1}`} />
                ) : (
                  <div className="flip-placeholder">🎨 Illustration</div>
                )}
                <span className="art-tag">
                  {current.worker || "Worker"} • {current.duration_sec ?? 0}s •{" "}
                  {current.cache_hit ? "⚡ Cache Hit" : current.provider || "generated"}
                </span>
              </div>
              <div className="flip-text">
                <p className={isUrdu ? "ur" : ""} dir={isUrdu ? "rtl" : "ltr"} lang={isUrdu ? "ur" : "en"}>
                  {current.text}
                </p>
                <div className="flip-footer">
                  <small>
                    Page {pageIdx + 1} of {pages.length}
                  </small>
                  <div className="page-dots">
                    {pages.map((_, idx) => (
                      <button
                        key={idx}
                        className={idx === pageIdx ? "active" : ""}
                        onClick={() => go(idx)}
                        aria-label={`Go to page ${idx + 1}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="ctrl">
              <button
                className="round"
                onClick={() => go(pageIdx - 1)}
                disabled={pageIdx === 0}
                aria-label="Previous page"
              >
                ◀
              </button>
              <button
                className={`round big ${speaking ? "speaking" : ""}`}
                onClick={speakPage}
                aria-label={speaking ? "Stop reading" : "Read aloud"}
                title={isUrdu ? "Read aloud in Urdu" : "Read aloud"}
              >
                {loadingAudio ? "⏳" : speaking ? "⏹" : "🔊"}
              </button>
              <button
                className="round"
                onClick={() => go(pageIdx + 1)}
                disabled={pageIdx === pages.length - 1}
                aria-label="Next page"
              >
                ▶
              </button>
            </div>

            {ttsNotice && <p className="tts-note">ℹ️ {ttsNotice}</p>}
          </div>
        </div>

        {/* Live PDC Telemetry for this Story */}
        <div className="card-panel telemetry-panel">
          <div className="pdc-box-head">
            <h3>📊 PDC Execution Telemetry (This Generation)</h3>
            <small>
              Mode: <b>{metrics.execution_mode || story.execution_mode}</b> • Workers:{" "}
              <b>{metrics.workers_used || 1}</b>
            </small>
          </div>

          <div className="kpi-grid">
            <div className="kpi">
              <small>Story LLM (Serial)</small>
              <b>{metrics.story_gen_time_sec ?? 0}s</b>
            </div>
            <div className="kpi">
              <small>Images Batch Time</small>
              <b>{metrics.image_gen_time_sec ?? 0}s</b>
            </div>
            <div className="kpi">
              <small>Total End-to-End</small>
              <b>{metrics.total_time_sec ?? 0}s</b>
            </div>
            <div className="kpi accent">
              <small>Est. Parallel Speedup</small>
              <b>{metrics.estimated_parallel_speedup ?? 1}x</b>
            </div>
            <div className="kpi">
              <small>Cache Hits / Retries</small>
              <b>
                {metrics.cache_hits ?? 0} / {metrics.total_retries ?? 0}
              </b>
            </div>
          </div>

          <div className="gantt">
            <div className="gantt-title">Worker Execution Timeline (0s → {maxOffset.toFixed(2)}s)</div>
            {pages.map((pg) => {
              const leftPct = ((pg.start_offset_sec || 0) / maxOffset) * 100;
              const widthPct = Math.max(
                4,
                (((pg.end_offset_sec || pg.duration_sec || 0.01) - (pg.start_offset_sec || 0)) /
                  maxOffset) *
                  100
              );
              return (
                <div className="gantt-row" key={pg.page_number}>
                  <span className="gantt-label">
                    Page {pg.page_number} ({pg.worker || "MainThread"})
                  </span>
                  <div className="gantt-track">
                    <div
                      className={`gantt-bar ${pg.cache_hit ? "cached" : ""}`}
                      style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                    >
                      {pg.duration_sec}s
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
