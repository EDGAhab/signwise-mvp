# Signwise MVP

AI-reviewed e-signatures, free for validation. Built to test one question: will people trust an AI sidebar to review a contract before they sign it?

## Run

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000

## What it does

- Paste or upload contract text (demo contract included)
- AI sidebar: plain-language summary plus risk flags (unlimited liability, missing termination, vague payment terms, missing IP ownership, and more), each with a one-click suggested fix before sending
- Add signers, send for signature: the document locks and its SHA-256 hash is recorded
- Each signer personally consents and adopts a typed signature; signing is blocked if the document changed after sending
- Completion certificate with signers, timestamps, document hash, and a downloadable signed record with the full audit trail

## Honest limits

- The AI review is a transparent rule-based analyzer that runs locally; no contract text leaves the browser. Production should swap in an LLM with a lawyer-reviewed prompt and clear "not legal advice" framing.
- This MVP records consent, adopted signatures, timestamps, and a hash. Production legal strength needs identity verification, tamper-evident PDF sealing (PAdES), ESIGN/UETA disclosures reviewed by counsel, and record retention.
- Nobody can sign for someone else. "One-click all sign" is implemented as one-click send to all signers; each signer still signs personally.

## Validation plan

1. Put it in front of 10 people who sign contracts (freelancers, small studios, landlords).
2. Watch whether they read the AI summary before signing, and whether risk flags change what they do.
3. Ask the only question that matters: would you sign a real contract here, and what would make you trust it?
4. Track: completion rate, time to sign, fix-apply rate, and trust objections.
