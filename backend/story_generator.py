import json
import os
import re
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from typing import Any

import requests


SYSTEM_INSTRUCTION = """You are Kahani AI, a gentle children's storybook author.
Write a warm, joyful, 100% child-safe, age-appropriate moral story divided into exact pages.
Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:
{
  "title": "Short magical story title in the requested language",
  "moral": "One-sentence positive moral lesson in the requested language",
  "pages": [
    {
      "page_number": 1,
      "text": "2 to 3 simple, engaging sentences in the requested language.",
      "imagePrompt": "Bright, cheerful English scene description specifically matching this page's action and topic (e.g., washing hands with soap bubbles, tidying colorful toys, planting flowers). Always show happy, bright daylight or warm cozy lighting and a clear unique scene different from other pages. No text or letters in the image."
    }
  ]
}
Safety rules: strictly NO violence, scary monsters, sad dark gloomy rooms, weapons, blood, bullying, cruelty, or sad endings."""


def _extract_json(raw: str) -> dict[str, Any]:
    cleaned = raw.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1:
        cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


def _single_gemini_call(prompt: str, api_key: str, model: str) -> tuple[dict[str, Any], str]:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": 0.75,
            "responseMimeType": "application/json",
            "thinkingConfig": {"thinkingBudget": 0},
        },
    }
    resp = requests.post(url, json=payload, timeout=22)
    if resp.status_code == 400:
        # Retry once without thinkingConfig if model does not support it
        payload["generationConfig"].pop("thinkingConfig", None)
        resp = requests.post(url, json=payload, timeout=22)
    if resp.status_code != 200:
        try:
            err_msg = resp.json().get("error", {}).get("message", resp.text[:160])
        except Exception:
            err_msg = resp.text[:160]
        raise RuntimeError(f"HTTP {resp.status_code} ({model}): {err_msg}")
    data = resp.json()
    candidates = data.get("candidates") or []
    if not candidates:
        raise RuntimeError(f"Empty candidates from {model}")
    parts = candidates[0].get("content", {}).get("parts", [])
    text = "".join(p.get("text", "") for p in parts)
    parsed = _extract_json(text)
    if not parsed.get("pages"):
        raise RuntimeError(f"{model} returned JSON without pages")
    return parsed, model


def _call_gemini(prompt: str, api_key: str, model_name: str) -> tuple[dict[str, Any], str]:
    """
    Parallel Hedged Request pattern (PDC tail-latency optimization):
    Races primary and backup fast Gemini models concurrently and returns
    whichever valid JSON response arrives first.
    """
    models_to_try = [model_name]
    for fallback_model in ("gemini-flash-lite-latest", "gemini-3.1-flash-lite-preview"):
        if fallback_model not in models_to_try:
            models_to_try.append(fallback_model)
    models_to_try = models_to_try[:2]

    errors: list[str] = []
    pool = ThreadPoolExecutor(max_workers=len(models_to_try))
    futures = [pool.submit(_single_gemini_call, prompt, api_key, m) for m in models_to_try]
    pending = set(futures)
    try:
        while pending:
            done, pending = wait(pending, return_when=FIRST_COMPLETED)
            for fut in done:
                try:
                    result = fut.result()
                    pool.shutdown(wait=False, cancel_futures=True)
                    return result
                except Exception as exc:
                    errors.append(str(exc))
    finally:
        pool.shutdown(wait=False, cancel_futures=True)

    raise RuntimeError("; ".join(errors) or "Unknown Gemini API error")


def _fallback_story(
    topic: str, child_name: str, age: str, language: str, page_count: int
) -> dict[str, Any]:
    who = child_name.strip() or ("زارا" if language == "Urdu" else "Zaara")
    looks = f"a cheerful {age}-year-old child named {who} wearing a bright yellow sweater and friendly smile"

    en_pages = [
        (
            f"One sunny morning, {who} woke up in a cozy house surrounded by blooming flowers and wondered what made {topic.lower()} so special.",
            f"{looks}, looking out a sunlit bedroom window at a colorful garden and floating butterflies",
        ),
        (
            f"At the village park, {who} noticed a little friend who looked worried because their favorite painted kite had drifted into a tall bush.",
            f"{looks}, meeting a sad young friend near a park path with a colorful kite caught in green bushes",
        ),
        (
            f"{who} paused, thought carefully about {topic.lower()}, and kindly offered to help instead of hurrying off to play alone.",
            f"{looks}, gently helping the friend untangle the bright kite from the bush under a warm blue sky",
        ),
        (
            f"Together they freed the kite and watched it soar high among the fluffy clouds, laughing with joy.",
            f"{looks}, smiling and flying a bright star-shaped kite with a happy friend in a sunny green meadow",
        ),
        (
            f"That evening, {who}'s parents hugged {who} warmly and praised the wonderful spirit of {topic.lower()}.",
            f"{looks}, smiling warmly with proud parents under glowing garden lanterns at sunset",
        ),
        (
            f"Before going to sleep, {who} gazed at the twinkling crescent moon and whispered, 'Tomorrow I will share {topic.lower()} all over again!'",
            f"{looks}, looking peacefully at a glowing crescent moon and twinkling stars from a cozy window",
        ),
        (
            f"Even the little sparrows outside the window chirped a cheerful lullaby celebrating {who}'s big heart.",
            f"cute blue sparrows perched on a moonlit windowsill singing gently while {looks} smiles",
        ),
        (
            f"And under the starry sky, {who} drifted into sweet dreams knowing that {topic.lower()} makes the whole world brighter.",
            f"{looks}, sleeping happily in a cozy starry bedroom with soft magical sparkles in the air",
        ),
    ]

    ur_pages = [
        (
            f"ایک روشن اور خوبصورت صبح {who} نیند سے جاگی اور سوچنے لگی کہ {topic} کو زندگی میں کیسے اپنایا جائے۔",
            f"{looks}, looking out a sunlit bedroom window at a colorful garden and butterflies",
        ),
        (
            f"باغ میں کھیلتے ہوئے {who} نے دیکھا کہ ایک ننھا دوست اپنی پیاری پتنگ جھاڑی میں پھنس جانے پر اداس کھڑا ہے۔",
            f"{looks}, meeting a worried friend near a park path with a colorful kite in green bushes",
        ),
        (
            f"{who} نے فوراً {topic} کا سبق یاد کیا اور اکیلے کھیلنے کے بجائے اپنے دوست کی مدد کے لیے آگے بڑھی۔",
            f"{looks}, gently helping a friend free a bright kite from a flowering bush",
        ),
        (
            f"دونوں نے مل کر پتنگ نکالی اور جب وہ نیلے آسمان میں اڑنے لگی تو دونوں خوشی سے ہنس پڑے۔",
            f"{looks}, laughing and flying a bright kite together with a friend in a sunny meadow",
        ),
        (
            f"شام کو امی ابو نے {who} کو پیار سے گلے لگایا اور کہا کہ {topic} سب سے خوبصورت عادت ہے۔",
            f"{looks}, hugging happy parents in a cozy garden lit by warm glowing lanterns",
        ),
        (
            f"رات کو چاند اور ستاروں کو دیکھ کر {who} مسکرائی اور کل پھر نیکی کرنے کا عہد کر کے سو گئی۔",
            f"{looks}, smiling peacefully at a glowing crescent moon and twinkling stars from a window",
        ),
        (
            f"کھڑکی پر بیٹھی ننھی چڑیا نے بھی {who} کے اچھے دل کی تعریف میں میٹھا گیت گایا۔",
            f"cute little birds singing on a moonlit window while {looks} listens happily",
        ),
        (
            f"ستاروں کی نرم روشنی میں {who} میٹھے خوابوں میں کھو گئی کیونکہ اچھا دل ہمیشہ خوش رہتا ہے۔",
            f"{looks}, sleeping peacefully in a cozy starry room with soft golden sparkles",
        ),
    ]

    ru_pages = [
        (
            f"Aik roshan aur khubsurat subah {who} neend se jagi aur sochne lagi ke {topic} ko zindagi mein kaise apnaya jaye.",
            f"{looks}, looking out a sunlit bedroom window at a colorful garden and butterflies",
        ),
        (
            f"Bagh mein khelte hue {who} ne dekha ke aik nanha dost apni pyari patang jhaari mein phans jaane par udaas khara hai.",
            f"{looks}, meeting a worried friend near a park path with a colorful kite in green bushes",
        ),
        (
            f"{who} ne foran {topic} ka sabaq yaad kiya aur akele khelne ke bajaye dost ki madad ke liye aage barhi.",
            f"{looks}, gently helping a friend free a bright kite from a flowering bush",
        ),
        (
            f"Dono ne mil kar patang nikali aur jab woh neele aasman mein urne lagi to dono khushi se hans pare.",
            f"{looks}, laughing and flying a bright kite together with a friend in a sunny meadow",
        ),
        (
            f"Shaam ko ammi abbu ne {who} ko pyar se gale lagaya aur kaha ke {topic} sab se khubsurat aadat hai.",
            f"{looks}, hugging happy parents in a cozy garden lit by warm glowing lanterns",
        ),
        (
            f"Raat ko chaand aur sitaron ko dekh kar {who} muskurayi aur kal phir achhai karne ka irada kar ke so gayi.",
            f"{looks}, smiling peacefully at a glowing crescent moon and twinkling stars from a window",
        ),
        (
            f"Khirki par baithi nanhi chiriya ne bhi {who} ke achhe dil par meetha geet gaya.",
            f"cute little birds singing on a moonlit window while {looks} listens happily",
        ),
        (
            f"Sitaron ki narm roshni mein {who} meethe khwabon mein kho gayi kyunke achha dil hamesha khush rehta hai.",
            f"{looks}, sleeping peacefully in a cozy starry room with soft golden sparkles",
        ),
    ]

    pool = ur_pages if language == "Urdu" else ru_pages if language == "Roman Urdu" else en_pages
    pages = []
    for i in range(page_count):
        txt, img_p = pool[i % len(pool)]
        pages.append(
            {
                "page_number": i + 1,
                "text": txt,
                "imagePrompt": f"{img_p}, children's storybook illustration, 3D animated movie style, soft warm lighting",
            }
        )

    title = (
        f"{who} اور {topic} کی کہانی"
        if language == "Urdu"
        else f"{who} aur {topic} ki Kahani"
        if language == "Roman Urdu"
        else f"{who} and the Magic of {topic}"
    )
    moral = (
        f"{topic} دل کو روشن بناتی ہے اور سب کو خوشیاں دیتی ہے۔"
        if language == "Urdu"
        else f"{topic} dil ko roshan banati hai aur sab ko khushiyan deti hai."
        if language == "Roman Urdu"
        else f"Practicing {topic.lower()} brings joy to everyone around us."
    )
    return {"title": title, "moral": moral, "pages": pages}


def generate_story(
    topic: str,
    child_name: str,
    age: str,
    language: str,
    page_count: int,
    interests: str = "",
) -> dict[str, Any]:
    started = time.perf_counter()
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model_name = (
        os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest").strip()
        or "gemini-flash-lite-latest"
    )

    provider = "fallback_story_engine"
    ai_used = False
    ai_note = ""

    age_num = int(re.sub(r"[^0-9]", "", str(age)) or "6")
    age_style = (
        "Use very short, gentle toddler-friendly sentences (1-2 tiny sentences per page, simple words)."
        if age_num <= 5
        else "Use clear, warm early-reader sentences (2-3 simple sentences per page)."
        if age_num <= 8
        else "Use engaging, imaginative sentences suitable for an older child (3 sentences per page with a thoughtful moral)."
    )

    if api_key:
        lang_hint = (
            "Write 'title', 'moral', and every page's 'text' in natural, simple Urdu script (اردو). Keep 'imagePrompt' in English."
            if language == "Urdu"
            else "Write 'title', 'moral', and every page's 'text' in friendly Roman Urdu (Urdu written in English letters). Keep 'imagePrompt' in English."
            if language == "Roman Urdu"
            else "Write everything in simple, warm English."
        )
        interest_line = f"- Child's favorite things/interests: {interests}\n" if interests.strip() else ""
        user_prompt = (
            f"Create a children's storybook with EXACTLY {page_count} pages.\n"
            f"- Child's name (main character): {child_name or 'Zaara'}\n"
            f"- Child's age: {age_num} years old. {age_style}\n"
            f"{interest_line}"
            f"- Moral lesson / theme: {topic}\n"
            f"- Language instruction: {lang_hint}\n"
            f"Ensure each page has a vivid, unique, child-friendly English 'imagePrompt' describing that page's scene."
        )
        try:
            raw_story, used_model = _call_gemini(user_prompt, api_key, model_name)
            pages = []
            for idx, pg in enumerate(raw_story.get("pages", [])[:page_count], start=1):
                pages.append(
                    {
                        "page_number": idx,
                        "text": str(pg.get("text", "")).strip(),
                        "imagePrompt": str(
                            pg.get("imagePrompt")
                            or pg.get("image_prompt")
                            or f"children's storybook illustration for {topic}, page {idx}"
                        ).strip(),
                    }
                )
            if len(pages) < page_count:
                fb = _fallback_story(topic, child_name, age, language, page_count)
                for idx in range(len(pages), page_count):
                    pages.append(fb["pages"][idx])

            story = {
                "title": str(raw_story.get("title") or f"{child_name}'s Story").strip(),
                "moral": str(raw_story.get("moral") or f"Always practice {topic}.").strip(),
                "pages": pages,
            }
            provider = f"gemini ({used_model})"
            ai_used = True
        except Exception as exc:
            story = _fallback_story(topic, child_name, age, language, page_count)
            ai_note = f"Gemini fallback triggered: {exc}"
    else:
        story = _fallback_story(topic, child_name, age, language, page_count)
        ai_note = "GEMINI_API_KEY not set in backend/.env; used built-in story generator."

    elapsed = round(time.perf_counter() - started, 4)
    story["story_provider"] = provider
    story["ai_used"] = ai_used
    story["ai_note"] = ai_note
    story["story_gen_time_sec"] = elapsed
    return story
