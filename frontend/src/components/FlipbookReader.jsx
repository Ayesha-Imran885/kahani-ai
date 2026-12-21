import { useEffect, useRef, useState } from "react";
import { fetchTtsAudioBlob, getStoryPdfUrl, reportStory } from "../api";
import {
  BookIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  PlusIcon,
  ShieldIcon,
  SparklesIcon,
  StopIcon,
  VolumeIcon,
} from "./Icons";

const REPORT_REASONS = [
  "Inappropriate or unsafe text",
  "Bad or scary illustration",
  "Not suitable for child's age",
  "Wrong language or translation",
  "Other concern",
];

export default function FlipbookReader({ story, onBack, onCreateNew }) {
  const [pageIdx, setPageIdx] = useState(0);
  const [dir, setDir] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [ttsNotice, setTtsNotice] = useState("");
  const [showSafety, setShowSafety] = useState(false);

  // Report Story state
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState("");
  const [reportSending, setReportSending] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [reportError, setReportError] = useState("");

  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);

  const pages = story?.pages || [];
  const current = pages[pageIdx] || {};
  const isUrdu = story?.language === "Urdu";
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
    setShowReport(false);
    setReportSent(false);
    setReportError("");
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

    if (isUrdu) {
      setLoadingAudio(true);
      try {
        const blob = await fetchTtsAudioBlob(text, "ur");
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
          setTtsNotice("Could not play audio clip right now.");
        };
        await audio.play();
        return;
      } catch {
        setLoadingAudio(false);
        setTtsNotice("Urdu narration could not load. Please check your connection.");
      }
    }

    if (!("speechSynthesis" in window)) {
      setTtsNotice("Read-aloud is not supported in this browser.");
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

  async function handleSubmitReport(e) {
    e.preventDefault();
    if (!story?.id || reportSending) return;
    setReportSending(true);
    setReportError("");
    try {
      await reportStory(story.id, {
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportSent(true);
      setReportDetails("");
      setShowReport(false);
    } catch (err) {
      setReportError(err.message || "Could not submit report.");
    } finally {
      setReportSending(false);
    }
  }

  if (!story) {
    return (
      <section className="page-shell">
        <div className="wrap narrow-wrap card-panel center-empty">
          <BookIcon size={44} />
          <h2>No storybook open yet</h2>
          <p>Create a new storybook or open one from your saved library.</p>
          <button className="btn yellow ic-btn" onClick={onCreateNew}>
            <SparklesIcon size={18} /> Create a Story
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="page-shell">
      <div className="wrap reader-wrap">
        <div className="page-top">
          <div className="row">
            <button className="pill ghost ic-btn" onClick={onBack}>
              <ChevronLeftIcon size={18} /> Library
            </button>
            <button className="pill yellow ic-btn" onClick={onCreateNew}>
              <PlusIcon size={17} /> New Story
            </button>
          </div>
          <div className="row">
            {story.id && (
              <>
                <button
                  className="pill ghost ic-btn"
                  onClick={() => setShowReport((v) => !v)}
                  title="Report an issue with this story"
                >
                  <ShieldIcon size={16} /> {reportSent ? "Reported" : "Report"}
                </button>
                <a
                  className="pill green ic-btn"
                  href={getStoryPdfUrl(story.id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <DownloadIcon size={17} /> Download PDF
                </a>
              </>
            )}
          </div>
        </div>

        {reportSent && (
          <div className="alert-ok">
            Thank you. Your report has been sent to our administrators for review.
          </div>
        )}

        {showReport && (
          <form className="card-panel kid-form" onSubmit={handleSubmitReport}>
            <h3>Report This Story</h3>
            <div className="form-grid">
              <label className="field">
                <span>Reason</span>
                <select value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
                  {REPORT_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>Additional Details (Optional)</span>
                <input
                  type="text"
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Tell us which page or issue you noticed"
                  maxLength={300}
                />
              </label>
            </div>
            {reportError && <div className="alert-err">{reportError}</div>}
            <div className="row">
              <button type="submit" className="pill green" disabled={reportSending}>
                {reportSending ? "Sending..." : "Submit Report"}
              </button>
              <button type="button" className="pill ghost" onClick={() => setShowReport(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="reader-head card-panel">
          <div className="reader-title-row">
            <div>
              <span className="story-meta-pill">
                {story.language} · For {story.child_name} (Age {story.age}) · {story.topic}
              </span>
              <h1 className={`reader-title ${isUrdu ? "ur" : ""}`} dir={isUrdu ? "rtl" : "ltr"}>
                {story.title}
              </h1>
              <p className={`reader-moral ${isUrdu ? "ur" : ""}`} dir={isUrdu ? "rtl" : "ltr"}>
                {story.moral}
              </p>
            </div>
            <button
              className="safety-badge ic-btn"
              onClick={() => setShowSafety((v) => !v)}
              title="Child-Safe Story Verification"
            >
              <ShieldIcon size={20} />
              <span>Child-Safe Verified</span>
            </button>
          </div>

          {showSafety && (
            <div className="safety-drawer">
              <div className="chip-row">
                {(safety.checks || []).map((c) => (
                  <span key={c} className="safe-check ic-btn">
                    <CheckIcon size={14} /> {c}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Compact, Balanced Two-Page Open Storybook Spread */}
          <div className="flip-stage">
            <div
              key={`${story.id}-${pageIdx}`}
              className={`flip-card open-spread ${dir > 0 ? "fwd" : "bwd"}`}
            >
              <div className="flip-art">
                {current.imageUrl ? (
                  <img
                    src={current.imageUrl}
                    alt={`Illustration for page ${pageIdx + 1}`}
                  />
                ) : (
                  <div className="flip-placeholder">
                    <BookIcon size={40} />
                  </div>
                )}
                <span className="page-ribbon">Page {pageIdx + 1}</span>
              </div>

              <div className="flip-text">
                <div className="spread-top">
                  <span className="spread-book-name">{story.title}</span>
                  <span className="spread-chapter">
                    {pageIdx + 1} / {pages.length}
                  </span>
                </div>

                <div className="spread-body">
                  <p
                    className={isUrdu ? "ur" : ""}
                    dir={isUrdu ? "rtl" : "ltr"}
                    lang={isUrdu ? "ur" : "en"}
                  >
                    {current.text}
                  </p>
                </div>

                <div className="flip-footer">
                  <span className="spread-lesson-tag ic-btn">
                    <SparklesIcon size={14} /> {story.topic}
                  </span>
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
                <ChevronLeftIcon size={22} />
              </button>
              <button
                className={`round big ${speaking ? "speaking" : ""}`}
                onClick={speakPage}
                aria-label={speaking ? "Stop reading" : "Read aloud"}
                title={isUrdu ? "Listen in Urdu" : "Read aloud"}
              >
                {loadingAudio ? (
                  <span className="mini-spin" />
                ) : speaking ? (
                  <StopIcon size={22} />
                ) : (
                  <VolumeIcon size={24} />
                )}
              </button>
              <button
                className="round"
                onClick={() => go(pageIdx + 1)}
                disabled={pageIdx === pages.length - 1}
                aria-label="Next page"
              >
                <ChevronRightIcon size={22} />
              </button>
            </div>

            {ttsNotice && <p className="tts-note">{ttsNotice}</p>}
          </div>
        </div>
      </div>
    </section>
  );
}
