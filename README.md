# ExamAI

**Study Smarter. Prepare Better. Score Higher.**

ExamAI is a full-stack, ChatGPT-inspired AI exam preparation workspace built with **React**, **Tailwind CSS**, **Node.js**, **Express**, and **SQLite**. It lets university students upload study materials (PDFs, PowerPoint decks, and images/handwritten notes), extract real text, chat with a document-grounded AI assistant, generate structured summaries, format 2/5/16-mark exam answers, compile important study questions, and take interactive MCQ quizzes.

---

## Key Features

- **ChatGPT-Style AI Study Assistant**: Streaming SSE responses, Markdown & code rendering, copy/regenerate actions, drag-and-drop file attachment, and strict document-grounded answering.
- **Real Document Ingestion & Extraction**:
  - **PDF**: `pdf-parse` text extraction
  - **PPTX / PPT**: `jszip` slide + speaker-note XML parsing
  - **Images & Handwritten Notes (JPG / PNG)**: `tesseract.js` OCR
  - Explicit failure reporting when a file has no readable text.
- **AI Summarization Studio**: Short summary, detailed summary, paragraph simplification, important concepts, key definitions, bullet-point notes, and revision sheets with copy & Markdown download.
- **Exam Answer Generator**: Tailored 2-mark, 5-mark, and 16-mark university answer structures with highlighted key terms.
- **Important Questions & Revision Priorities**: Short questions, long-answer questions, topic-wise breakdowns, and revision priorities grounded in uploaded notes.
- **Interactive Quiz & Practice Arena**: Document-based 4-option MCQs with instant grading, answer explanations, and persisted score history.
- **Modular AI Provider Architecture**: Supports **Google Gemini (Free Tier, `gemini-3.5-flash-lite` default)**, **Groq**, **OpenRouter**, and custom/local OpenAI-compatible endpoints (e.g., Ollama). API keys stay strictly server-side.
- **Persistent SQLite Storage & JWT Auth**: Built-in `node:sqlite` database with bcrypt password hashing and protected routes.
- **Light & Dark Mode**: Clean, neutral SaaS design system inspired by ChatGPT & Claude.

---

## Project Structure

```
sr.exampre/
├── package.json              # Root dev/build/start scripts
├── .env.example              # Server environment variables template
├── client/                   # React + Vite + Tailwind CSS v4 frontend
│   └── src/
│       ├── components/       # Sidebar, TopBar, UploadDropzone, MarkdownRenderer, etc.
│       ├── context/          # AuthContext, ThemeContext, ToastContext
│       ├── pages/            # Dashboard, Assistant, Documents, Summaries, ExamAnswers, Questions, Quiz, History, Settings
│       └── services/         # API & SSE streaming client
└── server/                   # Node.js + Express + SQLite backend
    ├── src/
    │   ├── config/           # Environment configuration
    │   ├── db/               # SQLite schema & queries
    │   ├── middleware/       # JWT auth, Multer upload validation, error handler
    │   ├── routes/           # REST + SSE endpoints
    │   └── services/
    │       ├── ai/           # Modular AI providers & prompt templates
    │       └── extraction/   # PDF, PPTX, and Tesseract OCR extractors
    └── tests/                # Integration & extraction tests
```

---

## Getting Started

### 1. Install Dependencies

```bash
npm run install:all
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` in the project root and add at least one free-tier API key (for example, a free Google Gemini API key from [Google AI Studio](https://aistudio.google.com/)):

```env
PORT=5000
JWT_SECRET=replace_with_a_strong_random_secret
AI_PROVIDER=gemini
AI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=your_gemini_api_key_here
```

### 3. Run in Development

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5000`

### 4. Production Build & Run

```bash
npm run build
npm start
```

### 5. Run Tests

```bash
npm test --prefix server
```
