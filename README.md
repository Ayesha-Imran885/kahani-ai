# Kahani AI — Parallel & Distributed Computing Project

AI-powered children's storybook generator demonstrating **Sequential vs. Parallel execution (`ThreadPoolExecutor`)**, **Fault Tolerance (Retry + Fallback)**, **Caching**, **Speedup & Amdahl's Law**, **SQLite persistence**, **Web Speech Read-Aloud**, and **ReportLab PDF Export**.

## Folder Structure
- `frontend/` — React.js + Vite application
- `backend/` — Python 3.12 + FastAPI backend
- `generated_stories/` — Cached illustrations & exported PDFs

## Running Locally

### 1. Backend (Python FastAPI)
```cmd
cd backend
.venv\Scripts\activate
uvicorn main:app --host 127.0.0.1 --port 4000 --reload
```
API docs: `http://127.0.0.1:4000/docs`

### 2. Frontend (React + Vite)
```cmd
cd frontend
npm run dev
```
Open: `http://localhost:5173`

## Optional Free API Keys (`backend/.env`)
- `GEMINI_API_KEY` — Free from Google AI Studio (`https://aistudio.google.com/apikey`)
- `HF_API_TOKEN` — Free from Hugging Face (`https://huggingface.co/settings/tokens`)
- Without keys, the app still works in Demo + Free Pollinations mode.
