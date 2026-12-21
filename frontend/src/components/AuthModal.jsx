import { useState } from "react";
import { loginUser, registerUser } from "../api";
import { ChevronLeftIcon, LockIcon, UsersIcon } from "./Icons";

export default function AuthModal({ initialMode = "login", onSuccess, onBack }) {
  const [mode, setMode] = useState(initialMode); // login | register
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isAdult, setIsAdult] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (mode === "register" && !isAdult) {
      setError("Please tick the checkbox to confirm you are a parent or legal guardian (18+).");
      return;
    }

    setLoading(true);
    try {
      const data =
        mode === "register"
          ? await registerUser({
              full_name: fullName.trim(),
              email: email.trim(),
              password,
              is_adult_confirmed: isAdult,
            })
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
          <button className="pill ghost ic-btn" onClick={onBack}>
            <ChevronLeftIcon size={18} /> Back
          </button>
        </div>

        <div className="card-panel auth-card">
          <span className="emblem-circle">
            {mode === "register" ? <UsersIcon size={32} /> : <LockIcon size={30} />}
          </span>

          <h1 className="panel-title">
            {mode === "register" ? "Parent / Guardian Sign Up" : "Welcome Back"}
          </h1>
          <p className="panel-sub">
            {mode === "register"
              ? "Accounts may only be created by a parent or legal guardian (18+)."
              : "Log in to open your children's profiles and create safe bedtime stories."}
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
              Sign Up (18+)
            </button>
          </div>

          <form className="story-form" onSubmit={handleSubmit}>
            {mode === "register" && (
              <label className="field">
                <span>Parent / Guardian Full Name</span>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Ayesha Khan"
                  required
                  minLength={2}
                  maxLength={80}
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
                placeholder={
                  mode === "register" ? "At least 6 characters" : "Enter your password"
                }
                required
                minLength={6}
              />
            </label>

            {mode === "register" && (
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={isAdult}
                  onChange={(e) => setIsAdult(e.target.checked)}
                  required
                />
                <span>
                  I confirm that I am a parent or legal guardian (18+ years old) creating this account.
                </span>
              </label>
            )}

            {error && <div className="alert-err">{error}</div>}

            <button type="submit" className="btn yellow glow" disabled={loading}>
              {loading
                ? "Please wait..."
                : mode === "register"
                ? "Create Parent Account"
                : "Log In"}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
