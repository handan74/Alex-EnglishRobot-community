# Alex · private English chat

In a connected private chat, try “Keep an eye on new sports cars and tell me only when something changes” or “Send me a space news briefing every Monday at 8 AM.” Check the keywords and schedule, then reply “go ahead” within five minutes. Public searches use Google News, selected feeds and, for background, English Wikipedia. “Use web search” opts into the API provider's search when offered and may cost extra per check. Ask to see your tasks to change or cancel a schedule. Research and summaries depend on network and model support.

A self-hosted, unofficial WeChat and QQ companion for one owner. Alex understands multilingual messages and replies in English. On your computer or a self-hosted server, use an eligible ChatGPT plan or a compatible Chat Completions service. Cloudflare uses an API key. Choose a computer, your own server or Cloudflare Workers. Check authorization, pricing and provider retention before use.

Text chat starts on your selected channel. During setup, opt into photo and raw audio processing separately after each sample passes. The same choices apply to WeChat and QQ. Later checks leave your settings unchanged. Platform transcripts can be processed as text. Chat, polling and storage may cost money. History, learning, scheduled greetings, raw audio, photo analysis, generated media and public web access are opt-in. On Workers, built-in pictures are available on explicit request. Delivery metadata and pending responses are needed for retries.

Windows x64 users can download the self-contained EXE from [Releases](../../releases). The native WinUI 3 client includes its runtimes. Verify the SHA-256 on the release page before launching. The EXE has no Windows publisher certificate. The updater verifies signed releases from GitHub, with Cloudflare as a fallback.

## Connect your own Alex

Install Node.js 24. Open Start.cmd on Windows or run `npm ci --omit=dev` and `npm start`. The local console opens with a single-use URL. Keep the terminal open. Choose WeChat or QQ, select ChatGPT and authorize plan usage in the official browser window or enter your HTTPS service URL, key and model, approve a Hi request, then scan with WeChat or enter QQ bot credentials and pair by private message. Preview is optional. Add the other channel from the same page only with authorization for the same data and administrative access. Both channels use one profile, conversation, vocabulary book, practice history and settings. Enable memory, learning and archiving separately. After setup, open Daily management and approve your own device from the bound private chat. Settings open inside the client. Switch between daily management and setup at the top of the window. Device trust lasts up to 90 days, with one trusted device per bot. Revoke it on the phone or in the client. Cloudflare requires the private HTTPS origin and an updated Worker. Temporary mode forgets device trust on exit.

ChatGPT sign-in saves an opaque host ID and registration mapping. Temporary tokens stay in memory. Persistent mode stores renewable tokens under .alex-local/chatgpt with owner-only permissions, unencrypted. Use the same loopback port on both ends of the SSH tunnel. Usage limits pause model requests until you resume from the console. Sign out to remove the local tokens and request revocation. Opting into persistence saves **unencrypted** credentials and state in .alex-local/console/private.sqlite, restricted to the current OS user.

For a server, install dependencies there with `npm ci --omit=dev` and run `npm run server` in an interactive terminal. Choose the server option in the desktop wizard and provide the host, SSH username and port. The wizard runs system OpenSSH to forward port 47821 on loopback only. Verify the host fingerprint before accepting it and enter credentials only at the OpenSSH prompt in the launcher window. For custom SSH configurations, use an existing tunnel. Confirm the wizard's six digits in the running server terminal within two minutes to grant management access. The current window continues with the chosen platform. After binding, send `/status` in your private WeChat or QQ chat. Keep the server running. Restart a saved instance with `npm run resume`.

In preview and setup, use the searchable model picker or enter a model ID. The connection test checks the list endpoint if the model is blank. With a model it sends one potentially billable Hi and measures the time to receive a full reply from the console host. The OpenAI and Gemini shortcuts fill endpoint addresses only. An API key is still required.

## Local checks

Use Node.js 24. Run `npm ci`, `npm test`, `npm run check`, `npm run test:archive` and `npm run test:voice-worker`. Tests use synthetic data. The installer uses Chinese prompts.

## Optional Cloudflare Workers deployment

Open the console in a fresh folder. Select WeChat → Cloudflare Workers. Click **一键安装部署工具** if prompted. Keep the launcher running while npm installs project dependencies. The dialog checks Wrangler and displays the login options when ready. Sign-in and deployment each require separate actions.

For command-line setup, install the full dependencies with `npm ci`.

Run `npx --no-install wrangler login`, then `npm run setup`. Select your account and type the generated Worker name. Supply an HTTPS API base including its version path, confirm the provider, enter the hidden key and a model ID. This sends a billable “Hi” probe. Scan the code with your own WeChat account. Send `/status` and then a short message. Keep the entire private `.alex-local` folder.

Edit `.alex-local/settings.json` using [the example](settings.example.json). No secrets go in these files. Use `npm run upgrade` for ordinary changes and `npm run setup:model` to change the endpoint, key and chat model together. For updates, extract to a new directory, bring over the private folder, run local checks, verify the target and keep the previous version. Run the same upgrade command from that version to roll back compatible code. This does not undo data writes. A fresh binding starts a separate deployment and cannot restore a different identity's backups.

Daily prompts use Beijing time. Manage schedules, photo and audio input, stickers and QQ voice format in the private settings page. Check model capabilities on the home screen or during setup. Only the explicit test button sends samples. Enable a web page only at a dedicated HTTPS origin you control. Use `/setting` for a single-use link. Keep links, codes, credentials and backups private. QQ requires manual app credentials and owner pairing. Only enable sharing if authorized to use the data on both channels and the web. Revoking access does not erase data already stored. Consider provider retention when deleting local records.

Version 1.0.0 passed local simulations. Real platform delivery is unverified. See the [Chinese guide](GUIDE.md), [privacy notes](PRIVACY.md), [security policy](SECURITY.md), [MIT license](LICENSE) and [dependency inventory](THIRD_PARTY.md).

The Weixin and QQ icons belong to Tencent and are excluded from the project’s MIT license. See [third-party notices](THIRD_PARTY.md) for the sources.

## Managing an installation

The desktop app and authorized source console check for releases on startup. Updates require confirmation. Sign in to Cloudflare to find and link a verified deployment. For linked deployments, keep the original directory for configuration changes.

Use the console to upgrade a verified Worker and configure its private HTTPS origin, AI services, companionship and speaking practice. QQ can be connected manually or through the optional, separately installed Tencent QR component. A lost Worker pairing code can be renewed from the bound WeChat chat with /qqpair before binding. On a computer or server, approve a one-time device challenge in your own private chat or paste the login ticket. Never approve a request from another person.

Voice delivery preferences are per channel. Configure separate API services for media and document extraction if needed. Each service receives the input and any context required for its task and may charge separately. The connection check only requests the model list. A new backup can be restored into an empty space after verifying the original platform identities. Legacy local backups may require their original installation. Temporary data disappears when the process exits. Persistent storage does not start the service at boot.
