import { useState } from "react";
import { loginUser, registerUser } from "../api";

export default function AuthModal({ initialMode = "login", onSuccess, onBack }) {
  const [mode, setMode] = useState(initialMode); // login | register
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data =
        mode === "register"
          ? await registerUser({ full_name: fullName.trim(), email: email.trim(), password })
          : await loginUser({ email: email.trim(), password });
      onSuccess(data.user);
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="page-shell">
      <div className="wrap auth-wrap">
        <div className="page-top">
          <button className="pill ghost" onClick={onBack}>
            ← Back Home
          </button>
        </div>

        <div className="card-panel auth-card">
          <div className="auth-icon">👨‍👩‍👧‍👦</div>
          <h1 className="panel-title">
            {mode === "register" ? "Create Parent Account" : "Welcome Back, Parent!"}
          </h1>
          <p className="panel-sub">
            {mode === "register"
              ? "Save your children's profiles, custom moral stories, and reading library securely."
              : "Log in to access your children's profiles and private storybook library."}
          </p>

          <div className="seg auth-tabs" role="tablist">
            <button
              type="button"
              aria-pressed={mode === "login"}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Log In
            </button>
            <button
              type="button"
              aria-pressed={mode === "register"}
              onClick={() => {
                setMode("register");
                setError("");
              }}
            >
              Sign Up
            </button>
          </div>

          <form className="story-form" onSubmit={handleSubmit}>
            {mode === "register" && (
              <label className="field">
                <span>Parent Full Name</span>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Ayesha Khan"
                  required
                  minLength={2}
                />
              </label>
            )}

            <label className="field">
              <span>Email Address</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="parent@example.com"
                required
              />
            </label>

            <label className="field">
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "At least 6 characters" : "Enter your password"}
                required
                minLength={6}
              />
            </label>

            {error && <div className="alert-err">⚠️ {error}</div>}

            <button type="submit" className="btn yellow glow" disabled={loading}>
              {loading
                ? "Please wait..."
                : mode === "register"
                ? "⭐ Create Account"
                : "🔓 Log In"}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
