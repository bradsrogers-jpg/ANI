# Ani — private AI companion

A ready-to-deploy Cloudflare **Pages** project with a mobile-friendly chat interface, reference-guided image generation, stored conversation history and editable long-term memory. No third-party API key or npm build step is required.

## 1. Put the project on GitHub

Unzip this package. Upload the **contents** to your existing or new repository's root directory, preserving the folder structure:

```
public/
  index.html
  styles.css
  app.js
  _headers
  _routes.json
functions/
  api/
    [[path]].js
schema.sql
README.md
tests/
.gitignore
```

Do not upload your private reference portrait or passwords to GitHub. You'll upload the picture from Ani's private settings after deployment.

## 2. Deploy through Cloudflare Pages

Open the Cloudflare dashboard → **Workers & Pages** → select your existing Ani Pages project (or create a Pages project connected to GitHub).

Use these build settings:

| Setting | Value |
|---|---|
| Framework preset | None |
| Build command | Leave blank |
| Build output directory | `public` |
| Root directory | Repository root / leave blank |
| Production branch | `main` (or the actual default branch) |

Keep the `functions` folder at the repository root, separate from `public`. This is required for the server-side API. The site must be served over HTTPS for its secure login cookie. Opening the standalone HTML will not enable AI or storage.

## 3. Configure the required bindings

In Cloudflare, create a **D1 database** (Storage & databases → D1) named `ani-memory`. It may initially be empty.

Open Ani's Pages project → **Settings → Bindings → Add**.

| Type | Binding name | Resource |
|---|---|---|
| D1 database | `DB` | Your `ani-memory` database |
| Workers AI | `AI` | Workers AI binding |

Use the production environment for your live site. If you enable preview deployments, either use separate preview resources and secrets or leave previews unconfigured. Ani automatically creates its database tables at the first login. `schema.sql` is included if you'd prefer to initialize them manually.

## 4. Add two encrypted secrets

Open the same project's **Settings → Variables and Secrets → Add** and select **Encrypt** for each of these:

| Secret | What to enter |
|---|---|
| `ANI_PASSWORD` | Your private login password, at least 12 characters; use a unique strong password. |
| `ANI_SESSION_SECRET` | A different random string at least 32 characters long; use a password manager to generate it. |

Do **not** put these values in GitHub, browser JavaScript, or the reference photo. Cloudflare provides them only to the backend function.

After configuring both bindings and secrets, **redeploy** the site from your latest GitHub commit.

## 5. Use Ani

1. Open your deployed HTTPS website and sign in using `ANI_PASSWORD`.
2. Open **Settings → Upload reference image**. Choose a clear image of your own fictional adult character. Ani uses a resized JPEG (up to 500 pixels on its longest side) as the permanent reference.
3. Open **Personality & memory** in Settings if you'd like to customize her conversational style.
4. Chat normally. For example: “Remember that my favorite color is red.” Or ask, “Change into a red jacket at a cozy coffee shop.”
5. The **Visual changes** toggle allows chat to trigger a new scene when the AI recognizes a direct visual request. To generate manually, use **Change her look → Generate scene**.
6. Toggle **Voice** to read replies aloud, or choose **Read aloud**. Some mobile browsers require a user tap before playing speech.
7. Your original reference, latest generated scene when small enough, personality, messages, and compact memory summary are saved privately in D1 and restored across sessions on the same deployment.

## Defaults and free-tier guardrails

The project defaults to these Cloudflare-hosted models:

- Conversation: `@cf/meta/llama-3.1-8b-instruct`
- Reference-based image generation/editing: `@cf/black-forest-labs/flux-2-klein-4b`
- Output image size: 512 × 768 pixels.
- App limits: up to **40 chat requests and 8 image requests per UTC day**. The counters reserve a use before each AI call, including a failed AI call. This reduces accidental overspending but is not a dollar-based spending cap.

Keep the Cloudflare **Workers Free** plan to avoid paid compute charges; its available AI allowance, model eligibility and request volume are governed by Cloudflare. If your free allotment is exhausted, the app may stop generating until the next reset. Other Cloudflare account usage can consume the same allowance.

The following are optional **nonsecret** environment variables if you need different limits or compatible models:

| Variable | Default |
|---|---|
| `ANI_DAILY_CHAT_LIMIT` | `40` |
| `ANI_DAILY_IMAGE_LIMIT` | `8` |
| `ANI_CHAT_MODEL` | `@cf/meta/llama-3.1-8b-instruct` |
| `ANI_IMAGE_MODEL` | `@cf/black-forest-labs/flux-2-klein-4b` |

Only substitute a compatible model: the chat endpoint expects a text response or a chat-completion response; the image endpoint expects multipart reference-image editing and a base64 image response. Do not switch automatically to a model that requires paid billing.

## Privacy and limitations

- This version is for **one private user**, not a multi-user service. Anyone who knows the login password shares the same conversation, memory and reference photo.
- The API verifies a signed, secure, HTTP-only session cookie and rejects cross-origin POST requests. Login attempts are rate-limited. To invalidate all active sessions, rotate `ANI_SESSION_SECRET` and redeploy. For additional protection, enable Cloudflare Access if desired.
- AI-generated images use the *original* pinned reference on every render, not the prior output. This reduces identity drift but does not guarantee pixel-perfect facial or body consistency.
- The model receives the recent conversation, the editable memory summary, and personality context. All messages are stored, but the AI does not resend the entire historical database on each turn. Recall is not perfect. You can correct or remove facts in Settings.
- Conversations and reference images are sent to Cloudflare AI when needed to process requests. They are stored in D1, not in GitHub, and are not end-to-end encrypted by this app. Avoid entering passwords, personal identification documents, or other sensitive data.
- Generated images larger than the database's per-record size limit are shown for the current session but not stored across refreshes. The app reports this when it happens.
- No Perchance integration is used, because there is no verified official external Perchance API suitable for this deployment.
- Browser text-to-speech supports available system voices; actual speech quality and playback differ by device.
- The models may reject certain prompts or produce imperfect images. No image is included or generated until you provide your own reference portrait and use the app.

## Troubleshooting

- **Setup incomplete:** Check the `DB` binding and both encrypted secrets. Make sure you configured Production, then redeployed.
- **AI setup required:** Add the Workers AI binding named exactly `AI` and redeploy.
- **API returns 404:** Check that the repo root contains `functions/api/[[path]].js` and that the build output directory is `public`. Deploy through Pages Git integration.
- **Request failed:** Check Pages Function logs and current Workers AI model availability. The supplied backend contains no automatic switch to a paid provider.
- **Daily limit reached:** Wait until the next UTC day. The Cloudflare account may hit its own free allocation before the app counter does.
- **Reference won't load:** Choose a JPEG or PNG from your device, preferably a well-lit, clear portrait.

## Validation

The JavaScript source was syntax-checked. The local API test suite exercises authentication, cross-origin blocking, request limits, reference upload and multipart construction, database-driven memory, history, image state, scene reset, and logout using SQLite and a mocked AI binding. It does not generate live images or contact your actual Cloudflare account. To rerun with Node.js 24:

```sh
node tests/api.test.mjs
```

## Official documentation

- Pages bindings: https://developers.cloudflare.com/pages/functions/bindings/
- Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- FLUX.2 Klein reference-image API: https://developers.cloudflare.com/changelog/post/2026-01-15-flux-2-klein-4b-workers-ai/
- D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
