// pages.js — Landing, disclaimer, resources, acronyms, mail management, time table

import { MCORE_LOGO_FALLBACK_PATH, appContent, padZero, getDaySuffix } from './core.js';
import { notifyBadgesChanged } from './tool-badges.js';

let allAcronymsData = [];
let allResourcesData = [];
let timeTableInterval = null;

async function fetchAcronymsData() {
    if (allAcronymsData.length > 0) return allAcronymsData;
    try {
        const response = await fetch('data/acronyms.json');
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        allAcronymsData = data;
        return data;
    } catch (error) {
        console.error('Could not fetch acronyms:', error);
        return [];
    }
}

async function fetchAllResourcesData() {
    if (allResourcesData.length > 0) return allResourcesData;
    try {
        const response = await fetch('data/resources.json');
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        allResourcesData = data;
        return data;
    } catch (error) {
        console.error('Could not fetch all resources:', error);
        return [];
    }
}

export function clearTimeTableInterval() {
    if (timeTableInterval) {
        clearInterval(timeTableInterval);
        timeTableInterval = null;
    }
}

export function updateLiveTime() {
    const now = new Date();
    const liveTimeContainer = document.getElementById('live-time-container');
    if (!liveTimeContainer) return;
    const dayName = now.toLocaleDateString('en-US', { weekday: 'long' });
    const monthName = now.toLocaleDateString('en-US', { month: 'long' });
    const dayOfMonth = now.getDate();
    const year = now.getFullYear();
    const dateString = `<span class="live-date">${dayName}, ${monthName} ${dayOfMonth}${getDaySuffix(dayOfMonth)} ${year}</span>`;
    const hours24 = padZero(now.getHours());
    const minutes = padZero(now.getMinutes());
    const seconds = padZero(now.getSeconds());
    const time24String = `${hours24}:${minutes}:${seconds}`;
    const uspsMinutes = Math.floor((now.getMinutes() / 60) * 100);
    const uspsTimeString = `${hours24}:${padZero(uspsMinutes)}:${seconds}`;
    const timeString = `<span class="live-times">${time24String} - USPS: ${uspsTimeString}</span>`;
    liveTimeContainer.innerHTML = `${dateString}${timeString}`;
}

export function renderLandingPage() {
    appContent.innerHTML = `<div class="page-content-wrapper align-center"><h2 class="page-title">Welcome to mCORE</h2><p class="homepage-description"><span class="acronym-highlight">M</span>ail <span class="acronym-highlight">C</span>arrier <span class="acronym-highlight">O</span>perational <span class="acronym-highlight">R</span>esource & <span class="acronym-highlight">E</span>ncyclopedia</p><p class="homepage-info-text">No Ads<br>Always Free<br>Open-source & Safe<br>No Data Collection or Selling Your Info<br>Works great Offline, with Optional Web Links<br></p><div class="button-group"><a href="#disclaimer" id="disclaimer-link" class="button primary-button">Terms & Conditions</a></div><div class="logo-display-area"><img src="icons/mcore-logo.png" alt="mCORE Logo" class="mcore-logo-large" onerror="this.onerror=null; this.src='${MCORE_LOGO_FALLBACK_PATH}';" /></div></div>`;
}

export function renderDisclaimerPage() {
    appContent.innerHTML = `<div class="page-content-wrapper align-left"><h2 class="page-title">Terms & Conditions / Disclaimer of Responsibility</h2><div class="disclaimer-content-area"><p class="info-text"><strong>Important Disclaimer:</strong> This mCORE application is provided for informational and reference purposes only. It is developed independently by a mail carrier, for ALL mail carriers, and is not affiliated with, endorsed by, or sponsored by the United States Postal Service (USPS), any labor union, or any other official entity.</p><p class="info-text">While every effort has been made to ensure the accuracy of the information provided (including, but not limited to, calendar schedules, NALC Resource and federal holidays), this application does not constitute official guidance or legal advice. Postal regulations, labor laws, union contracts, and operational procedures are complex and subject to change.</p><p class="info-text"><strong>Users are solely responsible for verifying all information presented in this application with official USPS sources, union representatives, and/or relevant legal counsel.</strong></p><p class="info-text">The developer(s) of this application disclaim all liability for any errors or omissions in the content provided, or for any actions taken or not taken in reliance on the information contained herein. By using this application, you agree to these terms and understand that you use it at your own risk. The developer(s) shall not be liable for any direct, indirect, incidental, consequential, or punitive damages arising out of your access to, or use of, or inability to use this application.</p><p class="info-text">This application is provided "as is" without warranty of any kind, either express or implied, including, but not limited to, the implied warranties of merchantability, fitness for a particular purpose, or non-infringement.</p><p class="info-text">Thank you for your understanding and continued dedication as a mail carrier.</p><div class="button-group"><a href="#landing" class="button primary-button">Back to Home</a></div><div class="logo-display-area"><img src="icons/mcore-logo.png" alt="mCORE Logo" class="mcore-logo-large" onerror="this.onerror=null; this.src='${MCORE_LOGO_FALLBACK_PATH}';" /></div></div></div>`;
}

// Editorial overrides for the four featured tool cards. Each entry maps the
// internal hash route to the title and value-prop shown on the card.
// The two PS Form tools share a "PS Form NNNN — Name" title pattern so they
// read as a matched pair on the grid.
const FEATURED_TOOLS = {
    '#forward-manager': {
        title: 'Route Forward Manager',
        sub: 'Track every forwarding sticker on your route. Never miss an expiration.'
    },
    '#mail-management': {
        title: 'Mail Management Guide',
        sub: 'Quick reference for COA, Hold Mail, Informed Delivery, and common carrier forms.'
    },
    '#form-3971': {
        title: 'PS Form 3971 — Leave Request',
        sub: 'Auto-calculates hours in USPS hundredths. Remembers your EIN, Pay Loc., and D/A code.'
    },
    '#time-table': {
        title: 'PS Form 1260 — LIVE Time Conversion Table',
        sub: 'The chart from the back of PS Form 1260 (Non-Electronic Clock Rings), made live — current hour and minute highlighted automatically.'
    }
};

// Order: Forward Manager and Mail Management on top (the two big features),
// the two PS Form tools paired together on the bottom row of the 2x2 grid.
// On mobile this collapses to a single column in the same order.
const FEATURED_ORDER = ['#forward-manager', '#mail-management', '#form-3971', '#time-table'];

function categorizeExternal(item) {
    const url = item.url.toLowerCase();
    const title = (item.title || '').toLowerCase();
    if (url.includes('nalc.org') || url.includes('nalchbp.org') || title.includes('nalc')) return 'NALC';
    if (url.includes('nrlca') || title.includes('nrlca')) return 'NRLCA';
    if (url.includes('uline') || url.includes('dmachoice') || url.includes('directmail')) return 'Mail Preferences';
    return 'Safety & Reference';
}

const EXTERNAL_GROUP_ORDER = ['NALC', 'NRLCA', 'Mail Preferences', 'Safety & Reference'];

export function renderResourcesPage() {
    appContent.innerHTML = `
        <div class="page-content-wrapper align-left">
            <h2 class="page-title">Resources</h2>
            <p class="info-text">Custom Tools for mail carriers. Below are External resources if you need them.</p>

            <section class="featured-tools-section">
                <h3 class="featured-tools-heading">mCORE Tools</h3>
                <a href="voice/" class="featured-tool-card voice-tool-card">
                    <h4 class="featured-tool-title">mCORE Voice: one-tap notes</h4>
                    <p class="featured-tool-sub">Tap the icon, talk, tap STOP. Each voice note is saved with the time and where you were, on your phone only. Open it and add it to your home screen.</p>
                </a>
                <div class="featured-tools-grid" id="featured-tools-grid"></div>
            </section>

            <section class="external-resources-section">
                <div class="settings-accordion">
                    <button id="external-resources-toggle" class="settings-accordion-toggle">External Resources <span class="external-resources-count" id="external-resources-count"></span></button>
                    <div id="external-resources-panel" class="settings-accordion-panel">
                        <p class="info-text" style="margin-top:0.5rem">mCORE is independent and not affiliated with USPS, NALC, NRLCA, or any other entity. Always verify with official sources.</p>
                        <div id="external-resources-groups"></div>
                    </div>
                </div>
            </section>

            <div class="button-group"><a href="#landing" class="button primary-button">Back to Home</a></div>
        </div>
    `;

    const featuredGrid = document.getElementById('featured-tools-grid');
    const externalGroups = document.getElementById('external-resources-groups');
    const externalCount = document.getElementById('external-resources-count');

    // Render the four featured tool cards immediately — they don't depend on
    // resources.json since their copy is editorial (FEATURED_TOOLS above).
    // Each card includes a badge placeholder span that the central badge
    // refresher in app.js will populate based on the tool's registered provider.
    featuredGrid.innerHTML = FEATURED_ORDER.map(hash => {
        const tool = FEATURED_TOOLS[hash];
        return `
            <a href="${hash}" class="featured-tool-card">
                <span class="featured-tool-badge hidden" data-tool="${hash}" aria-label="Items needing attention"></span>
                <h4 class="featured-tool-title">${tool.title}</h4>
                <p class="featured-tool-sub">${tool.sub}</p>
            </a>
        `;
    }).join('');

    // Tell the badge system the card slots are ready so it can paint counts.
    notifyBadgesChanged();

    // Wire up the accordion toggle for external resources.
    document.getElementById('external-resources-toggle').addEventListener('click', (e) => {
        e.stopPropagation();
        e.currentTarget.classList.toggle('active');
        e.currentTarget.nextElementSibling.classList.toggle('show');
    });

    // Render the external resources, grouped by category, behind the accordion.
    fetchAllResourcesData().then(data => {
        if (!data || data.length === 0) {
            externalGroups.innerHTML = '<p class="info-text">No external resources available.</p>';
            externalCount.textContent = '(0)';
            return;
        }
        const externals = data.filter(item => !item.url.startsWith('#'));
        externalCount.textContent = `(${externals.length})`;

        const grouped = {};
        externals.forEach(item => {
            const cat = categorizeExternal(item);
            (grouped[cat] = grouped[cat] || []).push(item);
        });

        const groupHtml = EXTERNAL_GROUP_ORDER
            .filter(cat => grouped[cat] && grouped[cat].length > 0)
            .map(cat => {
                const items = grouped[cat].map(item => `
                    <li>
                        <a href="${item.url}" target="_blank" rel="noopener noreferrer" class="resource-link">${item.title}</a>
                        <p class="resource-description">${item.description}</p>
                    </li>
                `).join('');
                return `
                    <div class="external-group">
                        <h4 class="external-group-title">${cat}</h4>
                        <ul class="resource-list">${items}</ul>
                    </div>
                `;
            }).join('');

        externalGroups.innerHTML = groupHtml || '<p class="info-text">No external resources available.</p>';
    });
}

export async function renderAcronymsPage() {
    await fetchAcronymsData();
    appContent.innerHTML = `<div class="page-content-wrapper align-left"><h2 class="page-title">Useful Acronyms</h2><div class="acronym-controls-group"><div class="acronym-search-input-wrapper"> <input type="text" id="acronym-search" placeholder="Search acronyms..." class="text-input search-input"></div><div class="sort-buttons-group"><button id="sort-acronym-asc" class="nav-button">Sort A-Z</button><button id="sort-acronym-desc" class="nav-button">Sort Z-A</button></div></div><div class="table-container"><table class="acronyms-table"><thead><tr><th>Acronym</th><th>Meaning</th></tr></thead><tbody id="acronyms-table-body"></tbody></table></div></div>`;
    const acronymsTableBody = document.getElementById('acronyms-table-body');
    const acronymsSearchInput = document.getElementById('acronym-search');
    const sortAcronymAscBtn = document.getElementById('sort-acronym-asc');
    const sortAcronymDescBtn = document.getElementById('sort-acronym-desc');
    let currentSortOrder = 'asc';
    function renderAcronymsTable() {
        let filteredAcronyms = [...allAcronymsData];
        const searchTerm = acronymsSearchInput.value.toLowerCase();
        if (searchTerm) {
            filteredAcronyms = filteredAcronyms.filter(item => item.acronym.toLowerCase().includes(searchTerm) || item.meaning.toLowerCase().includes(searchTerm));
        }
        const sortedAcronyms = filteredAcronyms.sort((a, b) => currentSortOrder === 'asc' ? a.acronym.localeCompare(b.acronym) : b.acronym.localeCompare(a.acronym));
        acronymsTableBody.innerHTML = sortedAcronyms.map(item => `<tr><td class="font-semibold">${item.acronym}</td><td>${item.meaning}</td></tr>`).join('');
    }
    renderAcronymsTable();
    acronymsSearchInput.addEventListener('keyup', renderAcronymsTable);
    sortAcronymAscBtn.addEventListener('click', () => { currentSortOrder = 'asc'; renderAcronymsTable(); });
    sortAcronymDescBtn.addEventListener('click', () => { currentSortOrder = 'desc'; renderAcronymsTable(); });
}

export function renderMailManagementPage() {
    appContent.innerHTML = `
        <div class="page-content-wrapper align-left">
            <h2 class="page-title">Mail Management Guide</h2>
            <p class="info-text">This guide provides essential information on key USPS services for both carriers and customers, as detailed in the provided Carrier Guide.</p>

            <div class="settings-accordion">
                <button id="coa-toggle" class="settings-accordion-toggle">Change of Address</button>
                <div id="coa-panel" class="settings-accordion-panel">
                    <div class="card card-carrier">
                        <h4>For Letter Carriers</h4>
                        <p class="mb-4"><strong>Change of Address (COA) / Mail Forwarding:</strong> A request to redirect mail to a new location. Both temporary and permanent options exist, and each has a different duration.</p>
                        <ul class="list-disc ml-6">
                            <li><strong>Forms:</strong> Be notified of a COA via a physical Form 3575 or a digital notification in your scanner.</li>
                            <li><strong>Duration:</strong> A permanent COA is active for a total of **18 months**: 12 months for forwarding and an additional 6 months for address correction purposes.</li>
                            <li><strong>What to Forward:</strong>
                                <ul class="list-circle ml-6 mt-2">
                                    <li><strong>First-Class Mail, Priority Mail:</strong> Forwarded for 12 months.</li>
                                    <li><strong>Periodicals (magazines):</strong> Forwarded for up to 60 days.</li>
                                    <li><strong>USPS Marketing Mail:</strong> Generally not forwarded. Handle according to any specific instructions on the mailpiece.</li>
                                </ul>
                            </li>
                        </ul>
                    </div>
                    <div class="card card-customer">
                        <h4>For Customers</h4>
                        <p class="mb-4"><strong>Process:</strong> Customers can submit a COA request either online or in person at a Post Office. It's recommended to submit the request at least two weeks before the move to ensure a smooth transition.</p>
                        <ul class="list-disc ml-6">
                            <li><strong>Online:</strong> Go to <a href="https://www.usps.com/move" target="_blank" class="text-blue-600 hover:underline">USPS.com/move</a>. There is a $1.25 fee for online identity verification.</li>
                            <li><strong>In-Person:</strong> Fill out a PS Form 3575 at any Post Office and show a valid photo ID.</li>
                            <li><strong>Forwarding Start Date:</strong> Mail forwarding can begin as early as 3 business days after the request, but it's best to allow up to 2 weeks for processing.</li>
                            <li><strong>Duration:</strong> A permanent COA lasts for **12 months**. A temporary COA can be requested for **15 days to one year**. For an additional fee, you can purchase an extension of **6, 12, or 18 months**.</li>
                        </ul>
                    </div>
                </div>
            </div>

            <div class="settings-accordion">
                <button id="hold-mail-toggle" class="settings-accordion-toggle">Hold Mail</button>
                <div id="hold-mail-panel" class="settings-accordion-panel">
                    <div class="card card-carrier">
                        <h4>For Letter Carriers</h4>
                        <p class="mb-4"><strong>Hold Mail Service:</strong> A temporary pause in delivery for customers who are away from home for a short period. All mail is held securely at the Post Office.</p>
                        <ul class="list-disc ml-6">
                            <li><strong>Forms:</strong> You will receive a physical or digital notification to hold mail for a specific address. This is often a PS Form 8076 or a notification on your scanner.</li>
                            <li><strong>Duration:</strong> A hold can be placed for a minimum of 3 days and a maximum of 30 days.</li>
                            <li><strong>Carrier Process:</strong> All mail for that address must be held at the Post Office. Do not attempt delivery. The accumulated mail is delivered in one bundle on the first day of resumed delivery, unless the customer opts to pick it up.</li>
                            <li><strong>Pick-up Window:</strong> If a customer chooses to pick up their held mail, they have **10 days** from the end of the hold period to do so before it is returned to the sender.</li>
                        </ul>
                    </div>
                    <div class="card card-customer">
                        <h4>For Customers</h4>
                        <p class="mb-4"><strong>Process:</strong> Customers can submit a Hold Mail request online or in person.</p>
                        <ul class="list-disc ml-6">
                            <li><strong>Online:</strong> Visit the <a href="https://www.usps.com/manage/hold-mail.htm" target="_blank" class="text-blue-600 hover:underline">USPS Hold Mail page</a>. Identity verification is required for the first online request.</li>
                            <li><strong>In-Person:</strong> Complete and submit a PS Form 8076 at your local Post Office.</li>
                            <li><strong>Duration:</strong> A hold can be placed for a minimum of **3 days** and a maximum of **30 days**.</li>
                            <li><strong>Picking Up Mail:</strong> Customers can choose to pick up their mail at the Post Office or have it delivered on the specified resumption date. If picking up, you have **10 days** after the hold ends to retrieve it.</li>
                        </ul>
                    </div>
                </div>
            </div>

            <div class="settings-accordion">
                <button id="informed-delivery-toggle" class="settings-accordion-toggle">Informed Delivery</button>
                <div id="informed-delivery-panel" class="settings-accordion-panel">
                    <div class="card card-carrier">
                        <h4>For Letter Carriers</h4>
                        <p class="mb-4"><strong>Informed Delivery:</strong> A free service for customers that provides a digital preview of their incoming mail. It does not change the physical delivery process for the carrier.</p>
                        <ul class="list-disc ml-6">
                            <li><strong>What is Imaged:</strong> Automated sorting machines capture grayscale images of the front of letter-sized mailpieces.</li>
                            <li><strong>Carrier Impact:</strong> Informed Delivery is for the customer's benefit only. It does not require any specific action from the carrier. Your job is to deliver the physical mail as usual. If a customer asks about a mailpiece they saw online, explain that the image is a preview and the physical mailpiece is in the normal delivery process.</li>
                        </ul>
                    </div>
                    <div class="card card-customer">
                        <h4>For Customers</h4>
                        <p class="mb-4"><strong>How it Works:</strong> As your mail passes through the USPS system, a picture is taken of the address side. This image is then sent to you via a daily email digest or is visible on your online dashboard.</p>
                        <ul class="list-disc ml-6">
                            <li><strong>How to Sign Up:</strong> Create a free USPS.com account and verify your identity.</li>
                            <li><strong>Benefits:</strong> You can see what mail is coming before it arrives, which helps you track important documents and packages. You can also manage package deliveries and leave instructions for your carrier through the dashboard.</li>
                        </ul>
                    </div>
                </div>
            </div>

            <div class="settings-accordion">
                <button id="forms-toggle" class="settings-accordion-toggle">Common Carrier Forms</button>
                <div id="forms-panel" class="settings-accordion-panel">
                    <h3 class="mb-4">Common Carrier Forms</h3>
                    <p class="text-gray-600 mb-6">This is a list of some of the most common forms used by letter carriers for various tasks, from daily duties to administrative and safety procedures.</p>

                    <div class="card card-carrier">
                        <h4>Delivery & Customer Service Forms</h4>
                        <ul class="list-disc ml-6">
                            <li><strong>PS Form 3849 (Delivery Notice/Reminder/Receipt):</strong> This is used to notify a customer of a missed delivery for which a signature or other action is required. For a one-time pick-up, a customer can fill out the back of the notice to authorize another person to pick up the item. The authorized person must present the signed notice and their own photo ID.</li>
                            <li><strong>PS Form 3575 (Change of Address Order):</strong> Used by customers to initiate mail forwarding to a new address.</li>
                            <li><strong>PS Form 8076 (Authorization to Hold Mail):</strong> Used by customers to temporarily hold mail delivery.</li>
                            <li><strong>PS Form 4056 (Your Mailbox Needs Attention):</strong> Left for customers to notify them of a mailbox issue that needs to be corrected.</li>
                        </ul>
                    </div>

                    <div class="card card-carrier">
                        <h4>Time Management & Work Assignment Forms</h4>
                        <ul class="list-disc ml-6">
                            <li><strong>PS Form 3996 (Carrier Auxiliary Control):</strong> A crucial form used to authorize and track overtime or assistance needed to complete a route when the mail volume is heavy.</li>
                            <li><strong>PS Form 1260 (Manual Time Card):</strong> Used to manually record work hours when the electronic scanner system is unavailable.</li>
                            <li><strong>PS Form 3999 (Inspection of Carrier Route):</strong> A form used by management during a route inspection to record information about the route's conditions and workload.</li>
                            <li><strong>PS Form 1813 (Late Leaving & Returning Report):</strong> Used to report and document why a carrier left or returned to the office late.</li>
                        </ul>
                    </div>

                    <div class="card card-carrier">
                        <h4>Personnel & Administrative Forms</h4>
                        <ul class="list-disc ml-6">
                            <li><strong>PS Form 8190 (Joint Grievance Form):</strong> Used by a carrier and union representative to file a formal grievance.</li>
                            <li><strong>PS Form 2480 (Driving Record):</strong> A record of a carrier's driving history.</li>
                            <li><strong>PS Form 2574 (Resignation Form):</strong> Used when a carrier wishes to resign from their position.</li>
                        </ul>
                    </div>

                    <div class="card card-carrier">
                        <h4>Safety & Hazard Forms</h4>
                        <ul class="list-disc ml-6">
                            <li><strong>PS Form 1767 (Report of Hazardous Condition):</strong> Used to report unsafe conditions in the workplace or on the route.</li>
                            <li><strong>PS Form 1778 (Dog Warning Card):</strong> A card or notice used to alert other carriers or personnel about a dog hazard at a specific address.</li>
                        </ul>
                    </div>

                    <div class="card card-customer">
                        <h4>Forms for Authorizing an Agent to Receive Mail</h4>
                        <p>These forms are used to give someone permission to receive and sign for mail on your behalf.</p>
                        <ul class="list-disc ml-6 mt-4">
                            <li><strong>PS Form 1583 (Application for Delivery of Mail Through Agent):</strong> This is used to authorize a **Commercial Mail Receiving Agency (CMRA)** to receive and sign for mail on your behalf. This is a formal, notarized document.</li>
                            <li><strong>PS Form 3801 (Standing Delivery Order):</strong> This form is filed at the Post Office to authorize a specific person to permanently receive and sign for a customer's mail.</li>
                        </ul>
                    </div>
                </div>
            </div>
            <div class="button-group">
                <a href="#resources" class="button primary-button">Back to Resources</a>
            </div>
        </div>
    `;

    document.querySelectorAll('.settings-accordion-toggle').forEach(button => {
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            button.classList.toggle('active');
            const panel = button.nextElementSibling;
            panel.classList.toggle('show');
        });
    });
}

export function renderTimeTablePage() {
    const timeData = [
        { min: 0, hun: '00' }, { min: 1, hun: '02' }, { min: 2, hun: '03' }, { min: 3, hun: '05' }, { min: 4, hun: '07' }, { min: 5, hun: '08' }, { min: 6, hun: '10' }, { min: 7, hun: '12' }, { min: 8, hun: '13' }, { min: 9, hun: '15' }, { min: 10, hun: '17' }, { min: 11, hun: '18' }, { min: 12, hun: '20' }, { min: 13, hun: '22' }, { min: 14, hun: '23' },
        { min: 15, hun: '25' }, { min: 16, hun: '27' }, { min: 17, hun: '28' }, { min: 18, hun: '30' }, { min: 19, hun: '32' }, { min: 20, hun: '33' }, { min: 21, hun: '35' }, { min: 22, hun: '37' }, { min: 23, hun: '38' }, { min: 24, hun: '40' }, { min: 25, hun: '42' }, { min: 26, hun: '43' }, { min: 27, hun: '45' }, { min: 28, hun: '47' }, { min: 29, hun: '48' },
        { min: 30, hun: '50' }, { min: 31, hun: '52' }, { min: 32, hun: '53' }, { min: 33, hun: '55' }, { min: 34, hun: '57' }, { min: 35, hun: '58' }, { min: 36, hun: '60' }, { min: 37, hun: '62' }, { min: 38, hun: '63' }, { min: 39, hun: '65' }, { min: 40, hun: '67' }, { min: 41, hun: '68' }, { min: 42, hun: '70' }, { min: 43, hun: '72' }, { min: 44, hun: '73' },
        { min: 45, hun: '75' }, { min: 46, hun: '77' }, { min: 47, hun: '78' }, { min: 48, hun: '80' }, { min: 49, hun: '82' }, { min: 50, hun: '83' }, { min: 51, hun: '85' }, { min: 52, hun: '87' }, { min: 53, hun: '88' }, { min: 54, hun: '90' }, { min: 55, hun: '92' }, { min: 56, hun: '93' }, { min: 57, hun: '95' }, { min: 58, hun: '97' }, { min: 59, hun: '98' }
    ];
    const hourData = [
        { ord: '12 Midnight', mil: '0000', hour: 0 }, { ord: '1:00 AM', mil: '0100', hour: 1 }, { ord: '2:00 AM', mil: '0200', hour: 2 }, { ord: '3:00 AM', mil: '0300', hour: 3 }, { ord: '4:00 AM', mil: '0400', hour: 4 }, { ord: '5:00 AM', mil: '0500', hour: 5 }, { ord: '6:00 AM', mil: '0600', hour: 6 }, { ord: '7:00 AM', mil: '0700', hour: 7 }, { ord: '8:00 AM', mil: '0800', hour: 8 }, { ord: '9:00 AM', mil: '0900', hour: 9 }, { ord: '10:00 AM', mil: '1000', hour: 10 }, { ord: '11:00 AM', mil: '1100', hour: 11 },
        { ord: '12 Noon', mil: '1200', hour: 12 }, { ord: '1:00 PM', mil: '1300', hour: 13 }, { ord: '2:00 PM', mil: '1400', hour: 14 }, { ord: '3:00 PM', mil: '1500', hour: 15 }, { ord: '4:00 PM', mil: '1600', hour: 16 }, { ord: '5:00 PM', mil: '1700', hour: 17 }, { ord: '6:00 PM', mil: '1800', hour: 18 }, { ord: '7:00 PM', mil: '1900', hour: 19 }, { ord: '8:00 PM', mil: '2000', hour: 20 }, { ord: '9:00 PM', mil: '2100', hour: 21 }, { ord: '10:00 PM', mil: '2200', hour: 22 }, { ord: '11:00 PM', mil: '2300', hour: 23 }
    ];

    let minutesTable = '<div class="time-table-section"><h3>Minutes to Hundredths</h3><table class="time-table"><thead><tr><th>Min</th><th>Hun</th><th>Min</th><th>Hun</th><th>Min</th><th>Hun</th><th>Min</th><th>Hun</th></tr></thead><tbody>';
    for (let i = 0; i < 15; i++) {
        minutesTable += `<tr>`;
        for (let j = 0; j < 4; j++) {
            const index = i + (j * 15);
            if (index < 60) {
                minutesTable += `<td data-minute="${timeData[index].min}">${timeData[index].min}</td><td>.${timeData[index].hun}</td>`;
            }
        }
        minutesTable += `</tr>`;
    }
    minutesTable += '</tbody></table></div>';

    let hoursTable = '<div class="time-table-section"><h3>Ordinary Time to 24-Hour Time</h3><table class="time-table"><thead><tr><th>Ordinary</th><th>24-Hour</th><th>Ordinary</th><th>24-Hour</th></tr></thead><tbody>';
    for (let i = 0; i < 12; i++) {
        hoursTable += `<tr><td data-hour="${hourData[i].hour}">${hourData[i].ord}</td><td>${hourData[i].mil}</td><td data-hour="${hourData[i+12].hour}">${hourData[i+12].ord}</td><td>${hourData[i+12].mil}</td></tr>`;
    }
    hoursTable += '</tbody></table></div>';

    appContent.innerHTML = `<div class="page-content-wrapper align-center"><h2 class="page-title">Time Conversion Table</h2><p class="info-text" style="margin-top:-0.25rem;margin-bottom:1rem">From the back of <strong>PS Form 1260</strong> (Non-Electronic Clock Rings) — made live so the current hour and minute light up automatically.</p><div class="time-table-container">${hoursTable}${minutesTable}</div><div class="button-group"><a href="#resources" class="button primary-button">Back to Resources</a></div></div>`;

    function updateHighlight() {
        const now = new Date();
        const currentHour = now.getHours();
        const currentMinute = now.getMinutes();

        document.querySelectorAll('.time-table .current-time-cell').forEach(el => {
            el.classList.remove('current-time-cell');
        });

        const hourCells = document.querySelectorAll(`.time-table td[data-hour="${currentHour}"]`);
        hourCells.forEach(cell => {
            cell.classList.add('current-time-cell');
            if (cell.nextElementSibling) {
                cell.nextElementSibling.classList.add('current-time-cell');
            }
        });

        const minuteCell = document.querySelector(`.time-table td[data-minute="${currentMinute}"]`);
        if (minuteCell) {
            minuteCell.classList.add('current-time-cell');
            if (minuteCell.nextElementSibling) {
                minuteCell.nextElementSibling.classList.add('current-time-cell');
            }
        }
    }

    updateHighlight();
    timeTableInterval = setInterval(updateHighlight, 1000);
}
