const base = 'https://bwdigoqoicfxihhvzanq.supabase.co';
const key = 'sb_publishable_BJlYI9wmhLJpDAx8Lh1DAA_Gc9u32we';
const sessionKey = 'desenvolve-business-automotivo';

let session;
let refresh;
try {
  session = JSON.parse(sessionStorage.getItem(sessionKey));
} catch {
  sessionStorage.removeItem(sessionKey);
}

function save(data) {
  session = data?.access_token ? data : null;
  if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
  else sessionStorage.removeItem(sessionKey);
  return data;
}

async function request(path, { method = 'GET', body, token, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      apikey: key,
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    body: body instanceof Blob ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await response.text();
  const data = raw ? JSON.parse(raw) : null;
  if (!response.ok) {
    const error = new Error(data?.message || data?.msg || data?.error_description || data?.error || 'Falha na comunicação.');
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}

async function token() {
  if (!session) throw new Error('Entre novamente para continuar.');
  if (session.expires_at > Date.now() / 1000 + 60) return session.access_token;
  refresh ??= request('/auth/v1/token?grant_type=refresh_token', {
    method: 'POST', body: { refresh_token: session.refresh_token },
  }).then(save).catch(error => {
    if ([400, 401, 403].includes(error.status)) save(null);
    throw error;
  }).finally(() => { refresh = null; });
  return (await refresh).access_token;
}

async function database(path, options = {}, authenticated = true) {
  return request('/rest/v1/' + path, { ...options, token: authenticated ? await token() : null });
}

export const db = {
  async instagram(action, data) {
    return request('/functions/v1/automotivo-instagram', { method:'POST', token:await token(), body:{ action, ...data } });
  },
  get session() { return session; },
  async login(email, password) {
    return save(await request('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }));
  },
  async signup(email, password) {
    const result = await request('/auth/v1/signup', {
      method: 'POST', body: { email, password },
    });
    if (result.access_token) save(result);
  },
  async logout() {
    try {
      if (session) await request('/auth/v1/logout?scope=local', { method: 'POST', token: await token() });
    } finally {
      save(null);
    }
  },
  rpc(name, body = {}, authenticated = true) {
    return database('rpc/' + name, { method: 'POST', body }, authenticated);
  },
  list(table, query = {}) {
    return database(table + '?' + new URLSearchParams(query));
  },
  mutate(table, method, query, body) {
    return database(table + '?' + new URLSearchParams(query), { method, body });
  },
  async removeMedia(paths) {
    if (!paths.length) return;
    await request('/storage/v1/object/automotivo-midia', {
      method: 'DELETE', token: await token(), body: { prefixes: paths },
    });
  },
  async upload(company, file) {
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type) || file.size > 2000000) {
      throw new Error('Use uma imagem JPG, PNG, WebP ou AVIF de até 2 MB.');
    }
    const path = company + '/' + crypto.randomUUID();
    await request('/storage/v1/object/automotivo-midia/' + path, {
      method: 'POST', token: await token(), body: file, headers: { 'Content-Type': file.type },
    });
    return path;
  },
  media(path) {
    return /^[a-f0-9-]{36}\/[a-f0-9-]{36}$/.test(path || '')
      ? base + '/storage/v1/object/public/automotivo-midia/' + path
      : null;
  },
};
