// pay-periods.js — Pay periods page

import { FLASH_ANIMATION_TOTAL_DURATION_MS, appContent } from './core.js';
import { getPayPeriodInfo, formatDate } from './postal-calc.js';

function jumpToCurrentPayPeriod() {
    const currentPayPeriodRow = document.querySelector('.pay-period-table .current-pay-period-row');
    if (currentPayPeriodRow) {
        setTimeout(() => {
            currentPayPeriodRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
            currentPayPeriodRow.classList.add('flash-highlight');
            setTimeout(() => {
                currentPayPeriodRow.classList.remove('flash-highlight');
            }, FLASH_ANIMATION_TOTAL_DURATION_MS);
        }, 200);
    }
}

export function renderPayPeriodsPage(year) {
    let tableRowsHtml = '';
    const localToday = new Date();
    const normalizedToday = new Date(Date.UTC(localToday.getUTCFullYear(), localToday.getUTCMonth(), localToday.getUTCDate()));
    let initialDateForYear = new Date(Date.UTC(year, 0, 1));
    let ppInfoIter = getPayPeriodInfo(initialDateForYear);
    while (ppInfoIter.startDate.getUTCFullYear() < year) {
        let nextDate = new Date(ppInfoIter.startDate.getTime());
        nextDate.setUTCDate(nextDate.getUTCDate() + 14);
        ppInfoIter = getPayPeriodInfo(nextDate);
    }
    let currentDate = ppInfoIter.startDate;
    for (let i = 0; i < 28; i++) {
        const ppInfo = getPayPeriodInfo(currentDate);
        if (ppInfo.payPeriodYear > year && ppInfo.payPeriodNumber > 2) break;
        const isCurrentPayPeriod = normalizedToday >= ppInfo.startDate && normalizedToday <= ppInfo.endDate;
        const rowClasses = isCurrentPayPeriod ? 'current-pay-period-row' : '';
        tableRowsHtml += `<tr class="${rowClasses}"><td>${ppInfo.payPeriodYear}-${ppInfo.payPeriodNumber}</td><td>${formatDate(ppInfo.startDate)}</td><td>${formatDate(ppInfo.endDate)}</td><td class="pay-date">${formatDate(ppInfo.payDate)}</td></tr>`;
        let nextDate = new Date(currentDate.getTime());
        nextDate.setUTCDate(nextDate.getUTCDate() + 14);
        currentDate = nextDate;
    }
    appContent.innerHTML = `<div class="page-content-wrapper align-center"><h2 class="page-title">Pay Periods</h2><div class="calendar-main-nav"><button id="prev-pp-year-btn" class="nav-button tight-padding">&laquo;</button><span id="current-pp-year-display" class="current-year-display text-usps-blue">${year}</span><button id="next-pp-year-btn" class="nav-button tight-padding">&raquo;</button><button id="today-pay-period-btn" class="nav-button">Today</button></div><div class="table-container"><table class="pay-period-table"><thead><tr><th>Pay Period (YR-PP)</th><th>Pay Period Start</th><th>Pay Period End</th><th>Pay Date</th></tr></thead><tbody>${tableRowsHtml}</tbody></table></div></div>`;
    const prevPPYearBtn = document.getElementById('prev-pp-year-btn');
    const nextPPYearBtn = document.getElementById('next-pp-year-btn');
    const todayPayPeriodBtn = document.getElementById('today-pay-period-btn');
    prevPPYearBtn.addEventListener('click', () => { window.location.hash = `#pay-periods?year=${year - 1}`; });
    nextPPYearBtn.addEventListener('click', () => { window.location.hash = `#pay-periods?year=${year + 1}`; });
    todayPayPeriodBtn.addEventListener('click', () => {
        const actualCurrentYear = new Date().getFullYear();
        if (year !== actualCurrentYear) {
            window.location.hash = `#pay-periods?year=${actualCurrentYear}`;
            sessionStorage.setItem('mcore-jump-to-pay-today', 'true');
        } else {
            jumpToCurrentPayPeriod();
        }
    });
    if (sessionStorage.getItem('mcore-jump-to-pay-today') === 'true') {
        sessionStorage.removeItem('mcore-jump-to-pay-today');
        setTimeout(jumpToCurrentPayPeriod, 500);
    }
}
