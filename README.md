# mCORE - Mail Carrier Operational Resource & Encyclopedia

[**Live App**](https://mailman-sam.github.io/mcore/) · [**Wiki**](https://github.com/mailman-sam/mcore/wiki) · [**Releases**](https://github.com/mailman-sam/mcore/releases)

> **v2.0.0** — mCORE has been refactored into a clean modular ES architecture. 9 focused modules, no build step, no dependencies, zero behavior changes. Every feature, every saved setting, every forwarding record is preserved exactly. See the [v2.0 release notes](https://github.com/mailman-sam/mcore/releases/tag/v2.0.0) for the full changelog.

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

* **NALC Pay Period Overlays (NEW):** Displays the official NALC pay period and week number (e.g., "5-1", "5-2") directly on the calendar for easy grievance documentation and scheduling. Automatically calculates past and future dates without manual updates.

* **Time Conversion Table:** An internal tool that displays a detailed breakdown of minutes to hundredths and ordinary time to 24-hour time, with the current hour and minute highlighted in real-time.

* **Mail Management Guide:** An internal guide that provides essential information for carriers on key services such as Change of Address, Hold Mail, Informed Delivery, and common carrier forms.

* **Pay Period Tracker:** A continuous, scrollable table of pay periods with start dates, end dates, and pay dates clearly marked. The current pay period is always highlighted.

* **Acronyms Database:** A searchable and sortable reference for common USPS acronyms, endorsements, and forms.

* **Resource Hub:** A curated list of safe, direct links to official websites and internal app tools.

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

This page contains links to external websites and internal tools like the Time Conversion Table. External links will open in a new tab.

### Installing the App

If your browser supports Progressive Web Apps (PWAs), an "Install App" button will appear in the header. Click it to add mCORE to your home screen for easy access.

---

## Technical Overview

This document provides a technical overview of the mCORE application, including its file structure and the role of each technology.

### File Structure (v2.0)

The project is organized into a clean modular structure. The JavaScript is split across 9 focused ES6 modules — no bundler, no build step, just native browser modules.

```
mcore/
├── index.html              Single-page entry point
├── manifest.json           PWA manifest
├── service-worker.js       Offline caching (cache-first)
├── sitemap.xml             Search engine surface map
├── favicon.ico
├── css/
│   └── style.css           All styles, themes, responsive design
├── js/
│   ├── app.js              Entry point — router, init, service worker
│   ├── core.js             Constants, carrier colors, reference dates, utilities
│   ├── theme.js            Light/dark theme & custom color management
│   ├── postal-calc.js      Postal scheduling math, pay periods, time conversion
│   ├── calendar.js         Calendar rendering, events, display options
│   ├── pay-periods.js      Pay periods page
│   ├── form3971.js         PS Form 3971 leave request tool
│   ├── forward-manager.js  Route Forward Manager
│   └── pages.js            Landing, disclaimer, resources, acronyms, mail mgmt, time table
├── data/
│   ├── app-config.json     Version & cache config
│   ├── events.json         Holidays & calendar events
│   ├── acronyms.json       USPS acronym database
│   └── resources.json      Curated resource links
└── icons/                  App icons, holiday/season icons
```

| Module | Lines | Responsibility |
|---|---|---|
| `app.js` | ~175 | Entry point, router, service worker registration |
| `core.js` | ~85 | Constants, carrier colors, reference dates, shared utilities |
| `theme.js` | ~90 | Light/dark theme, custom carrier color management |
| `postal-calc.js` | ~205 | Postal work week, pay periods, NALC labels, T6 cycle, time conversion |
| `calendar.js` | ~790 | Calendar rendering, events, display options, day-off logic |
| `pay-periods.js` | ~60 | Pay period tracker page |
| `form3971.js` | ~190 | PS Form 3971 leave request tool |
| `forward-manager.js` | ~605 | Route Forward Manager (dashboard, search, OCR import) |
| `pages.js` | ~325 | Landing, disclaimer, resources, acronyms, mail management, time table |

### Core Technologies

* **HTML5, CSS3, JavaScript (ES6+):** The application is built with modern web standards, without relying on any external frameworks, libraries, or build tools.
* **Native ES Modules:** JavaScript is loaded with `<script type="module">`. No bundler. No npm. No webpack. Files are split for maintainability and shipped as-is to the browser.
* **JSON:** Used as a simple and lightweight format for storing all application data.
* **Service Worker:** A cache-first strategy ensures the application is always available offline and loads instantly on repeat visits.
* **Local Storage:** All user data — theme, carrier selections, event filters, custom colors, T6 routes, letter schedules, Form 3971 fields, and the entire Route Forward Manager database — is saved in the browser's local storage. **No data ever leaves your device.**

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