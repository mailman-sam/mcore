// forward-manager.js — Route Forward Manager tool

import { appContent } from './core.js';
import {
    appendEvent,
    eventCreate,
    eventUpdate,
    eventInactivate,
    eventReactivate,
    eventDelete,
    computeFieldDiff,
    rebuildCache,
    migrateFromSnapshotIfNeeded,
    getEventsForForward,
    fieldLabel,
    formatFieldValue,
    formatRelative
} from './rfm-events.js';
import {
    getStopName,
    setStopName,
    clearStopName,
    getStopDisplayName,
    hasCustomStopName
} from './rfm-stops.js';

const RFM_STORAGE_KEY = 'mcore-rfm-forwards';

/**
 * Compute the effective expiration date for a forward. Uses the explicit
 * expiration_date if present, otherwise assumes one year from start_date
 * (matching the existing "estimated expiry" convention used in the UI).
 * Returns null if neither date is available.
 */
function computeExpirationDate(f) {
    if (f.expiration_date) return f.expiration_date;
    if (f.start_date) {
        const d = new Date(f.start_date);
        d.setFullYear(d.getFullYear() + 1);
        return d.toISOString().slice(0, 10);
    }
    return null;
}

/**
 * True if the forward's effective expiration date is in the past (strictly
 * before today). Used for auto-archive and for visual color coding.
 */
function isForwardExpired(f) {
    const exp = computeExpirationDate(f);
    if (!exp) return false;
    const expDate = new Date(exp);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return expDate < today;
}

/**
 * Auto-inactivate every active forward whose effective expiration date is
 * in the past. Called once on app init (from app.js) so the nav badge and
 * the Forward Manager UI never show stale "expired but still active" entries.
 *
 * Sets is_active=false, stamps inactivated_date=today, and tags
 * inactive_reason='auto-expired' so the Dashboard Recently Inactive widget
 * can distinguish auto-expired forwards from manually deactivated ones.
 *
 * Also runs a one-time migration to normalize any legacy is_archived records
 * from the brief two-state v2.0.9 experiment. Those get folded into
 * is_active: false with the archive metadata renamed to inactive metadata.
 *
 * Returns the number of forwards changed this run.
 */
export function autoInactivateExpiredForwards() {
    try {
        // Phase A: make sure the event log exists before we write to it.
        // migrateFromSnapshotIfNeeded() is idempotent and a no-op after the
        // first run.
        migrateFromSnapshotIfNeeded();

        // Read the cache (rebuilt from events on every app load) to find
        // currently-active forwards whose expiration date has passed.
        const raw = localStorage.getItem(RFM_STORAGE_KEY);
        if (!raw) return 0;
        const data = JSON.parse(raw);
        if (!Array.isArray(data)) return 0;
        const today = new Date().toISOString().slice(0, 10);
        let changed = 0;

        data.forEach(f => {
            if (!f.is_active) return;
            if (!isForwardExpired(f)) return;
            // Append an inactivate event — the event log is the source of
            // truth, the cache will be rebuilt below to reflect the change.
            appendEvent(eventInactivate(f.id, 'auto-expired', today));
            changed++;
        });

        if (changed > 0) {
            // Rebuild the cache from the updated event log so subsequent
            // reads (badge provider, page renders) see the new state.
            rebuildCache();
            window.dispatchEvent(new CustomEvent('mcore:rfm-changed'));
        }
        return changed;
    } catch (e) {
        console.error('Auto-inactivate failed:', e);
        return 0;
    }
}

/**
 * Tool-badge provider for the Resources nav + featured card.
 * Conforms to the registerToolBadge() contract from tool-badges.js.
 * Returns 'urgent' if anything is expired or within 7 days,
 * 'warn' if anything is within 30, 'none' otherwise.
 */
export function getForwardManagerBadge() {
    const { urgent, warning, total } = getExpiringForwardsCount();
    return {
        count: total,
        level: urgent > 0 ? 'urgent' : (warning > 0 ? 'warn' : 'none')
    };
}

/**
 * Returns counts of active forwards needing attention.
 * urgent = expired OR expiring within 7 days
 * warning = expiring within 8–30 days
 * total = urgent + warning
 *
 * Auto-inactivate runs on app init so "expired AND active" is a transient
 * state — it only exists between a forward's expiration date and the next
 * app load. The badge effectively surfaces "active, expiring soon."
 */
export function getExpiringForwardsCount() {
    try {
        const raw = localStorage.getItem(RFM_STORAGE_KEY);
        if (!raw) return { urgent: 0, warning: 0, total: 0 };
        const data = JSON.parse(raw);
        if (!Array.isArray(data)) return { urgent: 0, warning: 0, total: 0 };
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        let urgent = 0, warning = 0;
        data.forEach(f => {
            if (!f.is_active) return;
            const exp = computeExpirationDate(f);
            if (!exp) return;
            const expDate = new Date(exp);
            const days = Math.round((expDate - today) / 86400000);
            if (days <= 7) urgent++;
            else if (days <= 30) warning++;
        });
        return { urgent, warning, total: urgent + warning };
    } catch (e) {
        return { urgent: 0, warning: 0, total: 0 };
    }
}

export function renderForwardManagerPage() {
    // Run auto-inactivate defensively on render. app.js also runs this on
    // init, but running here means anyone deep-linking to #forward-manager
    // still gets a clean view even if the init path was skipped.
    autoInactivateExpiredForwards();

    const RFM_KEY = RFM_STORAGE_KEY;

    // Phase A: load state by replaying the event log. The cache at
    // RFM_KEY is the derived materialized view; the event log is the
    // source of truth. Run migration first in case this is a fresh
    // upgrade from a pre-event-log version.
    migrateFromSnapshotIfNeeded();
    let rfmData = rebuildCache();
    let rfmNextId = Date.now();

    // The save() function is no longer used directly for state changes —
    // every mutation goes through the event log helpers below. We keep
    // a wrapper that simply rebuilds the cache from the event log and
    // dispatches the change notification, so callers don't have to
    // remember the two-step.
    const save = () => {
        rfmData = rebuildCache();
        window.dispatchEvent(new CustomEvent('mcore:rfm-changed'));
    };

    // Seed placeholder data on a truly fresh install (no events, no cache).
    // Each sample forward becomes a 'create' event and a single
    // 'inactivate' event for the one sample that ships as inactive.
    if (rfmData.length === 0) {
        const samples = [
            {id:1,resident_name:"DOE, John A",forward_type:"Individual",original_address:"123 Elm St, Anytown, CO 80000",forwarding_address:"456 Oak Ave, Newtown, CO 80001",start_date:"2025-03-15",expiration_date:null,ext_codes:["DOEJ123"],only_id:"2500000000000001",is_active:true,cbu_stop:1,notes:"Sample entry"},
            {id:2,resident_name:"SMITH, Jane M",forward_type:"Family",original_address:"789 Pine Dr, Anytown, CO 80000",forwarding_address:null,start_date:"2025-06-01",expiration_date:null,ext_codes:["SMIT789"],only_id:"2500000000000002",is_active:true,cbu_stop:1,notes:"Sample entry"},
            {id:3,resident_name:"JOHNSON, Robert",forward_type:"Individual",original_address:"321 Maple Ct, Anytown, CO 80000",forwarding_address:"654 Birch Ln, Othertown, CO 80002",start_date:"2025-01-10",expiration_date:"2025-07-10",ext_codes:["JOHN321","ROBE321"],only_id:"2500000000000003",is_active:false,cbu_stop:2,notes:"Sample - expired"},
            {id:4,resident_name:"ACME SUPPLIES LLC",forward_type:"Business",original_address:"100 Commerce Blvd Ste 200, Anytown, CO 80000",forwarding_address:null,start_date:"2025-04-01",expiration_date:null,ext_codes:["ACME100"],only_id:"2500000000000004",is_active:true,cbu_stop:3,notes:"Sample business"},
            {id:5,resident_name:"GARCIA, Maria L",forward_type:"Individual",original_address:"555 Cedar Way, Anytown, CO 80000",forwarding_address:null,start_date:"2025-09-20",expiration_date:null,ext_codes:["GARC555"],only_id:"2500000000000005",is_active:true,cbu_stop:2,notes:"Sample entry"}
        ];
        samples.forEach(s => {
            appendEvent(eventCreate(s));
            if (s.is_active === false) {
                appendEvent(eventInactivate(s.id, 'manual', null));
            }
        });
        rfmData = rebuildCache();
        // Reset rfmNextId so subsequent adds don't collide with the
        // hardcoded sample ids 1-5.
        rfmNextId = Date.now();
    }

    function esc(s) { if (!s) return '-'; const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
    function fmtDate(d) { if (!d) return '-'; const p = d.split('-'); return p[1]+'/'+p[2]+'/'+p[0].slice(2); }

    // Build page HTML
    appContent.innerHTML = `
        <div class="page-content-wrapper align-left">
            <h2 class="page-title" style="text-align:left">Route Forward Manager</h2>
            <p class="info-text"><strong>Never let a sticker silently expire on your route.</strong> Track every forwarding sticker, watch every expiration date, and stay clear of accountability surprises. All data stays on your device — no server, no login, no tracking.</p>

            <div class="rfm-tabs">
                <button class="rfm-tab active" data-tab="dashboard">Dashboard</button>
                <button class="rfm-tab" data-tab="forwards">Forwards</button>
                <button class="rfm-tab" data-tab="add">Add / Edit</button>
                <button class="rfm-tab" data-tab="data">Import / Export</button>
                <button class="rfm-tab" data-tab="guide">Guide</button>
            </div>

            <!-- Stats -->
            <div class="rfm-stats" id="rfm-stats"></div>

            <!-- Dashboard Tab -->
            <div class="rfm-panel" id="rfm-dashboard-panel">
                <div class="rfm-card rfm-headline-card" id="rfm-dash-headline">
                    <div class="rfm-headline-row">
                        <div>
                            <h3 class="rfm-headline-title">Expiring Soon</h3>
                            <p class="rfm-headline-sub" id="rfm-headline-sub">Forwards that need your attention</p>
                        </div>
                        <a href="#" class="rfm-view-all-link">View all &rarr;</a>
                    </div>
                    <div id="rfm-dash-expiring"></div>
                </div>
                <div class="rfm-dash-cols" style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;margin-bottom:0.75rem">
                    <div class="rfm-card">
                        <h3 class="rfm-card-title">Latest Entries</h3>
                        <div id="rfm-dash-latest"></div>
                    </div>
                    <div class="rfm-card">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem">
                            <h3 class="rfm-card-title" style="margin:0">Recently Inactive</h3>
                            <a href="#" class="rfm-view-inactive-link" style="font-size:0.7rem">View all &rarr;</a>
                        </div>
                        <div id="rfm-dash-recent-inactive"></div>
                    </div>
                </div>
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Active by Stop</h3>
                    <div id="rfm-dash-stops" style="display:flex;flex-wrap:wrap;gap:6px"></div>
                </div>
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Quick Add</h3>
                    <div class="rfm-form-grid">
                        <div class="rfm-field"><label>Name (Last, First MI)</label><input type="text" id="rfm-qa-name" class="rfm-input" placeholder="DOE, John A"></div>
                        <div class="rfm-field"><label>Type</label><select id="rfm-qa-type" class="rfm-input"><option value="Individual">Individual</option><option value="Family">Family</option><option value="Business">Business</option></select></div>
                        <div class="rfm-field"><label>Original Address</label><input type="text" id="rfm-qa-addr" class="rfm-input" placeholder="123 Main St, Anytown, CO 80000"></div>
                        <div class="rfm-field"><label>Stop #</label><input type="number" id="rfm-qa-stop" class="rfm-input" placeholder="1"></div>
                        <div class="rfm-field"><label>Ext Codes</label><input type="text" id="rfm-qa-ext" class="rfm-input" placeholder="DOEJ123"></div>
                        <div class="rfm-field"><label>Start Date</label><input type="date" id="rfm-qa-start" class="rfm-input"></div>
                    </div>
                    <div class="rfm-form-actions" style="margin-top:0.5rem">
                        <button class="button primary-button rfm-btn" id="rfm-qa-btn">Add Forward</button>
                    </div>
                </div>
            </div>

            <!-- Forwards Tab -->
            <div class="rfm-panel rfm-hidden" id="rfm-forwards-panel">
                <div class="rfm-search-bar">
                    <input type="text" id="rfm-search" class="rfm-input" placeholder="Search name, address, ext code...">
                    <select id="rfm-stop-filter" class="rfm-input rfm-select">
                        <option value="">All Stops</option>
                    </select>
                    <select id="rfm-status-filter" class="rfm-input rfm-select">
                        <option value="">All</option>
                        <option value="active" selected>Active</option>
                        <option value="inactive">Inactive</option>
                    </select>
                </div>
                <div id="rfm-list"></div>
            </div>

            <!-- Add/Edit Tab -->
            <div class="rfm-panel rfm-hidden" id="rfm-add-panel">
                <div class="rfm-card">
                    <h3 id="rfm-form-title" class="rfm-card-title">Add New Forward</h3>
                    <input type="hidden" id="rfm-f-id" value="">
                    <div class="rfm-form-grid">
                        <div class="rfm-field"><label>Full Name (Last, First MI)</label><input type="text" id="rfm-f-name" class="rfm-input" placeholder="DOE, John A"></div>
                        <div class="rfm-field"><label>Forward Type</label><select id="rfm-f-type" class="rfm-input"><option value="Individual">Individual</option><option value="Family">Family</option><option value="Business">Business</option></select></div>
                        <div class="rfm-field"><label>Original Address</label><input type="text" id="rfm-f-addr" class="rfm-input" placeholder="123 Main St, Anytown, CO 80000"></div>
                        <div class="rfm-field"><label>Forwarding Address</label><input type="text" id="rfm-f-fwd" class="rfm-input" placeholder="456 Oak Ave, Newtown, CO 80001"></div>
                        <div class="rfm-field"><label>Ext Codes (space-separated)</label><input type="text" id="rfm-f-ext" class="rfm-input" placeholder="DOEJ123"></div>
                        <div class="rfm-field"><label>Only ID</label><input type="text" id="rfm-f-only" class="rfm-input" placeholder="2500690000085410"></div>
                        <div class="rfm-field"><label>Start Date</label><input type="date" id="rfm-f-start" class="rfm-input"></div>
                        <div class="rfm-field"><label>Expiration Date</label><input type="date" id="rfm-f-exp" class="rfm-input"></div>
                        <div class="rfm-field"><label>Stop Number</label><input type="number" id="rfm-f-stop" class="rfm-input" placeholder="1"></div>
                        <div class="rfm-field"><label>Notes</label><input type="text" id="rfm-f-notes" class="rfm-input" placeholder="Optional"></div>
                    </div>
                    <div class="rfm-form-actions">
                        <button class="button primary-button rfm-btn" id="rfm-save-btn">Save</button>
                        <button class="button rfm-btn rfm-btn-secondary rfm-hidden" id="rfm-cancel-btn">Cancel</button>
                        <button class="button rfm-btn rfm-btn-warn rfm-hidden" id="rfm-deactivate-btn">Mark Inactive</button>
                        <button class="button rfm-btn rfm-btn-danger rfm-hidden" id="rfm-delete-btn">Delete</button>
                    </div>

                    <!-- Phase A: per-forward history view. Hidden when adding
                         a new forward, populated by editEntry() when editing. -->
                    <details class="rfm-history-details rfm-hidden" id="rfm-history-details">
                        <summary class="rfm-history-summary">History <span class="rfm-history-count" id="rfm-history-count"></span></summary>
                        <div id="rfm-history-list" class="rfm-history-list"></div>
                    </details>
                </div>
            </div>

            <!-- Data Tab -->
            <div class="rfm-panel rfm-hidden" id="rfm-data-panel">
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Your Data</h3>
                    <p class="info-text">All data is stored in your browser's local storage. Export regularly as a backup.</p>
                    <div class="rfm-form-actions" style="margin-top:0.5rem">
                        <button class="button primary-button rfm-btn" id="rfm-export-btn">Export All (JSON)</button>
                        <button class="button rfm-btn rfm-btn-secondary" id="rfm-import-file-btn">Import JSON File</button>
                        <input type="file" id="rfm-import-file" accept=".json" style="display:none">
                        <button class="button rfm-btn rfm-btn-danger" style="font-size:0.75rem" id="rfm-clear-btn">Clear All</button>
                    </div>
                </div>
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Paste JSON Import</h3>
                    <textarea id="rfm-json-paste" class="rfm-textarea" rows="5" placeholder='[{"resident_name":"DOE, John",...}]'></textarea>
                    <button class="button primary-button rfm-btn" style="margin-top:0.5rem" id="rfm-paste-import-btn">Import JSON</button>
                </div>
            </div>

            <!-- Guide Tab -->
            <div class="rfm-panel rfm-hidden" id="rfm-guide-panel">
                <div class="rfm-card">
                    <h3 class="rfm-card-title">What Is This?</h3>
                    <p class="info-text">Route Forward Manager helps mail carriers track USPS forwarding stickers digitally instead of flipping through a binder of pink PS Form 3982 cards. All your data stays on your device — nothing is uploaded, no account needed, no internet required.</p>
                </div>
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Getting Started</h3>
                    <ol class="info-text rfm-ol">
                        <li>Delete the sample data — go to <strong>Import / Export</strong> and click <strong>Clear All</strong></li>
                        <li>Start adding your forwards using the <strong>Add / Edit</strong> tab</li>
                        <li>Or bulk-import from JSON using the <strong>Import / Export</strong> tab</li>
                        <li>View and search your forwards on the <strong>Forwards</strong> tab</li>
                    </ol>
                </div>
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Fields &amp; What They Mean</h3>
                    <table class="rfm-guide-table"><thead><tr><th>Field</th><th>What It Is</th><th>Example</th></tr></thead><tbody>
                        <tr><td><strong>Name</strong></td><td>LAST, First MI — as printed on the sticker</td><td>DOE, John A</td></tr>
                        <tr><td><strong>Type</strong></td><td>Individual, Family, or Business</td><td>Individual</td></tr>
                        <tr><td><strong>Original Address</strong></td><td>The old delivery address</td><td>123 Elm St, Anytown, CO 80000</td></tr>
                        <tr><td><strong>Forwarding Address</strong></td><td>Where mail goes now</td><td>456 Oak Ave, Newtown, CO 80001</td></tr>
                        <tr><td><strong>Ext Codes</strong></td><td>Lookup codes — first 4 letters of name + house number</td><td>DOEJ123</td></tr>
                        <tr><td><strong>Only ID</strong></td><td>16-digit identifier on the sticker</td><td>2500690000085410</td></tr>
                        <tr><td><strong>Start Date</strong></td><td>When the forward begins</td><td>03/15/25</td></tr>
                        <tr><td><strong>Expiration</strong></td><td>When it ends (standard = 1 year). If blank, estimated.</td><td>03/15/26</td></tr>
                        <tr><td><strong>Stop Number</strong></td><td>Your CBU stop number on the route</td><td>7</td></tr>
                        <tr><td><strong>Active</strong></td><td>Checked/crossed sticker = inactive</td><td>Yes / No</td></tr>
                    </tbody></table>
                </div>
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Tips</h3>
                    <ul class="info-text rfm-ul">
                        <li><strong>The Dashboard's Expiring Soon card is your assurance check</strong> — glance at it before you start the route</li>
                        <li><strong>Red</strong> = expired or expiring within 7 days. <strong>Yellow</strong> = expiring within 30 days.</li>
                        <li><strong>Search</strong> works on name, address, and ext codes</li>
                        <li><strong>Filter by stop</strong> to see one CBU at a time</li>
                        <li><strong>Export regularly</strong> — clearing browser data erases everything</li>
                        <li><strong>Moving phones?</strong> Export on the old one, import on the new one</li>
                    </ul>
                </div>
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Auto vs Manual Inactivation</h3>
                    <p class="info-text" style="margin-top:0">A forward can become inactive two ways, but it ends up in the same bucket — the <strong>Inactive</strong> list. The difference is how it got there, and mCORE remembers that so you can tell them apart.</p>
                    <ul class="info-text rfm-ul">
                        <li><strong>Auto (expired)</strong> — When a forward's expiration date passes, mCORE marks it Inactive automatically every time you open the app. It shows up on the Dashboard's <strong>Recently Inactive</strong> card tagged <em>Expired</em> so you know what just rolled off your route.</li>
                        <li><strong>Manual</strong> — You can mark any forward Inactive by hand from the edit form. Use this for duplicates, mistakes, or forwards you want to park without losing the record. Tagged <em>Manual</em> on the Recently Inactive card.</li>
                        <li><strong>Delete</strong> is separate and final — gone forever, no undo short of re-importing a backup.</li>
                    </ul>
                    <p class="info-text"><strong>Reactivating:</strong> Open an inactive forward, fix the expiration date if needed, and click <strong>Mark Active</strong>. If you reactivate a forward whose expiration is still in the past, the next app load will mark it Inactive again — mCORE will warn you before letting you do that.</p>
                </div>
                <div class="rfm-card">
                    <h3 class="rfm-card-title">Privacy</h3>
                    <p class="info-text">Your data never leaves your device. No server, no login, no cloud, no tracking. The Export button saves a file — that's your backup and your database.</p>
                </div>
                <div class="rfm-card">
                    <details>
                        <summary class="rfm-card-title" style="cursor:pointer;user-select:none">AI-Powered OCR — Bulk Import From Photos</summary>
                        <div style="margin-top:1rem">
                            <p class="info-text">Instead of typing each forward, you can photograph your forwarding paperwork and have an AI read it for you. The prompt below is built to handle <strong>any</strong> of the real-world ways you end up with a forward on your route.</p>
                            <h4 style="margin:1rem 0 0.5rem">What the prompt handles</h4>
                            <ul class="info-text rfm-ul">
                                <li><strong>A single sticker</strong> — close-up of one label, no card</li>
                                <li><strong>Multiple loose stickers</strong> — several stickers laid out on a desk or page</li>
                                <li><strong>A pink PS Form 3982 card</strong> with stickers affixed (the most common case)</li>
                                <li><strong>A handwritten pink card</strong> — an old-school card filled out by hand, no stickers</li>
                                <li><strong>A mix</strong> — a pink card with some stickers <em>and</em> some handwritten entries</li>
                            </ul>
                            <h4 style="margin:1rem 0 0.5rem">How To Do It</h4>
                            <ol class="info-text rfm-ol">
                                <li><strong>Take a clear photo</strong> of whatever you've got — single sticker, full card, whatever</li>
                                <li><strong>Open any AI chatbot</strong> that can read images. Most free versions work.</li>
                                <li><strong>Attach your photo</strong> and paste the prompt below</li>
                                <li><strong>Copy the JSON</strong> the AI returns</li>
                                <li>Go to <strong>Import / Export</strong>, paste it, click <strong>Import JSON</strong></li>
                            </ol>
                            <h4 style="margin:1rem 0 0.5rem">The Prompt</h4>
                            <div id="rfm-ocr-prompt" class="rfm-code-block">You are reading a photo of USPS mail forwarding paperwork. The image may contain ANY of the following — identify which situation you're looking at before extracting:

1. A SINGLE FORWARDING STICKER — one rectangular printed label, close-up, nothing else in frame.
2. MULTIPLE LOOSE STICKERS — several stickers laid out on a surface (desk, paper, etc.), not attached to a card.
3. A PINK PS FORM 3982 CARD WITH STICKERS — the standard USPS pink carrier case card with printed stickers affixed to it. A single card can hold many stickers.
4. A HANDWRITTEN PINK CARD — an older pink PS Form 3982 card filled out in pen/pencil, no printed stickers. Each handwritten entry is one forward.
5. A MIXED CARD — a pink card with some printed stickers AND some handwritten entries. Treat each entry (sticker OR handwritten) as one forward.

The image may be rotated, blurry, or partially obscured. Rotate mentally before reading. Read EVERY forward you can see, whether it's a sticker or a handwritten entry.

For each forward, extract these fields:
- resident_name: LAST, First MI (use a comma, not an apostrophe). For businesses, use the business name as written.
- forward_type: "Individual", "Family", or "Business". Stickers often abbreviate as I / F / B. Handwritten entries may just list names — infer Family if multiple people share a last name, Individual otherwise, Business if it's clearly a company.
- original_address: full street address, city, state, ZIP if visible. For a pink-card entry, this is the delivery address the forward is leaving.
- forwarding_address: the new address if visible, otherwise null.
- start_date: effective/start date in YYYY-MM-DD format. Handwritten dates may be MM/DD/YY — convert to YYYY-MM-DD and assume 20YY.
- expiration_date: end date in YYYY-MM-DD if present, otherwise null.
- ext_codes: lookup codes as an array (format: first 4 letters of last name + house number, e.g. ["DOEJ123"]). A single entry may have multiple. Stickers usually print these; handwritten cards may not have them at all — use [] if absent.
- only_id: the long numeric identifier on printed stickers (usually 16 digits). Handwritten entries almost never have this — use null.
- is_active: false if the entry is crossed out, checked off, has an X through it, or is otherwise marked as completed/expired. Otherwise true. This applies to BOTH stickers and handwritten entries.
- cbu_stop: leave as null unless the card/entry explicitly shows a CBU stop number (you can fill this in yourself later).
- notes: anything relevant — "handwritten", "faded", "illegible address", "shared with [other name]", etc. Use this field to flag anything a human should double-check.

Return ONLY a JSON array. No explanation, no markdown fencing. Example with one of each type:

[
  {
    "resident_name": "DOE, John A",
    "forward_type": "Individual",
    "original_address": "123 Main St, Anytown, CO 80000",
    "forwarding_address": null,
    "start_date": "2025-03-15",
    "expiration_date": null,
    "ext_codes": ["DOEJ123"],
    "only_id": "2500690000085410",
    "is_active": true,
    "cbu_stop": null,
    "notes": null
  },
  {
    "resident_name": "SMITH, Jane",
    "forward_type": "Family",
    "original_address": "456 Oak Ave, Anytown, CO 80000",
    "forwarding_address": "789 Pine Dr, Othertown, CO 80001",
    "start_date": "2024-11-02",
    "expiration_date": null,
    "ext_codes": [],
    "only_id": null,
    "is_active": true,
    "cbu_stop": null,
    "notes": "handwritten entry"
  }
]

Use null for anything blank or illegible. Use [] for ext_codes when none are present. If you can see that an entry is crossed out or marked done, set is_active to false. If the photo contains nothing readable, return an empty array [].</div>
                            <button class="button primary-button rfm-btn" style="margin-top:0.5rem" id="rfm-copy-prompt-btn">Copy Prompt</button>
                            <span id="rfm-copy-confirm" class="rfm-hidden" style="color:var(--primary-blue);margin-left:0.5rem;font-size:0.8rem">Copied!</span>
                            <h4 style="margin:1rem 0 0.5rem">Tips for Best Results</h4>
                            <ul class="info-text rfm-ul">
                                <li><strong>Lighting matters more than resolution.</strong> A well-lit phone photo beats a dim high-res scan every time.</li>
                                <li><strong>One subject per photo</strong> works best — a single card, or one pile of stickers. Splitting big batches into multiple photos usually improves accuracy.</li>
                                <li><strong>Handwritten cards:</strong> if the handwriting is rough, review every entry the AI returns before importing. Use the <code>notes</code> field as a "needs review" flag.</li>
                                <li><strong>Mixed cards:</strong> AI may miss handwritten entries tucked around printed stickers. Double-check the count.</li>
                                <li>If the AI wraps JSON in <code>\`\`\`json</code> fencing, delete those lines before importing.</li>
                                <li>Review the data before importing — AI can misread faded stickers and sloppy handwriting.</li>
                                <li>Duplicates are auto-skipped if the Only ID matches (so re-running OCR on the same sticker is safe).</li>
                            </ul>
                        </div>
                    </details>
                </div>
            </div>

            <div class="button-group"><a href="#resources" class="button primary-button">Back to Resources</a></div>
        </div>
    `;

    // --- Wire up events ---
    const $ = id => document.getElementById(id);

    // Tabs
    const rfmPanels = ['dashboard','forwards','add','data','guide'];
    document.querySelectorAll('.rfm-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            document.querySelectorAll('.rfm-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            const target = tab.dataset.tab;
            rfmPanels.forEach(p => {
                const el = $('rfm-'+p+'-panel');
                if (el) el.classList.toggle('rfm-hidden', p !== target);
            });
            if (target === 'add' && !$('rfm-f-id').value) clearForm();
            if (target === 'dashboard') renderDashboard();
            if (target === 'forwards') renderList();
        });
    });

    // Quick Add
    $('rfm-qa-btn').addEventListener('click', () => {
        const name = $('rfm-qa-name').value.trim();
        if (!name) { alert('Name is required'); return; }
        const newForward = {
            id: rfmNextId++, resident_name: name,
            forward_type: $('rfm-qa-type').value,
            original_address: $('rfm-qa-addr').value.trim() || null,
            forwarding_address: null,
            ext_codes: $('rfm-qa-ext').value.trim() ? $('rfm-qa-ext').value.trim().split(/\s+/) : [],
            only_id: null,
            start_date: $('rfm-qa-start').value || null,
            expiration_date: null,
            cbu_stop: parseInt($('rfm-qa-stop').value) || null,
            notes: null,
            is_active: true
        };
        appendEvent(eventCreate(newForward));
        save();
        ['rfm-qa-name','rfm-qa-addr','rfm-qa-ext','rfm-qa-start','rfm-qa-stop'].forEach(id => $(id).value = '');
        $('rfm-qa-type').value = 'Individual';
        initStopFilter(); renderDashboard();
    });

    // Search & filter
    $('rfm-search').addEventListener('input', renderList);
    $('rfm-stop-filter').addEventListener('change', renderList);
    $('rfm-status-filter').addEventListener('change', renderList);

    // Form buttons
    $('rfm-save-btn').addEventListener('click', saveForward);
    $('rfm-cancel-btn').addEventListener('click', () => { clearForm(); showTab('forwards'); });
    $('rfm-deactivate-btn').addEventListener('click', deactivateForward);
    $('rfm-delete-btn').addEventListener('click', deleteForward);

    // Data buttons
    $('rfm-export-btn').addEventListener('click', exportAll);
    $('rfm-import-file-btn').addEventListener('click', () => $('rfm-import-file').click());
    $('rfm-import-file').addEventListener('change', function() { importFromFile(this); });
    $('rfm-paste-import-btn').addEventListener('click', importFromPaste);
    $('rfm-clear-btn').addEventListener('click', clearAll);

    // OCR copy
    $('rfm-copy-prompt-btn').addEventListener('click', () => {
        const text = $('rfm-ocr-prompt').innerText;
        const ta = document.createElement('textarea');
        ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
        document.body.appendChild(ta); ta.select(); document.execCommand('copy');
        document.body.removeChild(ta);
        $('rfm-copy-confirm').classList.remove('rfm-hidden');
        setTimeout(() => $('rfm-copy-confirm').classList.add('rfm-hidden'), 2000);
    });

    function showTab(name) {
        document.querySelectorAll('.rfm-tab').forEach((t, i) => {
            t.classList.toggle('active', rfmPanels[i] === name);
        });
        rfmPanels.forEach(p => {
            const el = $('rfm-'+p+'-panel');
            if (el) el.classList.toggle('rfm-hidden', p !== name);
        });
        if (name === 'dashboard') renderDashboard();
        if (name === 'forwards') renderList();
    }

    function renderDashboard() {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const active = rfmData.filter(f => f.is_active);

        // Expiring soon — active forwards with an expiration in the next 90 days.
        // Auto-archive runs on init, so anything still active+past-expiry is edge
        // case (e.g., the user just unarchived one without updating the date).
        const expiring = active.map(f => {
            let exp = f.expiration_date, est = false;
            if (!exp && f.start_date) {
                const d = new Date(f.start_date); d.setFullYear(d.getFullYear()+1);
                exp = d.toISOString().slice(0,10); est = true;
            }
            if (!exp) return null;
            const dl = Math.round((new Date(exp) - today) / 864e5);
            if (dl > 90) return null;
            return {f, exp, est, days: dl};
        }).filter(Boolean).sort((a,b) => a.days - b.days).slice(0, 15);

        // Update headline subtitle + card state class
        const headline = $('rfm-dash-headline');
        const sub = $('rfm-headline-sub');
        const urgentCount = expiring.filter(e => e.days <= 7).length;
        const warnCount = expiring.filter(e => e.days > 7 && e.days <= 30).length;
        headline.classList.remove('rfm-headline-clear', 'rfm-headline-warn', 'rfm-headline-urgent');
        if (urgentCount > 0) {
            headline.classList.add('rfm-headline-urgent');
            sub.textContent = `${urgentCount} expired or expiring within 7 days — needs attention now`;
        } else if (warnCount > 0) {
            headline.classList.add('rfm-headline-warn');
            sub.textContent = `${warnCount} expiring within 30 days`;
        } else {
            headline.classList.add('rfm-headline-clear');
            sub.textContent = "You're clear — no forwards expire within 30 days";
        }

        let expHtml = '';
        if (!expiring.length) {
            expHtml = '<p class="info-text rfm-dim" style="margin:0">You\'re clear — no forwards expire within the next 90 days.</p>';
        } else {
            expiring.forEach(e => {
                let cls = '';
                let dayLabel;
                if (e.days < 0) { cls = 'rfm-red'; dayLabel = `${Math.abs(e.days)}d past`; }
                else if (e.days <= 7) { cls = 'rfm-red'; dayLabel = `${e.days}d`; }
                else if (e.days <= 30) { cls = 'rfm-yellow'; dayLabel = `${e.days}d`; }
                else { dayLabel = `${e.days}d`; }
                const addr = (e.f.original_address||'').replace(/,\s*[A-Z]{2}\s+\d{5}.*$/,'');
                expHtml += '<div class="rfm-expiring-row">';
                expHtml += '<div class="rfm-expiring-info"><strong>' + esc(e.f.resident_name) + '</strong> <span class="rfm-dim" style="font-size:0.7rem">' + esc(addr) + '</span></div>';
                expHtml += '<div class="'+cls+'" style="white-space:nowrap;margin-left:8px;font-size:0.8rem;font-weight:700">' + dayLabel + (e.est ? '<span class="rfm-dim" style="font-weight:400"> est</span>' : '') + '</div>';
                expHtml += '</div>';
            });
        }
        $('rfm-dash-expiring').innerHTML = expHtml;

        // Latest Entries — most recently added ACTIVE forwards. Inactive
        // entries have their own "Recently Inactive" card below.
        const latest = rfmData.filter(f => f.is_active).sort((a,b) => b.id - a.id).slice(0, 8);
        let latHtml = '';
        if (!latest.length) {
            latHtml = '<p class="info-text rfm-dim" style="margin:0">No active entries yet.</p>';
        } else {
            latest.forEach(f => {
                latHtml += '<div class="rfm-expiring-row">';
                latHtml += '<div class="rfm-expiring-info"><strong>' + esc(f.resident_name) + '</strong> <span class="rfm-green" style="font-size:0.7rem">Active</span></div>';
                latHtml += '<div style="font-size:0.7rem;white-space:nowrap;margin-left:8px" class="rfm-dim">' + fmtDate(f.start_date) + ' <a href="#" onclick="return false" class="rfm-edit-dash" data-id="'+f.id+'" style="margin-left:4px">edit</a></div>';
                latHtml += '</div>';
            });
        }
        $('rfm-dash-latest').innerHTML = latHtml;
        document.querySelectorAll('.rfm-edit-dash').forEach(btn => {
            btn.addEventListener('click', () => editEntry(parseInt(btn.dataset.id)));
        });

        // Recently Inactive — most recently inactivated forwards (up to 8),
        // auto-expired or manual. Sorted by inactivated_date desc; falls
        // back to id for legacy records with no inactivated_date set.
        const recentInactive = rfmData
            .filter(f => !f.is_active)
            .sort((a, b) => {
                const da = a.inactivated_date || '';
                const db = b.inactivated_date || '';
                if (da !== db) return db.localeCompare(da);
                return b.id - a.id;
            })
            .slice(0, 8);
        let inacHtml = '';
        if (!recentInactive.length) {
            inacHtml = '<p class="info-text rfm-dim" style="margin:0">Nothing inactive yet. Expired forwards will appear here automatically.</p>';
        } else {
            recentInactive.forEach(f => {
                const reasonLabel = f.inactive_reason === 'auto-expired' ? 'Expired' : (f.inactive_reason === 'manual' ? 'Manual' : 'Inactive');
                const reasonCls = f.inactive_reason === 'auto-expired' ? 'rfm-yellow' : 'rfm-dim';
                const dateStr = f.inactivated_date ? fmtDate(f.inactivated_date) : fmtDate(f.expiration_date || f.start_date);
                inacHtml += '<div class="rfm-expiring-row">';
                inacHtml += '<div class="rfm-expiring-info"><strong>' + esc(f.resident_name) + '</strong> <span class="'+reasonCls+'" style="font-size:0.7rem">' + reasonLabel + '</span></div>';
                inacHtml += '<div style="font-size:0.7rem;white-space:nowrap;margin-left:8px" class="rfm-dim">' + dateStr + ' <a href="#" onclick="return false" class="rfm-edit-inac" data-id="'+f.id+'" style="margin-left:4px">edit</a></div>';
                inacHtml += '</div>';
            });
        }
        $('rfm-dash-recent-inactive').innerHTML = inacHtml;
        document.querySelectorAll('.rfm-edit-inac').forEach(btn => {
            btn.addEventListener('click', () => editEntry(parseInt(btn.dataset.id)));
        });
        // View-all link jumps to Forwards tab and pre-selects the Inactive filter.
        const viewInactiveLink = document.querySelector('.rfm-view-inactive-link');
        if (viewInactiveLink) {
            viewInactiveLink.addEventListener('click', e => {
                e.preventDefault();
                $('rfm-status-filter').value = 'inactive';
                showTab('forwards');
            });
        }

        // Stop badges — show custom names where set, truncated to fit
        // the small badge footprint. Full name + count is in the title
        // attribute so hover/long-press reveals it.
        const stopCounts = {};
        active.forEach(f => { const s = f.cbu_stop || 0; stopCounts[s] = (stopCounts[s]||0)+1; });
        let badgeHtml = '';
        Object.keys(stopCounts).sort((a,b) => a-b).forEach(s => {
            const num = parseInt(s);
            const customName = num === 0 ? null : getStopName(num);
            let label;
            if (num === 0 || isNaN(num)) {
                label = '?';
            } else if (customName) {
                label = customName.length > 10 ? customName.slice(0, 9) + '…' : customName;
            } else {
                label = String(num);
            }
            const fullName = num === 0 ? 'Unassigned' : (customName || `Stop ${num}`);
            const titleAttr = `${fullName} — ${stopCounts[s]} active`;
            badgeHtml += '<div class="rfm-stop-badge" data-stop="'+s+'" style="cursor:pointer" title="'+esc(titleAttr)+'"><div style="font-size:0.65rem" class="rfm-dim">'+esc(label)+'</div><div style="font-size:1.1rem;font-weight:700">'+stopCounts[s]+'</div></div>';
        });
        $('rfm-dash-stops').innerHTML = badgeHtml;
        document.querySelectorAll('.rfm-stop-badge').forEach(b => {
            b.addEventListener('click', () => { $('rfm-stop-filter').value = b.dataset.stop; showTab('forwards'); });
        });

        // View all link
        const viewAllLink = document.querySelector('.rfm-view-all-link');
        if (viewAllLink) viewAllLink.addEventListener('click', e => { e.preventDefault(); showTab('forwards'); });
    }

    function renderList() {
        const search = $('rfm-search').value.toLowerCase();
        const stopF = $('rfm-stop-filter').value;
        const statusF = $('rfm-status-filter').value;

        const filtered = rfmData.filter(f => {
            if (statusF === 'active' && !f.is_active) return false;
            if (statusF === 'inactive' && f.is_active) return false;
            if (stopF && (f.cbu_stop || 0) != stopF) return false;
            if (search) {
                const hay = [f.resident_name, f.original_address, f.forwarding_address, (f.ext_codes||[]).join(' '), f.only_id, f.notes].join(' ').toLowerCase();
                if (!hay.includes(search)) return false;
            }
            return true;
        });

        // Stats
        const activeCount = rfmData.filter(f => f.is_active).length;
        const inactive = rfmData.length - activeCount;
        $('rfm-stats').innerHTML = `
            <div class="rfm-stat"><span class="rfm-stat-label">Total</span><span class="rfm-stat-value">${rfmData.length}</span></div>
            <div class="rfm-stat"><span class="rfm-stat-label">Active</span><span class="rfm-stat-value rfm-green">${activeCount}</span></div>
            <div class="rfm-stat"><span class="rfm-stat-label">Inactive</span><span class="rfm-stat-value rfm-dim">${inactive}</span></div>
        `;

        // Group by stop
        const groups = {};
        filtered.forEach(f => { const k = f.cbu_stop || 0; (groups[k] = groups[k] || []).push(f); });
        const keys = Object.keys(groups).sort((a,b) => a-b);

        let html = '';
        keys.forEach(key => {
            const fwds = groups[key];
            const stopNum = parseInt(key);
            const isUnassigned = (stopNum === 0 || isNaN(stopNum));
            const customName = isUnassigned ? null : getStopName(stopNum);
            const displayName = isUnassigned ? 'Unassigned' : (customName || `Stop ${stopNum}`);
            const hasApts = fwds.some(f => /APT\s/i.test(f.original_address || ''));

            // Group header — inline-renameable for non-unassigned stops.
            // The numeric "(stop N)" reference is shown only when a custom
            // name is set, so the user can always see the underlying route
            // position even after renaming.
            html += '<div class="rfm-card"><h3 class="rfm-card-title rfm-stop-header" data-stop-num="' + key + '">';
            html += '<span class="rfm-stop-display-name">' + esc(displayName) + '</span>';
            if (customName) {
                html += ' <span class="rfm-stop-num-suffix rfm-dim">(stop ' + stopNum + ')</span>';
            }
            html += ' <span class="rfm-dim">(' + fwds.length + ')</span>';
            if (!isUnassigned) {
                html += ' <button class="rfm-stop-rename-btn" data-stop-num="' + stopNum + '" title="Rename this stop" aria-label="Rename stop ' + stopNum + '">&#9998;</button>';
            }
            html += '</h3>';
            html += '<div class="rfm-table-wrap"><table class="rfm-table"><thead><tr><th>Name</th><th>Type</th>';
            if (hasApts) html += '<th>Unit</th>';
            html += '<th class="rfm-hide-mobile">Address</th><th>Ext</th><th>Start</th><th class="rfm-hide-mobile">Expires</th><th></th></tr></thead><tbody>';
            fwds.forEach(f => {
                const unit = (f.original_address||'').match(/APT\s+(\S+)/i);
                const shortAddr = (f.original_address||'').replace(/,\s*[A-Z]{2}\s+\d{5}.*$/,'');
                const ext = (f.ext_codes||[]).join(', ') || '-';
                let expires = f.expiration_date, est = false;
                if (!expires && f.start_date) {
                    const d = new Date(f.start_date); d.setFullYear(d.getFullYear()+1);
                    expires = d.toISOString().slice(0,10); est = true;
                }
                let expCls = '';
                if (expires) {
                    const dl = Math.round((new Date(expires)-new Date())/864e5);
                    if (dl <= 7) expCls = 'rfm-red';
                    else if (dl <= 30) expCls = 'rfm-yellow';
                }
                const inact = !f.is_active;
                html += '<tr class="'+(inact?'rfm-inactive':'')+'">';
                html += '<td class="rfm-name">' + esc(f.resident_name) + '</td>';
                html += '<td>' + esc(f.forward_type) + '</td>';
                if (hasApts) html += '<td class="rfm-mono">' + esc(unit?unit[1]:'') + '</td>';
                html += '<td class="rfm-hide-mobile rfm-small">' + esc(shortAddr) + '</td>';
                html += '<td class="rfm-mono">' + esc(ext) + '</td>';
                html += '<td>' + fmtDate(f.start_date) + '</td>';
                html += '<td class="rfm-hide-mobile '+expCls+'">' + fmtDate(expires) + (est?'<span class="rfm-dim"> est</span>':'') + '</td>';
                html += '<td><button class="rfm-edit-btn" data-id="'+f.id+'">edit</button></td>';
                html += '</tr>';
            });
            html += '</tbody></table></div></div>';
        });
        if (!keys.length) html = '<div class="rfm-card"><p class="info-text">No forwards match your filters.</p></div>';
        $('rfm-list').innerHTML = html;

        // Wire edit buttons
        document.querySelectorAll('.rfm-edit-btn').forEach(btn => {
            btn.addEventListener('click', () => editEntry(parseInt(btn.dataset.id)));
        });

        // Wire stop rename buttons — pencil icon next to each group header
        document.querySelectorAll('.rfm-stop-rename-btn').forEach(btn => {
            btn.addEventListener('click', e => {
                e.stopPropagation();
                const num = parseInt(btn.dataset.stopNum);
                if (!isNaN(num)) startStopRename(num);
            });
        });
    }

    /**
     * Inline rename for a CBU stop. Replaces the display-name span with an
     * editable input plus Save/Cancel buttons. Save commits the new name to
     * localStorage via setStopName(); Cancel reverts. Empty input clears the
     * custom name and reverts to the default "Stop N" label.
     *
     * The numeric route position (cbu_stop) is never touched — only the
     * display label changes. Sort order is preserved.
     */
    function startStopRename(num) {
        const header = document.querySelector(`.rfm-stop-header[data-stop-num="${num}"]`);
        if (!header) return;

        const nameSpan = header.querySelector('.rfm-stop-display-name');
        const renameBtn = header.querySelector('.rfm-stop-rename-btn');
        const numSuffix = header.querySelector('.rfm-stop-num-suffix');
        if (!nameSpan || !renameBtn) return;

        const currentCustom = getStopName(num) || '';

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'rfm-stop-rename-input';
        input.value = currentCustom;
        input.placeholder = `Stop ${num}`;
        input.maxLength = 30;
        input.setAttribute('aria-label', `New name for stop ${num}`);

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'rfm-stop-save-btn';
        saveBtn.innerHTML = '&#10003;';
        saveBtn.title = 'Save name';
        saveBtn.setAttribute('aria-label', 'Save stop name');

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'rfm-stop-cancel-btn';
        cancelBtn.innerHTML = '&#10005;';
        cancelBtn.title = 'Cancel';
        cancelBtn.setAttribute('aria-label', 'Cancel rename');

        nameSpan.replaceWith(input);
        renameBtn.style.display = 'none';
        if (numSuffix) numSuffix.style.display = 'none';
        renameBtn.parentNode.insertBefore(saveBtn, renameBtn);
        renameBtn.parentNode.insertBefore(cancelBtn, renameBtn);

        input.focus();
        input.select();

        const commit = () => {
            const newName = input.value.trim();
            if (newName === '') {
                clearStopName(num);
            } else {
                setStopName(num, newName);
            }
            renderList();
            initStopFilter();
            renderDashboard();
        };

        const cancel = () => {
            // Re-render to restore the original DOM
            renderList();
        };

        saveBtn.addEventListener('click', commit);
        cancelBtn.addEventListener('click', cancel);
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); commit(); }
            else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
        });
    }

    function initStopFilter() {
        const sel = $('rfm-stop-filter');
        sel.innerHTML = '<option value="">All Stops</option>';
        const seen = {};
        rfmData.forEach(f => { if (f.cbu_stop) seen[f.cbu_stop] = true; });
        Object.keys(seen).map(Number).sort((a,b)=>a-b).forEach(n => {
            const customName = getStopName(n);
            // When a custom name exists, show it followed by the numeric
            // reference so the user always knows which physical stop it is.
            const label = customName ? `${customName} (${n})` : `Stop ${n}`;
            sel.innerHTML += '<option value="' + n + '">' + esc(label) + '</option>';
        });
    }

    function saveForward() {
        const name = $('rfm-f-name').value.trim();
        if (!name) { alert('Name is required'); return; }
        const editId = $('rfm-f-id').value;
        const entry = {
            resident_name: name,
            forward_type: $('rfm-f-type').value,
            original_address: $('rfm-f-addr').value.trim() || null,
            forwarding_address: $('rfm-f-fwd').value.trim() || null,
            ext_codes: $('rfm-f-ext').value.trim() ? $('rfm-f-ext').value.trim().split(/\s+/) : [],
            only_id: $('rfm-f-only').value.trim() || null,
            start_date: $('rfm-f-start').value || null,
            expiration_date: $('rfm-f-exp').value || null,
            cbu_stop: parseInt($('rfm-f-stop').value) || null,
            notes: $('rfm-f-notes').value.trim() || null,
            is_active: true
        };
        if (editId) {
            // Edit path: compute the field diff against the existing forward
            // and write a single 'update' event capturing only what changed.
            // If nothing changed, no event is written.
            const existing = rfmData.find(f => f.id == editId);
            if (existing) {
                const diff = computeFieldDiff(existing, entry);
                if (Object.keys(diff).length > 0) {
                    appendEvent(eventUpdate(existing.id, diff));
                    save();
                }
            }
        } else {
            // Create path: assign a new id and write a single 'create' event.
            entry.id = rfmNextId++;
            appendEvent(eventCreate(entry));
            save();
        }
        clearForm(); initStopFilter(); showTab('forwards'); renderList();
    }

    function editEntry(id) {
        const f = rfmData.find(d => d.id == id);
        if (!f) return;
        $('rfm-f-id').value = f.id;
        $('rfm-f-name').value = f.resident_name || '';
        $('rfm-f-type').value = f.forward_type || 'Individual';
        $('rfm-f-addr').value = f.original_address || '';
        $('rfm-f-fwd').value = f.forwarding_address || '';
        $('rfm-f-ext').value = (f.ext_codes||[]).join(' ');
        $('rfm-f-only').value = f.only_id || '';
        $('rfm-f-start').value = f.start_date || '';
        $('rfm-f-exp').value = f.expiration_date || '';
        $('rfm-f-stop').value = f.cbu_stop || '';
        $('rfm-f-notes').value = f.notes || '';
        $('rfm-form-title').textContent = f.is_active ? 'Edit Forward' : 'Edit Inactive Forward';
        $('rfm-cancel-btn').classList.remove('rfm-hidden');
        $('rfm-deactivate-btn').classList.remove('rfm-hidden');
        $('rfm-deactivate-btn').textContent = f.is_active ? 'Mark Inactive' : 'Mark Active';
        $('rfm-delete-btn').classList.remove('rfm-hidden');
        renderHistoryFor(f.id);
        showTab('add');
    }

    /**
     * Phase A: render the History panel for a single forward.
     * Pulls every event for the forward, sorts oldest-first, formats each
     * row with action label + relative timestamp + field diff (for updates).
     */
    function renderHistoryFor(forwardId) {
        const events = getEventsForForward(forwardId);
        const details = $('rfm-history-details');
        const countEl = $('rfm-history-count');
        const listEl = $('rfm-history-list');
        if (!events.length) {
            details.classList.add('rfm-hidden');
            return;
        }
        details.classList.remove('rfm-hidden');
        countEl.textContent = `(${events.length})`;

        let html = '';
        events.slice().reverse().forEach(ev => { // newest first in display
            const when = formatRelative(ev.timestamp);
            const whenAbs = ev.timestamp.slice(0, 16).replace('T', ' ');
            let actionLabel = '';
            let detailHtml = '';

            // Pre-history records (migrated from before the event log
            // existed) get an honest "Grandfathered" label so they're not
            // confused with real events. Both the new `grandfathered` flag
            // and the legacy `migrated` flag are recognized so existing
            // v2.0.15 migration events get the new label automatically.
            const isGrandfathered = ev.grandfathered || ev.migrated;

            switch (ev.action) {
                case 'create':
                    actionLabel = isGrandfathered ? 'Grandfathered (pre-history record)' : 'Created';
                    break;
                case 'update': {
                    actionLabel = 'Edited';
                    const changes = Object.entries(ev.fields || {});
                    if (changes.length) {
                        detailHtml = '<ul class="rfm-history-fields">' +
                            changes.map(([field, change]) =>
                                `<li><strong>${esc(fieldLabel(field))}:</strong> ${esc(formatFieldValue(change.from))} <span class="rfm-history-arrow">&rarr;</span> ${esc(formatFieldValue(change.to))}</li>`
                            ).join('') +
                            '</ul>';
                    }
                    break;
                }
                case 'inactivate': {
                    if (isGrandfathered) {
                        actionLabel = 'Grandfathered — was inactive at migration';
                    } else {
                        const reason = ev.fields && ev.fields.reason;
                        actionLabel = reason === 'auto-expired' ? 'Auto-inactivated (Expired)' : 'Marked inactive';
                    }
                    break;
                }
                case 'reactivate':
                    actionLabel = 'Reactivated';
                    break;
                case 'delete':
                    actionLabel = 'Deleted';
                    break;
                default:
                    actionLabel = ev.action;
            }

            html += '<div class="rfm-history-row">';
            html += `<div class="rfm-history-row-head"><span class="rfm-history-action">${esc(actionLabel)}</span><span class="rfm-history-when" title="${esc(whenAbs)}">${esc(when)}</span></div>`;
            if (detailHtml) html += detailHtml;
            html += '</div>';
        });
        listEl.innerHTML = html;
    }

    function deactivateForward() {
        const id = $('rfm-f-id').value;
        if (!id) return;
        const f = rfmData.find(d => d.id == id);
        if (!f) return;
        const newActive = !f.is_active;
        // If reactivating a forward that's still past its expiration, warn.
        // Auto-inactivate will re-inactivate it on the next app load unless
        // the user extends the expiration date.
        if (newActive && isForwardExpired(f)) {
            const proceed = confirm(
                'Heads up: this forward is still past its expiration date. ' +
                'If you mark it active without updating the expiration, the ' +
                'next app load will inactivate it again.\n\nMark active anyway?'
            );
            if (!proceed) return;
        }
        if (newActive) {
            appendEvent(eventReactivate(f.id));
        } else {
            appendEvent(eventInactivate(f.id, 'manual', new Date().toISOString().slice(0, 10)));
        }
        save(); clearForm(); showTab('forwards'); renderList();
    }

    function deleteForward() {
        const id = $('rfm-f-id').value;
        if (!id || !confirm('Delete this forward permanently?')) return;
        appendEvent(eventDelete(parseInt(id)));
        save(); clearForm(); showTab('forwards'); renderList();
    }

    function clearForm() {
        ['rfm-f-id','rfm-f-name','rfm-f-addr','rfm-f-fwd','rfm-f-ext','rfm-f-only','rfm-f-start','rfm-f-exp','rfm-f-stop','rfm-f-notes'].forEach(id => $(id).value = '');
        $('rfm-f-type').value = 'Individual';
        $('rfm-form-title').textContent = 'Add New Forward';
        ['rfm-cancel-btn','rfm-deactivate-btn','rfm-delete-btn'].forEach(id => $(id).classList.add('rfm-hidden'));
        // Hide the History panel — there's no forward to show history for
        // when the form is empty.
        const histDetails = $('rfm-history-details');
        if (histDetails) {
            histDetails.classList.add('rfm-hidden');
            histDetails.removeAttribute('open');
        }
    }

    function exportAll() {
        const blob = new Blob([JSON.stringify(rfmData, null, 2)], {type:'application/json'});
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'route-forwards-' + new Date().toISOString().slice(0,10) + '.json';
        a.click();
    }

    function importFromFile(input) {
        const file = input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = e => doImport(e.target.result);
        reader.readAsText(file);
        input.value = '';
    }

    function importFromPaste() {
        const json = $('rfm-json-paste').value.trim();
        if (!json) return;
        doImport(json);
        $('rfm-json-paste').value = '';
    }

    function doImport(jsonStr) {
        try {
            const entries = JSON.parse(jsonStr);
            if (!Array.isArray(entries)) { alert('JSON must be an array'); return; }
            let added = 0, skipped = 0;
            entries.forEach(e => {
                if (!e.resident_name) { skipped++; return; }
                if (e.only_id && rfmData.some(d => d.only_id === e.only_id)) { skipped++; return; }
                e.id = rfmNextId++;
                if (e.is_active === undefined) e.is_active = true;
                if (!e.ext_codes) e.ext_codes = [];
                if (typeof e.ext_codes === 'string') e.ext_codes = e.ext_codes.split(/\s+/);
                // Phase A: each imported entry becomes a 'create' event in
                // the log so it shows up in history and can be sync'd later.
                appendEvent(eventCreate(e));
                // If the imported record was already inactive, follow up
                // with an inactivate event so the replayed state matches.
                if (e.is_active === false) {
                    appendEvent(eventInactivate(e.id, e.inactive_reason || 'manual', e.inactivated_date || null));
                }
                added++;
            });
            save(); initStopFilter(); renderList();
            alert('Imported ' + added + ' forwards' + (skipped ? ', ' + skipped + ' skipped (duplicates)' : ''));
        } catch(ex) { alert('Invalid JSON: ' + ex.message); }
    }

    function clearAll() {
        if (!confirm('Delete ALL forwards? Export first!')) return;
        if (!confirm('Are you really sure?')) return;
        // Phase A: write a delete event for every existing forward so the
        // history reflects what happened ("user cleared all on this date").
        rfmData.forEach(f => appendEvent(eventDelete(f.id)));
        save(); initStopFilter(); renderList();
    }

    // Init
    initStopFilter();
    renderDashboard();
}
