// theme.js — Theme management and custom carrier colors

import { CARRIER_COLORS } from './core.js';

const themeIcon = document.getElementById('theme-icon');
const body = document.body;

export let customColors = {};

export function applyTheme(theme) {
    body.classList.remove('theme-light', 'theme-dark');
    body.classList.add(`theme-${theme}`);
    if (theme === 'light') {
        themeIcon.src = 'icons/light-mode.png';
        themeIcon.alt = 'Light Mode Icon';
    } else {
        themeIcon.src = 'icons/dark-mode.png';
        themeIcon.alt = 'Dark Mode Icon';
    }
    localStorage.setItem('mcore-theme', theme);
}

export function toggleTheme() {
    const currentTheme = body.classList.contains('theme-dark') ? 'dark' : 'light';
    const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
    applyTheme(newTheme);
}

export function getCarrierColorProp(colorKey, prop) {
    const defaults = CARRIER_COLORS[colorKey];
    const customs = customColors[colorKey];

    if (prop === 'name') {
        return (customs && customs.name) || defaults.name;
    }
    if (prop === 'color') {
        return (customs && customs.color) || defaults.defaultColor;
    }
    if (prop === 'textColor') {
        return (customs && customs.textColor) || defaults.defaultTextColor;
    }
    if (prop === 'dayCellTextColor') {
        return (customs && customs.dayCellTextColor) || defaults.defaultDayCellTextColor;
    }
    return null;
}

export function updateColorStyles() {
    for (const key in CARRIER_COLORS) {
        if (CARRIER_COLORS[key].defaultColor) {
            const color = getCarrierColorProp(key, 'color');
            const textColor = getCarrierColorProp(key, 'textColor');
            const dayCellTextColor = getCarrierColorProp(key, 'dayCellTextColor');
            document.documentElement.style.setProperty(`--carrier-${key}-bg`, `hsl(${color.h}, ${color.s}%, ${color.l}%)`);
            document.documentElement.style.setProperty(`--carrier-${key}-text`, textColor);
            document.documentElement.style.setProperty(`--carrier-${key}-day-cell-text`, dayCellTextColor);
        }
    }
}

export function loadCustomColors() {
    const savedColors = localStorage.getItem('mcore-custom-colors');
    if (savedColors) {
        customColors = JSON.parse(savedColors);
    } else {
        customColors = {};
    }
    updateColorStyles();
}

export function saveCustomColors() {
    localStorage.setItem('mcore-custom-colors', JSON.stringify(customColors));
}

export function resetCustomColors() {
    customColors = {};
    localStorage.removeItem('mcore-custom-colors');
    updateColorStyles();
}

export function initPreferences() {
    const savedTheme = localStorage.getItem('mcore-theme');
    if (savedTheme) {
        applyTheme(savedTheme);
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        applyTheme('dark');
    } else {
        applyTheme('light');
    }
    loadCustomColors();
}
