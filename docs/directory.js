import { registryURL, distributionURL, published, install, scriptURL } from './install.js';

const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const grid = $('#scriptsGrid');
const category = $('#category');
const sort = $('#sortSelect');
const search = $('#searchInput');
const installButton = $('#install');
const status = $('#status');
const confirmPanel = $('#confirm');
const cancel = $('#cancel');
let scripts = [];
let entries = new Map();
let selected;
let operation;

async function json(url) {
    const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw Error('Catalog unavailable');
    return response.json();
}

async function load() {
    $('#retry').hidden = true;
    $('#count').textContent = 'Loading scripts…';
    try {
        const [registry, index] = await Promise.all([json(registryURL), json(distributionURL).catch(() => null)]);
        entries = new Map((index?.schema === 1 ? index.entries : []).map(entry => [entry.id, entry]));
        scripts = registry.scripts.slice().reverse();
        const categories = [...new Set(scripts.map(s => s.category).filter(Boolean))].sort();
        for (const value of categories) category.add(new Option(value, value));
        render();
    } catch {
        $('#count').textContent = 'Could not load the directory.';
        $('#retry').hidden = false;
    }
}

function preview(container, script) {
    container.textContent = 'No preview image';
    const path = script.image || script.image_url || script.preview_image || script.screenshot;
    if (!path) return;
    let url;
    try { url = new URL(path, registryURL); } catch { return; }
    if (url.protocol !== 'https:' || !['raw.githubusercontent.com', 'github.com',
        'user-images.githubusercontent.com', 'camo.githubusercontent.com'].includes(url.hostname)) return;
    const image = new Image();
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.onerror = () => image.replaceWith('Preview unavailable');
    image.src = url;
    container.replaceChildren(image);
}

function fill(container, script) {
    preview(container.querySelector('.preview'), script);
    container.querySelector('.version').textContent = script.version ? 'v' + script.version : '';
    container.querySelector('.author').textContent = 'by ' + (script.author || 'Anonymous');
    container.querySelector('.description').textContent = script.description || 'No description provided.';
}

function downloads(script) {
    return entries.get(script.id)?.downloads ?? 0;
}

function render() {
    const query = search.value.toLowerCase().trim();
    const matches = scripts.filter(s => (!category.value || category.value === s.category) &&
        [s.name, s.description, s.author, s.contributors, s.category].some(v => String(v || '').toLowerCase().includes(query)));
    const key = sort.value;
    if (key === 'downloads') matches.sort((a, b) => downloads(b) - downloads(a));
    else if (key !== 'recent') matches.sort((a, b) => String(a[key] || '').localeCompare(b[key] || ''));
    $('#count').textContent = matches.length ? matches.length + (matches.length === 1 ? ' script' : ' scripts') : 'No matches. Try another filter.';
    const cards = document.createDocumentFragment();
    for (const script of matches) {
        const card = $('#card').content.firstElementChild.cloneNode(true);
        fill(card, script);
        card.querySelector('strong').textContent = script.name;
        card.querySelector('.category').textContent = script.category;
        if (entries.has(script.id)) card.querySelector('.downloads').textContent = '↓ ' + downloads(script).toLocaleString();
        card.addEventListener('click', () => show(script));
        cards.append(card);
    }
    grid.replaceChildren(cards);
}

function show(script) {
    selected = script;
    fill(dialog, script);
    $('#title').textContent = script.name;
    if (script.contributors?.length) dialog.querySelector('.author').append(' · Contributors: ' +
        (Array.isArray(script.contributors) ? script.contributors.join(', ') : script.contributors));
    const url = scriptURL(script);
    $('#download').hidden = !url;
    if (url) $('#download').href = url;
    confirmPanel.hidden = cancel.hidden = true;
    installButton.textContent = 'Install in Affinity';
    installButton.disabled = true;
    if (!published(script, entries.get(script.id))) {
        status.textContent = 'No verified download for this version yet. Try again later.';
    } else if (window.top !== window || !window.isSecureContext || !window.crypto?.subtle || !AbortSignal.any) {
        status.textContent = 'Open this directory directly in a modern browser over HTTPS to install.';
    } else {
        status.textContent = '';
        installButton.disabled = false;
    }
    dialog.showModal();
    dialog.scrollTop = 0;
}

function resetConfirmation() {
    confirmPanel.hidden = cancel.hidden = true;
    installButton.textContent = 'Install in Affinity';
}

installButton.addEventListener('click', async () => {
    if (operation || installButton.disabled) return;
    if (confirmPanel.hidden) {
        status.textContent = '';
        confirmPanel.hidden = cancel.hidden = false;
        dialog.scrollTop = 0;
        installButton.textContent = 'Confirm installation';
        installButton.scrollIntoView({block: 'nearest'});
        cancel.focus();
        return;
    }
    operation = new AbortController();
    installButton.disabled = true;
    dialog.querySelector('.close').disabled = true;
    installButton.textContent = 'Installing…';
    cancel.hidden = true;
    status.textContent = 'Verifying the script and connecting to Affinity…';
    status.scrollIntoView({block: 'nearest'});
    try {
        const result = await install(selected, entries.get(selected.id), operation.signal);
        installButton.textContent = result === 'saved' ? 'Installed' : 'Already in Affinity';
        status.textContent = result === 'saved' ? 'Saved to the Scripts panel in Affinity.' : 'An existing script was found. Nothing was overwritten.';
    } catch (error) {
        status.textContent = error.message || 'Check Affinity and try again.';
        installButton.disabled = false;
        installButton.textContent = 'Try again';
    } finally {
        operation = null;
        dialog.querySelector('.close').disabled = false;
        confirmPanel.hidden = true;
        status.scrollIntoView({block: 'nearest'});
    }
});

cancel.addEventListener('click', resetConfirmation);
dialog.addEventListener('cancel', event => { if (operation) event.preventDefault(); });

dialog.addEventListener('click', event => {
    if (!operation && event.target === dialog) dialog.close();
});
search.addEventListener('input', render);
sort.addEventListener('change', render);
category.addEventListener('change', render);
$('#retry').addEventListener('click', load);
load();
