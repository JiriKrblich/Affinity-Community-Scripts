const root = 'https://raw.githubusercontent.com/JiriKrblich/Affinity-Community-Scripts/';
export const registryURL = root + 'refs/heads/main/registry.json';
export const distributionURL = root + 'distribution/distribution.json';

export function scriptURL(script) {
    const url = script.download_url;
    const prefix = root + 'main/scripts/';
    return typeof url === 'string' && url.startsWith(prefix) &&
        /^[\w.-]+\.js$/.test(url.slice(prefix.length)) ? url : null;
}

export function published(script, entry) {
    return Boolean(entry && entry.id === script.id && entry.version === script.version &&
        entry.url === scriptURL(script) && entry.url && /^[a-f0-9]{64}$/.test(entry.sha256));
}

export async function verifiedSource(script, entry, signal) {
    if (!published(script, entry)) throw Error('This revision has no verified download yet.');
    const response = await fetch(entry.url, {signal, credentials: 'omit', redirect: 'error', cache: 'no-cache'});
    if (!response.ok) throw Error('Cannot download this script. Try again later.');
    const bytes = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
    if (hash !== entry.sha256) throw Error('The script differs from the published version. Refresh the directory before trying again.');
    const source = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    if (!source.trim()) throw Error('Empty script.');
    return source;
}

// Affinity's SSE stream returns a session-specific address for JSON-RPC requests.
export function messageURL(base, path) {
    const url = new URL(path, base);
    if (url.origin !== new URL(base).origin || url.username || url.password ||
        url.pathname !== '/message' || !url.searchParams.get('session_id') || url.hash) {
        throw Error('Invalid Affinity session address.');
    }
    return url.href;
}

function connect(base, signal) {
    return new Promise((resolve, reject) => {
        signal.throwIfAborted();
        const stream = new EventSource(base);
        let pending;
        let next = 0;
        const stop = () => {
            stream.close();
            clearTimeout(timer);
            signal.removeEventListener('abort', stop);
            const error = Error('Could not connect to Affinity. Check MCP and local network access in your browser.');
            reject(error);
            pending?.reject(error);
        };
        const timer = setTimeout(stop, 12000);
        signal.addEventListener('abort', stop, {once: true});
        stream.onerror = stop; // Never reconnect and replay an installation.
        stream.addEventListener('endpoint', event => {
            clearTimeout(timer);
            let endpoint;
            try {
                endpoint = messageURL(base, event.data.trim());
            } catch (error) {
                reject(error);
                stop();
                return;
            }
            const post = async body => {
                const response = await fetch(endpoint, {
                    method: 'POST', credentials: 'omit', redirect: 'error', signal,
                    headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({jsonrpc: '2.0', ...body})
                });
                if (!response.ok) throw Error('Affinity rejected the request. Check MCP permissions.');
            };
            // Only one request is outstanding. Register the reply before sending.
            function request(method, params) {
                return new Promise((accept, fail) => {
                    if (stream.readyState !== EventSource.OPEN) return fail(Error('Affinity disconnected.'));
                    pending = {id: ++next, accept, reject: fail};
                    post({id: next, method, params}).catch(fail);
                });
            }
            resolve({request, post, stop});
        }, {once: true});
        stream.onmessage = event => {
            let reply;
            try { reply = JSON.parse(event.data); } catch { stop(); return; }
            if (!pending || reply.id !== pending.id) return;
            if (reply.error || !reply.result) pending.reject(Error('Affinity rejected the MCP request.'));
            else pending.accept(reply.result);
            pending = null;
        };
    });
}

const text = result => result.content?.map(item => item.text || '').join('\n').trim() || '';

export async function saveScript(session, script, code) {
    const {request, post} = session;
    await request('initialize', {
        protocolVersion: '2025-11-25', capabilities: {},
        clientInfo: {name: 'affinity-community-directory', version: '1.0'}
    });
    await post({method: 'notifications/initialized'});
    const call = (name, args) => request('tools/call', {name, arguments: args});
    const preamble = await call('read_sdk_documentation_topic', {filename: 'preamble'});
    if (preamble.isError) throw Error('Check the MCP connection in Affinity.');

    const title = script.name.trim();
    if (!title) throw Error('Missing script title.');
    const file = script.download_url.split('/').pop();
    const names = new Set([title, file, file.slice(0, -3),
        /\.js$/i.test(title) ? title.slice(0, -3) : title + '.js']);
    const list = await call('list_library_scripts', {});
    if (list.isError || !Array.isArray(list.content)) throw Error('Cannot check the Affinity library.');
    const existing = new Set(text(list).toLowerCase().split(/[,\n]/).map(s => s.trim()));
    for (const name of names) {
        if (existing.has(name.toLowerCase())) return 'existing';
        const found = await call('read_library_script', {title: name});
        if (!found.isError && text(found)) return 'existing';
        if (!found.isError || text(found) !== 'Script not found') {
            throw Error('Could not check for duplicates. Check script permissions in Affinity.');
        }
    }

    let result;
    try {
        result = await call('save_script_to_library', {title, description: script.description || '', code});
        if (!Array.isArray(result.content)) throw Error();
    } catch {
        throw Error('Installation not confirmed. Check the Scripts panel before trying again.');
    }
    if (result.isError) throw Error('Affinity could not save the script. Check save permissions and create a Scripts category.');
    return 'saved';
}

export async function install(script, entry, signal) {
    const timeout = AbortSignal.timeout(60000);
    const cancel = AbortSignal.any([signal, timeout]);
    const code = await verifiedSource(script, entry, cancel);
    let session;
    try {
        session = await connect('http://[::1]:6767/sse', cancel);
    } catch {
        cancel.throwIfAborted();
        session = await connect('http://127.0.0.1:6767/sse', cancel);
    }
    try {
        return await saveScript(session, script, code);
    } finally {
        session.stop();
    }
}
