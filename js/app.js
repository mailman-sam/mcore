// app.js — Entry point, router, initialization

import { appContent, appConfig, fetchAppConfig } from './core.js';
import { initPreferences, toggleTheme } from './theme.js';
import { renderCalendarPage, closeDayDetailsLightbox } from './calendar.js';
import { renderPayPeriodsPage } from './pay-periods.js';
import { renderForm3971Page } from './form3971.js';
import { renderForwardManagerPage } from './forward-manager.js';
import {
    renderLandingPage, renderDisclaimerPage, renderResourcesPage,
    renderAcronymsPage, renderMailManagementPage, renderTimeTablePage,
    clearTimeTableInterval, updateLiveTime
} from './pages.js';

let deferredPrompt;

function router() {
    clearTimeTableInterval();

    const hash = window.location.hash;
    const urlParams = new URLSearchParams(hash.split('?')[1]);
    const currentYear = new Date().getFullYear();

    if (hash.startsWith('#calendar')) {
        const year = parseInt(urlParams.get('year')) || currentYear;
        let carrier = urlParams.get('carrier');

        if (carrier === null) {
            carrier = localStorage.getItem('mcore-selected-carrier') || 'all';
             if (!localStorage.getItem('mcore-calendar-visited')) {
                localStorage.setItem('mcore-calendar-visited', 'true');
            }
        }

        renderCalendarPage(year, carrier);
    } else if (hash.startsWith('#resources')) {
        renderResourcesPage();
    } else if (hash.startsWith('#acronyms')) {
        renderAcronymsPage();
    } else if (hash.startsWith('#pay-periods')) {
        const year = parseInt(urlParams.get('year')) || currentYear;
        renderPayPeriodsPage(year);
    } else if (hash.startsWith('#time-table')) {
        renderTimeTablePage();
    } else if (hash.startsWith('#form-3971')) {
        renderForm3971Page();
    } else if (hash === '#disclaimer') {
        renderDisclaimerPage();
    } else if (hash.startsWith('#mail-management')) {
        renderMailManagementPage();
    } else if (hash.startsWith('#forward-manager')) {
        renderForwardManagerPage();
    } else {
        renderLandingPage();
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    await fetchAppConfig();

    const lightbox = document.getElementById('day-details-lightbox');
    const lightboxCloseBtn = document.getElementById('lightbox-close-btn');
    if (lightboxCloseBtn && lightbox) {
        lightboxCloseBtn.addEventListener('click', closeDayDetailsLightbox);
        lightbox.addEventListener('click', (event) => {
            if (event.target === lightbox) closeDayDetailsLightbox();
        });
    }

    const currentYearSpan = document.getElementById('current-year');
    if (currentYearSpan) currentYearSpan.textContent = new Date().getFullYear();

    const appVersionSpan = document.getElementById('app-version');
    if (appVersionSpan && appConfig.version && typeof appConfig.cacheVersion !== 'undefined') {
        appVersionSpan.textContent = `${appConfig.version}.${appConfig.cacheVersion}`;
    }

    const contactEmailLink = document.getElementById('contact-email-link');
    if (contactEmailLink) {
        const user = 'a.mailman.sam';
        const domain = 'gmail.com';
        contactEmailLink.href = `mailto:${user}@${domain}`;
        contactEmailLink.textContent = 'Contact';
    }

    initPreferences();
    router();
    updateLiveTime();
    setInterval(updateLiveTime, 1000);

    const scrollToTopBtn = document.getElementById('scrollToTopBtn');
    if (scrollToTopBtn) {
        window.addEventListener('scroll', () => {
            window.scrollY > 300 ? scrollToTopBtn.classList.remove('hidden') : scrollToTopBtn.classList.add('hidden');
        });
        scrollToTopBtn.addEventListener('click', (e) => {
            e.preventDefault();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }

    const installAppButton = document.getElementById('install-app-button');

    document.getElementById('home-link').addEventListener('click', () => { window.location.hash = '#landing'; });
    document.getElementById('calendar-nav-link').addEventListener('click', () => { window.location.hash = '#calendar'; });
    document.getElementById('resources-nav-link').addEventListener('click', () => { window.location.hash = '#resources'; });
    document.getElementById('acronyms-nav-link').addEventListener('click', () => { window.location.hash = '#acronyms'; });
    document.getElementById('pay-periods-nav-link').addEventListener('click', () => { window.location.hash = '#pay-periods'; });
    window.addEventListener('hashchange', router);

    const themeToggle = document.getElementById('theme-toggle');
    themeToggle.addEventListener('click', toggleTheme);

    appContent.addEventListener('click', (event) => {
        if (event.target.id === 'disclaimer-link') {
            event.preventDefault();
            window.location.hash = '#disclaimer';
        }
    });

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        installAppButton.style.display = 'flex';
    });
    installAppButton.addEventListener('click', async () => {
        installAppButton.style.display = 'none';
        if (deferredPrompt) {
            await deferredPrompt.prompt();
            deferredPrompt = null;
        }
    });
    window.addEventListener('appinstalled', () => {
        installAppButton.style.display = 'none';
        deferredPrompt = null;
    });

    if ('serviceWorker' in navigator) {
        const swUrl = `service-worker.js?v=${appConfig.cacheVersion || '1'}`;

        navigator.serviceWorker.register(swUrl)
            .then(registration => {
                console.log('ServiceWorker registration successful');

                registration.update();

                registration.addEventListener('updatefound', () => {
                    const installingWorker = registration.installing;
                    if (installingWorker) {
                        installingWorker.addEventListener('statechange', () => {
                            if (installingWorker.state === 'installed') {
                                if (navigator.serviceWorker.controller) {
                                    console.log('New content is available and will be used when all tabs for this page are closed.');
                                } else {
                                    console.log('Content is cached for offline use.');
                                }
                            }
                        });
                    }
                });
            })
            .catch(err => {
                console.error('ServiceWorker registration failed: ', err);
            });

        let refreshing;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (refreshing) return;
            console.log('New service worker has taken control. Reloading page...');
            window.location.reload();
            refreshing = true;
        });
    }
});
