// forward-manager.js — Route Forward Manager tool

import { appContent } from './core.js';

const RFM_STORAGE_KEY = 'mcore-rfm-forwards';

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
 * Used by the nav badge to surface assurance signal across the app.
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
            let exp = f.expiration_date;
            if (!exp && f.start_date) {
                const d = new Date(f.start_date);
                d.setFullYear(d.getFullYear() + 1);
                exp = d.toISOString().slice(0, 10);
            }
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
    const RFM_KEY = RFM_STORAGE_KEY;
    let rfmData = JSON.parse(localStorage.getItem(RFM_KEY) || '[]');
    let rfmNextId = Date.now();
    const save = () => {
        localStorage.setItem(RFM_KEY, JSON.stringify(rfmData));
        // Notify the rest of the app that forward state changed (so the nav badge can refresh).
        window.dispatchEvent(new CustomEvent('mcore:rfm-changed'));
    };

    // Seed placeholder data if empty
    if (rfmData.length === 0) {
        rfmData = [
            {id:1,resident_name:"DOE, John A",forward_type:"Individual",original_address:"123 Elm St, Anytown, CO 80000",forwarding_address:"456 Oak Ave, Newtown, CO 80001",start_date:"2025-03-15",expiration_date:null,ext_codes:["DOEJ123"],only_id:"2500000000000001",is_active:true,cbu_stop:1,notes:"Sample entry"},
            {id:2,resident_name:"SMITH, Jane M",forward_type:"Family",original_address:"789 Pine Dr, Anytown, CO 80000",forwarding_address:null,start_date:"2025-06-01",expiration_date:null,ext_codes:["SMIT789"],only_id:"2500000000000002",is_active:true,cbu_stop:1,notes:"Sample entry"},
            {id:3,resident_name:"JOHNSON, Robert",forward_type:"Individual",original_address:"321 Maple Ct, Anytown, CO 80000",forwarding_address:"654 Birch Ln, Othertown, CO 80002",start_date:"2025-01-10",expiration_date:"2025-07-10",ext_codes:["JOHN321","ROBE321"],only_id:"2500000000000003",is_active:false,cbu_stop:2,notes:"Sample - expired"},
            {id:4,resident_name:"ACME SUPPLIES LLC",forward_type:"Business",original_address:"100 Commerce Blvd Ste 200, Anytown, CO 80000",forwarding_address:null,start_date:"2025-04-01",expiration_date:null,ext_codes:["ACME100"],only_id:"2500000000000004",is_active:true,cbu_stop:3,notes:"Sample business"},
            {id:5,resident_name:"GARCIA, Maria L",forward_type:"Individual",original_address:"555 Cedar Way, Anytown, CO 80000",forwarding_address:null,start_date:"2025-09-20",expiration_date:null,ext_codes:["GARC555"],only_id:"2500000000000005",is_active:true,cbu_stop:2,notes:"Sample entry"}
        ];
        save();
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
                        <h3 class="rfm-card-title">Active by Stop</h3>
                        <div id="rfm-dash-stops" style="display:flex;flex-wrap:wrap;gap:6px"></div>
                    </div>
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
                    <h3 class="rfm-card-title">Privacy</h3>
                    <p class="info-text">Your data never leaves your device. No server, no login, no cloud, no tracking. The Export button saves a file — that's your backup and your database.</p>
                </div>
                <div class="rfm-card">
                    <details>
                        <summary class="rfm-card-title" style="cursor:pointer;user-select:none">AI-Powered OCR — Bulk Import From Sticker Photos</summary>
                        <div style="margin-top:1rem">
                            <p class="info-text">Instead of typing each forward, you can photograph your pink forwarding cards and have an AI read the stickers for you.</p>
                            <h4 style="margin:1rem 0 0.5rem">How To Do It</h4>
                            <ol class="info-text rfm-ol">
                                <li><strong>Take a clear photo</strong> of your pink PS Form 3982 card</li>
                                <li><strong>Open any AI chatbot</strong> that can read images. Most free versions work.</li>
                                <li><strong>Attach your photo</strong> and paste the prompt below</li>
                                <li><strong>Copy the JSON</strong> the AI returns</li>
                                <li>Go to <strong>Import / Export</strong>, paste it, click <strong>Import JSON</strong></li>
                            </ol>
                            <h4 style="margin:1rem 0 0.5rem">The Prompt</h4>
                            <div id="rfm-ocr-prompt" class="rfm-code-block">You are reading a photo of a USPS PS Form 3982 (pink carrier case card) with forwarding stickers. The image may be rotated. Each sticker is a rectangular label with printed text.

For each sticker, extract these fields:
- resident_name: LAST, First MI (as printed, use comma not apostrophe)
- forward_type: Individual, Family, or Business (stickers abbreviate as I/F/B)
- original_address: full street address, city, state, ZIP
- forwarding_address: new address if visible, otherwise null
- start_date: effective date in YYYY-MM-DD format
- expiration_date: end date in YYYY-MM-DD if present, otherwise null
- ext_codes: lookup codes as an array (format: first 4 letters of name + house number, e.g. ["DOEJ123"]). A sticker can have multiple.
- only_id: the long numeric identifier on the sticker (usually 16 digits)
- is_active: false if the sticker has a handwritten checkmark or X across it, otherwise true
- cbu_stop: leave as null (you can fill this in yourself later)
- notes: any observations

Return ONLY a JSON array. No explanation, no markdown fencing. Example:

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
  }
]

Read EVERY sticker. Use null for anything blank or illegible. If the image is rotated, rotate mentally before reading.</div>
                            <button class="button primary-button rfm-btn" style="margin-top:0.5rem" id="rfm-copy-prompt-btn">Copy Prompt</button>
                            <span id="rfm-copy-confirm" class="rfm-hidden" style="color:var(--primary-blue);margin-left:0.5rem;font-size:0.8rem">Copied!</span>
                            <h4 style="margin:1rem 0 0.5rem">Tips for Best Results</h4>
                            <ul class="info-text rfm-ul">
                                <li>One card per photo works best</li>
                                <li>If the AI wraps JSON in <code>\`\`\`json</code> fencing, delete those lines before importing</li>
                                <li>Review the data before importing — AI can misread faded stickers</li>
                                <li>Duplicates are auto-skipped if the Only ID matches</li>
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
        rfmData.push({
            id: rfmNextId++, resident_name: name,
            forward_type: $('rfm-qa-type').value,
            original_address: $('rfm-qa-addr').value.trim() || null,
            forwarding_address: null,
            ext_codes: $('rfm-qa-ext').value.trim() ? $('rfm-qa-ext').value.trim().split(/\s+/) : [],
            only_id: null,
            start_date: $('rfm-qa-start').value || null,
            expiration_date: null,
            cbu_stop: parseInt($('rfm-qa-stop').value) || null,
            cbu_box: null, notes: null, is_active: true, is_temporary: false
        });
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

        // Expiring soon — includes already-expired so carriers see what slipped past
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

        // Latest
        const latest = rfmData.slice().sort((a,b) => b.id - a.id).slice(0, 8);
        let latHtml = '';
        latest.forEach(f => {
            const stCls = f.is_active ? 'rfm-green' : 'rfm-dim';
            latHtml += '<div style="display:flex;justify-content:space-between;align-items:center;font-size:0.8rem;padding:4px 0;border-bottom:1px solid var(--border-light)">';
            latHtml += '<div style="min-width:0;flex:1"><strong>' + esc(f.resident_name) + '</strong> <span class="'+stCls+'" style="font-size:0.7rem">' + (f.is_active?'Active':'Inactive') + '</span></div>';
            latHtml += '<div style="font-size:0.7rem;white-space:nowrap;margin-left:8px" class="rfm-dim">' + fmtDate(f.start_date) + ' <a href="#" onclick="return false" class="rfm-edit-dash" data-id="'+f.id+'" style="margin-left:4px">edit</a></div>';
            latHtml += '</div>';
        });
        $('rfm-dash-latest').innerHTML = latHtml;
        document.querySelectorAll('.rfm-edit-dash').forEach(btn => {
            btn.addEventListener('click', () => editEntry(parseInt(btn.dataset.id)));
        });

        // Stop badges
        const stopCounts = {};
        active.forEach(f => { const s = f.cbu_stop || 0; stopCounts[s] = (stopCounts[s]||0)+1; });
        let badgeHtml = '';
        Object.keys(stopCounts).sort((a,b) => a-b).forEach(s => {
            const label = s == 0 ? '?' : s;
            badgeHtml += '<div class="rfm-stop-badge" data-stop="'+s+'" style="cursor:pointer"><div style="font-size:0.65rem" class="rfm-dim">'+label+'</div><div style="font-size:1.1rem;font-weight:700">'+stopCounts[s]+'</div></div>';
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
            const title = key == 0 ? 'Unassigned' : 'Stop ' + key;
            const hasApts = fwds.some(f => /APT\s/i.test(f.original_address || ''));
            html += '<div class="rfm-card"><h3 class="rfm-card-title">' + title + ' <span class="rfm-dim">(' + fwds.length + ')</span></h3>';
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
    }

    function initStopFilter() {
        const sel = $('rfm-stop-filter');
        sel.innerHTML = '<option value="">All Stops</option>';
        const seen = {};
        rfmData.forEach(f => { if (f.cbu_stop) seen[f.cbu_stop] = true; });
        Object.keys(seen).map(Number).sort((a,b)=>a-b).forEach(n => {
            sel.innerHTML += '<option value="'+n+'">Stop '+n+'</option>';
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
            const idx = rfmData.findIndex(f => f.id == editId);
            if (idx >= 0) { entry.id = rfmData[idx].id; entry.is_active = rfmData[idx].is_active; Object.assign(rfmData[idx], entry); }
        } else {
            entry.id = rfmNextId++;
            rfmData.push(entry);
        }
        save(); clearForm(); initStopFilter(); showTab('forwards'); renderList();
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
        $('rfm-form-title').textContent = 'Edit Forward';
        $('rfm-cancel-btn').classList.remove('rfm-hidden');
        $('rfm-deactivate-btn').classList.remove('rfm-hidden');
        $('rfm-deactivate-btn').textContent = f.is_active ? 'Mark Inactive' : 'Mark Active';
        $('rfm-delete-btn').classList.remove('rfm-hidden');
        showTab('add');
    }

    function deactivateForward() {
        const id = $('rfm-f-id').value;
        if (!id) return;
        const f = rfmData.find(d => d.id == id);
        if (f) f.is_active = !f.is_active;
        save(); clearForm(); showTab('forwards'); renderList();
    }

    function deleteForward() {
        const id = $('rfm-f-id').value;
        if (!id || !confirm('Delete this forward permanently?')) return;
        rfmData = rfmData.filter(f => f.id != id);
        save(); clearForm(); showTab('forwards'); renderList();
    }

    function clearForm() {
        ['rfm-f-id','rfm-f-name','rfm-f-addr','rfm-f-fwd','rfm-f-ext','rfm-f-only','rfm-f-start','rfm-f-exp','rfm-f-stop','rfm-f-notes'].forEach(id => $(id).value = '');
        $('rfm-f-type').value = 'Individual';
        $('rfm-form-title').textContent = 'Add New Forward';
        ['rfm-cancel-btn','rfm-deactivate-btn','rfm-delete-btn'].forEach(id => $(id).classList.add('rfm-hidden'));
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
                rfmData.push(e);
                added++;
            });
            save(); initStopFilter(); renderList();
            alert('Imported ' + added + ' forwards' + (skipped ? ', ' + skipped + ' skipped (duplicates)' : ''));
        } catch(ex) { alert('Invalid JSON: ' + ex.message); }
    }

    function clearAll() {
        if (!confirm('Delete ALL forwards? Export first!')) return;
        if (!confirm('Are you really sure?')) return;
        rfmData = []; save(); initStopFilter(); renderList();
    }

    // Init
    initStopFilter();
    renderDashboard();
}
