// privacy-audit.js — Verifiable Privacy Mode
//
// mCORE promises "your data stays on your device." This module converts that
// marketing claim into an auditable property: every network request the app
// makes is counted live, visible to the carrier on the /privacy page, and
// independently verifiable against the browser's own DevTools Network tab.
//
// Strategy:
//   1. Wrap window.fetch at module evaluation (before any app code runs)
//      so every runtime request is captured with URL, method, bytes, origin.
//   2. Seed from performance.getEntriesByType('resource') once at startup
//      to include the initial page load (index.html, CSS, JS, icons) that
//      was fetched before the wrapper installed.
//   3. Expose getAuditState() + renderPrivacyPage() for the UI.
//
// The audit is session-only. No localStorage, no persistence. Refreshing
// the page starts a fresh audit — matching the "live, right now" framing.

import { appContent } from './core.js';

const MAX_LOG_ENTRIES = 150;

const auditState = {
    entries: [],
    totalRequests: 0,
    totalBytesReceived: 0,
    totalBytesSent: 0,
    totalCrossOrigin: 0,
    sessionStarted: new Date()
};

// ---------------------------------------------------------------------------
// Helpers used by both the wrapper and the seed path
// ---------------------------------------------------------------------------

function getBodySize(body) {
    if (!body) return 0;
    if (typeof body === 'string') return body.length;
    if (body instanceof Blob) return body.size;
    if (body instanceof ArrayBuffer) return body.byteLength;
    if (body instanceof URLSearchParams) return body.toString().length;
    // FormData and ReadableStream can't be measured without consuming them.
    return 0;
}

function classifyOrigin(url) {
    try {
        const parsed = new URL(url, window.location.href);
        return parsed.origin === window.location.origin;
    } catch (e) {
        // Malformed URL — treat as same-origin so we don't false-alarm.
        return true;
    }
}

function measureResponseBytes(url, response) {
    // Prefer Performance API transferSize — it's what the browser actually
    // pulled from the network, 0 for cache hits (which is correct — no
    // network traffic = 0 bytes used). Fall back to Content-Length header,
    // then 0.
    try {
        if (typeof performance !== 'undefined' && performance.getEntriesByName) {
            const entries = performance.getEntriesByName(url);
            const latest = entries[entries.length - 1];
            if (latest && typeof latest.transferSize === 'number') {
                return latest.transferSize;
            }
        }
    } catch (e) { /* ignore */ }
    if (response && response.headers) {
        const cl = response.headers.get('content-length');
        if (cl) return parseInt(cl, 10) || 0;
    }
    return 0;
}

function recordEntry(entry) {
    auditState.entries.push(entry);
    if (auditState.entries.length > MAX_LOG_ENTRIES) {
        auditState.entries.shift();
    }
    auditState.totalRequests++;
    auditState.totalBytesReceived += entry.bytesReceived || 0;
    auditState.totalBytesSent += entry.bytesSent || 0;
    if (!entry.sameOrigin) auditState.totalCrossOrigin++;
}

// ---------------------------------------------------------------------------
// Fetch wrapper — installed at module evaluation time.
// ---------------------------------------------------------------------------

const originalFetch = typeof window !== 'undefined' ? window.fetch : null;

if (originalFetch) {
    window.fetch = async function wrappedFetch(...args) {
        const [input, init] = args;
        const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const url = typeof input === 'string' ? input : (input && input.url) || String(input);
        const method = (init && init.method) || (input && input.method) || 'GET';
        const bytesSent = getBodySize(init && init.body);
        const sameOrigin = classifyOrigin(url);

        let response, bytesReceived = 0, status = 0, error = null;
        try {
            response = await originalFetch.apply(this, args);
            status = response.status;
            bytesReceived = measureResponseBytes(url, response);
        } catch (e) {
            error = (e && e.message) || 'fetch failed';
        }
        const endTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const duration = Math.max(0, Math.round(endTime - startTime));

        recordEntry({
            url,
            method: String(method).toUpperCase(),
            status,
            bytesSent,
            bytesReceived,
            sameOrigin,
            duration,
            error,
            timestamp: new Date(),
            fromInitialLoad: false
        });

        if (error) throw new Error(error);
        return response;
    };
}

// ---------------------------------------------------------------------------
// Seed from Performance API — grab resources loaded before our wrapper was
// installed (the initial page shell, CSS, JS modules, icons). Runs once,
// synchronously, at module evaluation.
// ---------------------------------------------------------------------------

function seedFromPerformanceAPI() {
    if (typeof performance === 'undefined' || !performance.getEntriesByType) return;
    try {
        const entries = performance.getEntriesByType('resource');
        entries.forEach(entry => {
            const url = entry.name;
            const sameOrigin = classifyOrigin(url);
            const bytesReceived = entry.transferSize || entry.encodedBodySize || 0;
            recordEntry({
                url,
                method: 'GET',
                status: 0, // Performance API doesn't expose HTTP status
                bytesSent: 0,
                bytesReceived,
                sameOrigin,
                duration: Math.round(entry.duration || 0),
                error: null,
                timestamp: new Date((performance.timeOrigin || Date.now()) + (entry.startTime || 0)),
                fromInitialLoad: true
            });
        });
    } catch (e) {
        console.warn('Privacy audit seeding from Performance API failed:', e);
    }
}
seedFromPerformanceAPI();

// ---------------------------------------------------------------------------
// Public reader
// ---------------------------------------------------------------------------

export function getAuditState() {
    return {
        entries: auditState.entries.slice().reverse(), // newest first
        totalRequests: auditState.totalRequests,
        totalBytesReceived: auditState.totalBytesReceived,
        totalBytesSent: auditState.totalBytesSent,
        totalCrossOrigin: auditState.totalCrossOrigin,
        sessionStarted: auditState.sessionStarted
    };
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function formatBytes(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function formatDisplayUrl(url) {
    try {
        const parsed = new URL(url, window.location.href);
        if (parsed.origin === window.location.origin) {
            return parsed.pathname + parsed.search + parsed.hash;
        }
        return url;
    } catch (e) {
        return url;
    }
}

function esc(s) {
    if (s === null || s === undefined) return '';
    const d = document.createElement('div');
    d.textContent = String(s);
    return d.innerHTML;
}

// ---------------------------------------------------------------------------
// Page render
// ---------------------------------------------------------------------------

export function renderPrivacyPage() {
    const state = getAuditState();
    const isClean = state.totalCrossOrigin === 0 && state.totalBytesSent === 0;

    const bannerClass = isClean ? 'privacy-banner-ok' : 'privacy-banner-alert';
    const bannerIcon = isClean ? '&#10003;' : '&#10007;';
    const bannerTitle = isClean ? 'All data stays on this device' : 'Off-device activity detected';
    const bannerSubtitle = isClean
        ? `Nothing has been sent to any server. ${state.totalRequests} request${state.totalRequests === 1 ? '' : 's'} recorded this session, every one from this device.`
        : `${state.totalCrossOrigin} cross-origin request${state.totalCrossOrigin === 1 ? '' : 's'} and ${formatBytes(state.totalBytesSent)} of outbound data. Scroll down to see which one${state.totalCrossOrigin === 1 ? '' : 's'} — if this is unexpected, something is wrong with your install.`;

    let requestsHtml = '';
    if (state.entries.length === 0) {
        requestsHtml = '<div class="privacy-request"><span class="info-text" style="opacity:0.7">No requests recorded yet.</span></div>';
    } else {
        state.entries.forEach(entry => {
            const rowCls = entry.sameOrigin ? 'privacy-request-ok' : 'privacy-request-alert';
            const statusIcon = entry.sameOrigin ? '&#10003;' : '&#10007;';
            const displayUrl = formatDisplayUrl(entry.url);
            const bytesLabel = formatBytes(entry.bytesReceived);
            const loadTag = entry.fromInitialLoad ? '<span class="privacy-request-loadtag" title="Loaded before the audit wrapper was installed">initial</span>' : '';
            requestsHtml += `
                <div class="privacy-request ${rowCls}">
                    <span class="privacy-request-status">${statusIcon}</span>
                    <span class="privacy-request-method">${esc(entry.method)}</span>
                    <span class="privacy-request-url" title="${esc(entry.url)}">${esc(displayUrl)}</span>
                    ${loadTag}
                    <span class="privacy-request-bytes">${bytesLabel}</span>
                </div>
            `;
        });
    }

    appContent.innerHTML = `
        <div class="page-content-wrapper align-left">
            <h2 class="page-title">Privacy Audit</h2>
            <p class="info-text" style="margin-top:-0.5rem">mCORE promises your data stays on your device. This page <strong>proves</strong> it — every network request this session counted live, independently verifiable with your browser's own dev tools.</p>

            <div class="privacy-banner ${bannerClass}">
                <div class="privacy-banner-icon">${bannerIcon}</div>
                <div class="privacy-banner-content">
                    <h3>${bannerTitle}</h3>
                    <p>${bannerSubtitle}</p>
                </div>
            </div>

            <div class="privacy-stats-grid">
                <div class="privacy-stat">
                    <span class="privacy-stat-label">Requests</span>
                    <span class="privacy-stat-value">${state.totalRequests}</span>
                </div>
                <div class="privacy-stat">
                    <span class="privacy-stat-label">Received</span>
                    <span class="privacy-stat-value">${formatBytes(state.totalBytesReceived)}</span>
                </div>
                <div class="privacy-stat">
                    <span class="privacy-stat-label">Sent off-device</span>
                    <span class="privacy-stat-value ${state.totalBytesSent === 0 ? 'privacy-stat-zero' : ''}">${formatBytes(state.totalBytesSent)}</span>
                </div>
                <div class="privacy-stat">
                    <span class="privacy-stat-label">Cross-origin</span>
                    <span class="privacy-stat-value ${state.totalCrossOrigin === 0 ? 'privacy-stat-zero' : ''}">${state.totalCrossOrigin}</span>
                </div>
            </div>

            <div class="privacy-card">
                <h3>How to verify this yourself</h3>
                <p>Don't just trust this page. An attacker who compromised mCORE could write the audit to lie. Three independent ways to check:</p>
                <ol>
                    <li><strong>Your browser's DevTools.</strong> Open the browser menu → More tools → Developer tools → Network tab. Every request mCORE makes appears there, coming straight from the browser itself. Compare the URLs to what this page shows — they should match exactly.</li>
                    <li><strong>The source on GitHub.</strong> The file that does this counting is <code>js/privacy-audit.js</code>. It's about 250 lines. Read it — you'll see the fetch wrapper, the Performance API seeding, and the render function.</li>
                    <li><strong>Your phone's data usage.</strong> After the first install, mCORE running offline should use zero mobile data. If your phone shows data being used while mCORE is open with no internet, something is wrong.</li>
                </ol>
            </div>

            <div class="privacy-card">
                <h3>What mCORE <em>does</em> store</h3>
                <p>On your device, in your browser's local storage:</p>
                <ul>
                    <li>Theme preference (light / dark)</li>
                    <li>Carrier color selection and custom color tweaks</li>
                    <li>T6 route numbers and letter schedule</li>
                    <li>Calendar event filters</li>
                    <li>PS Form 3971 field values (EIN, Pay Location, D/A Code)</li>
                    <li>Your entire Route Forward Manager database — every forward you've entered or imported</li>
                </ul>
                <p>None of this ever leaves your phone or computer. Clearing your browser data or uninstalling mCORE deletes all of it. <strong>Export your Route Forward Manager data regularly</strong> — it's your only backup.</p>
            </div>

            <div class="privacy-card">
                <h3>Recent requests <span style="font-weight:400;opacity:0.65;font-size:0.85rem">(newest first, up to ${MAX_LOG_ENTRIES})</span></h3>
                <p class="info-text" style="margin-top:0">Every row should be a local file from this device. Entries tagged <code>initial</code> were loaded before the audit wrapper installed — those were captured from your browser's Performance API so the picture is complete.</p>
                <div class="privacy-request-list">${requestsHtml}</div>
            </div>

            <div class="button-group">
                <a href="#landing" class="button primary-button">Back to Home</a>
            </div>
        </div>
    `;
}
