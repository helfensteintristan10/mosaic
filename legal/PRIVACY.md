# Privacy Policy

**Version 2026-12-17** · Applies to the Mosaic desktop app and the Mosaic web version.

> **Draft, not legal advice.** This policy describes what the Mosaic software actually does, as checked in its source code on 2026-12-17. It has not been reviewed by a lawyer. Before Mosaic is offered to the public, a qualified lawyer should review it, in particular the parts marked **[review]** and the operator details below.

## 1. Who is responsible

Mosaic is provided by **[Operator name]**, **[address]**, **[country]**, contact: **[email address for privacy questions]** ("we").

Mosaic runs on your own computer. **We do not run a server for Mosaic, and we do not receive, see or store your chats, files, keys or any other data you enter.** For the data you send to AI services and other services through Mosaic, those services are responsible under their own privacy policies (see section 5). **[review: confirm the controller role and whether we act as a controller at all for data that never reaches us]**

## 2. What Mosaic stores, and where

Everything below is stored **only on your device**:

| Data | Where | Why |
|---|---|---|
| Your canvases, chats, notes, live cards, goals, widgets, skills, plugins and settings | The browser's local storage (web version) or the app's storage folder (desktop app) | So your workspace is still there next time |
| API keys you enter (OpenAI, Anthropic, ElevenLabs, …) | Same place, unencrypted | So Mosaic can call those services for you |
| Your acceptance of these terms and your privacy choices (version and time) | Same place | To know which version you accepted and to respect your choices |
| Voice files you import (Piper voices) | `~/.mosaic/voices` (desktop app) | To read answers aloud with that voice |
| A random key between the app and its built-in bridge | The app's storage folder | So only Mosaic can use the bridge on your computer |

Mosaic uses **no cookies, no analytics, no advertising and no tracking** of any kind, and it sends no usage statistics anywhere.

Anyone who can use your computer account can read this data. Your keys are **not encrypted**. **[review]**

## 3. What Mosaic sends, and to whom

Mosaic only sends data when you use a feature that needs it:

- **AI chats, voice typing, read-aloud, widget designer, computer control, Blender:** your messages, the chat history of that chat, any system prompt, your voice recording, the text to read aloud, screenshots (computer control) or the scene (Blender) go **directly from your device** to the AI service you picked for that chat. With "My subscriptions", they go to the Claude Code, Codex or Gemini CLI program on your computer, which sends them to Anthropic, OpenAI or Google.
- **Weather widget:** the city name you enter goes to Open-Meteo.
- **Web page cards and live cards:** the pages you open are loaded from their websites, which may set their own cookies inside the card.
- **Read aloud with your computer's voices:** some voices in some browsers (for example Google voices in Chrome) send the text to the browser maker to be spoken.

Optional connections that Mosaic makes on its own, **only if you allow them** (first start, or Settings → Privacy):

- **Check for newer AI models:** asks your AI providers and OpenRouter (openrouter.ai) for their list of models. Only your IP address and, for your providers, your API key are sent; no chat content.
- **Check for app updates** (desktop app): asks GitHub (github.com) for the newest version. Your IP address and app version are sent; no chat content.

## 4. Why (legal bases) **[review]**

- Storing your workspace on your device, and sending data to the services you choose: to provide the features you use (contract / your request, GDPR Art. 6(1)(b)).
- Optional model and update checks: your consent (GDPR Art. 6(1)(a)), which you can withdraw at any time in Settings → Privacy.

## 5. Other services (recipients)

The full list, with what each one receives, is in **[Third-party services](THIRD-PARTIES.md)**. Each service has its own privacy policy and terms, which apply to the data you send it. Some of them are in countries outside the EU/EEA or Switzerland (mainly the USA). **[review: international transfers]**

## 6. AI training

**Mosaic itself never uses your data to train AI models, and never sends it anywhere for that purpose.**

Whether an AI service you use trains on your data depends on **that service and your account settings there**. As a rule of thumb (check the current terms yourself):
- With **API keys**, OpenAI, Anthropic and Google say they do not train on API data by default.
- With **consumer subscriptions** (ChatGPT, Claude, Gemini, used through "My subscriptions"), training can depend on the data settings in your account with that company.

Settings → Privacy links to where you can check this for each service.

## 7. How long data is kept

On your device: until you delete it. Settings → Privacy → **Delete all my data** removes everything Mosaic stored. Data you sent to other services is kept according to their policies; Mosaic cannot delete it there.

## 8. Your rights

You can see, export, correct and delete all data Mosaic stores, yourself, at any time: Settings → Privacy (**Export all my data**, **Delete all my data**). Because we receive none of your data, we cannot answer requests about data held by the AI services; please contact them directly. You may have the right to complain to a data protection authority. **[review: list the competent authority]**

## 9. Children

Mosaic is not meant for children under 16. **[review: age limit for your countries]**

## 10. Changes

When this policy changes, Mosaic shows the new version and asks you again before you continue.
