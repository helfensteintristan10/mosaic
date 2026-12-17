# Third-party services

**Version 2026-12-17**

Mosaic has no server of its own, so it has no subprocessors in the usual sense: **we never receive your data**, so nobody processes it on our behalf. This is the list of the outside services that **your copy of Mosaic** talks to directly, and what each one receives. A service is only contacted when you use the feature in the "When" column. **[review: confirm that "subprocessor" does not apply]**

| Service | Company | What it does in Mosaic | What it receives | When |
|---|---|---|---|---|
| OpenAI API | OpenAI | AI chats, voice typing, computer control, widget designer | Your messages and chat history, system prompt, voice recordings, screenshots (computer control), your API key | You use an OpenAI chat or feature |
| Anthropic API | Anthropic | AI chats, computer control | As above | You use an Anthropic (Claude) chat |
| Google Gemini API | Google | AI chats, voice typing | As above | You use a Google chat |
| OpenRouter | OpenRouter | AI chats; public model list | Chats: as above. Model list: your IP address only | You use an OpenRouter chat, or you allowed "Check for newer AI models" |
| xAI, Mistral, Groq, DeepSeek | Those companies | AI chats, voice typing (Groq) | As above | You use a chat with that provider |
| Your own providers | Whoever runs them | AI chats | As above | You add and use one |
| ElevenLabs | ElevenLabs | Read aloud | The answer text, your API key | You choose ElevenLabs voices |
| Claude Code, Codex, Gemini CLI | Anthropic, OpenAI, Google | AI chats with your subscriptions | Your messages and chat history, files in the working folder they read | You use "My subscriptions" |
| Open-Meteo | Open-Meteo | Weather widget | The city name, your IP address | You add a weather widget |
| GitHub | GitHub (Microsoft) | App updates and downloads | Your IP address and app version | You allowed "Check for app updates" (desktop app) |
| Websites you open | Each site | Web page cards, links | What any visit to that site shares; the site may set its own cookies inside the card | You add a web card or open a link |
| Your browser's speech service | e.g. Google (Chrome), Apple, Microsoft | Read aloud with "This computer's voices" | The text, for some online voices | You use read-aloud with such a voice |

**Only on your computer, nothing sent:** Ollama, LM Studio, Blender, Piper voices, the built-in bridge, computer control's mouse and keyboard.

Each company's own privacy policy and terms apply to what it receives. Check them before you send personal or confidential data.
