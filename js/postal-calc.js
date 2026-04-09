// postal-calc.js — Postal scheduling math, pay periods, time conversion

import {
    CARRIER_COLORS, T6_CYCLE_MAP, T6_CYCLE_REFERENCE_START_DATE,
    POSTAL_WORK_WEEK_START_DATE, PP_REFERENCE_DATE, PP_REFERENCE_NUMBER,
    PP_REFERENCE_YEAR, padZero
} from './core.js';

export let t6Routes = [];
export let letterSchedule = ['', '', '', '', '', ''];

export function getPostalWorkWeekNumber(date) {
    const targetDateUtcTimestamp = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const targetDate = new Date(targetDateUtcTimestamp);
    const dayOfWeek = targetDate.getUTCDay();
    if (dayOfWeek !== 6) {
        targetDate.setUTCDate(targetDate.getUTCDate() - (dayOfWeek + 1) % 7);
    }
    const diffTime = targetDate.getTime() - POSTAL_WORK_WEEK_START_DATE.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    return Math.floor(diffDays / 7) + 1;
}

export function getRotatingDayIndex(date, rotationLength) {
    const weekNumber = getPostalWorkWeekNumber(date);
    return (weekNumber - 1) % rotationLength;
}

export function getCarrierDayOff(date, carrierColor) {
    if (date.getDay() === 0) return true;
    if (!carrierColor || carrierColor === 'none') return false;
    const carrier = CARRIER_COLORS[carrierColor];
    if (!carrier || typeof carrier.baseDayOffIndex === 'undefined') return false;

    const rotatingIndex = getRotatingDayIndex(date, 6);
    const dayOffIndex = (carrier.baseDayOffIndex + rotatingIndex) % 6;

    const actualDayOfWeek = date.getDay();
    const expectedDayOffForDate = dayOffIndex + 1;
    return actualDayOfWeek === expectedDayOffForDate;
}

export function getPayPeriodInfo(date) {
    const checkDateUtc = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    const diffTime = checkDateUtc - PP_REFERENCE_DATE.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    const payPeriodsPassed = Math.floor(diffDays / 14);
    let currentPayPeriodNumber = PP_REFERENCE_NUMBER + payPeriodsPassed;
    let currentPayPeriodYear = PP_REFERENCE_YEAR;
    while (currentPayPeriodNumber > 26) {
        currentPayPeriodNumber -= 26;
        currentPayPeriodYear++;
    }
    while (currentPayPeriodNumber <= 0) {
        currentPayPeriodNumber += 26;
        currentPayPeriodYear--;
    }
    const ppStartDate = new Date(PP_REFERENCE_DATE.getTime());
    ppStartDate.setUTCDate(ppStartDate.getUTCDate() + (payPeriodsPassed * 14));
    const ppEndDate = new Date(ppStartDate.getTime());
    ppEndDate.setUTCDate(ppEndDate.getUTCDate() + 13);
    const payDate = new Date(ppEndDate.getTime());
    payDate.setUTCDate(ppEndDate.getUTCDate() + 7);
    return { payPeriodYear: currentPayPeriodYear, payPeriodNumber: String(currentPayPeriodNumber).padStart(2, '0'), startDate: ppStartDate, endDate: ppEndDate, payDate: payDate };
}

export function getNALCLabel(date) {
    const ppInfo = getPayPeriodInfo(date);
    const checkDateUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const diffTime = checkDateUtc - ppInfo.startDate.getTime();
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
    const weekNum = diffDays < 7 ? 1 : 2;
    return `${Number(ppInfo.payPeriodNumber)}-${weekNum}`;
}

export function getPayDays(year) {
    const payDays = new Set();
    let ppInfoForRef = getPayPeriodInfo(PP_REFERENCE_DATE);
    let currentPayDate = ppInfoForRef.payDate;
    while (currentPayDate.getFullYear() >= year - 1) {
        const ppInfo = getPayPeriodInfo(currentPayDate);
        if (ppInfo.payDate.getUTCFullYear() === year) {
            payDays.add(ppInfo.payDate.toISOString().split('T')[0]);
        }
        currentPayDate.setUTCDate(currentPayDate.getUTCDate() - 14);
    }
    currentPayDate = ppInfoForRef.payDate;
    while (currentPayDate.getUTCFullYear() <= year + 1) {
        const ppInfo = getPayPeriodInfo(currentPayDate);
        if (ppInfo.payDate.getUTCFullYear() === year) {
            payDays.add(ppInfo.payDate.toISOString().split('T')[0]);
        }
        currentPayDate.setUTCDate(currentPayDate.getUTCDate() + 14);
    }
    return payDays;
}

export function loadT6Routes() {
    const savedRoutes = localStorage.getItem('mcore-t6-routes');
    t6Routes = savedRoutes ? JSON.parse(savedRoutes) : ['', '', '', '', ''];
}

export function saveT6Routes() {
    localStorage.setItem('mcore-t6-routes', JSON.stringify(t6Routes));
}

export function clearT6Routes() {
    t6Routes = ['', '', '', '', ''];
    saveT6Routes();
}

export function getT6RouteForDate(date) {
    if (!t6Routes || t6Routes.length !== 5) return null;
    if (date.getDay() === 0) return null;
    const checkDateUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const diffMillis = checkDateUtc - T6_CYCLE_REFERENCE_START_DATE.getTime();
    const diffDays = Math.floor(diffMillis / (1000 * 60 * 60 * 24));
    const dayInCycle = (diffDays % 42 + 42) % 42;
    const routeIndex = T6_CYCLE_MAP[dayInCycle];
    if (routeIndex !== undefined && routeIndex !== -1) {
        const route = t6Routes[routeIndex];
        return route && route.trim() !== '' ? route : null;
    }
    return null;
}

export function loadLetterSchedule() {
    const savedSchedule = localStorage.getItem('mcore-letter-schedule');
    letterSchedule = savedSchedule ? JSON.parse(savedSchedule) : ['', '', '', '', '', ''];
}

export function saveLetterSchedule() {
    localStorage.setItem('mcore-letter-schedule', JSON.stringify(letterSchedule));
}

export function clearLetterSchedule() {
    letterSchedule = ['', '', '', '', '', ''];
    saveLetterSchedule();
}

export function getLetterForDate(date) {
    if (!letterSchedule || letterSchedule.length !== 6) return null;
    if (date.getUTCDay() === 0) return null;

    let dayOffColorIndex = -1;
    for (const colorKey in CARRIER_COLORS) {
        if (colorKey !== 'all' && colorKey !== 'none') {
            if (getCarrierDayOff(date, colorKey)) {
                dayOffColorIndex = CARRIER_COLORS[colorKey].baseDayOffIndex;
                break;
            }
        }
    }

    if (dayOffColorIndex !== -1) {
        const letter = letterSchedule[dayOffColorIndex];
        return letter && letter.trim() !== '' ? letter : null;
    }

    return null;
}

export function formatDate(date) {
    return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function getToday() {
    const now = new Date();
    const y = now.getFullYear();
    const m = padZero(now.getMonth() + 1);
    const d = padZero(now.getDate());
    return `${y}-${m}-${d}`;
}

export function formatDateDisplay(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-');
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${months[parseInt(m,10)-1]} ${parseInt(d,10)}, ${y}`;
}

export function timeToPostalFormats(timeStr) {
    if (!timeStr) return null;
    const [h, mi] = timeStr.split(':').map(Number);
    const hun = Math.floor(mi / 60 * 100);
    return {
        military: `${padZero(h)}${padZero(mi)}`,
        usps: `${padZero(h)}${padZero(hun)}`
    };
}

export function calcHoursRequested(fromDate, fromTime, thruDate, thruTime) {
    if (!fromDate || !fromTime || !thruDate || !thruTime) return null;
    const from = new Date(`${fromDate}T${fromTime}`);
    const thru = new Date(`${thruDate}T${thruTime}`);
    const diffMs = thru - from;
    if (isNaN(diffMs) || diffMs <= 0) return null;
    const diffMins = Math.floor(diffMs / 60000);
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    const hun = Math.floor(mins / 60 * 100);
    return `${hours} hr${hours !== 1 ? 's' : ''} ${padZero(hun)} hun  (${hours}.${padZero(hun)})`;
}
