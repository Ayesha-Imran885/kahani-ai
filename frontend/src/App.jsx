import { useEffect, useRef, useState } from "react";
import { checkHealth, fetchTtsAudioBlob, getMe, getStoredToken, listChildren, logoutUser } from "./api";
import AuthModal from "./components/AuthModal";
import ChildrenProfiles from "./components/ChildrenProfiles";
import CreateStory from "./components/CreateStory";
import FlipbookReader from "./components/FlipbookReader";
import PdcBenchmark from "./components/PdcBenchmark";
import Scene from "./components/Scene";
import StoryLibrary from "./components/StoryLibrary";
import "./App.css";

/* ---------- home page showcase data ---------- */
const TOPICS = [
  ["⭐", "Honesty", "#FFF0C9"],
  ["🤝", "Sharing", "#D9F3FF"],
  ["🙏", "Gratitude", "#FFE0EA"],
  ["🦁", "Courage", "#FFE9C8"],
  ["💛", "Kindness", "#E6DDFF"],
  ["🧼", "Cleanliness", "#D5F5E8"],
];
const STORIES = [
  ["The Starry Balloon", "Friendship", "kids in a hot air balloon among stars at night", "🎈", "#2B2A7A"],
  ["Luna and the Little Glow", "Fantasy", "a girl and a glowing fox under a crescent moon", "🌙", "#3A2A7A"],
  ["The Brave Little Sailor", "Courage", "a child sailing a wooden boat on a blue sea", "⛵", "#1F6FB0"],
  ["The Secret Garden", "Kindness", "a girl in a magical flower garden with butterflies", "🌸", "#3E9A6B"],
  ["Zaara and the Star", "Honesty", "a girl talking to a small friendly star at her window", "⭐", "#5B3FA0"],
  ["The Sharing Tree", "Sharing", "children sharing fruit under a giant magical tree", "🌳", "#2F9E7A"],
];
const STEPS = [
  ["✏️", "Write the idea", "#FFE9B8"],
  ["🪄", "AI writes + safety", "#D8F0FF"],
  ["⚡", "Parallel workers paint", "#FFDCEB"],
  ["🔊", "Listen & export PDF", "#D9F5E6"],
];
const PAGES = [
  {
    e: "🏡",
    c: "#BFE7FF",
    en: "Zaara lived in a village under the moon. She loved to count the stars.",
    ur: "زارا ایک چھوٹی سی بچی تھی جو چاند کے نیچے والے گاؤں میں رہتی تھی۔ اسے ستارے گننا بہت پسند تھا۔",
  },
  {
    e: "🥣",
    c: "#FFE0BD",
    en: "One night, Mum’s favourite bowl slipped from her hands and broke. Her heart began to thump.",
    ur: "ایک رات اس کے ہاتھ سے امی کا پیارا پیالہ ٹوٹ گیا۔ زارا کا دل زور زور سے دھڑکنے لگا۔",
  },
  {
    e: "⭐",
    c: "#CFF5EA",
    en: "A tiny star landed on the window and whispered, “A truthful heart is always light.”",
    ur: "اتنے میں ایک ننھا ستارہ کھڑکی پر آ بیٹھا اور بولا، سچ بولنے والے کا دل ہمیشہ ہلکا رہتا ہے۔",
  },
  {
    e: "🌙",
    c: "#FFD3E4",
    en: "Zaara told her mum everything. Her mum smiled and said, “The truth is worth more than any bowl.”",
    ur: "زارا نے امی کو سب بتا دیا۔ امی مسکرائیں اور بولیں، تم نے سچ بولا، یہ پیالے سے زیادہ قیمتی ہے۔",
  },
];
const REVIEWS = [
  ["👩🏽", "“My daughter asked for a new story about sharing every single night. The Urdu reading is lovely.”", "Ayesha K."],
  ["👨🏽", "“Safe, simple and the pictures are beautiful. Bedtime became the best part of our day.”", "Hamza R."],
  ["👩🏻", "“Finally, fresh Urdu stories with my son’s name in them. He keeps asking for more!”", "Sana M."],
];

/* ---------- helpers ---------- */
function useTheme() {
  const [theme, setTheme] = useState(() => {
    try {
      const s = localStorage.getItem("kahani-theme");
      if (s) return s;
    } catch {}
    const h = new Date().getHours();
    return h >= 6 && h < 18 ? "light" : "dark";
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("kahani-theme", theme);
    } catch {}
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}

function Reveal({ children, delay = 0, className = "", onClick }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setOn(true);
          io.disconnect();
        }
      },
      { threshold: 0.12 }
    );
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      onClick={onClick}
      className={`rv ${on ? "in" : ""} ${className}`}
      style={{ "--d": delay + "ms" }}
    >
      {children}
    </div>
  );
}

function Cover({ prompt, emoji, color, seed }) {
  const [bad, setBad] = useState(false);
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(
    prompt + ", children's storybook illustration, 3D animated movie style, soft colours"
  )}?width=480&height=340&nologo=true&seed=${seed}`;
  return (
    <div className="cover" style={{ background: color }}>
      <span>{emoji}</span>
      {!bad && <img src={url} alt={prompt} loading="lazy" onError={() => setBad(true)} />}
    </div>
  );
}

function Mascot({ className = "" }) {
  return (
    <svg className={`mascot ${className}`} viewBox="0 0 140 160" role="img" aria-label="Kahani AI mascot, a little star">
      <path d="M58 22 Q70 2 82 22" fill="none" stroke="#2B2350" strokeWidth="5" strokeLinecap="round" />
      <polygon
        points="70,22 87,66 134,69 97,98 109,144 70,118 31,144 43,98 6,69 53,66"
        fill="#FFC93C"
        stroke="#2B2350"
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <g className="eyes">
        <circle cx="56" cy="88" r="10" fill="#fff" stroke="#2B2350" strokeWidth="3" />
        <circle cx="84" cy="88" r="10" fill="#fff" stroke="#2B2350" strokeWidth="3" />
        <circle className="pupil" cx="56" cy="88" r="5" fill="#2B2350" />
        <circle className="pupil" cx="84" cy="88" r="5" fill="#2B2350" />
      </g>
      <path d="M60 106 Q70 117 80 106" fill="none" stroke="#2B2350" strokeWidth="4" strokeLinecap="round" />
      <circle cx="44" cy="104" r="5" fill="#FF5C85" opacity=".6" />
      <circle cx="96" cy="104" r="5" fill="#FF5C85" opacity=".6" />
      <g className="wave">
        <path d="M110 84 Q130 70 134 50" fill="none" stroke="#2B2350" strokeWidth="5" strokeLinecap="round" />
        <circle cx="134" cy="48" r="7" fill="#FFC93C" stroke="#2B2350" strokeWidth="4" />
      </g>
    </svg>
  );
}

/* ---------- Navbar ---------- */
function Navbar({ theme, toggle, view, onNav, onOpenAuth, onLogout, user, health }) {
  const [open, setOpen] = useState(false);
  const navItems = [
    ["home", "Home"],
    ["create", "Create"],
    ["kids", "My Kids"],
    ["library", "Library"],
    ["benchmark", "⚡ PDC Lab"],
  ];

  function goTo(v) {
    setOpen(false);
    onNav(v);
  }

  return (
    <>
      <header className="nav">
        <button className="logo logo-btn" onClick={() => goTo("home")}>
          <span className="logo-ic">📖</span>
          <span>
            <b>Kahani AI</b>
            <small>Imagine • Listen • Learn</small>
          </span>
        </button>

        <nav className="links" aria-label="Main">
          {navItems.map(([id, label]) => (
            <button
              key={id}
              className={`nav-link-btn ${view === id ? "active" : ""}`}
              onClick={() => goTo(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="nav-r">
          <span
            className={`live-dot hide-m ${health?.status === "online" ? "on" : "off"}`}
            title={
              health?.status === "online"
                ? `FastAPI Online (${health.ai ? "Gemini Active" : "Demo Mode"})`
                : "FastAPI Backend Offline"
            }
          >
            <i>●</i> {health?.status === "online" ? "Live" : "Offline"}
          </span>
          <button
            className="sw"
            role="switch"
            aria-checked={theme === "dark"}
            aria-label="Day or night mode"
            onClick={toggle}
          >
            <i>{theme === "dark" ? "🌙" : "☀️"}</i>
          </button>

          {user ? (
            <>
              <button className="pill yellow hide-m" onClick={() => goTo("kids")}>
                👤 {user.full_name.split(" ")[0]}
              </button>
              <button className="pill ghost hide-m" onClick={onLogout}>
                Log Out
              </button>
            </>
          ) : (
            <>
              <button className="pill yellow hide-m" onClick={() => onOpenAuth("login")}>
                Log In
              </button>
              <button className="pill green hide-m" onClick={() => onOpenAuth("register")}>
                ⭐ Join Now
              </button>
            </>
          )}

          <button className="burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
            ☰
          </button>
        </div>
      </header>

      <div className={`sheet ${open ? "open" : ""}`} role="dialog" aria-label="Menu">
        {navItems.map(([id, label]) => (
          <button key={id} className="sheet-link" onClick={() => goTo(id)}>
            {label}
          </button>
        ))}
        {user ? (
          <button
            className="btn yellow"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
          >
            Log Out ({user.full_name.split(" ")[0]})
          </button>
        ) : (
          <button
            className="btn green"
            onClick={() => {
              setOpen(false);
              onOpenAuth("register");
            }}
          >
            ⭐ Join Now / Log In
          </button>
        )}
      </div>
    </>
  );
}

/* ---------- Hero ---------- */
function Hero({ onCreate, onBenchmark }) {
  const ref = useRef(null);
  const move = (e) => {
    const r = ref.current.getBoundingClientRect();
    ref.current.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
    ref.current.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
  };
  return (
    <section className="hero" id="top" ref={ref} onPointerMove={move}>
      <Scene />
      <div className="hero-in">
        <h1 className="h-title">
          Let Every Child’s<span>Story Begin</span>
        </h1>
        <p className="lead">
          AI-written moral stories illustrated in parallel with Python ThreadPoolExecutor.
        </p>
        <div className="row" style={{ justifyContent: "center" }}>
          <button className="btn yellow glow" onClick={() => onCreate("Honesty")}>
            Start Creating
          </button>
          <button className="btn green" onClick={onBenchmark}>
            ⚡ PDC Benchmark
          </button>
        </div>
        <div className="stage">
          <div className="book" role="img" aria-label="A storybook opening to reveal the words Kahani AI">
            <div className="bl">
              <span className="wr">Kahani AI</span>
              <small>Imagine • Listen • Learn</small>
            </div>
            <div className="br">
              <span className="bk-e">🏡</span>
              <p>Once upon a time…</p>
            </div>
            <div className="cov">
              <div className="front">
                <b>Kahani AI</b>
                <i>✦</i>
              </div>
              <div className="back" />
            </div>
            {[
              [-110, -60],
              [110, -70],
              [-150, 0],
              [150, -10],
              [0, -120],
              [60, -100],
            ].map(([x, y], i) => (
              <i
                key={i}
                className="spark"
                style={{ "--x": x + "px", "--y": y + "px", animationDelay: 1 + i * 0.08 + "s" }}
              />
            ))}
          </div>
          <Mascot className="hero-mascot" />
        </div>
      </div>
    </section>
  );
}

/* ---------- Try it: live flipbook preview (EN / Urdu) ---------- */
function Try({ onCreate }) {
  const [p, setP] = useState(0);
  const [dir, setDir] = useState(1);
  const [lang, setLang] = useState("en");
  const [speaking, setSpeaking] = useState(false);
  const sx = useRef(0);
  const audioRef = useRef(null);

  const stopAudio = () => {
    try {
      speechSynthesis.cancel();
    } catch {}
    if (audioRef.current) {
      try {
        audioRef.current.pause();
      } catch {}
      audioRef.current = null;
    }
    setSpeaking(false);
  };

  const go = (n) => {
    if (n >= 0 && n < PAGES.length) {
      stopAudio();
      setDir(n > p ? 1 : -1);
      setP(n);
    }
  };

  const speak = async () => {
    if (speaking) {
      stopAudio();
      return;
    }
    stopAudio();
    const text = PAGES[p][lang];
    if (lang === "ur") {
      try {
        setSpeaking(true);
        const blob = await fetchTtsAudioBlob(text, "ur");
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          stopAudio();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          stopAudio();
        };
        await audio.play();
        return;
      } catch {
        setSpeaking(false);
      }
    }
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang === "ur" ? "ur-PK" : "en-US";
      u.rate = 0.85;
      u.onstart = () => setSpeaking(true);
      u.onend = () => setSpeaking(false);
      speechSynthesis.speak(u);
    } catch {}
  };
  const pg = PAGES[p];
  return (
    <section className="band" id="try">
      <div className="wrap">
        <Reveal>
          <h2 className="sec-h">✦ Featured Adventure ✦</h2>
        </Reveal>
        <Reveal delay={100} className="feature">
          <div
            className="f-left"
            onTouchStart={(e) => (sx.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              const d = e.changedTouches[0].clientX - sx.current;
              if (Math.abs(d) > 50) go(p + (d < 0 ? 1 : -1));
            }}
          >
            <div key={p + lang} className={`leaf ${dir > 0 ? "fwd" : "bwd"}`}>
              <div className="art" style={{ background: pg.c }}>
                <span>{pg.e}</span>
              </div>
              <div className="txt">
                <p className={lang === "ur" ? "ur" : ""} lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
                  {pg[lang]}
                </p>
                <small>
                  Page {p + 1} of {PAGES.length}
                </small>
              </div>
            </div>
            <div className="ctrl">
              <button className="round" onClick={() => go(p - 1)} disabled={p === 0} aria-label="Previous page">
                ◀
              </button>
              <button className={`round big ${speaking ? "speaking" : ""}`} onClick={speak} aria-label="Read aloud">
                {speaking ? "⏹" : "🔊"}
              </button>
              <button
                className="round"
                onClick={() => go(p + 1)}
                disabled={p === PAGES.length - 1}
                aria-label="Next page"
              >
                ▶
              </button>
            </div>
          </div>
          <div className="f-right">
            <h3>Zaara and the Star</h3>
            <p>
              Read a sample story, then let Kahani AI write one with your child’s name, age and a lesson you choose.
            </p>
            <div className="seg" role="group" aria-label="Story language">
              <button aria-pressed={lang === "en"} onClick={() => setLang("en")}>
                English
              </button>
              <button aria-pressed={lang === "ur"} onClick={() => setLang("ur")}>
                اردو
              </button>
            </div>
            <button className="btn yellow" onClick={() => onCreate("Honesty")}>
              Start Creating →
            </button>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------- App ---------- */
export default function App() {
  const [theme, toggle] = useTheme();
  const [view, setView] = useState("home"); // home | auth | kids | create | reader | library | benchmark
  const [authMode, setAuthMode] = useState("login");
  const [user, setUser] = useState(null);
  const [childrenProfiles, setChildrenProfiles] = useState([]);
  const [selectedTopic, setSelectedTopic] = useState("Honesty");
  const [selectedChild, setSelectedChild] = useState(null);
  const [libraryChildFilter, setLibraryChildFilter] = useState(null);
  const [activeStory, setActiveStory] = useState(null);
  const [benchmarkStory, setBenchmarkStory] = useState(null);
  const [health, setHealth] = useState(null);
  const scroller = useRef(null);
  const [rv, setRv] = useState(0);

  // Restore saved parent session if token exists
  useEffect(() => {
    if (!getStoredToken()) return;
    getMe()
      .then((d) => {
        setUser(d.user);
        return listChildren();
      })
      .then((c) => setChildrenProfiles(c.children || []))
      .catch(() => {
        logoutUser();
        setUser(null);
      });
  }, []);

  useEffect(() => {
    let active = true;
    const poll = () =>
      checkHealth()
        .then((data) => {
          if (active) setHealth(data);
        })
        .catch(() => {
          if (active) setHealth({ status: "offline" });
        });
    poll();
    const id = setInterval(poll, 15000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  function navigate(nextView) {
    setView(nextView);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openAuth(mode = "login") {
    setAuthMode(mode);
    navigate("auth");
  }

  function handleAuthSuccess(loggedInUser) {
    setUser(loggedInUser);
    listChildren()
      .then((d) => setChildrenProfiles(d.children || []))
      .catch(() => {});
    navigate("kids");
  }

  function handleLogout() {
    logoutUser();
    setUser(null);
    setChildrenProfiles([]);
    setSelectedChild(null);
    setLibraryChildFilter(null);
    navigate("home");
  }

  function openCreate(topic = "Honesty", child = null) {
    setSelectedTopic(topic);
    setSelectedChild(child);
    navigate("create");
  }

  function openReader(story) {
    setActiveStory(story);
    if (user) {
      listChildren()
        .then((d) => setChildrenProfiles(d.children || []))
        .catch(() => {});
    }
    navigate("reader");
  }

  function openLibrary(childId = null) {
    setLibraryChildFilter(childId);
    navigate("library");
  }

  function openBenchmark(story = null) {
    setBenchmarkStory(story);
    navigate("benchmark");
  }

  return (
    <>
      <Navbar
        theme={theme}
        toggle={toggle}
        view={view}
        onNav={(v) => (v === "library" ? openLibrary(null) : navigate(v))}
        onOpenAuth={openAuth}
        onLogout={handleLogout}
        user={user}
        health={health}
      />

      <main>
        {view === "auth" && (
          <AuthModal
            initialMode={authMode}
            onSuccess={handleAuthSuccess}
            onBack={() => navigate("home")}
          />
        )}

        {view === "kids" && (
          <ChildrenProfiles
            user={user}
            onNeedLogin={openAuth}
            onWriteForChild={(child) => openCreate(child.favorite_theme || "Honesty", child)}
            onViewChildStories={(child) => openLibrary(child.id)}
            onChildrenChanged={setChildrenProfiles}
            onBack={() => navigate("home")}
          />
        )}

        {view === "create" && (
          <CreateStory
            initialTopic={selectedTopic}
            initialChild={selectedChild}
            user={user}
            childrenProfiles={childrenProfiles}
            health={health}
            onStoryReady={openReader}
            onOpenKids={() => navigate("kids")}
            onBack={() => navigate("home")}
          />
        )}

        {view === "reader" && (
          <FlipbookReader
            story={activeStory}
            onBack={() => openLibrary(null)}
            onBenchmark={openBenchmark}
            onCreateNew={() => openCreate(activeStory?.topic || "Honesty", selectedChild)}
          />
        )}

        {view === "library" && (
          <StoryLibrary
            user={user}
            childrenProfiles={childrenProfiles}
            initialChildFilter={libraryChildFilter}
            onOpenStory={openReader}
            onCreateNew={() => openCreate("Honesty", null)}
            onBenchmark={openBenchmark}
            onNeedLogin={openAuth}
            onBack={() => navigate("home")}
          />
        )}

        {view === "benchmark" && (
          <PdcBenchmark initialStory={benchmarkStory} onBack={() => navigate("home")} />
        )}

        {view === "home" && (
          <>
            <Hero onCreate={(t) => openCreate(t, null)} onBenchmark={() => openBenchmark(null)} />

            <div className="trust" role="list">
              {[
                ["🛡️", "Safe & Child-Friendly"],
                ["👨‍👩‍👧", "Parent & Child Profiles"],
                ["⚡", "Parallel Workers (PDC)"],
                ["📄", "Urdu + PDF + Audio"],
              ].map(([e, t]) => (
                <span key={t} role="listitem">
                  <b>{e}</b>
                  {t}
                </span>
              ))}
            </div>

            <section className="band tint" id="topics">
              <div className="wrap">
                <Reveal>
                  <h2 className="sec-h">✦ Choose a Lesson ✦</h2>
                  <p className="sub">Click any lesson to generate a custom story right away.</p>
                </Reveal>
                <div className="topics">
                  {TOPICS.map(([e, t, c], i) => (
                    <Reveal
                      key={t}
                      delay={i * 70}
                      className="topic clickable"
                      onClick={() => openCreate(t, null)}
                    >
                      <div style={{ background: c }}>
                        <span>{e}</span>
                      </div>
                      <b>{t}</b>
                    </Reveal>
                  ))}
                </div>
              </div>
            </section>

            <section className="band" id="stories">
              <div className="wrap">
                <Reveal className="sec-row">
                  <h2 className="sec-h left">Magical Stories</h2>
                  <button className="pill ghost" onClick={() => openLibrary(null)}>
                    Open Saved Library
                  </button>
                </Reveal>
                <div className="car">
                  <button
                    className="arrow l"
                    aria-label="Scroll left"
                    onClick={() => scroller.current.scrollBy({ left: -320, behavior: "smooth" })}
                  >
                    ◀
                  </button>
                  <div className="track" ref={scroller} tabIndex={0}>
                    {STORIES.map(([t, tag, pr, e, c], i) => (
                      <article key={t} className="story clickable" onClick={() => openCreate(tag, null)}>
                        <Cover prompt={pr} emoji={e} color={c} seed={i + 7} />
                        <h3>{t}</h3>
                        <span className="tag">{tag}</span>
                      </article>
                    ))}
                  </div>
                  <button
                    className="arrow r"
                    aria-label="Scroll right"
                    onClick={() => scroller.current.scrollBy({ left: 320, behavior: "smooth" })}
                  >
                    ▶
                  </button>
                </div>
              </div>
            </section>

            <section className="band tint" id="how">
              <div className="wrap">
                <Reveal>
                  <h2 className="sec-h">✦ How It Works ✦</h2>
                </Reveal>
                <div className="tiles">
                  {STEPS.map(([e, t, c], i) => (
                    <Reveal key={t} delay={i * 90} className="tile">
                      <div style={{ background: c }}>
                        <span className="tile-e">{e}</span>
                        <em>{i + 1}</em>
                      </div>
                      <b>{t}</b>
                    </Reveal>
                  ))}
                </div>
              </div>
            </section>

            <Try onCreate={(t) => openCreate(t, null)} />

            <section className="band tint">
              <div className="wrap">
                <Reveal>
                  <h2 className="sec-h">✦ Loved by Parents ✦</h2>
                </Reveal>
                <div className="reviews">
                  {REVIEWS.map(([a, q, n], i) => (
                    <Reveal key={n} delay={i * 100} className="review">
                      <div className="av">{a}</div>
                      <div>
                        <p>{q}</p>
                        <footer>
                          <b>– {n}</b>
                          <span aria-label="5 stars">★★★★★</span>
                        </footer>
                      </div>
                    </Reveal>
                  ))}
                </div>
                <div className="dots" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <i key={i} className={i === rv ? "on" : ""} onClick={() => setRv(i)} />
                  ))}
                </div>
              </div>
            </section>

            <section className="go">
              <div className="wrap go-in">
                <Mascot className="go-mascot" />
                <Reveal className="go-txt">
                  <h2>Save Profiles &amp; Stories</h2>
                  <p>
                    Create a free parent account to manage your children&apos;s profiles, save private libraries, and benchmark parallel speedup.
                  </p>
                  <div className="row">
                    {user ? (
                      <button className="btn yellow" onClick={() => navigate("kids")}>
                        👨‍👩‍👧 My Kids
                      </button>
                    ) : (
                      <button className="btn yellow" onClick={() => openAuth("register")}>
                        ⭐ Create Parent Account
                      </button>
                    )}
                    <button className="btn green" onClick={() => openBenchmark(null)}>
                      ⚡ PDC Lab
                    </button>
                  </div>
                </Reveal>
                <div className="phone" aria-hidden="true">
                  <div>
                    <b>Kahani AI</b>
                    <i>👨‍👩‍👧</i>
                    <i>⚡</i>
                    <i>⭐</i>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="foot">
        <div className="wrap fgrid">
          <div>
            <b className="flogo">📖 Kahani AI</b>
            <p>AI Children&apos;s Storybook — Parallel &amp; Distributed Computing Project.</p>
          </div>
          <div>
            <h4>Workspace</h4>
            <a href="#create" onClick={(e) => { e.preventDefault(); openCreate("Honesty", null); }}>Create Story</a>
            <a href="#kids" onClick={(e) => { e.preventDefault(); navigate("kids"); }}>My Kids</a>
            <a href="#library" onClick={(e) => { e.preventDefault(); openLibrary(null); }}>Saved Library</a>
            <a href="#benchmark" onClick={(e) => { e.preventDefault(); openBenchmark(null); }}>PDC Benchmark</a>
          </div>
          <div>
            <h4>PDC Features</h4>
            <a href="#benchmark" onClick={(e) => { e.preventDefault(); openBenchmark(null); }}>ThreadPoolExecutor</a>
            <a href="#benchmark" onClick={(e) => { e.preventDefault(); openBenchmark(null); }}>Amdahl&apos;s Law</a>
            <a href="#benchmark" onClick={(e) => { e.preventDefault(); openBenchmark(null); }}>Cache &amp; Fault Tolerance</a>
          </div>
          <div>
            <h4>Backend Status</h4>
            <p style={{ opacity: 0.9, fontSize: 15 }}>
              {health?.status === "online"
                ? `Python ${health.python_version} • ${health.stats?.registered_parents ?? 0} Parents • ${health.stats?.child_profiles ?? 0} Kids • ${health.stats?.saved_stories ?? 0} Stories`
                : "Start FastAPI on port 4000 to generate & save stories."}
            </p>
          </div>
        </div>
        <p className="copy">© 2026 Kahani AI • Parallel &amp; Distributed Computing Project</p>
      </footer>
    </>
  );
}
