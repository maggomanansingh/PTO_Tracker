let token, role;
const $ = id => document.getElementById(id);
async function api(url, method = 'GET', body, retry = true) {
  const r = await fetch('/api/' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) });
  if (r.status === 401 && retry && url !== 'auth/login' && url !== 'auth/refresh') { await refresh(); return api(url, method, body, false); }
  const data = await r.text(), json = data.startsWith('{') || data.startsWith('[') ? JSON.parse(data) : {};
  if (!r.ok) throw new Error(json.error || data);
  return json;
}
async function refresh() { ({ access: token, role } = await api('auth/refresh', 'POST')); }
async function show() {
  $('login').hidden = true; $('app').hidden = false;
  $('apply').hidden = role === 'hr'; $('add').hidden = role !== 'hr';
  if (role !== 'hr') {
    const b = await api('balances');
    $('bal').textContent = b.map(x => `${x.name}: ${x.remaining}`).join(' | ');
    $('apply').typeId.replaceChildren(...b.map(x => new Option(x.name, x.id)));
  }
  $('list').replaceChildren(...(await api('leaves')).map(l => {
    const li = document.createElement('li');
    li.textContent = `${l.name}: ${l.type}, ${l.from_date} to ${l.to_date} (${l.days}d) ${l.status} ${l.reason || ''} `;
    if (role === 'hr' && l.status === 'pending') for (const [label, status] of [['Accept', 'approved'], ['Reject', 'rejected']]) {
      const b = document.createElement('button'); b.textContent = label;
      b.onclick = () => run(async () => { await api('leaves/' + l.id, 'PATCH', { status }); await show(); });
      li.append(b);
    }
    return li;
  }));
}
const run = f => { $('msg').textContent = ''; f().catch(e => $('msg').textContent = e.message); };
const submit = (id, f) => $(id).onsubmit = e => { e.preventDefault(); run(async () => { await f(Object.fromEntries(new FormData(e.target))); e.target.reset(); }); };
submit('login', async d => { ({ access: token, role } = await api('auth/login', 'POST', d)); await show(); });
submit('apply', async d => { await api('leaves', 'POST', d); await show(); });
submit('add', async d => { await api('employees', 'POST', d); $('msg').textContent = 'Employee added'; });
$('out').onclick = () => run(async () => { await api('auth/logout', 'POST'); location.reload(); });
refresh().then(show).catch(() => {});
