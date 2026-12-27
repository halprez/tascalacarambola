const LANGUAGES = { es: 'Español', en: 'English', de: 'Deutsch' };

const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let translations = {};
let menu = [];
let schedule = null;
let reviews = null;
let language = initialLanguage();

document.addEventListener('DOMContentLoaded', async () => {
    setupThemeToggles();
    setupLanguageSwitcher();
    setupFilmToggle();
    setupVideos();
    [translations, menu, schedule] = await Promise.all([loadTranslations(), loadMenu(), loadSchedule()]);
    setupNeon();
    setLanguage(language);
    revealOnSight();
    reviews = await loadReviews();
    renderReviews();
    setupCarousel();
});

/* ---------- idioma ---------- */

function initialLanguage() {
    const saved = localStorage.getItem('selectedLanguage');
    return saved in LANGUAGES ? saved : detectBrowserLanguage();
}

function detectBrowserLanguage() {
    const codes = (navigator.languages || [navigator.language || 'es']).map(tag => tag.toLowerCase().split('-')[0]);
    return codes.find(code => code in LANGUAGES) || 'es';
}

async function loadTranslations() {
    try {
        return (await (await fetch('./data/translations.json')).json()).translations;
    } catch (error) {
        console.error('Error loading translations:', error);
        return {};
    }
}

function translate(key) {
    return translations[key]?.[language] ?? '';
}

function setLanguage(next) {
    language = next;
    root.lang = next;

    document.querySelectorAll('[data-i18n]').forEach(element => {
        const text = translate(element.dataset.i18n);
        if (text || element.dataset.i18n in translations) setText(element, text);
    });
    document.querySelectorAll('[data-i18n-label]').forEach(element => {
        const label = translate(element.dataset.i18nLabel);
        if (label) element.setAttribute('aria-label', label);
    });
    document.querySelectorAll('[data-i18n-alt]').forEach(image => {
        image.alt = translate(image.dataset.i18nAlt) || image.alt;
    });
    labelNeon();
    renderBulletin();
    document.querySelectorAll('[data-language]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.language === next));
    });

    renderMenu();
    renderReviews();
    updateFilmToggle();
    window.onLanguageChange?.(next);
}

function setupLanguageSwitcher() {
    const switcher = document.querySelector('.languages');
    if (!switcher) return;

    switcher.append(...Object.entries(LANGUAGES).map(([code, name]) => {
        const button = el('button', { type: 'button', lang: code, 'aria-label': name, 'data-language': code }, code.toUpperCase());
        button.addEventListener('click', () => {
            localStorage.setItem('selectedLanguage', code);
            setLanguage(code);
            revealOnSight();
        });
        return button;
    }));
}

/* ---------- texto compuesto a mano ---------- */

function setText(element, text) {
    const unit = element.dataset.set;
    if (!unit || !text) {
        element.textContent = text;
        return;
    }
    if (unit === 'ticker') return setTicker(element, text);

    let index = 0;
    const spans = text.split(/(\s+)/).map(piece => {
        if (!piece.trim()) return piece;
        const span = el('span', { class: unit, 'aria-hidden': 'true' }, piece);
        span.style.setProperty('--i', index++);
        return span;
    });
    element.replaceChildren(el('span', { class: 'visually-hidden' }, text), ...spans);
}

// Teletipo: copias idénticas que avanzan una letra por paso; al recorrer una entera, vuelve a empezar.
function setTicker(element, text) {
    const gap = '   ·   ';
    const copies = Array.from({ length: 5 }, () => el('span', {}, text, el('i', {}, gap)));
    const tape = el('span', { class: 'tape', 'aria-hidden': 'true' }, ...copies);
    tape.style.setProperty('--letters', text.length + gap.length);
    element.replaceChildren(el('span', { class: 'visually-hidden' }, text), tape);
}

/* ---------- día y noche ---------- */

function setupThemeToggles() {
    document.querySelectorAll('.cap').forEach(cap => cap.addEventListener('click', () => flipTheme(cap)));
}

function flipTheme(cap) {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const apply = () => {
        root.dataset.theme = next;
        localStorage.setItem('theme', next);
    };
    if (!document.startViewTransition || !isFilmRunning()) return apply();

    const { left, top, width, height } = cap.getBoundingClientRect();
    root.style.setProperty('--x', `${left + width / 2}px`);
    root.style.setProperty('--y', `${top + height / 2}px`);
    document.startViewTransition(apply);
}

/* ---------- la película: grano, revelados y vídeos ---------- */

function isFilmRunning() {
    return root.classList.contains('film');
}

function setupFilmToggle() {
    document.querySelector('.film-toggle')?.addEventListener('click', () => {
        const running = root.classList.toggle('film');
        localStorage.setItem('film', running ? 'on' : 'off');
        updateFilmToggle();
        document.querySelectorAll('video').forEach(video => running && video.dataset.visible ? play(video) : video.pause());
    });
}

function updateFilmToggle() {
    const toggle = document.querySelector('.film-toggle');
    if (toggle) toggle.textContent = translate(isFilmRunning() ? 'film-stop' : 'film-start') || toggle.textContent;
}

function setupVideos() {
    const observer = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
        target.dataset.visible = isIntersecting ? 'yes' : '';
        if (isIntersecting && isFilmRunning()) play(target);
        else target.pause();
    }), { threshold: .2 });
    document.querySelectorAll('video').forEach(video => observer.observe(video));
}

function play(video) {
    video.play().catch(() => { /* sin permiso de reproducción queda el póster */ });
}

function revealOnSight() {
    const observer = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        target.classList.add('seen');
        observer.unobserve(target);
    }), { threshold: .15 });

    document.querySelectorAll('[data-set], .develop, .stamp, .dish').forEach(element => observer.observe(element));
    document.querySelectorAll('.develop').forEach(element => {
        element.addEventListener('animationend', event => {
            if (event.animationName === 'develop') element.classList.add('developed');
        });
    });
}

/* ---------- neón: abierto o cerrado ---------- */

function setupNeon() {
    const scene = document.querySelector('.door');
    if (!scene || !schedule) return; // sin horario fiable, el neón no se enseña
    const update = () => {
        const now = localTime(schedule.timezone, new Date());
        const open = isOpen(schedule, now);
        scene.classList.toggle('is-open', open);
        scene.classList.toggle('is-closed', !open);
        scene.classList.toggle('is-holiday', isHoliday(schedule, now.date));
        scene.querySelector('.neon').removeAttribute('hidden');
        labelNeon();
    };
    update();
    setInterval(update, 60_000);
}

function labelNeon() {
    const scene = document.querySelector('.door');
    if (!scene) return;
    const state = ['is-open', 'is-holiday'].find(name => scene.classList.contains(name));
    const label = translate({ 'is-open': 'open-now', 'is-holiday': 'closed-holidays' }[state] ?? 'closed-now');
    if (label) scene.querySelector('.neon').setAttribute('aria-label', label);
}

/* ---------- horario y vacaciones: data/horario.json ---------- */

async function loadSchedule() {
    try {
        return await (await fetch('./data/horario.json')).json();
    } catch (error) {
        console.error('Error loading opening hours:', error);
        return null;
    }
}

// Siempre en hora canaria, esté donde esté quien mira la web.
function localTime(timezone, now) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).formatToParts(now).map(({ type, value }) => [type, value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function addDays(date, days) {
    const day = new Date(date);
    day.setUTCDate(day.getUTCDate() + days);
    return day.toISOString().slice(0, 10);
}

function isHoliday({ holidays }, date) {
    return holidays.some(({ from, to }) => date >= from && date <= to);
}

function isWorkingDay(schedule, date) {
    return schedule.weekdays.includes(new Date(date).getUTCDay()) && !isHoliday(schedule, date);
}

function isOpen(schedule, { date, time }) {
    return isWorkingDay(schedule, date) && time >= schedule.opens && time < schedule.closes;
}

function reopeningDay(schedule, { to }) {
    let day = addDays(to, 1);
    while (!isWorkingDay(schedule, day)) day = addDays(day, 1);
    return day;
}

function holidayNotice(schedule, today) {
    const next = schedule.holidays.find(({ from, to }) => today >= addDays(from, -schedule.noticeDays) && today <= to);
    if (!next) return '';
    const spell = date => new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(date));
    return translate('holiday-notice')
        .replace('{from}', spell(next.from))
        .replace('{to}', spell(next.to))
        .replace('{back}', spell(reopeningDay(schedule, next)));
}

function renderBulletin() {
    const bulletin = document.querySelector('.bulletin p');
    if (!bulletin) return;
    const holidays = schedule && holidayNotice(schedule, localTime(schedule.timezone, new Date()).date);
    setText(bulletin, [translate('banner-message'), holidays].filter(Boolean).join('   ·   '));
}

/* ---------- reseñas en Google: data/resenas.json ---------- */

async function loadReviews() {
    if (!document.querySelector('.ad-reviews')) return null;
    try {
        const response = await fetch('./data/resenas.json');
        if (!response.ok) throw new Error(response.status);
        return await response.json();
    } catch (error) {
        console.error('Error loading reviews:', error); // sin datos, la sección no se enseña
        return null;
    }
}

function renderReviews() {
    if (!reviews) return;
    const section = document.querySelector('.ad-reviews');
    const letters = section.querySelector('.letters');
    const month = new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' });

    section.querySelector('.average').replaceChildren(
        el('strong', {}, new Intl.NumberFormat(language, { minimumFractionDigits: 1 }).format(reviews.rating)),
        translate('reviews-total').replace('{total}', new Intl.NumberFormat(language, { useGrouping: 'always' }).format(reviews.total)));
    letters.replaceChildren(...reviews.reviews.map(({ author, date, text }, index) =>
        el('li', { class: index % 2 ? 'letter tilted' : 'letter' },
            el('span', { class: 'stars', role: 'img', 'aria-label': translate('review-rating') },
                ...Array.from({ length: 5 }, () => el('i', {}))),
            ...(text ? [el('blockquote', {}, text)] : []),
            el('p', {}, el('strong', {}, author), el('time', { datetime: date }, month.format(new Date(date)))))));
    section.querySelector('.carousel').hidden = section.querySelector('.reviews-note span').hidden = !reviews.reviews.length;
    section.hidden = false;
}

function setupCarousel() {
    const carousel = document.querySelector('.carousel');
    if (!carousel || !reviews) return;
    const letters = carousel.querySelector('.letters');

    const turn = direction => {
        const step = letters.children[1].offsetLeft - letters.children[0].offsetLeft;
        if (direction > 0) letters.append(letters.firstElementChild);
        else letters.prepend(letters.lastElementChild);
        if (reducedMotion.matches) return;
        const slide = [{ transform: `translateX(${direction * step}px)` }, { transform: 'none' }];
        [...letters.children].forEach(letter => letter.animate(slide, { duration: 500, easing: 'steps(6)' }));
        if (direction > 0) letters.lastElementChild.animate([{ opacity: 0 }, { opacity: 0 }], 500);
    };

    carousel.querySelectorAll('[data-turn]').forEach(button =>
        button.addEventListener('click', () => turn(Number(button.dataset.turn))));
    setInterval(() => {
        if (isFilmRunning() && !document.hidden && !carousel.matches(':hover, :focus-within')) turn(1);
    }, 5000);
}

/* ---------- carta ---------- */

async function loadMenu() {
    if (!document.getElementById('menu-container')) return [];
    try {
        return csvToMenuStructure(parseCSV(await (await fetch('./data/menu.csv')).text()));
    } catch (error) {
        console.error('Error loading menu:', error);
        return [];
    }
}

function parseCSV(text) {
    const [header, ...lines] = text.trim().split(/\r?\n/);
    const columns = header.split(',');
    return lines.map(line => {
        const values = parseCSVLine(line);
        return Object.fromEntries(columns.map((column, index) => [column, values[index] || '']));
    });
}

function parseCSVLine(line) {
    const values = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"' && inQuotes && line[i + 1] === '"') {
            current += '"';
            i++;
        } else if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
            values.push(current);
            current = '';
        } else {
            current += char;
        }
    }
    return [...values, current];
}

function csvToMenuStructure(rows) {
    const categories = new Map();
    rows.forEach(row => {
        const id = row.category_es.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-');
        if (!categories.has(id)) {
            categories.set(id, { id, names: { es: row.category_es, en: row.category_en, de: row.category_de }, items: [] });
        }
        categories.get(id).items.push({
            number: row.id,
            names: { es: row.name_es, en: row.name_en, de: row.name_de },
            prices: [row.price1, row.price2, row.price3].map(price => price.trim()).filter(Boolean)
        });
    });
    return [...categories.values()];
}

function renderMenu() {
    const container = document.getElementById('menu-container');
    if (!container || !menu.length) return;

    container.replaceChildren(
        el('nav', { class: 'menu-navigation', 'aria-label': translate('menu-title') },
            ...menu.map(({ id, names }) => el('a', { href: `#${id}` }, localized(names)))),
        ...menu.map(({ id, names, items }) =>
            el('section', { id, class: 'menu-category' },
                el('h2', {}, localized(names)),
                el('ol', {}, ...items.map(renderDish))))
    );
    initMenuScrollSpy();
}

function renderDish({ number, names, prices }) {
    return el('li', { class: 'dish' },
        el('span', { class: 'number' }, number),
        el('span', {}, localized(names)),
        el('span', { class: 'prices' }, ...labelledPrices(prices).map(({ label, amount }) =>
            el('span', {}, ...(label ? [el('small', {}, label)] : []), amount))));
}

// «7€, 10€» son media y ración entera; «copa 3€» o «1/2 6€» ya traen su medida.
function labelledPrices(prices) {
    const isPortionPair = prices.length === 2 && prices.every(price => /^[\d.]+€$/.test(price));
    if (isPortionPair) {
        return [{ label: '½', amount: prices[0] }, { label: '1', amount: prices[1] }];
    }
    return prices.map(price => {
        const [, measure, amount] = price.match(/^(?:(\S+)\s+)?(\S+)$/) || [null, null, price];
        return { label: measure === 'copa' ? translate('glass') : measure, amount };
    });
}

function localized(names) {
    return names[language] || names.es;
}

let scrollSpy;
function initMenuScrollSpy() {
    scrollSpy?.disconnect();
    const navigation = document.querySelector('.menu-navigation');
    scrollSpy = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        navigation.querySelectorAll('a').forEach(link => {
            const active = link.hash === `#${target.id}`;
            link.classList.toggle('active', active);
            if (active) navigation.scrollTo({ left: link.offsetLeft - navigation.clientWidth / 3, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
        });
    }), { rootMargin: '-140px 0px -60% 0px' });
    document.querySelectorAll('.menu-category').forEach(section => scrollSpy.observe(section));
}

/* ---------- utilidades ---------- */

function el(tag, attributes, ...children) {
    const element = document.createElement(tag);
    Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
    element.append(...children);
    return element;
}
