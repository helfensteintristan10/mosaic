# Legal documents: status and open points

These documents were written to match what the Mosaic software actually does (checked in the code on 2026-12-17). **They are drafts and have not been reviewed by a lawyer. Do not call Mosaic "GDPR compliant" or "legally compliant" until a qualified lawyer has reviewed them.**

| File | Shown in the app | Version |
|---|---|---|
| [PRIVACY.md](PRIVACY.md) | Welcome screen, Settings → Privacy | 2026-12-17 |
| [TERMS.md](TERMS.md) | Welcome screen, Settings → Privacy | 2026-12-17 |
| [THIRD-PARTIES.md](THIRD-PARTIES.md) | Welcome screen, Settings → Privacy | 2026-12-17 |
| [DATA-PROCESSING.md](DATA-PROCESSING.md) | Welcome screen, Settings → Privacy | 2026-12-17 |

When the Terms or Privacy Policy change, update `TERMS_VERSION` in `app.js` (and the versions above): every user is then asked to accept again.

## Needs a qualified lawyer before public release

1. **Operator details** in all documents: name, address, country, contact email (marked `[Operator name]`, `[address]`, …). An imprint may also be required in your country.
2. **Controller role:** whether the operator is a data controller at all when no data reaches them (PRIVACY.md §1), and whether "subprocessor" and a DPA apply (THIRD-PARTIES.md, DATA-PROCESSING.md).
3. **Legal bases** (PRIVACY.md §4) and the treatment of the optional model and update checks (consent vs. legitimate interest).
4. **International transfers** to services in the USA and elsewhere (PRIVACY.md §5).
5. **Limitation of liability** (TERMS.md §8): what may be limited in each country where Mosaic is offered, and the amount.
6. **Governing law, jurisdiction, license** (TERMS.md §4, §9).
7. **Minimum age** (PRIVACY.md §9) and the **supervisory authority** to name (PRIVACY.md §8).
8. **Unencrypted API keys** on the device: whether to disclose more, or encrypt them.
9. **Proof of acceptance:** acceptance is stored only on the user's device (there is no server), so the operator cannot prove it. Check whether that is enough for your use.
10. **Third-party links** in Settings → Privacy (ChatGPT, Claude, Gemini data settings): check they are current.
