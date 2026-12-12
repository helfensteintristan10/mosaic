# Mosaic: every AI on one canvas

An infinite canvas where several AI chats run side by side, next to notes, live mini-apps and web pages. You connect them with arrows so one answer flows into the next. It runs in your browser with your own API keys: no server and no account, and nothing goes anywhere except the AI you pick.

![Mosaic](screenshot.png)

## Run it

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080 and add a key under **Settings → Providers**. Any static host works too (GitHub Pages, Netlify and so on). Opening `index.html` straight from disk won't work, because browsers block ES modules on `file://`.

Test: `node test.mjs`

## Use your subscriptions (Claude Pro/Max, ChatGPT Plus/Pro, Google), no API keys

A web page can't sign in to a subscription, but the official command-line tools can. The bridge runs them on your computer for Mosaic:

1. Install the tools you pay for and sign in to each once in a terminal:
   - Claude: `npm i -g @anthropic-ai/claude-code`, then `claude`
   - ChatGPT: `npm i -g @openai/codex`, then `codex`
   - Google: `npm i -g @google/gemini-cli`, then `gemini`
2. Start the bridge in the folder you want the agents to work in:
   ```bash
   node /path/to/mosaic/bridge.mjs
   ```
3. Copy the key it prints into **Settings → Providers → My subscriptions**, and press **Test**.
4. In a chat, choose **My subscriptions**, then the model `claude`, `codex` or `gemini`. To pick a specific model, add it after a colon: `claude:opus`, `codex:gpt-5`, `gemini:gemini-2.5-pro`.

Your usage counts against your plan's normal limits. The bridge only listens on your own computer (127.0.0.1) and answers only with its key, so other websites can't use your accounts through it. To add another CLI, add one line to `AGENTS` in `bridge.mjs`.

## What it does

| | |
|---|---|
| **Canvas** | Pan by dragging the background, zoom with the wheel or Ctrl+wheel, ⤢ fits everything. Several canvases, listed in the sidebar (double-click one to rename it). |
| **Chats** | Each chat card has its own provider, model, system prompt, temperature and max tokens. Replies stream in; you get Stop, Retry, Copy, → Note, Duplicate, Export as .md. |
| **Every AI** | OpenAI (GPT), Anthropic (Claude), Google (Gemini), OpenRouter (300+ models with one key), xAI Grok, Mistral, Groq, DeepSeek, Ollama and LM Studio (local, free), plus any **custom** OpenAI-, Anthropic- or Gemini-compatible endpoint. The model box takes any name, and ⟳ loads your account's real list. |
| **Live cards** | Ask an AI for an HTML tool (try the `/card` skill), then press **📌 Pin as card** and it runs on the canvas in a sandbox. Click ✏️ to edit its code. |
| **Notes** | Markdown notes with a preview (✏️ / 👁). |
| **Web pages** | Any site as a card (sites that refuse embedding get ↗ instead). |
| **Flows** | Drag the dot on a card's right edge onto another card. When a chat finishes, its answer goes to the next chat, is appended to a note, replaces a live card's HTML, or opens a link in a web card. Click an arrow to add an instruction for that step ("Review this:") or remove it. A loop stops after a hand-off limit you set. |
| **Skills** | Saved instructions: `/review your text`. Edit them in Settings → Skills. |
| **@ mentions** | `@Note 1` adds that card's contents (note, chat transcript, HTML, link) to your message. |
| **Focus** | ⤢ on a card, or press F, fills the screen with it. Esc goes back. |
| **Find** | Ctrl+K searches every card, every chat's text, canvases and actions. |
| **Undo delete** | Ctrl+Z brings back deleted cards (the last 30). |
| **Customise** | 8 themes, your own accent colour, font, text size, corner roundness, card opacity and glass blur, an image/video/gradient wallpaper, dot grid, compact headers, canvas-only mode (Ctrl+\\) and **custom CSS** for anything else. |
| **Data** | Saved in your browser automatically. Export or import the whole workspace as JSON (with or without keys). |

Shortcuts: `N` new chat · `F` focus · `Del` delete selected · `Ctrl+K` find · `Ctrl+,` settings · `Ctrl+Z` restore · `Esc` close.

## Limits worth knowing

- **Keys live in `localStorage`.** Anyone who can run code in this page or use your browser profile can read them. Don't host it on a domain you share with untrusted scripts. Pin only HTML you trust: live cards run in a sandbox with no access to the app or your keys, but they can still make network requests.
- **CORS:** OpenAI, Anthropic, Google and OpenRouter accept calls from the browser. If another provider refuses ("Could not reach…"), use it through OpenRouter or a custom proxy. For Ollama, start it with `OLLAMA_ORIGINS=*`.
- **Agents through the bridge** run in non-interactive mode. If a step needs your permission, the tool turns it down rather than asking, so mostly they answer and read files. Each turn sends the whole chat again, and replies from Claude arrive a message at a time, not word by word.

## Possible next steps

Desktop build (Tauri) with terminals and real coding agents · split view of two canvases · scheduled messages · phone remote · voice input · plugin API.
