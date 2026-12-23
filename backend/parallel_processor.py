import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any

from image_generator import assign_unique_scene_indices, generate_page_image


def _friendly_worker_name(raw_name: str) -> str:
    if raw_name.startswith("Worker_"):
        try:
            idx = int(raw_name.split("_")[-1]) + 1
            return f"Worker-{idx}"
        except ValueError:
            return raw_name
    return raw_name


def generate_images_sequential(
    pages: list[dict[str, Any]],
    use_cache: bool = False,
    save_to_cache: bool = True,
    max_retries: int = 2,
) -> dict[str, Any]:
    """
    PDC V1 — Sequential Execution:
    Generates illustrations strictly one page after another on a single thread.
    """
    batch_start = time.perf_counter()
    scene_plan = assign_unique_scene_indices(pages)
    results: list[dict[str, Any]] = []

    for idx, pg in enumerate(pages):
        t0 = time.perf_counter() - batch_start
        res = generate_page_image(
            prompt=pg["imagePrompt"],
            page_number=pg["page_number"],
            use_cache=use_cache,
            save_to_cache=save_to_cache,
            max_retries=max_retries,
            scene_index=scene_plan[idx],
        )
        t1 = time.perf_counter() - batch_start
        res["worker"] = "MainThread"
        res["start_offset_sec"] = round(t0, 4)
        res["end_offset_sec"] = round(t1, 4)
        results.append(res)

    total_time = round(time.perf_counter() - batch_start, 4)
    return {
        "mode": "sequential",
        "workers_used": 1,
        "total_time_sec": total_time,
        "cache_hits": sum(1 for r in results if r["cache_hit"]),
        "total_retries": sum(r["retries"] for r in results),
        "fallbacks_used": sum(1 for r in results if r["fallback_used"]),
        "results": results,
    }


def generate_images_parallel(
    pages: list[dict[str, Any]],
    max_workers: int = 4,
    use_cache: bool = False,
    save_to_cache: bool = True,
    max_retries: int = 2,
) -> dict[str, Any]:
    """
    PDC V2 / V3 — Parallel Execution using Python ThreadPoolExecutor:
    Dispatches all page illustration tasks concurrently across N worker threads,
    then synchronizes and reorders results by page_number.
    """
    effective_workers = max(1, min(int(max_workers), len(pages) or 1, 12))
    scene_plan = assign_unique_scene_indices(pages)
    batch_start = time.perf_counter()

    def _worker_task(item: tuple[int, dict[str, Any]]) -> dict[str, Any]:
        idx, pg = item
        worker_label = _friendly_worker_name(threading.current_thread().name)
        # Only stagger anonymous Pollinations; dedicated APIs (Cloudflare / Pollinations key) run full-speed concurrently!
        has_dedicated_key = bool(
            (os.getenv("CF_ACCOUNT_ID", "").strip() and os.getenv("CF_API_TOKEN", "").strip())
            or os.getenv("POLLINATIONS_API_KEY", "").strip()
        )
        if not use_cache and not has_dedicated_key and idx > 0:
            time.sleep(min(idx * 0.45, 2.0))
        t0 = time.perf_counter() - batch_start
        res = generate_page_image(
            prompt=pg["imagePrompt"],
            page_number=pg["page_number"],
            use_cache=use_cache,
            save_to_cache=save_to_cache,
            max_retries=max_retries,
            scene_index=scene_plan[idx],
        )
        t1 = time.perf_counter() - batch_start
        res["worker"] = worker_label
        res["start_offset_sec"] = round(t0, 4)
        res["end_offset_sec"] = round(t1, 4)
        return res

    collected: list[dict[str, Any]] = []
    with ThreadPoolExecutor(
        max_workers=effective_workers, thread_name_prefix="Worker"
    ) as executor:
        futures = [executor.submit(_worker_task, (i, pg)) for i, pg in enumerate(pages)]
        for fut in as_completed(futures):
            collected.append(fut.result())

    # Synchronization step: re-order pages cleanly by page_number
    collected.sort(key=lambda item: item["page_number"])
    total_time = round(time.perf_counter() - batch_start, 4)

    return {
        "mode": "parallel_cached" if use_cache else "parallel",
        "workers_used": effective_workers,
        "total_time_sec": total_time,
        "cache_hits": sum(1 for r in collected if r["cache_hit"]),
        "total_retries": sum(r["retries"] for r in collected),
        "fallbacks_used": sum(1 for r in collected if r["fallback_used"]),
        "results": collected,
    }


def run_pdc_benchmark(
    pages: list[dict[str, Any]],
    workers: int = 4,
    story_gen_time_sec: float = 1.5,
    safety_time_sec: float = 0.02,
    story_id: int | None = None,
    topic: str = "Honesty",
) -> dict[str, Any]:
    """
    Executes the 3-version PDC experiment on the exact same story pages:
      - V1: Sequential (single thread, cache bypassed)
      - V2: Parallel (ThreadPoolExecutor with N workers, cache bypassed, populates cache)
      - V3: Parallel + Cache + Fault Tolerance (hits SQLite/disk cache)
    Computes Speedup, Efficiency, and Amdahl's Law theoretical bounds.
    """
    effective_workers = max(1, min(int(workers), len(pages) or 1, 12))

    # V1: Sequential baseline (no cache read/write)
    v1 = generate_images_sequential(
        pages, use_cache=False, save_to_cache=False, max_retries=1
    )

    # V2: Parallel ThreadPoolExecutor (no cache read, populates cache for V3)
    v2 = generate_images_parallel(
        pages,
        max_workers=effective_workers,
        use_cache=False,
        save_to_cache=True,
        max_retries=1,
    )

    # V3: Parallel + Cache + Fault Tolerance
    v3 = generate_images_parallel(
        pages,
        max_workers=effective_workers,
        use_cache=True,
        save_to_cache=True,
        max_retries=1,
    )

    t_seq_img = max(v1["total_time_sec"], 0.0001)
    t_par_img = max(v2["total_time_sec"], 0.0001)
    t_cached_img = max(v3["total_time_sec"], 0.0001)

    image_speedup = round(t_seq_img / t_par_img, 2)
    cached_speedup = round(t_seq_img / t_cached_img, 2)
    efficiency_percent = round((image_speedup / effective_workers) * 100.0, 1)

    # Amdahl's Law calculations (Serial = LLM Story Gen + Safety Filter, Parallel = Image Gen)
    serial_time = max(round(story_gen_time_sec + safety_time_sec, 4), 0.01)
    total_seq = round(serial_time + t_seq_img, 4)
    total_par = round(serial_time + t_par_img, 4)
    total_cached = round(serial_time + t_cached_img, 4)

    end_to_end_speedup = round(total_seq / total_par, 2)
    p_fraction = round(t_seq_img / total_seq, 4)
    s_fraction = round(1.0 - p_fraction, 4)
    amdahl_n = round(1.0 / (s_fraction + (p_fraction / effective_workers)), 2)
    amdahl_inf = round(1.0 / max(s_fraction, 0.001), 2)

    return {
        "story_id": story_id,
        "topic": topic,
        "page_count": len(pages),
        "workers": effective_workers,
        "summary": {
            "sequential_time_sec": round(t_seq_img, 4),
            "parallel_time_sec": round(t_par_img, 4),
            "parallel_cached_time_sec": round(t_cached_img, 4),
            "time_saved_sec": round(max(0.0, t_seq_img - t_par_img), 4),
            "time_saved_percent": round(
                max(0.0, (1.0 - (t_par_img / t_seq_img)) * 100.0), 1
            ),
            "image_speedup": image_speedup,
            "cached_speedup": cached_speedup,
            "efficiency_percent": efficiency_percent,
            "end_to_end_seq_sec": total_seq,
            "end_to_end_par_sec": total_par,
            "end_to_end_cached_sec": total_cached,
            "end_to_end_speedup": end_to_end_speedup,
        },
        "amdahl": {
            "serial_time_sec": serial_time,
            "parallelizable_time_sec": round(t_seq_img, 4),
            "serial_fraction": s_fraction,
            "parallel_fraction": p_fraction,
            "workers": effective_workers,
            "theoretical_speedup_n_workers": amdahl_n,
            "theoretical_max_speedup_infinite_workers": amdahl_inf,
            "formula": "S(N) = 1 / ((1 - P) + P / N)",
        },
        "runs": {
            "v1_sequential": v1,
            "v2_parallel": v2,
            "v3_parallel_cached": v3,
        },
    }
