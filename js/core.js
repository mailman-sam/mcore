// core.js — Constants, carrier config, reference dates, shared utilities

export const FLASH_ANIMATION_COUNT = 3;
export const FLASH_ANIMATION_SINGLE_DURATION_MS = 500;
export const FLASH_ANIMATION_TOTAL_DURATION_MS = FLASH_ANIMATION_COUNT * FLASH_ANIMATION_SINGLE_DURATION_MS;

export const MCORE_LOGO_FALLBACK_PATH = 'icons/mcore-logo-fallback.png';

export const T6_CYCLE_REFERENCE_START_DATE = new Date('2025-07-05T00:00:00Z');
export const POSTAL_WORK_WEEK_START_DATE = new Date('2024-11-23T00:00:00Z');
export const PP_REFERENCE_DATE = new Date('2024-12-14T00:00:00Z');
export const PP_REFERENCE_NUMBER = 1;
export const PP_REFERENCE_YEAR = 2025;

export const T6_CYCLE_MAP = [
    -1, -1, 0, 1, 2, 3, 4,
    4, -1, -1, 0, 1, 2, 3,
    3, -1, 4, -1, 0, 1, 2,
    2, -1, 3, 4, -1, 0, 1,
    1, -1, 2, 3, 4, -1, 0,
    0, -1, 1, 2, 3, 4, -1
];

export const CARRIER_COLORS = {
    'none': { name: 'None', class: 'carrier-none', textClass: 'text-calendar-heading-none' },
    'black': { name: 'Black', class: 'carrier-black', textClass: 'text-calendar-heading-black', baseDayOffIndex: 0, defaultColor: { h: 0, s: 0, l: 0 }, defaultTextColor: '#ffffff', defaultDayCellTextColor: '#ffffff' },
    'yellow': { name: 'Yellow', class: 'carrier-yellow', textClass: 'text-calendar-heading-yellow', baseDayOffIndex: 1, defaultColor: { h: 56, s: 100, l: 50 }, defaultTextColor: '#000000', defaultDayCellTextColor: '#000000' },
    'blue': { name: 'Blue', class: 'carrier-blue', textClass: 'text-calendar-heading-blue', baseDayOffIndex: 2, defaultColor: { h: 225, s: 100, l: 56 }, defaultTextColor: '#ffffff', defaultDayCellTextColor: '#ffffff' },
    'green': { name: 'Green', class: 'carrier-green', textClass: 'text-calendar-heading-green', baseDayOffIndex: 3, defaultColor: { h: 120, s: 100, l: 25 }, defaultTextColor: '#ffffff', defaultDayCellTextColor: '#ffffff' },
    'brown': { name: 'Brown', class: 'carrier-brown', textClass: 'text-calendar-heading-brown', baseDayOffIndex: 4, defaultColor: { h: 30, s: 100, l: 24 }, defaultTextColor: '#ffffff', defaultDayCellTextColor: '#ffffff' },
    'red': { name: 'Red', class: 'carrier-red', textClass: 'text-calendar-heading-red', baseDayOffIndex: 5, defaultColor: { h: 0, s: 100, l: 50 }, defaultTextColor: '#ffffff', defaultDayCellTextColor: '#ffffff' },
    'all': { name: 'All', class: 'carrier-sunday', textClass: 'text-calendar-heading-all' }
};

export const appContent = document.getElementById('app-content');

export let appConfig = {};

export async function fetchAppConfig() {
    if (Object.keys(appConfig).length > 0) return appConfig;
    try {
        const response = await fetch(`data/app-config.json?t=${new Date().getTime()}`);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        appConfig = data;
        return data;
    } catch (error) {
        console.error('Could not fetch app config:', error);
        return {};
    }
}

export function padZero(num) {
    return num.toString().padStart(2, '0');
}

export function getDaySuffix(day) {
    if (day > 3 && day < 21) return 'th';
    switch (day % 10) {
        case 1: return "st";
        case 2: return "nd";
        case 3: return "rd";
        default: return "th";
    }
}

export function isLeapYear(year) {
    return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

export function getDaysInMonth(month, year) {
    return new Date(year, month + 1, 0).getDate();
}

export function getObservedHolidayDate(holidayDate) {
    let observedDate = new Date(holidayDate);
    if (observedDate.getDay() === 6) {
        observedDate.setDate(observedDate.getDate() - 1);
    } else if (observedDate.getDay() === 0) {
        observedDate.setDate(observedDate.getDate() + 1);
    }
    return observedDate;
}
