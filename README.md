# mCORE - Mail Carrier Operational Resource & Encyclopedia

[**Live App**](https://mailman-sam.github.io/mcore/) · [**Wiki**](https://github.com/mailman-sam/mcore/wiki) · [**Privacy Audit**](https://mailman-sam.github.io/mcore/#privacy) · [**Releases**](https://github.com/mailman-sam/mcore/releases)

> **mCORE is currently at v2.0.19.**
>
> A free, privacy-focused, open-source web app for USPS mail carriers. **Built by a carrier, for carriers.** No login. No tracking. No ads. Works offline. Every byte of your data lives in your browser and never leaves your device — and you can verify it yourself on the [Privacy Audit page](https://mailman-sam.github.io/mcore/#privacy).
>
> ### What's been added since v2.0.0
>
> | Version | Headline change |
> |---|---|
> | **v2.0.19** | **Voice: speech-to-text, tamper check and optional protection**: on-phone transcripts (Quick, Balanced or Best model, downloaded once, then offline), one-tap labels with history, a hash-chained tamper check, a printable steward packet per day, and optional passphrase encryption with a recovery code. |
> | **v2.0.18** | **mCORE Voice**: a separate one-tap voice recorder with its own home-screen icon. Saves time and GPS with every note, recovers recordings if the app is closed, backs up through your phone's share menu. |
> | **v2.0.17** | **Stop renaming** — pencil-icon inline rename on the Forwards-tab group headers. Call stop 23 "Allen Apts" or stop 34 "Latigo Section." Route position never changes; the label is yours. |
> | **v2.0.16** | **Grandfathered label honesty** — pre-event-log records are visibly tagged in the History view, never silently labelled as fresh creations. |
> | **v2.0.15** | **Route Forward Manager event log + History view** — every change to a forward (create, edit, inactivate, reactivate, delete) writes an append-only event. The edit form has a History panel showing the chronological audit trail per forward. Foundation for future device sync. |
> | **v2.0.14** | **agents.json + Schema.org JSON-LD** — first carrier tool to ship a hand-rolled agent-discoverability manifest plus structured metadata for search engines. Footer restructured into two clean rows so links never get truncated on narrow phones. |
> | **v2.0.13** | **Verifiable Privacy Mode** — the `/#privacy` page wraps `window.fetch` and shows a live audit of every network request the app makes. Sent off-device: always 0. The page tells you how to verify the audit is honest using your browser's own DevTools. |
> | **v2.0.10** | **Auto-inactivate on expiry** — when a forward's expiration date passes, mCORE moves it to inactive on the next app load. Tagged "Expired" so the Recently Inactive widget tells you what just rolled off your route. |
> | **v2.0.8** | **CSS modularization** — `style.css` (2,333 lines) split into 5 feature files for maintainability. |
> | **v2.0.x** | Resources page rebuilt with 4 featured tool cards · tool-badge registry · enhanced AI-OCR prompt that handles single stickers, multiple loose stickers, pink cards, handwritten cards, and mixed cards · sitemap expanded · Wiki link in footer · Privacy link in footer. |

## Project Overview

mCORE is a minimalist, streamlined, and modern web application designed to be a functional and user-friendly resource for mail carriers. Built by a mail carrier, for all mail carriers, it provides essential tools and information to help manage schedules, understand pay periods, and quickly reference postal acronyms and resources.

This application is completely free, open-source, and committed to user privacy: it collects no user data, serves no ads, and has no affiliation with USPS or any union.

---

## Key Features

mCORE is packed with features designed to make a mail carrier's job a little easier. Here’s a detailed look at what the application can do.

### Core Features

* **Live USPS Time Clock:** A sleek, live-updating display in the header shows the current date, standard 24-hour time (with seconds), and the special USPS time (24-hour with minutes in hundredths), all based on the user's local timezone.

* **Dynamic Calendar:** A fully interactive calendar that displays carrier-specific schedules, holidays, and other important events.

* **Customizable Rotating Schedules:**
    * **Color Schedule:** Highlights non-service days for all six carrier color codes (Black, Yellow, Blue, Green, Brown, Red).
    * **Letter Schedule:** Input a custom letter-based rotation (e.g., A, B, C) that appears directly on the calendar days.
    * **T6 Route Rotation:** Enter your 5-route T6 string, and the calendar will display which route is scheduled for each day based on the official 42-day cycle.

* **Advanced Color Customization:** Take control of the calendar's appearance by customizing the name, background color (using HSL sliders), and font color for each of the six carrier color codes.

* **Event Highlighting & Filtering:** Automatically displays Federal Holidays, seasonal changes, Daylight Saving Time, paydays, and other events. A responsive control panel allows you to toggle the visibility of different event types and adjust the opacity of event background images.

* **NALC Pay Period Overlays:** Displays the official NALC pay period and week number (e.g., "5-1", "5-2") directly on the calendar for easy grievance documentation and scheduling. Automatically calculates past and future dates without manual updates.

* **Route Forward Manager:** A complete digital tracker for USPS forwarding stickers (PS Form 3982). Replaces the binder of pink cards.
    * **Dashboard leads with Expiring Soon** as a color-coded headline card (green / amber / red) so you can glance once and know if anything needs attention on the route.
    * **Auto-inactivate on expiry.** When a forward's expiration date passes, mCORE moves it to Inactive automatically on the next app load and tags it "Expired" in the Recently Inactive widget.
    * **History view per forward.** Every change is logged. Open any forward in edit mode and expand the History panel to see the chronological audit trail — every edit, every inactivation, every reactivation, when and what changed.
    * **Stop renaming.** Click the pencil icon next to any stop's group header to rename it ("Allen Apts", "Latigo Section", whatever you actually call it). The route position is preserved; only the label changes.
    * **Search, filter, group by CBU stop.** JSON import/export for backup and device migration.
    * **AI-OCR bulk import** from sticker photos. The built-in prompt handles single stickers, multiple loose stickers, pink cards with stickers, **handwritten pink cards**, and mixed cards. Paste the prompt into any AI chatbot, paste the result back. Done.
    * **Every record stays on your device.** Verifiable on the [Privacy Audit page](https://mailman-sam.github.io/mcore/#privacy).

* **mCORE Voice, one-tap notes:** Its own home-screen icon. Tap it and it starts recording right away; tap STOP and the note is saved with the time and a GPS reading from when you started and another from when you stopped. Built for documenting delays, instructions and route conditions the moment they happen, without digging through menus.
    * **One tap from the home screen.** No second button. Tapping the icon while the app is already open starts a new recording. Long-press the icon for Record or My notes (Android).
    * **Nothing is lost.** Audio is written to storage every second, so a dead battery or a killed app still leaves the recording; it is recovered the next time you open Voice.
    * **My notes, grouped by day.** Each day is a collapsed section with the number of notes and total time. Play, download, map or delete each note.
    * **One-tap labels.** After STOP, tap Delay, Instruction, Safety or Route note, or type a few words. Changing a label later keeps the earlier versions.
    * **Tamper check.** Every save, label, transcript and delete goes into a hash-chained log on the phone. My notes shows whether anything was changed after it was saved.
    * **Steward packet.** One page per day, ready to print or save as PDF: times, lengths, locations, labels with their history, transcripts, deletions and the tamper check result.
    * **Speech-to-text on the phone (optional).** Transcribe a note, or turn on automatic transcripts. The speech model runs on the phone, so recordings are never uploaded. Pick Quick (32 MB), Balanced or Best in Settings, with advice on each; delete models you no longer use to free space. A model downloads once from Hugging Face and then works offline.
    * **Optional passphrase protection.** Off by default. Turn it on and recordings, locations, typed notes and transcripts are encrypted on the phone, with a one-time recovery code in case you forget the passphrase. Settings lists what it protects and what it costs before you turn it on, and it can be turned off again.
    * **Google Drive without a Google login.** "Back up to Google Drive" and "Share this day" use your phone's share menu, so your own Drive app does the upload. Restore from a backup file on any phone. With protection on, backups are encrypted too.
    * **Stays on your phone.** Audio, times, locations, labels and transcripts live in this browser only. No account, no server, no tracking: location is read only when you record. The page's Content-Security-Policy allows connections only to mCORE itself and to Hugging Face, which is used only to download speech models and check them for updates. No recording or text is ever sent.
    * **Use it safely and lawfully.** Only while parked, for your own notes, without customer names or tracking numbers. Check your facility's rules on recording. Not legal advice.

* **Verifiable Privacy Mode:** The `/#privacy` page is a live audit of every network request mCORE makes in your browser. Green banner: "All data stays on this device." Stat grid showing **Sent off-device: 0** and **Cross-origin: 0** in green. Recent requests log so you can compare to your browser's DevTools Network tab. The page explicitly tells you not to trust it and how to verify the audit is honest yourself. Screenshotable trust signal — built so any carrier can post it to a forum as proof.

* **PS Form 1260 — LIVE Time Conversion Table:** The chart from the back of PS Form 1260 (Non-Electronic Clock Rings) made live — the current hour and minute highlight themselves in real time.

* **PS Form 3971 — Leave Request Tool:** A digital reference mirroring Form 3971. Auto-calculates hours requested in both military and USPS hundredths formats. Your EIN, Pay Loc., and D/A Code are remembered between visits.

* **Mail Management Guide:** A quick reference for key USPS services — Change of Address, Hold Mail, Informed Delivery — and the most common carrier forms, organized by category.

* **Pay Period Tracker:** A continuous, scrollable table of pay periods with start dates, end dates, and pay dates clearly marked. The current pay period is always highlighted.

* **Acronyms Database:** A searchable and sortable reference for 800+ USPS acronyms, endorsements, and forms.

* **Resources Page:** mCORE-built tools sit at the top as featured cards. External links (NALC, NRLCA, mail preferences, safety references) live in a collapsed accordion grouped by category.

### Technical & UI Features

* **Responsive Design:** The interface is optimized for a seamless experience on desktops, tablets, and mobile devices.

* **Light & Dark Modes:** Switch between themes for comfortable viewing in any lighting condition.

* **Progressive Web App (PWA):** Installable on your device for an app-like experience and easy access from your home screen.

* **Offline Functionality:** Thanks to a service worker, the app works reliably even without an internet connection.

* **"Scroll to Top" Button:** A convenient button appears when you scroll down the page, allowing you to quickly return to the top.

* **Privacy Focused:** The application collects no user data, serves no ads, and is completely free and open-source.

---

## Installation and Setup

### Local Development

To run the project on your local machine, you'll need a simple web server. Using a server is necessary for the application's features, like fetching JSON data, to work correctly.

1.  **Clone the Repository:**
    ```bash
    git clone [https://github.com/mailman-sam/mcore.git](https://github.com/mailman-sam/mcore.git)
    ```

2.  **Set Up a Local Server:** Because v2.0 uses native ES modules, mCORE **must** be served over HTTP (not opened directly via `file://`). Any static file server will do:

    * **Using Python:** If you have Python installed, navigate to the `mcore` directory in your terminal and run:
        ```bash
        # For Python 3
        python -m http.server
        ```

    * **Using Node.js:** If you have Node.js, you can install a simple server package:
        ```bash
        npx serve .
        ```

    * **Using Apache:** Place the `mcore` folder in your Apache server's document root (e.g., `/var/www/html/`).

3.  **Access the Application:** Open your browser and navigate to the local address provided by your server (e.g., `http://localhost:8000` or `http://localhost/mcore/`).

### GitHub Pages Deployment

The project is ready for deployment to GitHub Pages.

1.  **Push to GitHub:** Make sure your project is pushed to a public GitHub repository.

2.  **Configure GitHub Pages:**
    * In your repository, go to **Settings > Pages**.
    * Under "Build and deployment," set the "Source" to **Deploy from a branch**.
    * Select your primary branch (e.g., `main`) and the `/ (root)` folder.
    * Click **Save**.

3.  **Your site will be live** at `https://your-username.github.io/your-repository-name/` within a few minutes.

---

## Usage Guide

mCORE is designed to be intuitive and easy to use. Here’s how to get the most out of its features.

### Navigation

* **Main Menu:** Use the links in the header to switch between the Calendar, Resources, Acronyms, and Pay pages.
* **Theme Toggle:** Click the sun/moon icon in the top-left corner to switch between light and dark modes.

### Calendar Page

* **Year Navigation:** Use the "Previous," "Next," and "Current Year" buttons to navigate through the years. Click "Today" to jump to the current month and highlight the current day.
* **Display Options:** All customization features are located within the "Display Options" accordion menu, which contains several nested sections.
    * **Color Schedule:** Select a color from the grid to see its rotating non-service days. To customize, open the "Customize" accordion, select a color button, and use the controls to change its name, color, and font.
    * **Letter Schedule:** Enter your custom schedule in the input fields. This will automatically disable and override the color schedule.
    * **T6 Route Rotation:** Enter your 5 T6 routes to see them displayed on the calendar.
    * **Filter Events:** Use the buttons to show or hide different types of event icons, including the new NALC pay period labels. Your preferences are saved automatically.
* **Day Details:** Click on any day with an icon to open a pop-up with detailed information about the events on that day.

### Mail Management Guide

This guide is an internal tool providing essential information for a mail carrier's daily duties. It's organized into collapsible sections for easy navigation, including **Change of Address**, **Hold Mail**, **Informed Delivery**, and a list of common carrier forms.

### Pay Periods Page

The current pay period is always highlighted. Use the navigation buttons at the top to browse through different years.

### Acronyms Page

* **Search:** Use the search bar to filter the list by acronym or meaning.
* **Sort:** Click the "Sort A-Z" or "Sort Z-A" buttons to reorder the table.

### Resources Page

The Resources page is organized in two layers:

1. **mCORE Tools (featured)**: a full-width **mCORE Voice** card, then four tool cards in a responsive grid:
   - **Route Forward Manager** — track forwarding stickers by route and stop
   - **Mail Management Guide** — carrier-facing quick reference
   - **PS Form 3971 — Leave Request** — digital replica with hundredths math
   - **PS Form 1260 — LIVE Time Conversion Table** — the chart from the back of the clock-ring card, alive

   Cards that have items needing attention (e.g., expiring forwards) show a count badge in the top-right corner. The same number shows as a badge on the **Resources** link in the main nav, so you see the signal from anywhere in the app.

2. **External Resources (accordion)** — collapsed by default. Opening it reveals external links grouped by category: NALC, NRLCA, Mail Preferences, and Safety & Reference. Every external link opens in a new tab.

### Privacy Audit

Tap **Privacy** in the footer to open `/#privacy` — the live audit of every network request mCORE has made in your current browser session. The green banner says **"All data stays on this device"**, the stat grid shows the totals in real time, and the recent requests log lists every URL the app has fetched (all from this device, none from external servers). The page also explains how to independently verify the audit is honest using your browser's own DevTools — because **you should not have to take mCORE's word for anything**.

### Forward Manager — using the History view

Open the Route Forward Manager → Forwards tab → tap any forward to edit. Below the form there's a collapsible **History** panel showing every change ever made to that forward, newest first. Each row tells you the action (Created / Edited / Marked inactive / Auto-inactivated / Reactivated / Deleted), when it happened (relative timestamp like "2h ago" with the absolute date on hover), and for edits, a per-field diff showing the old and new values.

### Forward Manager — renaming a stop

Open the Forwards tab. Each stop's group header shows a small **pencil ✎** icon. Tap it. The header becomes an inline input. Type a name (like "Allen Apts"), press Enter or tap ✓, and the new label takes effect immediately — across the group header, the dashboard's Active by Stop badges, and the stop filter dropdown. The numeric route position (`cbu_stop`) never changes; only the display label moves. To clear a name and revert to "Stop N", tap the pencil, delete the text, and save with an empty input.

### mCORE Voice: one-tap notes

1. Open **Resources** and tap the **mCORE Voice** card (or go to `https://mailman-sam.github.io/mcore/voice/`).
2. Read the first screen and tap **I understand. Allow microphone and location**.
3. Add it to your home screen: Chrome menu → **Add to Home screen** / **Install app** (on iPhone: Share → **Add to Home Screen**). It installs as its own red microphone icon, separate from mCORE.
4. From now on, tap the icon and talk. Tap **STOP** when you're done. That's it.

**My notes** lists every recording by day, with a tamper check at the top. Each day has **Share this day** and **Steward packet (print or PDF)**. **Back up to Google Drive** opens the share menu: pick Drive, then Save. **Settings** has auto-start (on by default), an optional auto-stop after 8 seconds of silence, **Speech-to-text** (automatic transcripts and the choice of model), **Protect my notes with a passphrase** and **Restore from a backup**. Recordings stop on their own at 10 minutes.

**Speech models.** Quick is the default: small, fast and fine for short notes in a quiet truck. Balanced handles numbers, street names and road noise better. Best is the most accurate and needs a phone with a strong graphics chip (WebGPU). The first transcript asks before downloading. After that the model works with no signal; when there is signal, Voice checks for a newer version and asks before downloading it. Each model card shows its size and has a **Delete** button.

**Protection.** Tap **Protect my notes with a passphrase**, read what it protects and what it costs, choose a passphrase (8 characters or more) and write down the recovery code it shows once. Recording stays one tap; My notes, sharing, the steward packet and restoring ask for the passphrase. If you lose both the passphrase and the recovery code, the notes cannot be recovered.

iPhone note: iOS may ask for the microphone again when the app opens and does not support relaunching an already-open web app from its icon, so on iPhone you may see a **Tap to record** button instead of instant recording.

### Installing the App

If your browser supports Progressive Web Apps (PWAs), an "Install App" button will appear in the header. Click it to add mCORE to your home screen for easy access.

---

## Technical Overview

This document provides a technical overview of the mCORE application, including its file structure and the role of each technology.

### File Structure (v2.0.19)

The project is organized into a clean modular structure. JavaScript is split across **13 ES6 modules**; CSS is split across **5 feature files**. No bundler, no build step — native browser modules all the way down.

```
mcore/
├── index.html              Single-page entry point (with Schema.org JSON-LD metadata in <head>)
├── manifest.json           PWA manifest
├── service-worker.js       Offline caching (cache-first)
├── sitemap.xml             Search engine surface map (9 hash-route entries + voice/)
├── agents.json             Agent-discoverability manifest (informal, hand-rolled)
├── tests.html              Standalone postal-math test suite (~63 vanilla assertions)
├── favicon.ico
├── css/
│   ├── base.css            Variables, reset, layout, typography, primitives, header, nav, lightbox, footer, Resources nav badge, shared settings-accordion, global media queries
│   ├── calendar.css        Carrier colors, calendar grid, day cells, customizer UI, T6 / letter inputs, filter buttons
│   ├── forward-manager.css All .rfm-* rules + Expiring Soon headline card variants + History panel + stop rename UI
│   ├── form3971.css        All .form-3971-* rules
│   └── pages.css           Tables (acronyms, pay, time), featured tool card grid + per-card badges, external resources accordion, Privacy Audit page
├── js/
│   ├── app.js              Entry point — router, init, service worker, badge refresh, tool registration
│   ├── core.js             Constants, carrier colors, reference dates, shared utilities, app config
│   ├── theme.js            Light/dark theme, custom carrier color management
│   ├── postal-calc.js      Postal work week, pay periods, NALC labels, T6 cycle, time conversion
│   ├── calendar.js         Calendar rendering, events, display options, day-off logic
│   ├── pay-periods.js      Pay periods page
│   ├── form3971.js         PS Form 3971 leave request tool
│   ├── forward-manager.js  Route Forward Manager (dashboard, History view, search, edit, OCR import)
│   ├── rfm-events.js       Append-only event log for the Forward Manager (Phase A of sync work)
│   ├── rfm-stops.js        Custom display names for CBU stops (preserves route position)
│   ├── tool-badges.js      Badge registry — one-line hook for any tool that needs a "needs attention" count
│   ├── privacy-audit.js    window.fetch wrapper + /#privacy page render (Verifiable Privacy Mode)
│   └── pages.js            Landing, disclaimer, resources (featured cards + accordion), acronyms, mail management, time table
├── voice/                  mCORE Voice: a separate installable PWA (own manifest, icon and service worker)
│   ├── index.html          Welcome/rules, record, saved, My notes and settings screens (strict CSP)
│   ├── voice.js            One-tap capture, per-second chunk saving + crash recovery, GPS at start/stop, notes by day, labels, share/backup/restore, settings
│   ├── db.js               IndexedDB storage (notes, chunks, settings, log)
│   ├── log.js              Append-only SHA-256 hash-chained log (saves, labels, transcripts, deletes) + tamper check
│   ├── vault.js            Optional passphrase protection: ECDH P-256 + AES-GCM, passphrase and recovery code (PBKDF2)
│   ├── packet.html/.js/.css Steward packet: one printable page per day
│   ├── stt.js              Speech-to-text front end: one job at a time in a worker
│   ├── stt-worker.js       Runs the speech model (transformers.js + ONNX Runtime Web, WebGPU or WebAssembly)
│   ├── stt-models.js       Model download, update check, storage use and delete
│   ├── stt-models.json     Model list: Hugging Face repos, builds, sizes; engine file parts with SHA-256
│   ├── stt/                Speech engine (transformers.js, ONNX Runtime Web; the wasm split into 20 MB parts) + THIRD-PARTY-LICENSES.txt
│   ├── voice.css           Dark, thumb-sized UI
│   ├── sw.js               Offline shell cache (scope /voice/)
│   ├── manifest.webmanifest Launch handler, shortcuts (Record, My notes), icons
│   └── icons/              Voice app icons
├── data/
│   ├── app-config.json     Version & cache config
│   ├── events.json         Holidays & calendar events
│   ├── acronyms.json       USPS acronym database
│   └── resources.json      Curated resource links
└── icons/                  App icons, holiday/season icons
```

#### JavaScript modules

| Module | Responsibility |
|---|---|
| `app.js` | Entry point, router, service worker registration, nav badge refresh, tool badge registration. **Imports `privacy-audit.js` first** so the fetch wrapper installs before any other module makes a network request. |
| `privacy-audit.js` | Wraps `window.fetch` to log every network request with URL, method, bytes, origin. Seeds from `performance.getEntriesByType('resource')` to capture the initial page load. Renders the `/#privacy` audit page. |
| `core.js` | Constants, carrier colors, reference dates, shared utilities, app config |
| `theme.js` | Light/dark theme, custom carrier color management |
| `postal-calc.js` | Postal work week, pay periods, NALC labels, T6 cycle, time conversion. Covered by `tests.html`. |
| `calendar.js` | Calendar rendering, events, display options, day-off logic |
| `pay-periods.js` | Pay period tracker page |
| `form3971.js` | PS Form 3971 leave request tool |
| `forward-manager.js` | Route Forward Manager — dashboard, edit form with History panel, search, OCR import, stop rename UI. Every mutation goes through the event log. Exports `getForwardManagerBadge()` for the tool-badge registry. |
| `rfm-events.js` | Append-only event log primitives — `appendEvent`, `eventCreate / eventUpdate / eventInactivate / eventReactivate / eventDelete`, `buildStateFromEvents` (replay), `migrateFromSnapshotIfNeeded` (one-shot migration from pre-event-log snapshot), `getEventsForForward` (history queries), display formatters. |
| `rfm-stops.js` | Per-user custom display names for CBU stops. `cbu_stop` is the immutable route position; the name is a separate optional label. Storage at `mcore-rfm-stop-names`. |
| `tool-badges.js` | Small registry: `registerToolBadge(hash, providerFn)` + `getTotalBadgeSummary()`. Every tool that needs a "needs attention" count calls `registerToolBadge` once in `app.js` and gets both a nav-link badge and a featured-card badge for free. |
| `pages.js` | Landing, disclaimer, resources (featured cards + external accordion), acronyms, mail management, time table |

#### CSS modules

The stylesheet is loaded as five files in a deliberate cascade order:

1. `base.css` — everything shared. Must load first (variables, reset, primitives)
2. `calendar.css` — calendar feature styles
3. `forward-manager.css` — Route Forward Manager styles
4. `form3971.css` — PS Form 3971 tool styles
5. `pages.css` — tables, featured tool cards, external resources accordion

No preprocessor, no PostCSS, no build. The browser parses each file natively.

### Core Technologies

* **HTML5, CSS3, JavaScript (ES6+):** Built with modern web standards, without relying on any external frameworks, libraries, or build tools.
* **Native ES Modules:** JavaScript is loaded with `<script type="module">`. No bundler. No npm. No webpack. Files are split for maintainability and shipped as-is to the browser.
* **JSON:** Used as a simple and lightweight format for storing all application data.
* **Service Worker:** A cache-first strategy ensures the application is always available offline and loads instantly on repeat visits.
* **Local Storage:** All user data lives in the browser's local storage. Storage keys: `mcore-theme`, `mcore-selected-carrier`, `mcore-custom-colors`, `mcore-t6-routes`, `mcore-letter-schedule`, `mcore-user-controls`, `mcore-3971-ein`, `mcore-3971-pay-loc`, `mcore-3971-da-code`, `mcore-rfm-events` (the RFM event log), `mcore-rfm-forwards` (derived cache), `mcore-device-id`, `mcore-rfm-stop-names`. **No data ever leaves your device** — and you can verify it on the [Privacy Audit page](https://mailman-sam.github.io/mcore/#privacy).
* **Schema.org JSON-LD + agents.json:** mCORE ships structured metadata in `<head>` and a hand-rolled `agents.json` manifest at the repo root so search engines and AI agents can discover and accurately describe the app.

### Verifiable Privacy Mode

mCORE doesn't just claim "your data stays on your device." It proves it.

`js/privacy-audit.js` wraps `window.fetch` at module evaluation time — before any other module gets a chance to make a network request — and logs every request with URL, method, bytes received, bytes sent, origin, duration, and a same-origin flag. It also seeds from the Performance API at startup to capture the initial page load (CSS, JS, icons) that happened before the wrapper installed.

The `/#privacy` page (reachable from the **Privacy** link in the footer) renders the audit live:

- **Green banner:** "All data stays on this device" (turns red if any cross-origin request happens)
- **4-stat grid:** Requests / Received / **Sent off-device** / **Cross-origin** — the last two are color-coded green when zero
- **"How to verify this yourself"** card explicitly tells the user *not* to trust the page and to check via DevTools Network tab, the `js/privacy-audit.js` source on GitHub, or their phone's data usage
- **Recent requests log** — every URL the app has fetched, with byte counts; entries from the initial page load are tagged `initial`

The page is screenshotable. Carriers can post it as proof.

### Route Forward Manager event log

As of v2.0.15, every change to a forward in the Route Forward Manager — create, update, inactivate, reactivate, delete — is appended to a per-device event log at `mcore-rfm-events`. The current state of the forwards database is *derived* from the log by replaying every event in order.

This unlocks:
- **Per-forward History view** — open any forward in edit mode, expand the History panel, see the chronological audit trail
- **Field-level diffs on edits** — the History view shows exactly which fields changed and what their old and new values were
- **Honest grandfathered tagging** — records that existed before the event log are visibly labeled as "Grandfathered (pre-history record)" so the user can tell the difference between real events and migration artifacts
- **Foundation for future device sync** (Phase B work) — merging two event logs is mathematically simpler and safer than merging snapshots

### Adding a tool badge

When a new mCORE tool has a "needs attention" count to surface, it exports a provider function and registers it in `app.js`:

```js
// in the tool's module
export function getMyToolBadge() {
    return {
        count: howManyItemsNeedAttention,
        level: isUrgent ? 'urgent' : (isWarning ? 'warn' : 'none')
    };
}

// in app.js, inside registerAllToolBadges()
registerToolBadge('#my-tool', getMyToolBadge);
```

That single line wires up both the aggregate badge on the Resources nav link and the per-card badge on the tool's featured card.

---

## Development

### Running the test suite

mCORE ships a standalone postal-math test suite at `tests.html`. It runs **63 vanilla browser-based assertions** covering pay period math, NALC pay-period labels, postal work week numbering, the T6 42-day cycle, carrier day-off rotation (including the 6-color rotation across two postal weeks to verify the rotation shift), observed federal holiday dates (Sat → Fri / Sun → Mon), and the time conversion math behind PS Form 3971 (military, hundredths, leave duration calculations).

Open it in any browser served from the same origin as the app:

- **Locally:** `http://localhost:8000/tests.html` (or wherever your dev server lives)
- **Live:** `https://mailman-sam.github.io/mcore/tests.html`

The page auto-runs on load and prints pass/fail to the page. No frameworks, no build step. Refresh to re-run.

The test page temporarily writes to `localStorage` (for the T6 cycle tests) and **automatically restores your real T6 routes** in a `try/finally` block before exiting, so opening the page never corrupts your saved data.

These tests are the correctness moat for the postal scheduling math. **If you change anything in `js/postal-calc.js`, run the tests.** If any assertion fails after your change, either the change introduced a bug or the expected value was wrong (in which case, verify against the carrier floor before "fixing" it).

---

## Contributing

Contributions are welcome and appreciated! Whether you're fixing a bug, adding a new feature, or improving the documentation, your help makes mCORE better for everyone.

### How to Contribute

1.  **Fork the Repository:** Start by forking the main repository to your own GitHub account.

2.  **Create a New Branch:** For each new feature or bug fix, create a new branch in your fork:
    ```bash
    git checkout -b your-feature-name
    ```

3.  **Make Your Changes:** Make your changes to the code, and be sure to test them thoroughly.

4.  **Submit a Pull Request:** Once you're happy with your changes, push your branch to your fork and open a pull request to the main repository. Please provide a clear description of the changes you've made.

### Reporting Bugs

If you find a bug, please open an issue in the repository's "Issues" tab. Be sure to include:
* A clear and descriptive title.
* Steps to reproduce the bug.
* What you expected to happen and what actually happened.
* Screenshots, if helpful.

### Suggesting Features

Have an idea for a new feature? Open an issue and describe your suggestion. We'd love to hear it!
