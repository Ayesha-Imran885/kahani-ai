import { useEffect, useRef, useState } from "react";
import { fetchTtsAudioBlob, getMe, getStoredToken, listChildren, logoutUser } from "./api";
import AdminPanel from "./components/AdminPanel";
import AuthModal from "./components/AuthModal";
import ChildrenProfiles from "./components/ChildrenProfiles";
import CreateStory from "./components/CreateStory";
import FlipbookReader from "./components/FlipbookReader";
import {
  AwardIcon,
  BookIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CrownIcon,
  DownloadIcon,
  DropletsIcon,
  EditIcon,
  GlobeIcon,
  HandshakeIcon,
  HeartIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  PaletteIcon,
  ShieldIcon,
  SparklesIcon,
  StarIcon,
  StopIcon,
  SunIcon,
  UserIcon,
  UsersIcon,
  VolumeIcon,
  WandIcon,
} from "./components/Icons";
import PdcBenchmark from "./components/PdcBenchmark";
import Scene from "./components/Scene";
import StoryLibrary from "./components/StoryLibrary";
import "./App.css";

/* ---------- home page curated data (100% watermark-free local 3D art + crisp SVG icons) ---------- */
const TOPICS = [
  { label: "Honesty", bg: "#FFF0C9", fg: "#C67A00", Icon: StarIcon },
  { label: "Sharing", bg: "#D9F3FF", fg: "#1668B8", Icon: HandshakeIcon },
  { label: "Gratitude", bg: "#FFE0EA", fg: "#BD2E65", Icon: AwardIcon },
  { label: "Courage", bg: "#FFE9C8", fg: "#C45418", Icon: CrownIcon },
  { label: "Kindness", bg: "#E6DDFF", fg: "#6336C8", Icon: HeartIcon },
  { label: "Cleanliness", bg: "#D5F5E8", fg: "#177D59", Icon: DropletsIcon },
];

const STORIES = [
  { title: "The Kite on Sunny Hill", tag: "Friendship", img: "/covers/kite.jpg" },
  { title: "Luna and the Little Glow", tag: "Kindness", img: "/covers/moon_fox.jpg" },
  { title: "The Brave Little Sailor", tag: "Courage", img: "/covers/sailor.jpg" },
  { title: "The Secret Garden", tag: "Gratitude", img: "/covers/garden.jpg" },
  { title: "Zaara and the Star", tag: "Honesty", img: "/covers/star_window.jpg" },
  { title: "The Sharing Tree", tag: "Sharing", img: "/covers/sharing_tree.jpg" },
];

const STEPS = [
  { title: "Pick a lesson", bg: "#FFE9B8", fg: "#B86E00", Icon: EditIcon },
  { title: "Story is written", bg: "#D8F0FF", fg: "#1665B0", Icon: WandIcon },
  { title: "Pictures come alive", bg: "#FFDCEB", fg: "#BA2D64", Icon: PaletteIcon },
  { title: "Listen & save PDF", bg: "#D9F5E6", fg: "#177D59", Icon: VolumeIcon },
];

const FEATURED_PAGES = [
  {
    img: "/covers/garden.jpg",
    chapter: "Page 1",
    en: "Zaara lived in a cozy village filled with blooming roses. Every evening she loved to count the stars.",
    ur: "زارا ایک چھوٹی سی بچی تھی جو پھولوں بھرے گاؤں میں رہتی تھی۔ اسے ہر شام ستارے گننا بہت پسند تھا۔",
  },
  {
    img: "/covers/lanterns.jpg",
    chapter: "Page 2",
    en: "One evening, Mum’s favourite painted bowl slipped from her hands and broke. Her heart began to thump.",
    ur: "ایک شام اس کے ہاتھ سے امی کا پیارا پیالہ پھسل کر ٹوٹ گیا۔ زارا کا دل زور زور سے دھڑکنے لگا۔",
  },
  {
    img: "/covers/star_window.jpg",
    chapter: "Page 3",
    en: "A tiny golden star floated to her window and whispered, “A truthful heart is always light and bright.”",
    ur: "اتنے میں ایک ننھا سنہرا ستارہ کھڑکی پر آ بیٹھا اور بولا، سچ بولنے والے کا دل ہمیشہ ہلکا رہتا ہے۔",
  },
  {
    img: "/covers/moon_fox.jpg",
    chapter: "Page 4",
    en: "Zaara told her mum everything. Her mum hugged her and smiled, “The truth is worth more than any bowl.”",
    ur: "زارا نے امی کو سب سچ بتا دیا۔ امی مسکرائیں اور بولیں، تم نے سچ بولا، یہ پیالے سے زیادہ قیمتی ہے۔",
  },
];

const REVIEWS = [
  {
    initials: "AK",
    bg: "#FFE0EA",
    fg: "#B52E62",
    quote: "“My daughter asks for a new story about sharing every single night. The Urdu narration is wonderful.”",
    name: "Ayesha K.",
  },
  {
    initials: "HR",
    bg: "#D9F0FF",
    fg: "#1864B2",
    quote: "“Safe, gentle, and the illustrations look like a real picture book. Bedtime became our favourite part of the day.”",
    name: "Hamza R.",
  },
  {
    initials: "SM",
    bg: "#D5F5E8",
    fg: "#167A56",
    quote: "“Finally, fresh Urdu stories with my son’s name in them. He loves listening and saving them as PDFs.”",
    name: "Sana M.",
  },
];

function isAdminUrl() {
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return path === "/admin" || path.startsWith("/admin/") || hash === "#admin";
}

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

function Mascot({ className = "" }) {
  return (
    <svg className={`mascot ${className}`} viewBox="0 0 140 160" role="img" aria-label="Kahani AI star mascot">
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

/* ---------- Clean Parent Navbar (Admin pill only visible when logged in as admin) ---------- */
function Navbar({ theme, toggle, view, onNav, onOpenAuth, onLogout, user }) {
  const [open, setOpen] = useState(false);
  const navItems = [
    ["home", "Home"],
    ["create", "Create"],
    ["kids", "My Kids"],
    ["library", "Library"],
    ["benchmark", "PDC Lab"],
  ];

  function goTo(v) {
    setOpen(false);
    onNav(v);
  }

  return (
    <>
      <header className="nav">
        <button className="logo logo-btn" onClick={() => goTo("home")} aria-label="Kahani AI Home">
          <img
            src={theme === "dark" ? "/kahani-logo-dark.svg" : "/kahani-logo.svg"}
            alt="Kahani AI"
            className="brand-logo"
          />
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
          <button
            className="sw"
            role="switch"
            aria-checked={theme === "dark"}
            aria-label="Day or night mode"
            onClick={toggle}
          >
            <i>{theme === "dark" ? <MoonIcon size={17} /> : <SunIcon size={17} />}</i>
          </button>

          {user ? (
            <>
              {user.role === "admin" && (
                <button className="pill green hide-m ic-btn" onClick={() => goTo("admin")}>
                  <ShieldIcon size={15} /> Admin
                </button>
              )}
              <button className="pill yellow hide-m ic-btn" onClick={() => goTo("kids")}>
                <UserIcon size={16} /> {user.full_name.split(" ")[0]}
              </button>
              <button className="pill ghost hide-m ic-btn" onClick={onLogout}>
                <LogOutIcon size={16} /> Log Out
              </button>
            </>
          ) : (
            <>
              <button className="pill yellow hide-m" onClick={() => onOpenAuth("login")}>
                Log In
              </button>
              <button className="pill green hide-m ic-btn" onClick={() => onOpenAuth("register")}>
                <SparklesIcon size={16} /> Join Free
              </button>
            </>
          )}

          <button className="burger" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
            <MenuIcon size={22} />
          </button>
        </div>
      </header>

      {open && <div className="sheet-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}
      <div className={`sheet ${open ? "open" : ""}`} role="dialog" aria-label="Menu">
        <div className="sheet-head">
          <img
            src={theme === "dark" ? "/kahani-logo-dark.svg" : "/kahani-logo.svg"}
            alt="Kahani AI"
            className="brand-logo"
            style={{ height: 36 }}
          />
          <button className="sheet-close" onClick={() => setOpen(false)} aria-label="Close menu">
            ✕
          </button>
        </div>
        {navItems.map(([id, label]) => (
          <button
            key={id}
            className={`sheet-link ${view === id ? "active" : ""}`}
            onClick={() => goTo(id)}
          >
            {label}
          </button>
        ))}
        {user?.role === "admin" && (
          <button className="sheet-link" onClick={() => goTo("admin")}>
            Admin Panel
          </button>
        )}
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
          <div className="sheet-auth-row">
            <button
              className="btn yellow"
              onClick={() => {
                setOpen(false);
                onOpenAuth("login");
              }}
            >
              Log In
            </button>
            <button
              className="btn green"
              onClick={() => {
                setOpen(false);
                onOpenAuth("register");
              }}
            >
              Join Free
            </button>
          </div>
        )}
      </div>
    </>
  );
}

/* ---------- Hero ---------- */
function Hero({ onCreate }) {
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
          A gentle, magical world where illustrated bedtime stories are written just for your child.
        </p>
        <button className="btn yellow glow ic-btn" onClick={() => onCreate("Honesty")}>
          <SparklesIcon size={20} /> Start Creating
        </button>

        <div className="stage">
          <div className="book" role="img" aria-label="An open children's storybook">
            <div className="bl bl-pic">
              <img src="/covers/star_window.jpg" alt="Storybook illustration" />
            </div>
            <div className="br br-story">
              <span className="book-emblem">
                <StarIcon size={20} />
              </span>
              <span className="wr wr-story">Once upon a time…</span>
              <span className="book-line" />
              <small>A magical story begins just for your child.</small>
            </div>
            <div className="cov">
              <div className="front">
                <b>Kahani AI</b>
                <i>✦</i>
              </div>
              <div className="back">
                <img src="/covers/star_window.jpg" alt="Storybook illustration" />
              </div>
            </div>
            {[
              [-95, -55],
              [95, -60],
              [-130, 0],
              [130, -10],
              [0, -100],
              [55, -85],
            ].map(([x, y], i) => (
              <i
                key={i}
                className="spark"
                style={{ "--x": x + "px", "--y": y + "px", animationDelay: 1 + i * 0.08 + "s" }}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Featured Adventure ---------- */
function Try({ onCreate }) {
  const [p, setP] = useState(0);
  const [dir, setDir] = useState(1);
  const [lang, setLang] = useState("en");
  const [speaking, setSpeaking] = useState(false);
  const [loadingAudio, setLoadingAudio] = useState(false);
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
    setLoadingAudio(false);
  };

  const go = (n) => {
    if (n >= 0 && n < FEATURED_PAGES.length) {
      stopAudio();
      setDir(n > p ? 1 : -1);
      setP(n);
    }
  };

  const speak = async () => {
    if (speaking || loadingAudio) {
      stopAudio();
      return;
    }
    stopAudio();
    const text = FEATURED_PAGES[p][lang];
    if (lang === "ur") {
      setLoadingAudio(true);
      try {
        const blob = await fetchTtsAudioBlob(text, "ur");
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onplay = () => {
          setLoadingAudio(false);
          setSpeaking(true);
        };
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
        setLoadingAudio(false);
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

  const pg = FEATURED_PAGES[p];
  return (
    <section className="band" id="try">
      <div className="wrap">
        <Reveal>
          <h2 className="sec-h">Featured Adventure</h2>
          <p className="sub">Flip through a sample story and listen in English or Urdu.</p>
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
              <div className="leaf-art">
                <img src={pg.img} alt={`Zaara and the Star — ${pg.chapter}`} />
                <span className="page-ribbon">{pg.chapter}</span>
              </div>
              <div className="txt">
                <span className="leaf-head">Zaara and the Star</span>
                <p className={lang === "ur" ? "ur" : ""} lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
                  {pg[lang]}
                </p>
                <small>
                  Page {p + 1} of {FEATURED_PAGES.length}
                </small>
              </div>
            </div>
            <div className="ctrl">
              <button className="round" onClick={() => go(p - 1)} disabled={p === 0} aria-label="Previous page">
                <ChevronLeftIcon size={20} />
              </button>
              <button
                className={`round big ${speaking ? "speaking" : ""}`}
                onClick={speak}
                aria-label="Read aloud"
              >
                {loadingAudio ? (
                  <span className="mini-spin" />
                ) : speaking ? (
                  <StopIcon size={20} />
                ) : (
                  <VolumeIcon size={22} />
                )}
              </button>
              <button
                className="round"
                onClick={() => go(p + 1)}
                disabled={p === FEATURED_PAGES.length - 1}
                aria-label="Next page"
              >
                <ChevronRightIcon size={20} />
              </button>
            </div>
          </div>
          <div className="f-right">
            <h3>Zaara and the Star</h3>
            <p>
              Read a sample story, then let Kahani AI write one with your child’s name, age, and a lesson you choose.
            </p>
            <div className="seg" role="group" aria-label="Story language">
              <button aria-pressed={lang === "en"} onClick={() => { stopAudio(); setLang("en"); }}>
                English
              </button>
              <button aria-pressed={lang === "ur"} onClick={() => { stopAudio(); setLang("ur"); }}>
                اردو
              </button>
            </div>
            <button className="btn yellow ic-btn" onClick={() => onCreate("Honesty")}>
              <SparklesIcon size={18} /> Start Creating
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
  const [view, setView] = useState(() => (isAdminUrl() ? "admin" : "home"));
  const [returnAfterLogin, setReturnAfterLogin] = useState("home");
  const [authMode, setAuthMode] = useState("login");
  const [user, setUser] = useState(null);
  const [childrenProfiles, setChildrenProfiles] = useState([]);
  const [selectedTopic, setSelectedTopic] = useState("Honesty");
  const [selectedChild, setSelectedChild] = useState(null);
  const [libraryChildFilter, setLibraryChildFilter] = useState(null);
  const [activeStory, setActiveStory] = useState(null);
  const [benchmarkStory, setBenchmarkStory] = useState(null);
  const scroller = useRef(null);
  const [rv, setRv] = useState(0);

  // Sync /admin or #admin URL changes cleanly
  useEffect(() => {
    const onUrlChange = () => {
      if (isAdminUrl()) setView("admin");
    };
    window.addEventListener("hashchange", onUrlChange);
    window.addEventListener("popstate", onUrlChange);
    return () => {
      window.removeEventListener("hashchange", onUrlChange);
      window.removeEventListener("popstate", onUrlChange);
    };
  }, []);

  function refreshUserAndKids() {
    if (!getStoredToken()) return Promise.resolve();
    return getMe()
      .then((d) => {
        setUser(d.user);
        return listChildren();
      })
      .then((c) => setChildrenProfiles(c.children || []))
      .catch(() => {
        logoutUser();
        setUser(null);
        setChildrenProfiles([]);
      });
  }

  useEffect(() => {
    refreshUserAndKids();
  }, []);

  function navigate(nextView) {
    setView(nextView);
    if (nextView === "admin") {
      try {
        window.history.replaceState(null, "", "/#admin");
      } catch {}
    } else if (window.location.hash === "#admin" || window.location.pathname === "/admin") {
      try {
        window.history.replaceState(null, "", "/");
      } catch {}
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Remembers exact page user came from so after login they return right back!
  function openAuth(mode = "login", returnTo = null) {
    const target = returnTo || (view !== "auth" ? view : "home");
    setReturnAfterLogin(target);
    setAuthMode(mode);
    navigate("auth");
  }

  function handleAuthSuccess(loggedInUser) {
    setUser(loggedInUser);
    listChildren()
      .then((d) => setChildrenProfiles(d.children || []))
      .catch(() => {});
    const dest =
      loggedInUser?.role === "admin" && returnAfterLogin === "admin"
        ? "admin"
        : returnAfterLogin && returnAfterLogin !== "auth"
        ? returnAfterLogin
        : "kids";
    navigate(dest);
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
    refreshUserAndKids();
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
        onOpenAuth={(m) => openAuth(m, view)}
        onLogout={handleLogout}
        user={user}
      />

      <main>
        {view === "admin" && (
          <AdminPanel
            user={user}
            onAdminLoggedIn={handleAuthSuccess}
            onOpenStory={openReader}
            onBack={() => navigate("home")}
          />
        )}

        {view === "auth" && (
          <AuthModal
            initialMode={authMode}
            onSuccess={handleAuthSuccess}
            onBack={() => navigate(returnAfterLogin || "home")}
          />
        )}

        {view === "kids" && (
          <ChildrenProfiles
            user={user}
            onNeedLogin={(m) => openAuth(m, "kids")}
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
            onUserUpdated={(u) => setUser(u)}
            onNeedLogin={(m) => openAuth(m, "create")}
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

        {view === "benchmark" && (
          <PdcBenchmark initialStory={benchmarkStory} onBack={() => navigate("home")} />
        )}

        {view === "library" && (
          <StoryLibrary
            user={user}
            childrenProfiles={childrenProfiles}
            initialChildFilter={libraryChildFilter}
            onOpenStory={openReader}
            onCreateNew={() => openCreate("Honesty", null)}
            onNeedLogin={(m) => openAuth(m, "library")}
            onBack={() => navigate("home")}
          />
        )}

        {view === "home" && (
          <>
            <Hero onCreate={(t) => openCreate(t, null)} />

            <div className="trust" role="list">
              {[
                { Icon: ShieldIcon, label: "Safe & Child-Friendly" },
                { Icon: UsersIcon, label: "Parent Managed (18+)" },
                { Icon: GlobeIcon, label: "Urdu & English" },
                { Icon: DownloadIcon, label: "Audio & Printable PDF" },
              ].map(({ Icon, label }) => (
                <span key={label} role="listitem" className="trust-item">
                  <Icon size={19} />
                  {label}
                </span>
              ))}
            </div>

            <section className="band tint" id="topics">
              <div className="wrap">
                <Reveal>
                  <h2 className="sec-h">Choose a Lesson</h2>
                  <p className="sub">Every story teaches something good. Pick one to begin.</p>
                </Reveal>
                <div className="topics">
                  {TOPICS.map(({ label, bg, fg, Icon }, i) => (
                    <Reveal
                      key={label}
                      delay={i * 60}
                      className="topic clickable"
                      onClick={() => openCreate(label, null)}
                    >
                      <div style={{ background: bg, color: fg }}>
                        <Icon size={40} />
                      </div>
                      <b>{label}</b>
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
                    <ChevronLeftIcon size={20} />
                  </button>
                  <div className="track" ref={scroller} tabIndex={0}>
                    {STORIES.map((st) => (
                      <article
                        key={st.title}
                        className="story clickable"
                        onClick={() => openCreate(st.tag, null)}
                      >
                        <div className="cover">
                          <img src={st.img} alt={st.title} loading="lazy" />
                        </div>
                        <h3>{st.title}</h3>
                        <span className="tag">{st.tag}</span>
                      </article>
                    ))}
                  </div>
                  <button
                    className="arrow r"
                    aria-label="Scroll right"
                    onClick={() => scroller.current.scrollBy({ left: 320, behavior: "smooth" })}
                  >
                    <ChevronRightIcon size={20} />
                  </button>
                </div>
              </div>
            </section>

            <section className="band tint" id="how">
              <div className="wrap">
                <Reveal>
                  <h2 className="sec-h">How It Works</h2>
                </Reveal>
                <div className="tiles">
                  {STEPS.map(({ title, bg, fg, Icon }, i) => (
                    <Reveal key={title} delay={i * 80} className="tile">
                      <div style={{ background: bg, color: fg }}>
                        <span className="tile-ic">
                          <Icon size={42} />
                        </span>
                        <em>{i + 1}</em>
                      </div>
                      <b>{title}</b>
                    </Reveal>
                  ))}
                </div>
              </div>
            </section>

            <Try onCreate={(t) => openCreate(t, null)} />

            <section className="band tint">
              <div className="wrap">
                <Reveal>
                  <h2 className="sec-h">Loved by Parents</h2>
                </Reveal>
                <div className="reviews">
                  {REVIEWS.map((r, i) => (
                    <Reveal key={r.name} delay={i * 90} className="review">
                      <div className="av" style={{ background: r.bg, color: r.fg }}>
                        {r.initials}
                      </div>
                      <div>
                        <p>{r.quote}</p>
                        <footer>
                          <b>– {r.name}</b>
                          <span className="stars-row" aria-label="5 stars">
                            {[0, 1, 2, 3, 4].map((s) => (
                              <StarIcon key={s} size={14} fill="#FFB400" stroke="#FFB400" />
                            ))}
                          </span>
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
                    Create a verified parent account (18+) to keep each child’s favorite stories, Urdu narration, and printable PDFs in one cozy place.
                  </p>
                  <div className="row">
                    {user ? (
                      <button className="btn yellow ic-btn" onClick={() => navigate("kids")}>
                        <UsersIcon size={18} /> My Kids
                      </button>
                    ) : (
                      <button className="btn yellow ic-btn" onClick={() => openAuth("register", "kids")}>
                        <SparklesIcon size={18} /> Create Parent Account
                      </button>
                    )}
                    <button className="btn green ic-btn" onClick={() => openLibrary(null)}>
                      <BookIcon size={18} /> Open Library
                    </button>
                  </div>
                </Reveal>
                <div className="phone" aria-hidden="true">
                  <div>
                    <b>Kahani AI</b>
                    <img src="/covers/garden.jpg" alt="" />
                    <img src="/covers/moon_fox.jpg" alt="" />
                  </div>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* 100% Clean Public Footer — ZERO database or technical links! */}
      <footer className="foot">
        <div className="wrap fgrid">
          <div>
            <img src="/kahani-logo-dark.svg" alt="Kahani AI" className="brand-logo foot-logo" />
            <p style={{ marginTop: 8 }}>Making bedtime magical, safe, and inspiring for every child.</p>
          </div>
          <div>
            <h4>Explore</h4>
            <a href="#create" onClick={(e) => { e.preventDefault(); openCreate("Honesty", null); }}>Create Story</a>
            <a href="#kids" onClick={(e) => { e.preventDefault(); navigate("kids"); }}>My Kids</a>
            <a href="#library" onClick={(e) => { e.preventDefault(); openLibrary(null); }}>Saved Library</a>
          </div>
          <div>
            <h4>Safety &amp; Parents</h4>
            <a href="#how" onClick={(e) => { e.preventDefault(); navigate("home"); }}>How It Works</a>
            <a href="#auth" onClick={(e) => { e.preventDefault(); openAuth("register", "kids"); }}>Parent Account (18+)</a>
          </div>
          <div>
            <h4>Our Promise</h4>
            <p style={{ opacity: 0.9, fontSize: 15 }}>
              Child-safe stories reviewed for age suitability, managed exclusively by parents and guardians.
            </p>
          </div>
        </div>
        <p className="copy">© 2026 Kahani AI · Safe Personalized Storybooks for Children</p>
      </footer>
    </>
  );
}
