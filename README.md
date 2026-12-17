# Mosaic: every AI on one canvas

An infinite canvas where several AI chats run side by side, next to notes, live mini-apps and web pages. You connect them with arrows so one answer flows into the next. It runs in your browser with your own API keys: no server and no account, and nothing goes anywhere except the AI you pick.

![Mosaic](screenshot.png)

## Download the app

Get the installer for your computer from **[Releases](https://github.com/helfensteintristan10/mosaic/releases/latest)**:

- **Windows:** the `.exe` installer. Windows SmartScreen may say "Windows protected your PC", because the app isn't code-signed: click **More info → Run anyway**.
- **Mac:** the `.dmg` (`arm64` for Apple-chip Macs, `x64` for Intel). It isn't notarised by Apple, so the first time, right-click the app → **Open**. If macOS says it is "damaged", run `xattr -cr /Applications/Mosaic.app` once in Terminal.
- **Linux:** the `.AppImage` (make it executable and run it), or the `.deb`.

The app has the bridge built in, so **My subscriptions** works straight away: just have Claude Code, Codex or Gemini CLI installed and signed in (see below). In a chat's ⚙ you choose the model (Fable, Opus, Sonnet, Haiku…), its permissions and the folder it works in.

To publish a new version: change `version` in `package.json` and commit. Then on GitHub go to **Releases → Draft a new release**, create the tag `v` + that version (e.g. `v0.1.1`) and press **Publish**. GitHub builds all three apps in about 10 minutes and attaches them to the release.

## Run it from the source code

`npm install`, then `npm run app` starts the desktop app. Or, for the web version only:

```bash
python3 -m http.server 8080
```

Then open http://localhost:8080 and add a key under **Settings → Providers**. Any static host works too (GitHub Pages, Netlify and so on). Opening `index.html` straight from disk won't work, because browsers block ES modules on `file://`.

Test: `node test.mjs` (logic), and `node tests/run.cjs` (the app in a real browser: dragging, Organize, widgets, narrow windows; needs Playwright with Chromium, AI answers are faked).

## Use your subscriptions (Claude Pro/Max, ChatGPT Plus/Pro, Google), no API keys

A web page can't sign in to a subscription, but the official command-line tools can. The bridge runs them on your computer for Mosaic:

1. Install the tools you pay for and sign in to each once in a terminal:
   - Claude: `npm i -g @anthropic-ai/claude-code`, then `claude`
   - ChatGPT: `npm i -g @openai/codex`, then `codex`
   - Google: `npm i -g @google/gemini-cli`, then `gemini`
2. In the desktop app, skip to step 4. In the web version, start the bridge in the folder you want the agents to work in:
   ```bash
   node /path/to/mosaic/bridge.mjs
   ```
3. Copy the key it prints into **Settings → Providers → My subscriptions**, and press **Test**.
4. In a chat, choose **My subscriptions**, then the model `claude`, `codex` or `gemini`. To pick a specific model, add it after a colon: `claude:claude-opus-5-5`, `claude:sonnet`, `codex:gpt-5`, `gemini:gemini-2.5-pro`. Under the chat's ⚙ you can also set **Permissions** (Ask · Auto-accept edits · Plan only · No guardrails) and its **Working folder**.

Your usage counts against your plan's normal limits. The bridge only listens on your own computer (127.0.0.1) and answers only with its key, so other websites can't use your accounts through it. To add another CLI, add one line to `AGENTS` in `bridge.mjs`.

## What it does

| | |
|---|---|
| **Canvas** | Pan by dragging the background, zoom with the wheel or a trackpad pinch (down to 5%), Shift+wheel or a sideways swipe pans, ⤢ fits everything. Drag cards by their title bar and resize them from the right, bottom or left edge or a bottom corner; the card you touch comes to the front. Several canvases, listed in the sidebar (double-click one to rename it). In narrow windows the sidebar opens with ☰. |
| **Newer models, automatically** | When a newer version of a model you use comes out (gpt-6.3-astra → gpt-6.4-astra, claude-opus-5-5 → claude-opus-5-6), Mosaic moves your chats, quick agents (their buttons are renamed too) and default model to it and tells you. It checks at start and every 6 hours, using your providers' model lists, and OpenRouter's public list for your subscriptions. Only the version changes: "mini", "preview" and dated models are never picked. Turn it off in Settings → Providers, or tick **Keep this model** in a chat's ⚙. |
| **Organize** | The **Organize** button (bottom right) sorts the canvas into groups by topic and glides the cards into place, with a title over each group: code, design, 3D, writing, research, planning, data and widgets are recognised in English and German, and cards about anything else are grouped by the words they share ("Lasagne", "Bitcoin", …). Cards joined by arrows stay together. **Undo** in the message puts everything back. |
| **Typing sound** | Settings → Appearance: *Smooth* (like a Wooting 80HE), *Clicky*, *Soft tap* or *Bubble pop*, with a volume slider. Off by default. |
| **Chats** | Each chat card has its own provider, model, system prompt, temperature and max tokens. Replies stream in; you get Stop, Retry, Copy, → Note, Duplicate, Export as .md. |
| **Every AI** | OpenAI (GPT), Anthropic (Claude), Google (Gemini), OpenRouter (300+ models with one key), xAI Grok, Mistral, Groq, DeepSeek, Ollama and LM Studio (local, free), plus any **custom** OpenAI-, Anthropic- or Gemini-compatible endpoint. The model box takes any name, and ⟳ loads your account's real list. |
| **Live cards** | Ask an AI for an HTML tool (try the `/card` skill), then press **📌 Pin as card** and it runs on the canvas in a sandbox. Click ✏️ to edit its code. |
| **Notes** | Markdown notes with a preview (✏️ / 👁). |
| **Web pages** | Any site as a card (sites that refuse embedding get ↗ instead). |
| **Flows** | Drag the dot on a card's right edge onto another card. When a chat finishes, its answer goes to the next chat, is appended to a note, replaces a live card's HTML, or opens a link in a web card. Click an arrow to add an instruction for that step ("Review this:") or remove it. A loop stops after a hand-off limit you set. |
| **Voice typing** | Click 🎙 in any chat (or Ctrl+M), speak, click again. Choose which AI listens (OpenAI Whisper / gpt-4o-transcribe, Groq Whisper, Google Gemini, or your own local Whisper server) and which AI cleans the text up (removes "um", fixes punctuation): the chat's own AI or any other. Add a **dictionary** of your own spellings (`mosaik => Mosaic`). Settings → Voice. Inspired by Wispr Flow and its open-source copies. |
| **Agents talk to each other** | Turn on **Settings → Flows & agents → Agents on the same canvas can message each other**. Each chat then knows the others by name, and they talk in text right in their chats. `@@Reviewer: what do you think?` sends a message. `@@task Coder: build the login page` hands over a **task**: Coder does it, and the result comes back to the sender by itself. It goes on up to a limit you set. Mix any AIs: a Claude writer, a GPT reviewer, a Gemini tester. |
| **Skills** | Like Claude's skills: a name, a description and instructions. Start a message with `/name` to use one, or tick **AI can load it**: every chat then sees the descriptions and loads a skill's instructions by itself when it fits (it answers `@@skill name`, and Mosaic hands it the instructions). Import `SKILL.md` files made for Claude Code, or export your own. Settings → Skills. |
| **Plugins** | Bundles of skills, ready-made agents, live cards and looks. Comes with *Code team* (Planner → Coder → Reviewer), *Writing studio*, *Handy cards* and *Neon skin*. Install more from a file or a link, turn them on and off, export them to share. Add their agents and cards with **🧰 From plugins**. Settings → Plugins. |
| **Lead agent builds its own team** | With agents talking turned on, a chat can write `@@new Artist: You draw pixel art.` and Mosaic adds a new chat with that role to the canvas (up to 12 per canvas), which it can then give tasks to. |
| **Agents panel** | The sidebar lists every chat on the canvas with its state: working, done, failed or unread. Click one to jump to it. |
| **Ask all chats** | 📣 sends one message to every chat on the canvas at once, to compare their answers. |
| **Send later** | ⏰ next to Send: `30m`, `2h`, `1h 30m` or a time like `14:30`. The list under the box lets you cancel. Mosaic has to be open for it to send. |
| **Notifications** | A desktop notification when a chat finishes while Mosaic is in the background. Settings → Flows & agents. |
| **Read aloud** | 🔊 under any answer reads it out (code is skipped). Turn on *read every answer aloud* in Settings → Voice. Pick the **voice**, speed, pitch and volume there: any voice installed on your computer, or a **downloaded voice** you import into Mosaic. Downloaded voices are [Piper](https://github.com/rhasspy/piper) voices (100+ voices, 40+ languages, free and offline): listen at [rhasspy.github.io/piper-samples](https://rhasspy.github.io/piper-samples/), download the `.onnx` and `.onnx.json` files from [huggingface.co/rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices), and press **⬆ Import voice files**. They're kept in `~/.mosaic/voices`. Needs the desktop app and Piper (**Install Piper** runs `pip install piper-tts`; needs Python). Or use **ElevenLabs** with your own API key: Mosaic lists the voices in your ElevenLabs account; add more from their Voice Library with *Add to my voices*. |
| **Quick agents** | Sidebar buttons that open a new chat with one AI each time you click, so you can run several copies side by side (*GPT-6.3 Astra 2*, *Claude Code 3*, …; new cards fan out instead of stacking). Comes with **GPT-6.3 Astra** (your ChatGPT subscription through Codex, `codex:gpt-6.3-astra`) and **Claude Code** (your Claude subscription). Add, rename or change them in Settings → Flows & agents. GPT-6.3 Astra (`gpt-6.3-astra`) is also the first model when a chat uses OpenAI (GPT) with an API key. |
| **Computer control** (desktop app) | A chat can see your screen and use the mouse and keyboard, like a person at your computer. Turn it on in **Settings → 🖥 Computer**, then tick **🖥 Can control this computer** in a chat's ⚙. Works with Claude through an Anthropic key (Anthropic's computer use toolset) or your Claude subscription (My subscriptions → `claude`, through a small MCP server Mosaic gives Claude Code), and with GPT through an OpenAI key (OpenAI's computer tool). While it works, Mosaic minimizes itself and a bar at the top of the screen shows each step and asks **Allow / Allow all / Stop** before every click or key press (you can turn the asking off). Ctrl+Shift+X (⌘⇧X) stops it at once. |
| **Code panel** | **💻 Code & 🧊 Blender** in the sidebar (or Ctrl+J) opens a panel on the right. Its **💻 Code** tab shows every piece of code the agents on the canvas write, newest first and live while they write it, with the file name, Copy, and ↗ to jump to the chat. Claude Code's file edits and commands (My subscriptions → `claude`) show up too, as code and diffs. Pick one agent or see all of them. |
| **Blender** | Tick **🧊 Can use Blender** in a chat's ⚙, then ask for something ("make a low-poly tree"). The AI writes Blender Python in `blender` code blocks; Mosaic runs each one in Blender (asking first, unless you turn that off), sends the AI the output, errors and a list of the objects, and the AI carries on. The panel's **🧊 Blender** tab shows each step, its result and a picture of the 3D view, and has **▶ Start Blender**, **⬇ Install Blender** (winget on Windows, Homebrew on a Mac) and a box to run Python yourself. Mosaic opens Blender by itself when an agent needs it. Works with any AI. Needs the desktop app (or the bridge). |
| **Monthly goals** | Sidebar → **Monthly goals**: write your goals for each month (‹ › to switch months). Every chat sees this month's goals and helps with them when it fits (you can turn that off). **Work on it** gives a goal to the selected chat (or a new one) as a task: it makes a plan and does what it can right away. When an agent finishes a goal, it writes `@@goal done: …` and Mosaic ticks it off. |
| **Widgets** | All in one sidebar section, and **Organize** keeps them together. **＋ Design your own**: describe a widget and let an AI build it (or write HTML), watch it live in the preview, then save it; your widgets appear in the section (✎ to change one). Built in: **Weather** (any city, now and 5 days, from Open-Meteo, free, no key, updates every 15 minutes), **Clock** (your time or any time zone) and **Calendar** (month view). They're live cards, so you can move, resize and connect them like any other card. |
| **@ mentions** | `@Note 1` adds that card's contents (note, chat transcript, HTML, link) to your message. |
| **Focus** | ⤢ on a card, or press F, fills the screen with it. Esc goes back. |
| **Find** | Ctrl+K searches every card, every chat's text, canvases and actions. |
| **Undo delete** | Ctrl+Z brings back deleted cards (the last 30). |
| **Customise** | 8 themes, your own accent colour, font, text size, corner roundness, card opacity and glass blur, an image/video/gradient wallpaper, dot grid, compact headers, canvas-only mode (Ctrl+\\) and **custom CSS** for anything else. |
| **Updates** | The desktop app checks GitHub for a new version at start and every 4 hours. On Windows and Linux (AppImage) it downloads it in the background and a bar offers **Restart to update**; on a Mac (which only installs signed apps) and for the .deb package, the bar offers **Download** instead. Settings → Data shows your version and has **Check for updates**. The web version always loads the newest files. Needs the repository (or its releases) to be public. |
| **Data** | Saved in your browser automatically. Export or import the whole workspace as JSON (with or without keys). |

Shortcuts: `N` new chat · `Ctrl+M` voice typing · `F` focus · `Del` delete selected · `Ctrl+K` find · `Ctrl+,` settings · `Ctrl+Z` restore · `Esc` close.

## Making a plugin

A plugin is one JSON file. Everything is optional except `name`:

```json
{
  "name": "My team",
  "version": "1.0.0",
  "description": "What it adds",
  "skills": [{ "name": "tone-check", "description": "Check the tone of a text", "text": "Instructions…", "auto": true }],
  "agents": [{ "title": "Researcher", "system": "You find facts and cite sources.", "provider": "anthropic", "model": "claude-sonnet-5-5" }],
  "cards":  [{ "title": "Clock", "html": "<h1 id=t></h1><script>setInterval(()=>t.textContent=new Date().toLocaleTimeString(),1000)</script>" }],
  "css": ".card header { font-style: italic; }"
}
```

Plugins are data, not code. They can't run scripts in Mosaic or read your keys. Their cards run in a sandbox, and their CSS can't load anything from the internet.

## Privacy and legal

- **First start:** a welcome screen shows the Terms of Service, Privacy Policy, third-party list and business information. You must tick that you accept them; Mosaic stores the version and the time (on your device). New versions are asked again.
- **No cookies, no tracking, no analytics.** Optional connections (checking for newer AI models, checking for app updates) are **off until you allow them**, with "Allow" and "Only what's needed" equally easy.
- **Settings → Privacy:** read the documents, see when you accepted, change the optional connections, see where to check AI-training settings at each AI service, **Export all my data**, **Delete all my data** (desktop: also imported voices and what websites in web cards stored).
- The documents are in [`legal/`](legal/). **They are drafts that have not been reviewed by a lawyer**; [`legal/README.md`](legal/README.md) lists what must be checked before a public release.

## Limits worth knowing

- **Keys live in `localStorage`.** Anyone who can run code in this page or use your browser profile can read them. Don't host it on a domain you share with untrusted scripts. Pin only HTML you trust: live cards run in a sandbox with no access to the app or your keys, but they can still make network requests.
- **CORS:** OpenAI, Anthropic, Google and OpenRouter accept calls from the browser. If another provider refuses ("Could not reach…"), use it through OpenRouter or a custom proxy. For Ollama, start it with `OLLAMA_ORIGINS=*`.
- **Agents through the bridge** can't stop and ask you. With Permissions set to "Ask", a step that needs your OK is turned down. "Auto-accept edits" lets them change files in the working folder, and "No guardrails" lets them do anything, so only use that in a folder you can afford to lose. Each turn sends the whole chat again, and replies from Claude arrive a message at a time, not word by word.

- **Computer control** acts as you, on your real computer: it can open, change or delete files, send messages and buy things, and text on a website can trick it (prompt injection). Close private things first, stay at the computer, and keep "Ask me" on for email, banking and shopping. It uses the main screen only. On a Mac, allow Mosaic under System Settings → Privacy & Security → **Screen Recording** and **Accessibility**. On Linux it needs an X11 session (on Wayland, clicks may not work). Codex and Gemini CLI subscriptions can't use it yet, and Gemini through a Google key neither. Every step sends a screenshot, so long tasks use many tokens (about 1,500 per screenshot).

- **Blender** code runs with all of Blender's (and so Python's) powers on your computer: it can read, change or delete files. Keep "Ask me" on unless you trust the agent. Mosaic finds Blender in the usual install folders (Windows, Mac, snap) or on PATH; elsewhere, set `MOSAIC_BLENDER` to its full path. Blender stays open when you quit Mosaic, so you don't lose your scene. The AI gets a text list of the scene, not the picture.

## Possible next steps

Built-in terminals · split view of two canvases · scheduled messages · phone remote · dictation into other apps (system-wide hotkey) · plugin API.
