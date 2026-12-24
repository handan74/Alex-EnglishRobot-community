# Alex changelog

## 1.0.0 · 2026-12-24

First stable release. The Windows x64 client uses native WinUI 3 controls with embedded runtimes. Setup and daily management share one application. Choose a light, dark or system appearance, six accent palettes or a custom color.

- Switch robots from the name in the sidebar. Review the active model, connection status, costs and usage charts.
- Scroll through combined WeChat and QQ history, filter by date or channel and manage shared memory.
- Run diagnostics, configure individual capabilities and verify a device in private chat.
- Export or restore encrypted backups with local password validation, verification and save feedback.
- Desktop, Worker and self-hosted packages share version 1.0.0. Updates check signatures before installation.

## Development history before 1.0.0

- RC.40 lowers the encrypted-backup password minimum to six characters across the client and robot validation. Robot switching now uses an in-place Flyout under the name, with deployment labels and quick sign-in/setup actions. Sidebar, pane, and content transitions use lightweight non-blocking easing animations.

- RC.39 adds right-aligned memory and archive switches. Keep confirmation for sensitive changes and restore the previous state on cancellation.
- Select the robot name or the compact sidebar icon to switch bots. Remove the redundant lower sidebar shortcut. The first-run guide distinguishes new installations, saved robots, temporary sign-in and trusted devices.
- Validate backup passwords and verification codes before submission. Show save progress and the destination path, allow a second location choice, and offer the Downloads folder if the picker cannot open. Add an encrypted file round trip to the Windows checks.

- RC.38 shows six capability cards with actionable diagnostics. Review the latest seven days of aggregate service results on an authorized cloud instance, inspect channel preferences, and distinguish prior activity from a live sample test.
- Configure one media route at a time, then recheck it. Existing linked Workers keep their protected settings and show deployment-specific guidance. First-run checks stop after a failed chat sample. Unchanged successful samples can be reused for five minutes during repair.

- RC.37 loads older chat messages as you scroll up. Reading a search result in context also loads newer messages as you scroll down. The list keeps the visible message in position and merges duplicate date headings.
- Collapse the sidebar to icons and restore the previous layout on launch. Show progress during setup, diagnostics, updates and data operations. Remove the example workspace from the app.
- Use the current bot's runtime model on a computer or paired server when usage reports omit it. Cloudflare users can check their Worker version from the dashboard and confirm an upgrade separately.

- The RC.36 local Windows build uses WinUI 3 for setup and daily management. Add model checks, trial conversations, private device approval, QR pairing, bot management and local, SSH and Cloudflare deployment flows. The client reuses the RC.35 runtime and its existing data directory.
- Restore the conversation timeline with chat bubbles, platform labels, date groups, calendar lookup, highlighted results, surrounding messages and saved media. Add usage details, channel preferences, companion settings, vocabulary and speaking practice.
- Add native file pickers, verified exports, encrypted backups, recovery into a separate space, tray controls and verified update checks. The mobile web interface stays available. See [Windows validation](windows-winui/RESULTS.md) for test scope.

- Open Daily management on a dashboard with model usage, charges and connection status. Keep the sidebar when browsing memory, profile and backups. Preserve unsaved profile edits between views and coalesce concurrent reads. RC.35 remains the archived final WebView2 build.
- Merge the two server routes, keep the active robot border visible on hover and split news preferences into twelve sections. Additional public search topics require separate opt-in.

- Plan research and reminders in private chat. Preview public terms, confirm on either linked channel, track new developments or schedule sourced briefings. Optional provider search requires explicit consent. Existing direct reminders continue to work.

- Play the fixed MP3 sample from the feature check, choose an independent voice, and see the last speech delivery stage for each channel. Expanded English and Chinese requests work in desktop and server mode.
- Manage existing servers over SSH. Pause an instance, retain it for later or confirm permanent removal after a scoped preview. Guard linked deployments and shared resources.

- Offer separate photo and audio permissions after successful setup checks. Reuse unchanged passing results during a short repair session. Show the latest live check in daily management.

- Give each robot a management name and show its hosting type on the card and dashboard. Renaming keeps the chat persona and deployment intact.

- Put diagnostics next to the guide and updates. Switch directly between daily management and setup. Keep the platform bar in setup and show pending QQ pairing in daily management.

- Fix WeChat and QQ setup buttons on configured installations. Add an independent robot or return to the current connection, and switch between robots without replacing the original configuration.

- Fix device approval in WeChat and QQ private chats. Only standalone text commands qualify. Keep them out of storage and model requests.
- Show the remaining approval time and allow retries after expiry. Workers running RC.27 or earlier need an upgrade for device approval. One-time links still work.
- Keep one update button in the header. Show the linked Cloudflare deployment and production version until dismissed, with retry and sign-in options on failure.

## 0.6.3-rc.27 · 2026-12-22

- Open the daily console after setup and move setup to the overflow menu. Manage settings, profile, chat history and memory in the client.
- Approve one trusted device through the owner's private conversation and revoke it from the client or the phone. Keep separate phone and desktop sessions and existing verification for sensitive actions. Upgrade older Workers to use device trust.

## 0.6.3-rc.26 · 2026-12-22

- Check GitHub first and fall back to Cloudflare for both Windows and source updates. Validate the signed release and file hashes before installation. This build includes the offline changelog and Cloudflare media detection fixes.

## 0.6.3-rc.24 · 2026-12-22

- View signed release notes before installing an update. The desktop and server consoles also include recent version history, available even when the update service is offline.

## 0.6.3-rc.23 · 2026-12-22

- Linked Cloudflare deployments now show the default Workers AI speech and image models when the AI binding is present and no override exists. Disabled and hidden settings are handled separately. Checking configuration does not generate media.

## 0.6.3-rc.22 · 2026-12-21

- Windows now declares its .NET Framework target so update checks can use system TLS. If an older client cannot connect, exit via the tray and open the new EXE once.

## 0.6.3-rc.21 · 2026-12-21

- Check the connected deployment and client together. Confirm once to update a linked Worker or paired server, with version checks and separate failure reporting.

## 0.6.3-rc.20 · 2026-12-21

- Update checks and signed packages now use the renamed community repository. Older clients require a one-time manual upgrade. Existing local settings and data directories stay in place.

## 0.6.3-rc.19 · 2026-12-21

- Discover verified Cloudflare deployments after login and remember the selected Worker without overwriting settings. Upgrades require separate confirmation.
- Open daily management for saved local and connected server installations.
- Check for signed releases on startup. Prompt only for available updates and leave installation to the user.

## 0.6.3-rc.17 · 2026-12-21

- Put feature checks next to WeChat and QQ on the home screen. Check the trial model before binding, review the actual setup separately, or inspect the running bot. Opening the dialog does not send model requests.
- Simplified the getting-started guide to settings and connection checks. Task and word-book prompts now give conversational examples. Existing commands remain compatible.
- Added QQ voice note or MP3 selection in private settings. The preference survives restarts and leaves WeChat delivery unchanged.

## 0.6.3-rc.16 · 2026-12-21

- Added feature checks during setup and from the management screen. Local and self-hosted consoles can run a single confirmed batch of synthetic tests for chat, speech synthesis, drawing, vision, audio input and vocabulary PDF extraction.
- Show channel readiness and settings separately from model results. Cloudflare checks identify the installation and saved configuration, with copyable private-chat steps to verify delivery.
- Try the main API model first and let users apply successful media routes, add dedicated services, or continue in text-only mode before first binding. Existing credentials and preferences stay in place when checking. No automated paid tests or platform messages.

## 0.6.3-rc.15 · 2026-12-21

- The Windows desktop app now offers manual update checks, signed release notes, download progress and a restart prompt. The first update-capable build must be installed manually. No startup registration or background checks.
- The same update center supports Cloudflare upgrades to the installed console version and signed source updates for local Node.js and self-hosted servers. Worker identity and active revision are checked before deployment and verified afterwards. Server management uses the existing SSH tunnel.
- Updates retain saved local data. Restarting the desktop app ends temporary sessions. In-memory server sessions block a service reload.

## 0.6.3-rc.14 · 2026-12-21

- Adds shared one-time, daily and weekly reminders, rescheduling, cancellation and task history via /tasks. Times use Beijing time. The bot responds only after the schedule and response have been checkpointed.
- Adds /words schedule 08:00 21:00 for morning study and evening review independent of check-ins. Existing schedules are unchanged until requested. Empty or paused books and missed reviews are explained in the task list.
- Retries explicit platform refusals at most twice within the delivery window. Unconfirmed sends are never automatically replayed. Tasks stay in the active space and are excluded from portable backups.
- Adds a desktop guide for tasks. Trial chats cannot schedule actions. Translations of reminder labels may use the configured chat model.

## 0.6.3-rc.13 · 2026-12-21

- Adds a Chinese quick-start guide to the home screen and private chat instructions after pairing, with copy buttons and separate sign-in steps for computers, servers and Cloudflare.
- Adds an English /help command to WeChat and QQ, linked from /status. It works without a model request or a new login ticket. Trial chat explains where to use real commands.

## 0.6.3-rc.12 · 2026-12-20

- Fixes empty media fields, disabled PDF and image errors, storage notices and file recipients. Adds opt-in API connections for audio, vision, speech, images and PDF extraction.
- Separates actual channels from shared data. Supports single-channel practice and check-ins, per-channel speech, cross-channel vocabulary previews, batched web imports and custom names.
- Checks original platform identities on restore, including same-account reinstalls and adding a channel. Preserves original spaces, verification and legacy installation checks.
- Adds optional QQ QR setup, recovery of unclaimed Worker pairing codes, local device approval and same-account credential refresh.
- Adds verified Worker management, asynchronous CLI execution, interrupted setup recovery, dependency repair and browser regression checks. No personal deployment is included.

## 0.6.3-rc.11 · 2026-12-20

- Adds a three-step server wizard with automatic loopback forwarding through system OpenSSH, connection checks, cancellation and an existing-tunnel option. Server credentials stay with OpenSSH.
- Continues in the same window after a two-minute terminal approval. The selected platform and public persona choices carry over to a new installation. Existing server settings take precedence.
- Shows the status message in a dedicated WeChat or QQ chat bubble after binding. Server instructions contain only server commands.

## 0.6.3-rc.10 · 2026-12-20

- Separates server installation, local SSH tunneling and browser pairing. Each block has one Copy button. Installation and startup are copied together with the line break preserved. The guide explains how to resume a saved installation after a restart.
- Adds copy actions for status checks, private login, the deployment target and signing back in after switching backup spaces. QQ pairing uses the current code. The console selects the text for manual copying when clipboard access fails.

## 0.6.3-rc.9 · 2026-12-20

### Before you connect

- The trial, WeChat and QQ setup, and runtime settings now list OpenAI's ChatGPT plan restrictions before sign-in and link to the official documentation. Adding a second channel shows the same notice when it inherits the account.
- In this mode Alex can read existing voice transcripts. Original audio, pronunciation feedback, speech synthesis, video input and image generation are unavailable. Image understanding depends on the selected model and settings.
- Choose API Key and configure compatible services for listening, speech or image generation. Separate charges may apply. Reaching a plan limit pauses model requests without switching payment methods.

### Console and packaging

- Replaced the hand-drawn WeChat and QQ buttons with the original platform icons. Both images are embedded locally. Their sources and separate rights are listed in [third-party notices](THIRD_PARTY.md).
- Removed decorative arrows from setup, preview and account controls. Model pickers retain their expand buttons. Desktop and narrow layouts keep the platform icons and labels centered.
- Confirmed the notices and model switching in simulated browser sessions. Real ChatGPT authorization remains unverified. A live request for public signing keys returned HTTP 403 on the test network.

## 0.6.3-rc.8 · 2026-12-20

- Adds Sign in with ChatGPT for preview, local and self-hosted console sessions, with separate account registrations, model discovery, token renewal and revocation.
- Streams eligible Responses requests for both channels. Explicit plan limits pause inference until manual resume. Cloudflare deployments continue using API keys.
- Adds simulated login, consent, restart, dual-channel, failure and usage-limit tests. Real-account verification is pending.

## 0.6.3-rc.7 · 2026-12-20

- Replaces native model menus in preview and setup with a theme-aware, searchable picker that also accepts manual IDs.
- Adds OpenAI and Gemini endpoint shortcuts and optional list or chat latency checks. Chat probes send one Hi and discard the reply.
- Lists Cloudflare Workers first with a recommendation and a note about free plan limits and separate model charges.

## 0.6.3-rc.6 · 2026-12-20

- Adds one-click installation of deployment tools in the Cloudflare Workers dialog. The console checks Wrangler, tracks installation across dialog closes and supports retries without restarting.
- Requires a local management session and matching release dependency files. Installation runs with fixed arguments and lifecycle scripts disabled. Cloudflare sign-in and deployment remain separate user actions.

## 0.6.3-rc.5 · 2026-12-20

- Adds a loopback browser console with model selection, WeChat QR sign-in, QQ private pairing, service controls and SSH tunnel access. Supports a fresh Cloudflare deployment with explicit target confirmation.
- Uses one companion per installation. Additional channels require informed authorization and share enabled memory, archive, study progress, profile and settings. The archive remains opt-in. Legacy installations keep their existing access boundaries.
- Adds SQLite-backed private pages, optional media and PDF models, operational summaries and manual backup and restore on self-hosted Node.js. Memory-only by default. Persistent files are access-restricted and unencrypted.

## 0.6.3-rc.4 · 2026-12-20

- Puts WeChat and QQ setup at the top of the client. Labels optional preview sessions before and after connecting and shows platform-specific instructions.
- Adds standalone QQ text messaging on desktop and self-hosted Node.js, with owner pairing, optional persistence and a separate restart command. No WeChat login is required for this path.
- Reuses the QQ gateway and isolates channel credentials and state. Tests cover synthetic gateway events, shutdown, expired pairing, unauthorized senders and restart.

## 0.6.3-rc.3 · 2026-12-20

- Adds a standalone Node.js 24 WeChat text runner for desktops and self-hosted servers. Outbound polling requires no inbound ports, Workers tooling or cloud account.
- Defaults to in-memory operation. Explicit SAVE consent enables restricted, unencrypted SQLite storage and single-process restart support.
- Separates browser guidance into three deployment choices and keeps the full optional Cloudflare workflow.

## 0.6.3-rc.2 · 2026-12-20

- Adds a Windows launcher and a loopback-only browser client for real, user-supplied Chat Completions models. Disconnect clears the local session.
- Adds an optional English chat name, three tones and four English levels. Saving writes only these preferences to the installation settings.
- Keeps deployment, account authorization and pairing separate from local chat. Extends tests for local sessions, configuration isolation and model requests.

## 0.6.3-rc.1 · 2026-12-20

- Introduces a standalone source distribution with no installation history or private assets. Adds an original illustrated cat, four reaction images and pixel lettering.
- Starts with owner-only WeChat text chat. Exposes opt-in history, learning, reminders, media, QQ, a private web page, speaking practice, encrypted backup and usage summaries.
- Separates initial pairing, guarded upgrades, provider changes and fresh installations. QQ uses manual app credentials.
- Adds offline CLI and privacy tests, local Worker simulations, setup guides and a dependency inventory.

Release candidate only. Verify live platform delivery separately.
