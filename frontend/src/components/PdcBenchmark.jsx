import { useEffect, useState } from "react";
import {
  clearImageCache,
  getDatabaseOverview,
  listBenchmarks,
  listStories,
  runBenchmark,
} from "../api";
import {
  ActivityIcon,
  ChevronLeftIcon,
  DatabaseIcon,
  RefreshIcon,
  TrashIcon,
} from "./Icons";

function TimelineBlock({ title, subtitle, runData, maxScale }) {
  const results = runData?.results || [];
  const scale = Math.max(maxScale || 0.01, runData?.total_time_sec || 0.01);
  return (
    <div className="gantt">
      <div className="gantt-title">
        <span>{title}</span>
        <b>{runData?.total_time_sec ?? 0}s</b>
      </div>
      <small className="gantt-sub">{subtitle}</small>
      {results.map((r) => {
        const leftPct = ((r.start_offset_sec || 0) / scale) * 100;
        const widthPct = Math.max(
          3.5,
          (((r.end_offset_sec || r.duration_sec || 0.01) - (r.start_offset_sec || 0)) / scale) * 100
        );
        return (
          <div className="gantt-row" key={`${title}-${r.page_number}`}>
            <span className="gantt-label">
              P{r.page_number} · {r.worker}
            </span>
            <div className="gantt-track">
              <div
                className={`gantt-bar ${r.cache_hit ? "cached" : runData.mode === "sequential" ? "seq" : ""}`}
                style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
              >
                {r.duration_sec}s
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function PdcBenchmark({ initialStory = null, initialTab = "benchmark", onBack }) {
  const [tab, setTab] = useState(initialTab); // benchmark | database
  const [stories, setStories] = useState([]);
  const [selectedStoryId, setSelectedStoryId] = useState(
    initialStory?.id ? String(initialStory.id) : ""
  );
  const [topic, setTopic] = useState(initialStory?.topic || "Honesty");
  const [pageCount, setPageCount] = useState(initialStory?.page_count || 4);
  const [workers, setWorkers] = useState(4);

  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [dbData, setDbData] = useState(null);
  const [activeTable, setActiveTable] = useState("users");
  const [dbLoading, setDbLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialStory?.id) {
      setSelectedStoryId(String(initialStory.id));
      setTopic(initialStory.topic || "Honesty");
      setPageCount(initialStory.page_count || 4);
    }
  }, [initialStory]);

  async function loadDb() {
    setDbLoading(true);
    try {
      const data = await getDatabaseOverview();
      setDbData(data);
    } catch (err) {
      setError(err.message || "Could not inspect database.");
    } finally {
      setDbLoading(false);
    }
  }

  useEffect(() => {
    listStories()
      .then((d) => setStories(d.stories || []))
      .catch(() => {});
    listBenchmarks()
      .then((d) => {
        const rows = d.benchmarks || [];
        setHistory(rows);
        if (rows.length > 0 && !result) setResult(rows[0]);
      })
      .catch(() => {});
    loadDb();
  }, []);

  async function handleRun() {
    setRunning(true);
    setError("");
    setNotice("");
    try {
      const payload = selectedStoryId
        ? { story_id: Number(selectedStoryId), workers: Number(workers) }
        : { topic, page_count: Number(pageCount), workers: Number(workers) };
      const data = await runBenchmark(payload);
      setResult(data);
      setHistory((prev) => [data, ...prev]);
      loadDb();
    } catch (err) {
      setError(err.message || "Benchmark failed. Ensure backend server is running.");
    } finally {
      setRunning(false);
    }
  }

  async function handleClearCache() {
    try {
      const res = await clearImageCache();
      setNotice(`Cleared ${res.removed_entries} cached image(s). Ready for a fresh experiment.`);
      loadDb();
    } catch (err) {
      setError(err.message);
    }
  }

  const summary = result?.summary;
  const amdahl = result?.amdahl;
  const runs = result?.runs;
  const maxBar = summary
    ? Math.max(
        summary.sequential_time_sec,
        summary.parallel_time_sec,
        summary.parallel_cached_time_sec,
        0.01
      )
    : 1;

  const currentTable = dbData?.tables?.find((t) => t.name === activeTable) || dbData?.tables?.[0];

  return (
    <section className="page-shell">
      <div className="wrap">
        <div className="page-top">
          <button className="pill ghost ic-btn" onClick={onBack}>
            <ChevronLeftIcon size={18} /> Back Home
          </button>
          <div className="seg" style={{ marginBottom: 0 }}>
            <button
              aria-pressed={tab === "benchmark"}
              onClick={() => setTab("benchmark")}
              className="ic-btn"
            >
              <ActivityIcon size={16} /> Parallel Benchmark
            </button>
            <button
              aria-pressed={tab === "database"}
              onClick={() => {
                setTab("database");
                loadDb();
              }}
              className="ic-btn"
            >
              <DatabaseIcon size={16} /> Live Database
            </button>
          </div>
        </div>

        {tab === "database" ? (
          <div className="card-panel">
            <div className="page-top" style={{ marginBottom: 14 }}>
              <div>
                <h1 className="panel-title ic-head">
                  <DatabaseIcon size={28} /> SQLite Database Explorer
                </h1>
                <p className="panel-sub">
                  Inspect saved Parent Accounts (hashed passwords), Child Profiles, Stories, Image Cache, and PDC Benchmarks.
                </p>
              </div>
              <button className="pill ghost ic-btn" onClick={loadDb} disabled={dbLoading}>
                <RefreshIcon size={16} /> Refresh Tables
              </button>
            </div>

            {dbData && (
              <div className="db-meta-bar">
                <span>
                  <b>Engine:</b> {dbData.engine}
                </span>
                <span>
                  <b>Storage Path:</b> <code>{dbData.database_path}</code>
                </span>
                <span>
                  <b>Mode:</b>{" "}
                  {dbData.is_cloud_ephemeral
                    ? "Cloud Serverless (Temporary /tmp storage)"
                    : "Local Persistent File (kahani.db)"}
                </span>
              </div>
            )}

            {dbLoading ? (
              <div className="loading-box">
                <div className="spinner" />
                <b>Reading live SQLite tables...</b>
              </div>
            ) : dbData?.tables ? (
              <>
                <div className="chip-row" style={{ marginBottom: 16 }}>
                  {dbData.tables.map((t) => (
                    <button
                      key={t.name}
                      className={`chip ${currentTable?.name === t.name ? "active" : ""}`}
                      onClick={() => setActiveTable(t.name)}
                    >
                      {t.name} ({t.row_count})
                    </button>
                  ))}
                </div>

                {currentTable && (
                  <div className="db-table-wrap">
                    <div className="pdc-box-head">
                      <h3>
                        Table: <code>{currentTable.name}</code> — {currentTable.label}
                      </h3>
                      <small>{currentTable.row_count} total record(s)</small>
                    </div>
                    {currentTable.rows.length === 0 ? (
                      <div className="center-empty" style={{ padding: "24px 10px" }}>
                        <p>
                          No rows in <code>{currentTable.name}</code> yet. Sign up, add a child profile, or create a story to see live records appear here.
                        </p>
                      </div>
                    ) : (
                      <div className="table-scroll">
                        <table className="bench-table">
                          <thead>
                            <tr>
                              {currentTable.columns.map((col) => (
                                <th key={col}>{col}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {currentTable.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {currentTable.columns.map((col) => (
                                  <td key={col}>
                                    {row[col] === null || row[col] === undefined ? (
                                      <span style={{ opacity: 0.45 }}>NULL</span>
                                    ) : (
                                      String(row[col])
                                    )}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : null}
          </div>
        ) : (
          <div className="card-panel">
            <div className="page-top" style={{ marginBottom: 12 }}>
              <div>
                <h1 className="panel-title ic-head">
                  <ActivityIcon size={28} /> PDC Performance Benchmark &amp; Amdahl&apos;s Law
                </h1>
                <p className="panel-sub">
                  Compare <b>V1 Sequential</b>, <b>V2 Parallel (ThreadPoolExecutor)</b>, and{" "}
                  <b>V3 Parallel + Cache + Fault Tolerance</b> on identical page workloads.
                </p>
              </div>
              <button className="pill ghost ic-btn" onClick={handleClearCache}>
                <TrashIcon size={16} /> Clear Image Cache
              </button>
            </div>

            <div className="bench-controls">
              <label className="field">
                <span>Workload Source</span>
                <select
                  value={selectedStoryId}
                  onChange={(e) => setSelectedStoryId(e.target.value)}
                >
                  <option value="">Quick Synthetic Storybook Workload</option>
                  {stories.map((st) => (
                    <option key={st.id} value={st.id}>
                      Saved Story #{st.id}: {st.title} ({st.page_count} pages)
                    </option>
                  ))}
                </select>
              </label>

              {!selectedStoryId && (
                <>
                  <label className="field">
                    <span>Theme</span>
                    <input value={topic} onChange={(e) => setTopic(e.target.value)} />
                  </label>
                  <label className="field">
                    <span>Pages</span>
                    <select value={pageCount} onChange={(e) => setPageCount(Number(e.target.value))}>
                      <option value={3}>3 Pages</option>
                      <option value={4}>4 Pages</option>
                      <option value={6}>6 Pages</option>
                    </select>
                  </label>
                </>
              )}

              <label className="field">
                <span>Worker Threads (N)</span>
                <select value={workers} onChange={(e) => setWorkers(Number(e.target.value))}>
                  <option value={2}>2 Workers</option>
                  <option value={3}>3 Workers</option>
                  <option value={4}>4 Workers</option>
                  <option value={6}>6 Workers</option>
                </select>
              </label>

              <button className="btn yellow" onClick={handleRun} disabled={running}>
                {running ? "Running V1 → V2 → V3..." : "Run Benchmark"}
              </button>
            </div>

            {notice && <div className="alert-ok">{notice}</div>}
            {error && <div className="alert-err">{error}</div>}

            {running && (
              <div className="loading-box">
                <div className="spinner" />
                <div>
                  <b>Executing 3-Stage PDC Experiment...</b>
                  <p>
                    Running V1 (Sequential), V2 (Parallel with {workers} workers), and V3 (Parallel + SQLite Cache).
                  </p>
                </div>
              </div>
            )}

            {summary && amdahl && runs && (
              <div className="bench-results">
                <div className="kpi-grid">
                  <div className="kpi accent">
                    <small>Image Speedup (T_seq / T_par)</small>
                    <b>{summary.image_speedup}x</b>
                  </div>
                  <div className="kpi">
                    <small>Parallel Efficiency (S / N)</small>
                    <b>{summary.efficiency_percent}%</b>
                  </div>
                  <div className="kpi">
                    <small>Time Saved (V1 → V2)</small>
                    <b>{summary.time_saved_percent}%</b>
                  </div>
                  <div className="kpi accent2">
                    <small>V3 Cache Acceleration</small>
                    <b>{summary.cached_speedup}x</b>
                  </div>
                  <div className="kpi">
                    <small>Amdahl Theoretical (N={amdahl.workers})</small>
                    <b>{amdahl.theoretical_speedup_n_workers}x</b>
                  </div>
                </div>

                <div className="bar-chart">
                  <h3>Execution Time Comparison (Lower is Better)</h3>
                  {[
                    ["V1 · Sequential (1 Thread)", summary.sequential_time_sec, "seq"],
                    [`V2 · Parallel (${result.workers} Workers)`, summary.parallel_time_sec, "par"],
                    [`V3 · Parallel + Cache (${result.workers} Workers)`, summary.parallel_cached_time_sec, "cached"],
                  ].map(([label, val, cls]) => (
                    <div className="bar-row" key={label}>
                      <div className="bar-head">
                        <span>{label}</span>
                        <b>{val}s</b>
                      </div>
                      <div className="bar-track">
                        <div
                          className={`bar-fill ${cls}`}
                          style={{ width: `${Math.max(3, (val / maxBar) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="timeline-grid">
                  <TimelineBlock
                    title="V1: Sequential Execution"
                    subtitle="Pages run one-by-one on MainThread (no overlap)"
                    runData={runs.v1_sequential}
                    maxScale={summary.sequential_time_sec}
                  />
                  <TimelineBlock
                    title={`V2: Parallel ThreadPoolExecutor (${result.workers} Workers)`}
                    subtitle="Workers execute concurrently, then synchronize"
                    runData={runs.v2_parallel}
                    maxScale={summary.sequential_time_sec}
                  />
                  <TimelineBlock
                    title="V3: Parallel + SQLite Cache"
                    subtitle={`Cache hits: ${runs.v3_parallel_cached.cache_hits}/${result.page_count} (near-instant)`}
                    runData={runs.v3_parallel_cached}
                    maxScale={summary.sequential_time_sec}
                  />
                </div>

                <div className="amdahl-card">
                  <h3>Amdahl&apos;s Law Analysis (End-to-End Pipeline)</h3>
                  <p>
                    Story generation + safety check must finish first (<b>Serial fraction 1 − P</b>),
                    while page illustrations run in parallel (<b>Parallel fraction P</b>).
                  </p>
                  <div className="split-bar">
                    <div
                      className="split-serial"
                      style={{ width: `${Math.max(8, amdahl.serial_fraction * 100)}%` }}
                    >
                      Serial {(amdahl.serial_fraction * 100).toFixed(1)}% ({amdahl.serial_time_sec}s)
                    </div>
                    <div
                      className="split-parallel"
                      style={{ width: `${Math.max(8, amdahl.parallel_fraction * 100)}%` }}
                    >
                      Parallel {(amdahl.parallel_fraction * 100).toFixed(1)}% ({amdahl.parallelizable_time_sec}s)
                    </div>
                  </div>
                  <div className="amdahl-meta">
                    <span>
                      Formula: <code>S(N) = 1 / ((1 - P) + P / N)</code>
                    </span>
                    <span>
                      Actual End-to-End Speedup: <b>{summary.end_to_end_speedup}x</b> ({summary.end_to_end_seq_sec}s → {summary.end_to_end_par_sec}s)
                    </span>
                    <span>
                      Max Limit (N → ∞): <b>{amdahl.theoretical_max_speedup_infinite_workers}x</b>
                    </span>
                  </div>
                </div>
              </div>
            )}

            {history.length > 0 && (
              <div className="hist-wrap">
                <h3>Saved Experiment Runs (For Your PDC Report)</h3>
                <div className="table-scroll">
                  <table className="bench-table">
                    <thead>
                      <tr>
                        <th>Topic</th>
                        <th>Pages</th>
                        <th>Workers</th>
                        <th>V1 Seq</th>
                        <th>V2 Par</th>
                        <th>V3 Cached</th>
                        <th>Speedup</th>
                        <th>Efficiency</th>
                        <th>Amdahl Max</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.slice(0, 8).map((h, i) => (
                        <tr key={h.id || i} onClick={() => setResult(h)} className="clickable-row">
                          <td>{h.topic}</td>
                          <td>{h.page_count}</td>
                          <td>{h.workers}</td>
                          <td>{h.summary.sequential_time_sec}s</td>
                          <td>{h.summary.parallel_time_sec}s</td>
                          <td>{h.summary.parallel_cached_time_sec}s</td>
                          <td>
                            <b>{h.summary.image_speedup}x</b>
                          </td>
                          <td>{h.summary.efficiency_percent}%</td>
                          <td>{h.amdahl.theoretical_speedup_n_workers}x</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
