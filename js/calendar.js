// calendar.js — Calendar rendering, events, display options

import { FLASH_ANIMATION_TOTAL_DURATION_MS, CARRIER_COLORS, appContent, getDaysInMonth, getObservedHolidayDate } from './core.js';
import { customColors, getCarrierColorProp, saveCustomColors, updateColorStyles, resetCustomColors } from './theme.js';
import {
    getCarrierDayOff, getPayDays, getNALCLabel, getPayPeriodInfo,
    loadT6Routes, saveT6Routes, clearT6Routes, getT6RouteForDate, t6Routes,
    loadLetterSchedule, saveLetterSchedule, clearLetterSchedule, getLetterForDate, letterSchedule
} from './postal-calc.js';

// --- Event data state ---

let allEventsData = [];
let userControls = {};
let specialEventsCache = {};

async function fetchEvents() {
    if (allEventsData.length > 0) return allEventsData;
    try {
        const response = await fetch('data/events.json');
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        allEventsData = data;
        return data;
    } catch (error) {
        console.error('Could not fetch events:', error);
        return [];
    }
}

async function fetchUserControls() {
    const defaultControls = {
        showHolidays: true,
        showDaylightSaving: true,
        showSolstice: true,
        showSeasons: true,
        showPaydays: true,
        showMisc: true,
        showNalcLabels: true,
        eventImageOpacity: 0.25
    };
    let savedControls = {};
    try {
        const savedControlsRaw = localStorage.getItem('mcore-user-controls');
        if (savedControlsRaw) savedControls = JSON.parse(savedControlsRaw);
    } catch (e) {
        console.error("Could not parse user controls from localStorage", e);
        savedControls = {};
    }
    const finalControls = { ...defaultControls, ...savedControls };
    userControls = finalControls;
    localStorage.setItem('mcore-user-controls', JSON.stringify(finalControls));
    return finalControls;
}

function getSpecialEvents(year) {
    if (specialEventsCache[year]) return specialEventsCache[year];
    const events = [];
    let secondSundayInMarch = 1;
    let sundayCount = 0;
    while(sundayCount < 2){
        const d = new Date(year, 2, secondSundayInMarch);
        if(d.getDay() === 0) sundayCount++;
        if(sundayCount < 2) secondSundayInMarch++;
    }
    const dstStart = new Date(year, 2, secondSundayInMarch);
    events.push({ name: "Daylight Saving Start", date: dstStart, type: 'daylight-saving', icon: 'saving.png', info: "Daylight Saving Time begins." });
    let firstSundayInNovember = 1;
    while (new Date(year, 10, firstSundayInNovember).getDay() !== 0) {
        firstSundayInNovember++;
    }
    const dstEnd = new Date(year, 10, firstSundayInNovember);
    events.push({ name: "Daylight Saving End", date: dstEnd, type: 'daylight-saving', icon: 'saving.png', info: "Daylight Saving Time ends." });
    events.push({ name: "Spring Equinox", date: new Date(year, 2, 20), type: 'season', icon: 'spring.png', info: "The beginning of spring." });
    events.push({ name: "Summer Solstice", date: new Date(year, 5, 21), type: 'solstice', icon: 'summer-sol.png', info: "The longest day of the year." });
    events.push({ name: "Fall Equinox", date: new Date(year, 8, 22), type: 'season', icon: 'fall.png', info: "The beginning of fall." });
    events.push({ name: "Winter Solstice", date: new Date(year, 11, 21), type: 'solstice', icon: 'winter-sol.png', info: "The shortest day of the year." });
    specialEventsCache[year] = events;
    return events;
}

function getEventsForDate(date) {
    const year = date.getFullYear();
    const foundEvents = [];
    const specialEvents = getSpecialEvents(year);
    const checkDate = new Date(date);
    checkDate.setHours(0,0,0,0);
    for (const event of specialEvents) {
        const eventDate = new Date(event.date);
        eventDate.setHours(0,0,0,0);
        if (eventDate.getTime() === checkDate.getTime()) {
            foundEvents.push({ name: event.name, info: event.info, type: event.type, icon: event.icon });
        }
    }
    for (const event of allEventsData) {
        let actualEventDate;
        if (typeof event.day === 'string') {
            const ruleParts = event.day.split('-');
            const nth = ['first', 'second', 'third', 'fourth', 'last'].indexOf(ruleParts[0]);
            const dayOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(ruleParts[1]);
            if (nth !== -1 && dayOfWeek !== -1) {
                let tempDate = new Date(year, event.month - 1, 1);
                if (ruleParts[0] === 'last') {
                    tempDate = new Date(year, event.month, 0);
                    while (tempDate.getDay() !== dayOfWeek) {
                        tempDate.setDate(tempDate.getDate() - 1);
                    }
                    actualEventDate = tempDate;
                } else {
                    while (tempDate.getDay() !== dayOfWeek) {
                        tempDate.setDate(tempDate.getDate() + 1);
                    }
                    tempDate.setDate(tempDate.getDate() + nth * 7);
                    actualEventDate = tempDate;
                }
            }
        } else {
            actualEventDate = new Date(year, event.month - 1, event.day);
        }
        if (actualEventDate) {
            const observedEventDate = (event.type === 'holiday') ? getObservedHolidayDate(actualEventDate) : actualEventDate;
            if (observedEventDate.getDate() === date.getDate() &&
                observedEventDate.getMonth() === date.getMonth() &&
                observedEventDate.getFullYear() === date.getFullYear()) {
                foundEvents.push({ name: event.name, info: event.info || `Information for ${event.name} not available.`, type: event.type, icon: event.icon });
            }
        }
    }
    return foundEvents;
}

// --- Accordion state ---

function getOpenAccordionIds() {
    const openAccordionIds = [];
    document.querySelectorAll('.settings-accordion-toggle.active').forEach(toggle => {
        if (toggle.id) {
            openAccordionIds.push(toggle.id);
        }
    });
    return openAccordionIds;
}

function saveAccordionStateToSession() {
    const openAccordionIds = getOpenAccordionIds();
    if (openAccordionIds.length > 0) {
        sessionStorage.setItem('mcore-open-accordions', JSON.stringify(openAccordionIds));
    }
}

function restoreAccordionState(ids) {
    if (!ids || ids.length === 0) return;
    ids.forEach(id => {
        const toggle = document.getElementById(id);
        if (toggle) {
            toggle.classList.add('active');
            const panel = toggle.nextElementSibling;
            if (panel) {
                panel.classList.add('show');
            }
        }
    });
}

function applyAccordionStateFromSession() {
    const openAccordionIdsJSON = sessionStorage.getItem('mcore-open-accordions');
    if (openAccordionIdsJSON) {
        const openAccordionIds = JSON.parse(openAccordionIdsJSON);
        restoreAccordionState(openAccordionIds);
        sessionStorage.removeItem('mcore-open-accordions');
    }
}

// --- Calendar rendering ---

function generateMonthTile(month, year, selectedCarrier) {
    const today = new Date();
    const firstDayOfMonth = new Date(year, month, 1);
    const daysInMonth = getDaysInMonth(month, year);
    const payDaysForYear = getPayDays(year);
    let startDay = firstDayOfMonth.getDay();
    let daysHtml = '';
    for (let i = 0; i < startDay; i++) {
        daysHtml += '<div class="calendar-day other-month"></div>';
    }
    for (let day = 1; day <= daysInMonth; day++) {
        const currentDate = new Date(year, month, day);
        const formattedDate = new Date(Date.UTC(year, month, day)).toISOString().split('T')[0];
        let dayClasses = ['calendar-day'];
        let paydayHtml = '';
        let t6RouteHtml = '';
        let letterScheduleHtml = '';
        let isOffDay = false;
        let highlightClasses = [];
        let dataAttributes = '';
        let eventInfos = [];
        let dayStyles = '';
        if (currentDate.getDate() === today.getDate() && currentDate.getMonth() === today.getMonth() && currentDate.getFullYear() === today.getFullYear()) {
            dayClasses.push('today');
        }
        const isSunday = currentDate.getDay() === 0;
        if (isSunday) {
            isOffDay = true;
            highlightClasses.push('carrier-sunday');
        } else if (selectedCarrier && selectedCarrier !== 'all' && selectedCarrier !== 'none') {
            if (getCarrierDayOff(currentDate, selectedCarrier)) {
                isOffDay = true;
                highlightClasses.push(CARRIER_COLORS[selectedCarrier].class);
            }
        } else if (selectedCarrier === 'all') {
             for (const colorKey in CARRIER_COLORS) {
                if (colorKey !== 'all' && colorKey !== 'none' && getCarrierDayOff(currentDate, colorKey)) {
                    isOffDay = true;
                    highlightClasses.push(CARRIER_COLORS[colorKey].class);
                }
            }
        }

        if (isOffDay) highlightClasses.push('day-off-highlight');
        dayClasses.push(...highlightClasses);
        const events = getEventsForDate(currentDate);
        const visibleEvents = [];
        if (events.length > 0) {
            events.forEach(event => {
                const showEvent = (event.type === 'holiday' && userControls.showHolidays) ||
                                  (event.type === 'daylight-saving' && userControls.showDaylightSaving) ||
                                  (event.type === 'solstice' && userControls.showSolstice) ||
                                  (event.type === 'season' && userControls.showSeasons) ||
                                  (event.type === 'misc' && userControls.showMisc);
                if (showEvent) {
                    visibleEvents.push(event);
                    eventInfos.push({ name: event.name, info: event.info, icon: event.icon });
                }
            });
        }
        if (visibleEvents.length > 0) {
            dayClasses.push('has-event-bg');
            const primaryEvent = visibleEvents[0];
            // Uses document.baseURI to automatically generate the correct absolute path
            const imageUrl = new URL(`icons/${primaryEvent.icon}`, document.baseURI).href;
            dayStyles = `style="--event-bg-image: url('${imageUrl}'); --event-bg-opacity: ${userControls.eventImageOpacity};"`;
        }
        if (eventInfos.length > 0) {
            const jsonString = JSON.stringify(eventInfos);
            const escapedJsonString = jsonString.replace(/'/g, "&#39;").replace(/"/g, "&quot;");
            dataAttributes += `data-is-event="true" data-events-json='${escapedJsonString}'`;
        }

        let nalcHtml = '';
        if (currentDate.getDay() === 6 && userControls.showNalcLabels) {
            nalcHtml = `<span class="nalc-label">${getNALCLabel(currentDate)}</span>`;
        }

        if (payDaysForYear.has(formattedDate) && userControls.showPaydays) {
            paydayHtml = `<img src="icons/money-stack250.png" alt="Pay Day" class="payday-symbol">`;
            dataAttributes += ` data-is-payday="true"`;
        }

        const routeNumber = getT6RouteForDate(currentDate);
        if (routeNumber) {
            t6RouteHtml = `<span class="t6-route-number">${routeNumber}</span>`;
        }

        const scheduleLetter = getLetterForDate(currentDate);
        if (scheduleLetter) {
            letterScheduleHtml = `<span class="schedule-letter">${scheduleLetter}</span>`;
        }

        if (eventInfos.length > 0 || isOffDay || (payDaysForYear.has(formattedDate) && userControls.showPaydays)) {
            dayClasses.push('cursor-pointer');
        } else {
            dayClasses.push('cursor-default');
        }
        daysHtml += `<div class="${dayClasses.join(' ')}" data-date="${currentDate.toISOString().split('T')[0]}" ${dataAttributes} ${dayStyles}>${nalcHtml}${letterScheduleHtml}<span class="day-number">${day}</span><div class="event-icon-container"></div>${paydayHtml}${t6RouteHtml}</div>`;
    }
    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return `<div class="calendar-month-tile card-bg"><div class="calendar-header bg-usps-blue">${monthNames[month]} ${year}<div class="calendar-header-accent-line"></div></div><div class="calendar-day-names">${dayNames.map(name => `<span>${name}</span>`).join('')}</div><div class="calendar-days">${daysHtml}</div></div>`;
}

function jumpToTodayOnCalendar() {
    const todayCell = document.querySelector('.calendar-day.today');
    if (todayCell) {
        setTimeout(() => {
            todayCell.scrollIntoView({ behavior: 'smooth', block: 'center' });
            todayCell.classList.add('flash-highlight-calendar');
            setTimeout(() => {
                todayCell.classList.remove('flash-highlight-calendar');
            }, FLASH_ANIMATION_TOTAL_DURATION_MS);
        }, 200);
    }
}

function openDayDetailsLightbox(dayCell) {
    const lightbox = document.getElementById('day-details-lightbox');
    const dynamicContent = document.getElementById('lightbox-dynamic-content');
    const isEvent = dayCell.dataset.isEvent === 'true';
    const isPayday = dayCell.dataset.isPayday === 'true';
    const date = new Date(dayCell.dataset.date);
    let contentHtml = `<h3 class="lightbox-title">${date.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })}</h3>`;
    contentHtml += '<div class="lightbox-event-list">';
    if (isEvent) {
        const eventData = JSON.parse(dayCell.dataset.eventsJson.replace(/&quot;/g, '"'));
        eventData.forEach(event => {
            contentHtml += `<div class="lightbox-event-item"><img src="icons/${event.icon}" alt="${event.name}" class="lightbox-event-icon"><div class="lightbox-event-details"><h4>${event.name}</h4><p>${event.info}</p></div></div>`;
        });
    }
    if (isPayday) {
        contentHtml += `<div class="lightbox-event-item"><img src="icons/money-stack250.png" alt="Pay Day" class="lightbox-event-icon"><div class="lightbox-event-details"><h4>Pay Day</h4><p>Your pay should be deposited on or around this date.</p></div></div>`;
    }
    contentHtml += '</div>';
    dynamicContent.innerHTML = contentHtml;
    lightbox.classList.add('active');
}

export function closeDayDetailsLightbox() {
    document.getElementById('day-details-lightbox').classList.remove('active');
}

export async function renderCalendarPage(year, selectedCarrier = null, options = {}) {
    await fetchEvents();
    await fetchUserControls();
    loadT6Routes();
    loadLetterSchedule();
    const currentCarrierInfo = selectedCarrier ? CARRIER_COLORS[selectedCarrier] : CARRIER_COLORS['all'];
    const headingTextColorClass = currentCarrierInfo.textClass;

    appContent.innerHTML = `
        <h2 class="page-title tight-padding ${headingTextColorClass}">Carrier Calendar</h2>
        <div class="calendar-main-nav">
            <button id="prev-year-btn" class="nav-button tight-padding">&laquo;</button>
            <span id="current-year-display" class="current-year-display text-usps-blue">${year}</span>
            <button id="next-year-btn" class="nav-button tight-padding">&raquo;</button>
            <button id="today-calendar-btn" class="nav-button">Today</button>
        </div>

        <div class="settings-accordion">
            <button id="display-options-toggle" class="settings-accordion-toggle">Display Options</button>
            <div id="display-options-panel" class="settings-accordion-panel">

                <div class="settings-accordion nested">
                    <button id="color-schedule-toggle" class="settings-accordion-toggle">Color Schedule</button>
                    <div id="color-schedule-panel" class="settings-accordion-panel">
                        <div class="carrier-buttons-grid"></div>
                        <div class="settings-accordion nested">
                            <button id="customize-toggle" class="settings-accordion-toggle">Customize</button>
                            <div id="customize-panel" class="settings-accordion-panel">
                                <p class="info-text">Select a color button above to customize it.</p>
                                <div id="color-customizer-ui" class="color-customizer-ui hidden">
                                    <div class="color-preview-wrapper">
                                        <div id="color-preview-box"></div>
                                        <div class="custom-input-group">
                                            <label for="color-name-input">Name:</label>
                                            <input type="text" id="color-name-input" maxlength="10">
                                        </div>
                                    </div>
                                    <div class="sliders-container">
                                        <div class="slider-group">
                                            <label for="hue-slider">H</label>
                                            <input type="range" id="hue-slider" min="0" max="360" step="1">
                                            <span id="hue-value">0</span>
                                        </div>
                                        <div class="slider-group">
                                            <label for="saturation-slider">S</label>
                                            <input type="range" id="saturation-slider" min="0" max="100" step="1">
                                            <span id="saturation-value">0</span>
                                        </div>
                                        <div class="slider-group">
                                            <label for="lightness-slider">L</label>
                                            <input type="range" id="lightness-slider" min="0" max="100" step="1">
                                            <span id="lightness-value">0</span>
                                        </div>
                                    </div>
                                    <div class="custom-input-group font-color-group">
                                        <label>Button Font:</label>
                                        <div class="font-color-options">
                                            <button data-textcolor="#ffffff" class="font-color-btn light-btn">Light</button>
                                            <button data-textcolor="#000000" class="font-color-btn dark-btn">Dark</button>
                                        </div>
                                    </div>
                                    <div class="custom-input-group font-color-group">
                                        <label>Day Cell Font:</label>
                                        <div class="font-color-options">
                                            <button data-daycelltextcolor="#ffffff" class="font-color-btn day-cell-font-color-btn light-btn">Light</button>
                                            <button data-daycelltextcolor="#000000" class="font-color-btn day-cell-font-color-btn dark-btn">Dark</button>
                                        </div>
                                    </div>
                                </div>
                                <button id="reset-colors-btn" class="nav-button">Reset to Defaults</button>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="settings-accordion nested">
                    <button id="letter-schedule-toggle" class="settings-accordion-toggle">Letter Schedule</button>
                    <div id="letter-schedule-panel" class="settings-accordion-panel">
                        <p class="info-text">Enter up to 3 characters per field. This will disable the color schedule.</p>
                        <div class="letter-schedule-inputs-wrapper">
                            <div class="letter-schedule-inputs"></div>
                            <button id="clear-letter-schedule-btn" class="nav-button clear-btn">Clear</button>
                        </div>
                    </div>
                </div>

                <div class="settings-accordion nested">
                    <button id="filter-events-toggle" class="settings-accordion-toggle">Filter Calendar Events</button>
                    <div id="filter-events-panel" class="settings-accordion-panel">
                         <div class="user-control-nav-box">
                            <button class="nav-button" data-filter="all">All</button>
                            <button class="nav-button" data-filter="none">None</button>
                            <button class="nav-button ${userControls.showHolidays ? 'selected' : ''}" data-filter="holidays">Holidays</button>
                            <button class="nav-button ${userControls.showSeasons ? 'selected' : ''}" data-filter="seasons">Seasons</button>
                            <button class="nav-button ${userControls.showSolstice ? 'selected' : ''}" data-filter="solstice">Solstices</button>
                            <button class="nav-button ${userControls.showDaylightSaving ? 'selected' : ''}" data-filter="daylightSaving"><span class="full-text">Daylight Savings</span><span class="short-text">DST</span></button>
                            <button class="nav-button ${userControls.showPaydays ? 'selected' : ''}" data-filter="paydays">Pay</button>
                            <button class="nav-button ${userControls.showNalcLabels ? 'selected' : ''}" data-filter="nalcLabels">NALC</button>
                            <button class="nav-button ${userControls.showMisc ? 'selected' : ''}" data-filter="misc">Misc</button>
                        </div>
                        <div class="opacity-slider-container">
                            <label for="event-opacity-slider">Opacity:</label>
                            <input type="range" id="event-opacity-slider" min="0" max="1" step="0.05" value="${userControls.eventImageOpacity || 0.25}">
                            <span id="opacity-value-display">${(userControls.eventImageOpacity || 0.25).toFixed(2)}</span>
                        </div>
                    </div>
                </div>

                <div class="settings-accordion nested">
                    <button id="t6-routes-toggle" class="settings-accordion-toggle">T6 Route Rotation</button>
                    <div id="t6-routes-panel" class="settings-accordion-panel">
                         <p class="info-text">Enter your 5 rotating routes. The schedule appears on the calendar in real-time.</p>
                         <div class="t6-route-inputs-wrapper">
                            <div class="t6-route-inputs"></div>
                            <button id="clear-t6-routes-btn" class="nav-button clear-btn">Clear</button>
                         </div>
                    </div>
                </div>

            </div>
        </div>

        <div id="calendar-grid" class="calendar-grid ${selectedCarrier === 'none' ? 'traditional-view' : ''}"></div>
    `;

    const calendarGrid = document.getElementById('calendar-grid');

    function attachDayClickListeners() {
        calendarGrid.querySelectorAll('.calendar-day[data-is-event="true"], .calendar-day[data-is-payday="true"]').forEach(dayCell => {
            dayCell.addEventListener('click', () => openDayDetailsLightbox(dayCell));
        });
    }

    function renderAllMonthTiles() {
        calendarGrid.innerHTML = '';
        for (let i = 0; i < 12; i++) {
            calendarGrid.innerHTML += generateMonthTile(i, year, selectedCarrier);
        }
        attachDayClickListeners();
    }

    function refreshCalendarGridOnly() {
        const activeElement = document.activeElement;
        const isInputActive = activeElement && (
            activeElement.classList.contains('t6-route-input') ||
            activeElement.classList.contains('letter-schedule-input') ||
            activeElement.id === 'color-name-input' ||
            activeElement.closest('.sliders-container') ||
            activeElement.closest('.font-color-options')
        );

        const activeId = activeElement ? activeElement.id : null;
        const activeClasses = activeElement ? Array.from(activeElement.classList) : [];
        const activeIndex = activeElement?.dataset?.index;
        const selectionStart = activeElement ? activeElement.selectionStart : 0;
        const selectionEnd = activeElement ? activeElement.selectionEnd : 0;

        renderAllMonthTiles();

        if (isInputActive) {
            let elementToFocus = null;
            const mainClass = activeClasses.find(c => c.includes('-input'));
            if (mainClass && activeIndex !== undefined) {
                elementToFocus = document.querySelector(`.${mainClass}[data-index="${activeIndex}"]`);
            }

            if (!elementToFocus && activeId) {
                elementToFocus = document.getElementById(activeId);
            }

            if (elementToFocus) {
                elementToFocus.focus();
                if (typeof elementToFocus.setSelectionRange === 'function') {
                    elementToFocus.setSelectionRange(selectionStart, selectionEnd);
                }
            }
        }
    }

    renderAllMonthTiles();

    document.querySelectorAll('.settings-accordion-toggle').forEach(button => {
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            button.classList.toggle('active');
            const panel = button.nextElementSibling;
            panel.classList.toggle('show');
        });
    });

    const colorSchedulePanel = document.getElementById('color-schedule-panel');
    if (colorSchedulePanel) {
        const carrierButtonsContainer = colorSchedulePanel.querySelector('.carrier-buttons-grid');
        if(carrierButtonsContainer){
            let carrierButtonsHtml = `<button class="carrier-color-button ${CARRIER_COLORS['all'].class} ${selectedCarrier === null || selectedCarrier === 'all' ? 'selected' : ''}" data-carrier-color="all"><span class="button-text">All</span></button>`;
            for (const key in CARRIER_COLORS) {
                if (key !== 'all' && key !== 'none') {
                    const carrier = CARRIER_COLORS[key];
                    const buttonName = getCarrierColorProp(key, 'name');
                    carrierButtonsHtml += `<button class="carrier-color-button ${carrier.class} ${selectedCarrier === key ? 'selected' : ''}" data-carrier-color="${key}"><span class="button-text">${buttonName}</span></button>`;
                }
            }
            carrierButtonsHtml += `<button class="carrier-color-button ${CARRIER_COLORS['none'].class} ${selectedCarrier === 'none' ? 'selected' : ''}" data-carrier-color="none"><span class="button-text">None</span></button>`;
            carrierButtonsContainer.innerHTML = carrierButtonsHtml;
        }
    }

    document.getElementById('prev-year-btn').addEventListener('click', () => {
        saveAccordionStateToSession();
        window.location.hash = `#calendar?year=${year - 1}&carrier=${selectedCarrier || ''}`;
    });
    document.getElementById('next-year-btn').addEventListener('click', () => {
        saveAccordionStateToSession();
        window.location.hash = `#calendar?year=${year + 1}&carrier=${selectedCarrier || ''}`;
    });
    document.getElementById('today-calendar-btn').addEventListener('click', () => {
        const actualCurrentYear = new Date().getFullYear();
        if (year !== actualCurrentYear) {
            saveAccordionStateToSession();
            window.location.hash = `#calendar?year=${actualCurrentYear}&carrier=${selectedCarrier || ''}`;
        } else {
            jumpToTodayOnCalendar();
        }
    });

    document.querySelectorAll('.user-control-nav-box .nav-button').forEach(button => {
        button.addEventListener('click', (e) => {
            const openAccordionIds = getOpenAccordionIds();
            const filter = e.currentTarget.dataset.filter;
            const keyMap = { holidays: 'showHolidays', seasons: 'showSeasons', solstice: 'showSolstice', daylightSaving: 'showDaylightSaving', paydays: 'showPaydays', misc: 'showMisc', nalcLabels: 'showNalcLabels' };
            if (filter === 'all') {
                Object.keys(keyMap).forEach(key => userControls[keyMap[key]] = true);
            } else if (filter === 'none') {
                Object.keys(keyMap).forEach(key => userControls[keyMap[key]] = false);
            } else {
                const key = keyMap[filter];
                if (key) userControls[key] = !userControls[key];
            }
            localStorage.setItem('mcore-user-controls', JSON.stringify(userControls));
            renderCalendarPage(year, selectedCarrier, { openAccordionIds });
        });
    });

    const opacitySlider = document.getElementById('event-opacity-slider');
    const opacityDisplay = document.getElementById('opacity-value-display');
    if (opacitySlider && opacityDisplay) {
        opacitySlider.addEventListener('input', (e) => {
            const newOpacity = parseFloat(e.target.value);
            opacityDisplay.textContent = newOpacity.toFixed(2);
            document.querySelectorAll('.calendar-day.has-event-bg').forEach(day => {
                day.style.setProperty('--event-bg-opacity', newOpacity);
            });
        });
        opacitySlider.addEventListener('change', (e) => {
            const newOpacity = parseFloat(e.target.value);
            userControls.eventImageOpacity = newOpacity;
            localStorage.setItem('mcore-user-controls', JSON.stringify(userControls));
        });
    }

    let selectedColorForCustomization = null;
    const customizerUI = document.getElementById('color-customizer-ui');
    const colorNameInput = document.getElementById('color-name-input');
    const fontColorBtns = document.querySelectorAll('.font-color-btn:not(.day-cell-font-color-btn)');
    const dayCellFontColorBtns = document.querySelectorAll('.day-cell-font-color-btn');
    const colorPreviewBox = document.getElementById('color-preview-box');
    const hueSlider = document.getElementById('hue-slider');
    const saturationSlider = document.getElementById('saturation-slider');
    const lightnessSlider = document.getElementById('lightness-slider');
    const hueValue = document.getElementById('hue-value');
    const saturationValue = document.getElementById('saturation-value');
    const lightnessValue = document.getElementById('lightness-value');
    const resetColorsBtn = document.getElementById('reset-colors-btn');

    document.querySelectorAll('.carrier-color-button').forEach(button => {
        button.addEventListener('click', (event) => {
            const customizeAccordion = document.getElementById('customize-toggle');
            const colorKey = event.currentTarget.dataset.carrierColor;

            if (customizeAccordion.classList.contains('active') && colorKey && colorKey !== 'all' && colorKey !== 'none') {
                event.stopPropagation();
                selectedColorForCustomization = colorKey;

                document.querySelectorAll('.carrier-color-button.customizing').forEach(b => b.classList.remove('customizing'));
                event.currentTarget.classList.add('customizing');

                const colorData = getCarrierColorProp(colorKey, 'color');
                const nameData = getCarrierColorProp(colorKey, 'name');
                const textColorData = getCarrierColorProp(colorKey, 'textColor');
                const dayCellTextColorData = getCarrierColorProp(colorKey, 'dayCellTextColor');

                customizerUI.classList.remove('hidden');
                colorNameInput.value = nameData;

                hueSlider.value = colorData.h;
                saturationSlider.value = colorData.s;
                lightnessSlider.value = colorData.l;

                hueValue.textContent = colorData.h;
                saturationValue.textContent = colorData.s;
                lightnessValue.textContent = colorData.l;

                const colorString = `hsl(${colorData.h}, ${colorData.s}%, ${colorData.l}%)`;
                colorPreviewBox.style.backgroundColor = colorString;

                fontColorBtns.forEach(btn => {
                    btn.classList.toggle('selected', btn.dataset.textcolor === textColorData);
                });
                dayCellFontColorBtns.forEach(btn => {
                    btn.classList.toggle('selected', btn.dataset.daycelltextcolor === dayCellTextColorData);
                });

            } else {
                saveAccordionStateToSession();
                const newCarrier = colorKey || '';
                localStorage.setItem('mcore-selected-carrier', newCarrier);
                window.location.hash = `#calendar?year=${year}&carrier=${newCarrier}`;
            }
        });
    });

    function updateCustomProperty(prop, value) {
        if (!selectedColorForCustomization) return;
        if (!customColors[selectedColorForCustomization]) {
            customColors[selectedColorForCustomization] = {};
        }
        customColors[selectedColorForCustomization][prop] = value;
        saveCustomColors();
    }

    colorNameInput.addEventListener('keyup', () => {
        updateCustomProperty('name', colorNameInput.value);
        const buttonToUpdate = document.querySelector(`.carrier-color-button[data-carrier-color="${selectedColorForCustomization}"] .button-text`);
        if (buttonToUpdate) {
            buttonToUpdate.textContent = colorNameInput.value;
        }
    });

    fontColorBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const newTextColor = btn.dataset.textcolor;
            updateCustomProperty('textColor', newTextColor);
            updateColorStyles();
            fontColorBtns.forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            refreshCalendarGridOnly();
        });
    });

    dayCellFontColorBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const newTextColor = btn.dataset.daycelltextcolor;
            updateCustomProperty('dayCellTextColor', newTextColor);
            updateColorStyles();
            dayCellFontColorBtns.forEach(b => b.classList.remove('selected'));
            btn.classList.add('selected');
            refreshCalendarGridOnly();
        });
    });

    function handleSliderChange() {
        if (!selectedColorForCustomization) return;

        const h = hueSlider.value;
        const s = saturationSlider.value;
        const l = lightnessSlider.value;

        hueValue.textContent = h;
        saturationValue.textContent = s;
        lightnessValue.textContent = l;

        updateCustomProperty('color', { h: parseInt(h), s: parseInt(s), l: parseInt(l) });

        const colorString = `hsl(${h}, ${s}%, ${l}%)`;
        colorPreviewBox.style.backgroundColor = colorString;

        updateColorStyles();
        refreshCalendarGridOnly();
    }

    hueSlider.addEventListener('input', handleSliderChange);
    saturationSlider.addEventListener('input', handleSliderChange);
    lightnessSlider.addEventListener('input', handleSliderChange);

    resetColorsBtn.addEventListener('click', () => {
        const openAccordionIds = getOpenAccordionIds();
        resetCustomColors();
        renderCalendarPage(year, selectedCarrier, { openAccordionIds });
    });

    function setupInputNavigation(selector, dataArray, saveFunction, onUpdate) {
        const inputs = document.querySelectorAll(selector);

        inputs.forEach((input, idx) => {
            input.addEventListener('input', (e) => {
                dataArray[idx] = e.target.value.toUpperCase();
                saveFunction();
                onUpdate();
            });

            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (idx < inputs.length - 1) {
                        inputs[idx + 1].focus();
                    } else {
                        inputs[idx].blur();
                    }
                }
            });
        });
    }

    const t6InputsContainer = document.querySelector('.t6-route-inputs');
    if (t6InputsContainer) {
        let t6InputHtml = '';
        for (let i = 0; i < 5; i++) {
            t6InputHtml += `<input type="text" inputmode="numeric" pattern="[0-9]*" class="t6-route-input" data-index="${i}" value="${t6Routes[i] || ''}" placeholder="R${i+1}" maxlength="3">`;
        }
        t6InputsContainer.innerHTML = t6InputHtml;
        setupInputNavigation('.t6-route-input', t6Routes, saveT6Routes, refreshCalendarGridOnly);
    }

    const letterInputsContainer = document.querySelector('.letter-schedule-inputs');
    if (letterInputsContainer) {
        let letterInputHtml = '';
        for (let i = 0; i < 6; i++) {
            letterInputHtml += `<input type="text" class="letter-schedule-input" data-index="${i}" value="${letterSchedule[i] || ''}" placeholder="L${i+1}" maxlength="3">`;
        }
        letterInputsContainer.innerHTML = letterInputHtml;

        setupInputNavigation('.letter-schedule-input', letterSchedule, saveLetterSchedule, () => {
            const isUsingLetters = letterSchedule.some(l => l.trim() !== '');
            const wasUsingLetters = selectedCarrier === 'none' && !letterSchedule.every(l => l.trim() === '');

            if (isUsingLetters && !wasUsingLetters) {
                saveAccordionStateToSession();
                window.location.hash = `#calendar?year=${year}&carrier=none`;
            } else if (!isUsingLetters && wasUsingLetters) {
                saveAccordionStateToSession();
                const lastCarrier = localStorage.getItem('mcore-selected-carrier') || 'all';
                window.location.hash = `#calendar?year=${year}&carrier=${lastCarrier}`;
            } else {
                refreshCalendarGridOnly();
            }
        });
    }

    const clearLetterScheduleBtn = document.getElementById('clear-letter-schedule-btn');
    if (clearLetterScheduleBtn) {
        clearLetterScheduleBtn.addEventListener('click', () => {
            clearLetterSchedule();
            const openAccordionIds = getOpenAccordionIds();
            const lastCarrier = localStorage.getItem('mcore-selected-carrier') || 'all';
            renderCalendarPage(year, lastCarrier, { openAccordionIds });
        });
    }

    const clearT6RoutesBtn = document.getElementById('clear-t6-routes-btn');
    if (clearT6RoutesBtn) {
        clearT6RoutesBtn.addEventListener('click', () => {
            clearT6Routes();
            const openAccordionIds = getOpenAccordionIds();
            renderCalendarPage(year, selectedCarrier, { openAccordionIds });
        });
    }

    if (options.openAccordionIds) {
        restoreAccordionState(options.openAccordionIds);
    } else {
        applyAccordionStateFromSession();
    }
}
