# Play Zone – Website, Admin Panel & AI Booking Assistant

A website for **Play Zone**, the indoor cricket arena at 257 L Block Rd, Block L, Johar Town, Lahore. It has online slot booking, an admin panel, and **PlayZone AI**, a chat assistant that answers from live data.

> **Sample data notice:** Prices, slot length, player limits, advance %, payment accounts and the cancellation/refund policy are **sample placeholders** until Play Zone confirms them. They are marked "Sample" on the site and in the admin panel, and every one of them can be edited there.

```
PlayZone/
├── backend/    Python 3.11+ · FastAPI · SQLAlchemy 2 · Alembic · JWT · FAISS · Hugging Face
├── frontend/   React (Vite) · Tailwind CSS · React Router · Axios
├── README.md
└── PRESENTATION-NOTES.md
```

---

## 1. Install the tools (once)

1. **Python 3.11 or newer**: download from <https://www.python.org/downloads/windows/>. In the installer, tick **"Add python.exe to PATH"**.
2. **Node.js 20 LTS or newer**: download from <https://nodejs.org/>.
3. Open **PowerShell** and check that both work:
   ```powershell
   python --version
   node --version
   ```

## 2. Backend setup (once)

```powershell
cd "D:\WEB Dev\Claude\PlayZone\backend"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
```

If PowerShell refuses to run `Activate.ps1`, run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once and try again.

Open `backend\.env` in Notepad and set:

| Setting | What to put |
|---|---|
| `JWT_SECRET` | Any long random text (40+ characters) |
| `OWNER_EMAIL` / `OWNER_PASSWORD` | The owner's admin login |
| `HF_TOKEN` | Your Hugging Face token (see step 3). Leave it empty and the bot still works with template/FAQ answers |

Create the database and add the starting data:

```powershell
alembic upgrade head
python -m app.scripts.seed          # owner account, sample prices, settings, FAQs, gallery, knowledge index
python -m app.scripts.seed --demo   # optional: about 10 bookings labelled "(sample)" so the admin dashboard isn't empty
```

To use **PostgreSQL** instead of SQLite, set `DATABASE_URL=postgresql+psycopg://user:password@host:5432/playzone` in `.env`, then run `alembic upgrade head` again.

## 3. Hugging Face token (free)

1. Create a free account at <https://huggingface.co/join>.
2. Go to **Settings → Access Tokens** (<https://huggingface.co/settings/tokens>) → **Create new token** → type **Fine-grained** → tick **"Make calls to Inference Providers"** → Create.
3. Copy the token (it starts with `hf_`) and paste it into `backend\.env` as `HF_TOKEN=hf_...`.
   **Keep it secret.** It belongs only in `backend\.env`: never in the frontend, never in git, and never share it with anyone (including an AI assistant).
4. Check which chat model works with your token and save it:
   ```powershell
   python -m app.scripts.check_hf --write
   ```

### Which AI model is used, and why
The four tiny models in the brief (`Qwen/Qwen2.5-0.5B-Instruct`, `SmolLM2-360M-Instruct`, `SmolLM2-1.7B-Instruct`, `Qwen2.5-1.5B-Instruct`) were checked on Hugging Face on 8 Dec 2026. **None of them is currently served by any Inference Provider**, so a chat call to them fails. The smallest instruct model that *is* live for chat is **`meta-llama/Llama-3.2-3B-Instruct`** (via the Parasail provider). That is the default `HF_CHAT_MODEL`. The tiny models stay in `HF_CHAT_MODEL_FALLBACKS`, so they are used automatically if HF starts serving them, and `meta-llama/Llama-3.1-8B-Instruct` is the last fallback. `check_hf` tests the whole list with your token and writes the first one that works into `.env`.

Embeddings use `sentence-transformers/all-MiniLM-L6-v2` through the HF API. If that is unreachable, the bot uses a local copy (`pip install -r requirements-local-embeddings.txt`, about 1 GB) or a built-in offline vectoriser. **The bot never stops working:** without the API it answers with the best-matching FAQ or the live availability result, plus "call 0331 7776024".

## 4. Frontend setup (once)

```powershell
cd "D:\WEB Dev\Claude\PlayZone\frontend"
npm install
```

## 5. Run in development (two PowerShell windows)

**Window 1 – API**
```powershell
cd "D:\WEB Dev\Claude\PlayZone\backend"
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8000
```

**Window 2 – website**
```powershell
cd "D:\WEB Dev\Claude\PlayZone\frontend"
npm run dev
```

Open:
- Website: <http://localhost:5173>
- Admin panel: <http://localhost:5173/admin> (log in with `OWNER_EMAIL` / `OWNER_PASSWORD` from `backend\.env`)
- API docs: <http://localhost:8000/docs>

## 6. Run the tests

```powershell
cd "D:\WEB Dev\Claude\PlayZone\backend"
.\.venv\Scripts\Activate.ps1
python -m pytest -q
```
67 tests cover: booking creation, peak/off-peak pricing, double-booking prevention (API and database constraint), cancellation freeing slots, blocked slots, admin auth/roles/expired tokens/login rate-limit, the English and Roman Urdu date/time parser, 20 sample chatbot questions, and checks that the chatbot's availability and price answers always match the database (including after an admin price change and after a new booking).

---

## How the AI assistant works

Tiny models are weak at reasoning, so **the facts are worked out in code** and the model only phrases answers.

1. **Intent router (Python):** keyword rules in English and Roman Urdu (`kal`, `aaj`, `baje`, `khali`, `rate kya hai`, `paise wapis`…), plus embedding similarity to example questions. Intents: availability, price, timings, booking steps, location, policy, contact, payment, sports, facilities, corporate, booking lookup, greeting, off-topic.
2. **Live data tools:** availability, prices, hours, location, contact and player limits come **straight from the database** in Asia/Karachi time. "kal raat 10 baje", "9pm tomorrow", "friday 8 baje", "aaj shaam" and "12/12 at 6pm" are all understood. These answers are built from templates, so they always match the booking page.
3. **RAG:** FAQs, policy, page content and uploaded PDF/TXT/MD documents are chunked, embedded and stored in a **FAISS** index on disk (`backend/data/index`). The index rebuilds automatically whenever the admin edits that content.
4. **LLM:** for knowledge questions the model gets the top chunks plus live facts, with a strict system prompt (answer only from context, under 80 words, temperature 0.2).
5. **Guardrails:** every number in the model's answer must appear in the facts, and the answer must not claim a booking was made. If either check fails, the bot falls back to the FAQ text. Weak matches give "I'm not sure – please call 0331 7776024", and that question is logged for the owner on **Admin → Chat conversations → Could not answer**, where it becomes a new FAQ in one click.
6. **Booking hand-off:** free slots appear as tappable chips that open the booking page pre-filled. The bot never creates bookings.
7. `POST /api/chat` is rate-limited per IP (`CHAT_RATE_LIMIT`), and every question is logged with its intent and whether it was answered.

## Admin roles
- **Owner:** everything, including pricing, content, payment accounts, chatbot knowledge, chat logs and staff accounts.
- **Staff:** dashboard (no revenue), bookings, slot calendar, enquiries.

## Replacing the photos
The current images are free Unsplash photos (credits at `/credits`), stored in `frontend/public/images`. Play Zone's own photos can be uploaded from **Admin → Content & settings → Gallery** (gallery photos and hero image). No code change is needed.

## Production notes (next steps)
- Use PostgreSQL (`DATABASE_URL`) and a strong `JWT_SECRET`.
- Build the frontend with `npm run build` and serve `frontend/dist` (Netlify/Vercel/Nginx). Set `VITE_API_URL` to the API URL and add the site's domain to `CORS_ORIGINS`.
- Run the API with `uvicorn app.main:app --host 0.0.0.0 --port 8000` behind HTTPS.
- Back up `backend/data/uploads` (payment screenshots and gallery photos).
