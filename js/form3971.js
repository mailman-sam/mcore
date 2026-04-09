// form3971.js — PS Form 3971 leave request tool

import { appContent } from './core.js';
import { getToday, formatDateDisplay, timeToPostalFormats, calcHoursRequested } from './postal-calc.js';

export function renderForm3971Page() {
    const today = getToday();

    const savedEin    = localStorage.getItem('mcore-3971-ein')     || '';
    const savedPayLoc = localStorage.getItem('mcore-3971-pay-loc') || '';
    const savedDaCode = localStorage.getItem('mcore-3971-da-code') || '';

    appContent.innerHTML = `
        <div class="page-content-wrapper align-left">
            <h2 class="page-title">PS Form 3971 — Leave Request Tool</h2>
            <p class="info-text">Fill in your details below. EIN, Pay Loc., and D/A Code are remembered for next time. All other fields reset on each visit.</p>

            <div class="form-3971-wrapper">

                <div class="form-3971-header">
                    <div class="form-3971-header-left">
                        <span class="form-3971-agency">United States Postal Service</span>
                        <span class="form-3971-form-title">Request for or Notification of Absence</span>
                    </div>
                    <div class="form-3971-header-right">
                        <span class="form-3971-number">PS Form 3971</span>
                    </div>
                </div>

                <div class="form-3971-row">
                    <div class="form-3971-cell" style="flex:3">
                        <span class="form-3971-label">Employee ID (EIN)</span>
                        <div class="form-3971-input-row">
                            <input type="text" id="f3971-ein" class="form-3971-input" placeholder="Enter EIN" maxlength="30" value="${savedEin}">
                            <button id="f3971-clear-ein" class="form-3971-clear-btn" title="Clear saved EIN">✕</button>
                        </div>
                    </div>
                    <div class="form-3971-cell" style="flex:2">
                        <span class="form-3971-label">Pay Loc. No.</span>
                        <input type="text" id="f3971-pay-loc" class="form-3971-input" placeholder="e.g. 123" maxlength="10" value="${savedPayLoc}">
                    </div>
                    <div class="form-3971-cell" style="flex:2">
                        <span class="form-3971-label">D/A Code</span>
                        <input type="text" id="f3971-da-code" class="form-3971-input" placeholder="e.g. 21" maxlength="10" value="${savedDaCode}">
                    </div>
                </div>

                <div class="form-3971-row">
                    <div class="form-3971-cell" style="flex:1">
                        <span class="form-3971-label">Date Submitted</span>
                        <div class="form-3971-date-submitted-wrap">
                            <span id="f3971-date-display" class="form-3971-date-display" title="Tap to change date">${formatDateDisplay(today)}</span>
                            <input type="date" id="f3971-date-input" class="form-3971-input form-3971-hidden" value="${today}">
                        </div>
                        <span class="form-3971-sublabel" style="margin-top:4px">Resets to today on next visit</span>
                    </div>
                </div>

                <div class="form-3971-row form-3971-row-from-thru">
                    <div class="form-3971-cell" style="flex:1">
                        <span class="form-3971-label">From</span>
                        <div class="form-3971-dt-group">
                            <div class="form-3971-dt-sub">
                                <span class="form-3971-sublabel">Date</span>
                                <input type="date" id="f3971-from-date" class="form-3971-input" value="${today}">
                            </div>
                            <div class="form-3971-dt-sub">
                                <span class="form-3971-sublabel">Hour</span>
                                <input type="time" id="f3971-from-time" class="form-3971-input">
                                <div id="f3971-from-time-out" class="form-3971-time-out"></div>
                            </div>
                        </div>
                    </div>
                    <div class="form-3971-divider">—</div>
                    <div class="form-3971-cell" style="flex:1">
                        <span class="form-3971-label">Thru</span>
                        <div class="form-3971-dt-group">
                            <div class="form-3971-dt-sub">
                                <span class="form-3971-sublabel">Date</span>
                                <input type="date" id="f3971-thru-date" class="form-3971-input" value="${today}">
                            </div>
                            <div class="form-3971-dt-sub">
                                <span class="form-3971-sublabel">Hour</span>
                                <input type="time" id="f3971-thru-time" class="form-3971-input">
                                <div id="f3971-thru-time-out" class="form-3971-time-out"></div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="form-3971-row form-3971-row-hours">
                    <div class="form-3971-cell" style="flex:1">
                        <span class="form-3971-label">No. of Hours Requested</span>
                        <div id="f3971-hours-out" class="form-3971-hours-out">—</div>
                        <span class="form-3971-sublabel">Auto-calculated from From / Thru</span>
                    </div>
                </div>

                <div class="form-3971-footer-note">
                    Reference tool only — not an official USPS document. Verify all information with official sources before submitting a physical form.
                </div>

            </div>

            <div class="button-group">
                <a href="#resources" class="button primary-button">Back to Resources</a>
            </div>
        </div>
    `;

    const einInput    = document.getElementById('f3971-ein');
    const payLocInput = document.getElementById('f3971-pay-loc');
    const daCodeInput = document.getElementById('f3971-da-code');
    const clearEinBtn = document.getElementById('f3971-clear-ein');

    const dateDisplay = document.getElementById('f3971-date-display');
    const dateInput   = document.getElementById('f3971-date-input');

    const fromDateInput = document.getElementById('f3971-from-date');
    const fromTimeInput = document.getElementById('f3971-from-time');
    const fromTimeOut   = document.getElementById('f3971-from-time-out');

    const thruDateInput = document.getElementById('f3971-thru-date');
    const thruTimeInput = document.getElementById('f3971-thru-time');
    const thruTimeOut   = document.getElementById('f3971-thru-time-out');

    const hoursOut = document.getElementById('f3971-hours-out');

    function updateTimeDisplay(timeStr, el) {
        const fmt = timeToPostalFormats(timeStr);
        if (fmt) {
            el.innerHTML = `<span class="form-3971-mil">Military: <strong>${fmt.military}</strong></span><span class="form-3971-usps">USPS: <strong>${fmt.usps}</strong></span>`;
        } else {
            el.innerHTML = '';
        }
    }

    function updateHours() {
        const result = calcHoursRequested(
            fromDateInput.value, fromTimeInput.value,
            thruDateInput.value, thruTimeInput.value
        );
        hoursOut.textContent = result || '—';
        hoursOut.classList.toggle('form-3971-hours-valid', !!result);
    }

    einInput.addEventListener('input', () => localStorage.setItem('mcore-3971-ein', einInput.value));
    payLocInput.addEventListener('input', () => localStorage.setItem('mcore-3971-pay-loc', payLocInput.value));
    daCodeInput.addEventListener('input', () => localStorage.setItem('mcore-3971-da-code', daCodeInput.value));

    clearEinBtn.addEventListener('click', () => {
        einInput.value = '';
        localStorage.removeItem('mcore-3971-ein');
        einInput.focus();
    });

    dateDisplay.addEventListener('click', () => {
        dateDisplay.classList.add('form-3971-hidden');
        dateInput.classList.remove('form-3971-hidden');
        dateInput.focus();
    });

    dateInput.addEventListener('change', () => {
        dateDisplay.textContent = formatDateDisplay(dateInput.value) || formatDateDisplay(today);
        dateInput.classList.add('form-3971-hidden');
        dateDisplay.classList.remove('form-3971-hidden');
    });

    dateInput.addEventListener('blur', () => {
        dateInput.classList.add('form-3971-hidden');
        dateDisplay.classList.remove('form-3971-hidden');
    });

    fromDateInput.addEventListener('change', () => {
        if (!thruDateInput.value || thruDateInput.value < fromDateInput.value) {
            thruDateInput.value = fromDateInput.value;
        }
        updateHours();
    });

    fromTimeInput.addEventListener('change', () => {
        updateTimeDisplay(fromTimeInput.value, fromTimeOut);
        updateHours();
    });

    thruDateInput.addEventListener('change', updateHours);

    thruTimeInput.addEventListener('change', () => {
        updateTimeDisplay(thruTimeInput.value, thruTimeOut);
        updateHours();
    });
}
