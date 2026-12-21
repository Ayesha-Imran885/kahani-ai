const TOKEN_KEY = "kahani-token";

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function logoutUser() {
  setStoredToken("");
}

function authHeaders(extra = {}) {
  const token = getStoredToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

async function parseJson(r) {
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(data.detail || `Request failed (${r.status})`);
  }
  return data;
}

export async function checkHealth() {
  const r = await fetch("/api/health", { headers: authHeaders() });
  return parseJson(r);
}

/* ---------- Parent Authentication (18+ & Email Verification) ---------- */

export async function registerUser({ full_name, email, password, is_adult_confirmed }) {
  const r = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      full_name,
      email,
      password,
      is_adult_confirmed: Boolean(is_adult_confirmed),
    }),
  });
  const data = await parseJson(r);
  if (data.token) setStoredToken(data.token);
  return data;
}

export async function loginUser({ email, password }) {
  const r = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await parseJson(r);
  if (data.token) setStoredToken(data.token);
  return data;
}

export async function verifyEmailCode(code) {
  const r = await fetch("/api/auth/verify-email", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ code: String(code).trim() }),
  });
  return parseJson(r);
}

export async function resendVerificationCode() {
  const r = await fetch("/api/auth/resend-verification", {
    method: "POST",
    headers: authHeaders(),
  });
  return parseJson(r);
}

export async function getMe() {
  const r = await fetch("/api/auth/me", { headers: authHeaders() });
  return parseJson(r);
}

/* ---------- Children Profiles ---------- */

export async function listChildren() {
  const r = await fetch("/api/children", { headers: authHeaders() });
  return parseJson(r);
}

export async function createChild(body) {
  const r = await fetch("/api/children", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  return parseJson(r);
}

export async function updateChild(id, body) {
  const r = await fetch(`/api/children/${id}`, {
    method: "PUT",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  return parseJson(r);
}

export async function deleteChild(id) {
  const r = await fetch(`/api/children/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJson(r);
}

/* ---------- Stories & Reports ---------- */

export async function makeStory(body) {
  const r = await fetch("/api/story", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  return parseJson(r);
}

export async function listStories(childId = null) {
  const qs = childId ? `?child_id=${encodeURIComponent(childId)}` : "";
  const r = await fetch(`/api/stories${qs}`, { headers: authHeaders() });
  return parseJson(r);
}

export async function getStory(id) {
  const r = await fetch(`/api/stories/${id}`, { headers: authHeaders() });
  return parseJson(r);
}

export async function deleteStory(id) {
  const r = await fetch(`/api/stories/${id}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJson(r);
}

export async function reportStory(storyId, { reason, details = "" }) {
  const r = await fetch(`/api/stories/${storyId}/report`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ reason, details }),
  });
  return parseJson(r);
}

export function getStoryPdfUrl(id) {
  return `/api/stories/${id}/pdf`;
}

/* ---------- Protected Admin APIs ---------- */

export async function getAdminOverview() {
  const r = await fetch("/api/admin/overview", { headers: authHeaders() });
  return parseJson(r);
}

export async function adminUpdateUser(userId, body) {
  const r = await fetch(`/api/admin/users/${userId}`, {
    method: "PUT",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  return parseJson(r);
}

export async function adminDeleteUser(userId) {
  const r = await fetch(`/api/admin/users/${userId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJson(r);
}

export async function adminUpdateChild(childId, body) {
  const r = await fetch(`/api/admin/children/${childId}`, {
    method: "PUT",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  return parseJson(r);
}

export async function adminDeleteChild(childId) {
  const r = await fetch(`/api/admin/children/${childId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJson(r);
}

export async function adminDeleteStory(storyId) {
  const r = await fetch(`/api/admin/stories/${storyId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJson(r);
}

export async function adminUpdateReport(reportId, status) {
  const r = await fetch(`/api/admin/reports/${reportId}`, {
    method: "PUT",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ status }),
  });
  return parseJson(r);
}

export async function adminDeleteReport(reportId) {
  const r = await fetch(`/api/admin/reports/${reportId}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJson(r);
}

export async function downloadDatabaseFile() {
  const r = await fetch("/api/admin/database/download", { headers: authHeaders() });
  if (!r.ok) throw new Error("Failed to download database file.");
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "kahani.db";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function runBenchmark(body) {
  const r = await fetch("/api/benchmark", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  return parseJson(r);
}

export async function listBenchmarks() {
  const r = await fetch("/api/benchmarks", { headers: authHeaders() });
  return parseJson(r);
}

export async function clearImageCache() {
  const r = await fetch("/api/cache", {
    method: "DELETE",
    headers: authHeaders(),
  });
  return parseJson(r);
}

export async function fetchTtsAudioBlob(text, lang = "ur") {
  const r = await fetch("/api/tts", {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ text, lang }),
  });
  if (!r.ok) {
    throw new Error("TTS audio unavailable");
  }
  return r.blob();
}
