# Information for business customers (data processing)

**Version 2026-12-17** · **Draft, not legal advice. [review]**

## Do you need a Data Processing Agreement (DPA) with us?

Probably not, because **we do not process personal data on your behalf**. Mosaic runs entirely on your own devices. We run no server for it, and no data you enter in Mosaic reaches us. A DPA under GDPR Art. 28 is needed when a provider processes personal data on your behalf; with Mosaic, that does not happen with us. **[review: a lawyer should confirm this for your setup]**

## Who you do need agreements with

The services you connect Mosaic to **do** process the data you send them. If your company sends personal data through Mosaic, it needs a DPA (or equivalent) **with each of those services directly**, for example:

- OpenAI: data processing addendum for the API
- Anthropic: data processing addendum for the API
- Google: Cloud / Gemini API data processing terms
- OpenRouter, ElevenLabs and any other provider you use: their DPA, if they offer one

The list of services and what each receives is in [Third-party services](THIRD-PARTIES.md).

## Settings that help companies

- Use **API keys** rather than personal consumer subscriptions for company data.
- Turn off optional connections in Settings → Privacy if your policy requires it.
- Use local models (Ollama, LM Studio) for data that must not leave your computers.
- Mosaic stores API keys **unencrypted** on each device; protect devices accordingly.

If, after review, your organization still needs a signed agreement with us, contact **[email]**.
