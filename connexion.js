// Relie Magot au script Google de son propriétaire. Le lien secret est saisi au premier lancement
// et reste sur cet appareil : il n'est jamais dans ce dépôt.
{
  const L = { get: (k) => { try { return JSON.parse(localStorage.getItem('magot.' + k)); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem('magot.' + k) : localStorage.setItem('magot.' + k, JSON.stringify(v)); } catch {} } };
  let lien = L.get('lien'), cache = L.get('cache'), enCours = null, vu = 0, ecoute = null;
  const RE = /^(https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec)#([\w-]{30,})$/;
  async function appel(corps, l = lien) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 30000);
    try {
      const r = await fetch(l.url, { method: 'POST', body: JSON.stringify({ k: l.k, ...corps }), signal: c.signal, credentials: 'omit' }), j = await r.json();
      if (!j.ok) throw { fr: j.erreur || 'Le script Google a refusé la demande.', cle: j.cle };
      return j;
    } catch (e) { if (e && e.cle && l === lien) { L.set('lien', null); L.set('cache', null); location.reload(); } throw e && e.fr ? e : { fr: 'Pas de connexion à ton Sheets. Réessaie dans un instant.' }; } finally { clearTimeout(t); }
  }
  const frais = () => enCours || (enCours = appel({ a: 'tout' }).then((j) => { cache = { v: j.v, docs: j.docs }; vu = Date.now(); L.set('cache', cache); prevenir(); return cache; }).finally(() => { enCours = null; }));
  const prevenir = () => ecoute && cache && ecoute({ docs: Object.entries(cache.docs || {}).map(([id, v]) => ({ id, data: () => v })) });
  const doc = (id) => ({
    set: async (v) => { await appel({ a: 'doc', id, v }); cache.docs[id] = v; L.set('cache', cache); prevenir(); },
    delete: async () => { await appel({ a: 'doc', id, v: null }); delete cache.docs[id]; L.set('cache', cache); prevenir(); }
  });
  const demandeLien = () => new Promise((ok) => {
    const s = document.getElementById('splash'), f = document.createElement('form'); f.id = 'cle';
    f.innerHTML = '<label for="lien">Colle ton lien secret pour relier Magot à ton budget.</label><input id="lien" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/…"><button class="btn">Relier</button><p id="cle-err" role="alert"></p>';
    document.getElementById('msg').hidden = true; s.append(f);
    f.onsubmit = async (e) => {
      e.preventDefault(); const m = RE.exec(f.querySelector('input').value.trim()), b = f.querySelector('button'), er = f.querySelector('#cle-err');
      if (!m) { er.textContent = 'Ce lien n’est pas complet. Copie-le en entier, avec la partie après #.'; return; }
      b.disabled = true; b.textContent = 'Connexion…'; er.textContent = ''; const l = { url: m[1], k: m[2] };
      try { const j = await appel({ a: 'tout' }, l); lien = l; L.set('lien', l); cache = { v: j.v, docs: j.docs }; vu = Date.now(); L.set('cache', cache); f.remove(); document.getElementById('msg').hidden = false; ok(); } catch (x) { er.textContent = x.fr; b.disabled = false; b.textContent = 'Relier'; }
    };
  });
  const pret = lien ? Promise.resolve() : demandeLien();
  const outils = {
    callTool: async (_s, outil, i, o) => {
      if (outil === 'update_values') { await appel({ a: 'ecrit', r: i.range, v: i.values }); vu = 0; return { payload: {} }; }
      if (!/A7:|F46/.test(i.range)) return { payload: { values: (await appel({ a: 'lit', r: i.range })).v } };
      if (!cache || (o && o.cache && o.cache.refresh && Date.now() - vu > 4000)) await frais();
      const k = /ALERTES/.test(i.range) ? 'al' : /F46/.test(i.range) ? 'cats' : 'ops'; return { payload: { values: cache.v[k].map((x) => x.slice()) } };
    }
  };
  window.MAGOT_LOCAL = true;
  window.claude = { use: async (n) => { await pret; return { mcp: outils, user: { id: async () => 'moi' }, db: { doc: (p) => doc(p.split('/').pop()), collection: () => ({ doc: (id) => doc(id || 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)), onSnapshot: (f) => { ecoute = f; prevenir(); } }) } }[n] || null; } };
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
}
