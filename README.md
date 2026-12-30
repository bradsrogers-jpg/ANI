# Ani — private AI companion

A ready-to-deploy Cloudflare **Workers** project with a mobile-friendly chat interface, reference-guided image generation, stored conversation history and editable long-term memory. Cloudflare Workers AI handles both chat and image editing by default. No npm build step is required.

## 1. Put the project on GitHub

This package is configured specifically for your existing Cloudflare Worker **ani** at

https://ani.brad-s-rogers.workers.dev

Upload the extracted contents to the root of your existing GitHub repository.

If you already uploaded the previous Ani AI package, you only need to add the two new root-level files, `worker.js` and `wrangler.toml`. The previous `functions/api/[[path]].js` and `public/` directory must stay in their existing locations. You may delete the old `public/_routes.json`, which was only used by Pages.

If there is another Wrangler configuration at the repo root (such as `wrangler.jsonc`), remove it or ensure your deploy command explicitly selects `wrangler.toml`.

Do not upload your private reference photo or your passwords to GitHub.

## 2. Deploy through your existing Cloudflare Worker

Go to **Workers & Pages → ani → Settings → Builds** and connect your GitHub repository if it is not already connected. Set:

| Setting | Value |
|---|---|
| Root directory | Repository root (blank or `/`) |
| Build command | Leave blank |
| Deploy command | `npx wrangler deploy --config wrangler.toml` |
| Production branch | `main` or your actual default branch |

Cloudflare Workers uses the `assets.directory = "./public"` setting from the Wrangler config to serve the website. The Worker entry point forwards `/api/*` requests to Ani's existing API. No separate Pages project or Pages build output setting is necessary.

If you deploy from your computer instead of GitHub, authenticate with Wrangler and run:

```sh
npx wrangler deploy --config wrangler.toml
```

## 3. Database and AI bindings are already configured

`wrangler.toml` identifies your existing D1 database named `animemory` and binds it as `DB`. It also creates the Workers AI binding as `AI`. You do not need to use the failing binding dialog. The database ID is a resource identifier rather than a login password or API key.

Ani creates the necessary SQL tables the first time you sign in. No manual schema setup is required.

## 4. Configure encrypted secrets

Open your Worker **ani → Settings → Variables and Secrets**, select **Add**, and select the **Secret** type:

| Secret | What to enter |
|---|---|
| `ANI_PASSWORD` | Your own strong password, at least 12 characters. |
| `ANI_SESSION_SECRET` | A different random string with at least 32 characters. |

Never add secret values to your GitHub repository or to `wrangler.toml`. If the dashboard fails to save the secrets, use Wrangler's interactive prompt from the repository root:

```sh
npx wrangler secret put ANI_PASSWORD --config wrangler.toml
npx wrangler secret put ANI_SESSION_SECRET --config wrangler.toml
```

Set any optional usage variables in the dashboard; the configuration uses `keep_vars = true` to retain dashboard variables.

Redeploy the latest commit, then open your Worker URL and sign in.

## 5. Use Ani

1. Open your deployed HTTPS website and sign in using `ANI_PASSWORD`.
2. Open **Settings → Upload reference image**. Choose a clear image of your own fictional adult character. Ani uses a resized JPEG (up to 500 pixels on its longest side) as the permanent reference.
3. Open **Personality & memory** in Settings if you'd like to customize her conversational style.
4. Chat normally. For example: “Remember that my favorite color is red.” Or ask, “Change into a red jacket at a cozy coffee shop.”
5. In **Change her look**, describe the scene and select **Generate scene**. Turn on **Visual changes** to let direct requests in chat trigger scene generation with the pinned portrait.
6. Toggle **Voice** to read replies aloud, or choose **Read aloud**. Some mobile browsers require a user tap before playing speech.
7. Your original reference, latest generated scene when small enough, personality, messages, and compact memory summary are saved privately in D1 and restored across sessions on the same deployment.

## Defaults and free-tier guardrails

The project defaults to these providers and models:

- Conversation: Cloudflare Workers AI, `@cf/google/gemma-4-26b-a4b-it`.
- Reference-based image generation/editing: Cloudflare FLUX.2 Klein 9B with the pinned original image.
- Requested output image size: 512 × 768 pixels.
- App limits: **40 chat requests per UTC day by default, with no app-imposed daily image cap**. The image counter tracks generation attempts.

Keep the Cloudflare **Workers Free** plan to avoid paid compute charges; its available AI allowance shared by chat and images, Worker and D1 quotas, model eligibility and request volume are governed by Cloudflare. If your free allotment is exhausted, the app may stop working until the next reset. Other Cloudflare account usage can consume the same allowance.

The following are optional **nonsecret** environment variables if you need different limits or compatible models:

| Variable | Default |
|---|---|
| `ANI_DAILY_CHAT_LIMIT` | `40` |
| `ANI_CHAT_MODEL` | `@cf/google/gemma-4-26b-a4b-it` |
| `ANI_IMAGE_MODEL` | `@cf/black-forest-labs/flux-2-klein-9b` |

`ANI_DAILY_IMAGE_LIMIT` is no longer used. Only substitute a compatible model: the chat endpoint expects a text response or a chat-completion response. The Cloudflare image model must support multipart reference editing and a base64 response. ANI does not automatically switch to a different provider or a paid model.

## Privacy and limitations

- This version is for **one private user**, not a multi-user service. Anyone who knows the login password shares the same conversation, memory and reference photo.
- The API verifies a signed, secure, HTTP-only session cookie and rejects cross-origin POST requests. Login attempts are rate-limited. To invalidate all active sessions, rotate `ANI_SESSION_SECRET` and redeploy. For additional protection, enable Cloudflare Access if desired.
- AI-generated images use the *original* pinned reference on every render, not the prior output. This reduces identity drift but does not guarantee pixel-perfect facial or body consistency.
- The model receives the recent conversation, the editable memory summary, and personality context. All messages are stored, but the AI does not resend the entire historical database on each turn. Recall is not perfect. You can correct or remove facts in Settings.
- Cloudflare processes chat messages, image references and scene prompts. Use only fictional adult references and follow the model terms. Images and conversations saved by ANI are stored in D1, not in GitHub, and are not end-to-end encrypted by the app. Avoid entering passwords, personal identification documents, or other sensitive data.
- Generated images larger than the database's per-record size limit are shown for the current session but not stored across refreshes. The app reports this when it happens.
- No Perchance integration is used, because there is no verified official external Perchance API suitable for this deployment.
- Browser text-to-speech supports available system voices; actual speech quality and playback differ by device.
- The models may reject certain prompts or produce imperfect images. No image is included or generated until you provide your own reference portrait and use the app.

## Troubleshooting

- **Setup incomplete:** Check the `DB` binding and both encrypted secrets. Make sure you configured Production, then redeployed.
- **AI setup required:** Add the Workers AI binding named exactly `AI` and redeploy.
- **API returns 404:** Check that the repository root contains `worker.js`, `wrangler.toml`, and `functions/api/[[path]].js`, and use the correct deployment command. Deploy using the Worker Git integration and the specified Wrangler configuration.
- **Request failed:** Check Worker logs and current AI model/provider availability. The supplied backend contains no automatic switch to a paid provider.
- **Daily limit reached:** The app’s chat limit resets at the next UTC day. Image generation has no app-imposed daily limit. Cloudflare quotas still apply.
- **Reference won't load:** Choose a JPEG or PNG from your device, preferably a well-lit, clear portrait.

## Validation

The local API suite uses SQLite and a simulated Workers AI binding to test sign-in, request limits, reference uploads, scene generation, chat, memory, resets and logout. It does not contact Cloudflare. Run it with Node.js 24.

```sh
node tests/api.test.mjs
```

## Official documentation

- Worker static assets: https://developers.cloudflare.com/workers/static-assets/binding/
- Worker configuration: https://developers.cloudflare.com/workers/wrangler/configuration/
- Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/
- FLUX.2 Klein reference-image API: https://developers.cloudflare.com/changelog/post/2026-01-28-flux-2-klein-9b-workers-ai/
- D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
