// Magot : lit un Google Sheets de budget en direct. Aucune opération n'est stockée dans ce fichier.
// Écritures possibles, uniquement après un appui sur « Enregistrer » : la catégorie d'une opération et une ligne de RÈGLES.
{
const SID = '', SRV = 'Google Sheets';
const R_OPS = "'OPÉRATIONS'!A7:F", R_OPS_COURT = "'OPÉRATIONS'!A7:F506", R_AL = "'ALERTES'!A7:G80", R_REG = "'RÈGLES'!B7:D43", R_CAT = "'RÈGLES'!F46:F70";
const TODO = 'À identifier', RESTO = 'Restaurants & sorties', HORS = { includes: (c) => c === 'Revenus' || c === 'Virements internes' || /exceptionnel/i.test(c) };
let CATS = [RESTO, 'Courses', 'Shopping', 'Logement', 'Abonnements', 'Transports', 'Carburant', 'Repas au travail', 'Santé & soins', 'Voyages', 'Cadeaux', 'Impôts & amendes', 'Espèces', 'Virements à des proches', 'Revenus', 'Virements internes'];
const DOT = { [RESTO]: '#F0522B', Courses: '#2F8F5B', Shopping: '#8A5BD6', Logement: '#1C1A14', Abonnements: '#2D6FD2', Transports: '#0E8C96', Carburant: '#7A6A2B', 'Repas au travail': '#C98A00', Cadeaux: '#D0407F', Revenus: '#1F6B45' };
const CAPS0 = { [RESTO]: 250, Courses: 200, Shopping: 100 };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const AB = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

// ---------- outils ----------
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const mil = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
const eur = (n) => { const r = Math.round(n); return (r < 0 ? '−' : '') + mil(Math.abs(r)) + '\u00a0€'; };
const eur2 = (n, signe) => { const [a, b] = Math.abs(n).toFixed(2).split('.'); return (n < 0 ? '−' : signe ? '+' : '') + mil(a) + ',' + b + '\u00a0€'; };
const D = (s) => new Date(s + 'T12:00:00Z'), iso = (d) => d.toISOString().slice(0, 10);
const plus = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const ecart = (a, b) => Math.round((D(b) - D(a)) / 864e5);
const lundi = (s) => plus(s, -((D(s).getUTCDay() + 6) % 7));
const moisPlus = (m, n) => { const [y, k] = m.split('-').map(Number), t = y * 12 + k - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
const finMois = (m) => +iso(new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0, 12))).slice(8);
const jm = (s) => { const d = D(s); return (d.getUTCDate() === 1 ? '1er' : d.getUTCDate()) + ' ' + AB[d.getUTCMonth()]; };
const jourLong = (s) => cap(['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][D(s).getUTCDay()]) + ' ' + D(s).getUTCDate() + ' ' + MOIS[D(s).getUTCMonth()];
const nomMois = (m) => cap(MOIS[+m.slice(5) - 1]) + ' ' + m.slice(0, 4);
const auj = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const nb = (v) => typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/−/g, '-').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
const somme = (a, f) => a.reduce((x, y) => x + f(y), 0);
const FL = (p, c = '#1C1A14') => `<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="${p}" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const DRO = 'M7 4l6 6-6 6', GAU = 'M13 4l-6 6 6 6', CROIX = 'M5 5l10 10M15 5L5 15';
let tt, defait = null; const toast = (t, annule) => { $('toast').textContent = t; defait = annule || null; if (annule) { const b = document.createElement('button'); b.textContent = 'Annuler'; b.dataset.act = 'annule'; $('toast').append(b); } $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 4500); };

// ---------- lecture des opérations ----------
const FIXE = { 'DGFIP IMPOT': 'Impôt sur le revenu', 'EDF CLIENTS PARTICULIERS': 'EDF', 'FREE TELECOM': 'Free', 'FREE MOBILE': 'Free', 'ORANGE SA-ORANGE': 'Orange', VELIB: 'Vélib’', SMOVENGO: 'Vélib’', IKEA: 'IKEA', SNCF: 'SNCF', IDFM: 'IDFM', AXA: 'AXA' };
const titre = (s) => s.toLowerCase().replace(/(^|[\s'’.-])([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase());
const brut = (l) => l.replace(/^(PAIEMENT|REMBOURSEMENT) CB (WEB )?|^PRELEVEMENT /, '').split(/ DU \d\d\/| \(|\*/)[0].trim();
function nom(l, sous) {
  if (sous === 'Salaire') return 'Salaire';
  if (/^VIREMENT PERMANENT.*LOYER/.test(l)) return 'Loyer';
  if (/^FRAIS TENUE/.test(l)) return 'Frais de compte';
  if (/^RETRAIT/.test(l)) return 'Retrait d’espèces';
  if (/^VERSEMENT/.test(l)) return 'Dépôt d’espèces';
  if (/^VIREMENT/.test(l)) { const q = l.replace(/^VIREMENT (INSTANTANE )?(PERMANENT )?(RECU |EMIS )?(DE |VERS )?(MME |M\. |MR )?/, '').split(/\s+-?\s*MOTIF|\s+-\s/)[0].trim(); return (/EMIS|VERS/.test(l) ? 'Vers ' : 'De ') + (titre(q) || 'un compte'); }
  const b = brut(l).replace(/ \d{5,}$/, ''); const n = FIXE[b] || titre(b);
  return /^REMB/.test(l) ? n + ', remboursement' : n;
}
function lire(rows, debut) {
  const o = [];
  rows.forEach((r, i) => {
    const m = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(r[0] || ''); if (!m) return;
    const l = String(r[2] || ''), v = nb(r[3]); if (!isFinite(v)) return;
    const c = / CB /.test(l) && / DU (\d\d)\/(\d\d)\/(\d\d)/.exec(l), op = `${m[3]}-${m[2]}-${m[1]}`;
    o.push({ row: debut + i, brut0: r[0], op, d: c ? `20${c[3]}-${c[2]}-${c[1]}` : op, mois: r[1] || op.slice(0, 7), l, v, montant0: r[3], c: r[4] || TODO, s: r[5] || '', n: nom(l, r[5]) });
  });
  return o;
}
const estFixe = (o) => o.c === 'Abonnements' || o.c === 'Impôts & amendes' || (o.c === 'Logement' && (o.s === 'Loyer' || /nergie|lectricit/.test(o.s)));
const compte = (o) => !HORS.includes(o.c);

// ---------- état ----------
let S = { v: 'accueil', wk: false, p: 0, q: '', cat: null, mois: null, max: 80 };
let OPS = null, AL = [], SAISIES = [], REG = {}, MASQ = [], MCP = null, DB = null, UID = null, partiel = false;
const caps = () => REG.caps || CAPS0;

// ---------- calculs ----------
const derniere = () => OPS.reduce((x, o) => o.op > x ? o.op : x, '');
function recurrents() {
  const fin = derniere(), g = {};
  OPS.filter((o) => o.v < 0 && (o.c === 'Abonnements' || (o.c === 'Logement' && estFixe(o))) && o.s !== 'Navigo').forEach((o) => {
    const k = o.n + '|' + ((/CONTRAT\s*N?\s*(\d+)/.exec(o.l) || [])[1] || ''); (g[k] = g[k] || []).push(o);
  });
  const vivants = [], finis = [];
  Object.entries(g).forEach(([k, a]) => {
    a.sort((x, y) => x.op < y.op ? 1 : -1); const d = a[0];
    if (new Set(a.filter((o) => ecart(o.op, fin) < 75).map((o) => o.mois)).size < 2 || ecart(d.op, fin) > 40) return;
    const ct = k.split('|')[1], rem = ct && OPS.find((o) => o.v > 0 && o.l.includes(ct) && o.op >= d.op && o.v >= -d.v);
    const nm = moisPlus(d.op.slice(0, 7), 1), q = nm + '-' + String(Math.min(+d.op.slice(8), finMois(nm))).padStart(2, '0');
    (rem ? finis : vivants).push({ n: d.n + (ct ? ', contrat ' + ct.slice(-4) : ''), v: -d.v, q });
  });
  return { vivants: vivants.sort((a, b) => a.q < b.q ? -1 : 1), finis };
}
// Budget de la semaine = (revenu − charges fixes − épargne visée) ramené à la semaine. Seul le salaire compte comme revenu.
const EPARGNE0 = 100, epargne = () => typeof REG.epargne === 'number' ? REG.epargne : EPARGNE0;
function semaineAuto() {
  const sal = OPS.filter((o) => o.s === 'Salaire').sort((a, b) => a.op < b.op ? 1 : -1).slice(0, 3).map((o) => o.v).sort((a, b) => a - b);
  const s = REG.revenu || sal[Math.floor((sal.length - 1) / 2)]; if (!s) return null;
  const f = somme(recurrents().vivants, (r) => r.v), e = epargne();
  return { s, f, e, w: Math.max(0, (s - f - e) * 12 / 52) };
}
// Une saisie est « confirmée » dès que l'import contient le même montant, de la veille à 7 jours après.
function attente() {
  const pris = new Set();
  return SAISIES.slice().sort((a, b) => a.d < b.d ? -1 : 1).filter((s) => {
    const m = OPS.find((o) => !pris.has(o.row) && Math.abs(-o.v - s.a) < .005 && ecart(s.d, o.d) >= -1 && ecart(s.d, o.d) <= 7);
    if (m) pris.add(m.row); return !m;
  });
}
const dansSemaine = (d, l) => d >= l && d <= plus(l, 6);
function depenseSemaine(l) {
  return somme(OPS.filter((o) => compte(o) && !estFixe(o) && !(o.c === TODO && o.v > 0) && dansSemaine(o.d, l)), (o) => -o.v)
    + somme(attente().filter((s) => dansSemaine(s.d, l)), (s) => s.a);
}
const depenseMois = (m, c) => somme(OPS.filter((o) => o.mois === m && (c ? o.c === c : compte(o))), (o) => -o.v) + somme(attente().filter((s) => s.d.slice(0, 7) === m && (!c || s.c === c)), (s) => s.a);
const moyenneSemaines = (l) => { const a = premierJour(); let n = 0, t = 0; for (let i = 1; i <= 26; i++) { const w = plus(l, -7 * i); if (w <= a) break; if (plus(w, 6) > derniere()) continue; t += depenseSemaine(w); n++; } return n ? t / n : 0; };
const premierJour = () => OPS.reduce((x, o) => o.op < x ? o.op : x, '9999');
const moisCourant = () => { const a = auj().slice(0, 7); return OPS.some((o) => o.mois === a) || attente().some((s) => s.d.slice(0, 7) === a) ? a : derniere().slice(0, 7); };

function periodes() { // de la plus récente à la plus ancienne ; seules les périodes complètes entrent dans la moyenne
  const a = premierJour(), r = [];
  if (S.wk) for (let l = lundi(derniere()); l > a; l = plus(l, -7)) r.push(l);
  else for (let m = derniere().slice(0, 7); m > a.slice(0, 7); m = moisPlus(m, -1)) r.push(m);
  return r;
}
function suivi() {
  const P = periodes(), n = S.wk ? 26 : 6, i = Math.min(S.p, Math.max(0, P.length - 2)), p = P[i], av = P.slice(i + 1, i + 1 + n);
  const cle = (o) => S.wk ? lundi(o.d) : o.mois, T = {};
  // Les dépenses en attente complètent la période affichée, après la dernière opération lue par la banque.
  const base = OPS.filter((o) => compte(o) && (!S.wk || !estFixe(o))).concat(attente().map((x) => ({ d: x.d, mois: x.d.slice(0, 7), v: -x.a, c: x.c || TODO, s: '' })).filter((o) => cle(o) === p));
  base.forEach((o) => { const k = cle(o); if (k === p || av.includes(k)) { const t = T[o.c] = T[o.c] || { v: 0, m: 0 }; if (k === p) t.v -= o.v; else t.m -= o.v / av.length; } });
  const rows = Object.entries(T).map(([c, t]) => {
    const pc = t.m > 3 ? Math.round((t.v / t.m - 1) * 100) : null;
    return { c, v: t.v, m: t.m, d: t.v - t.m, up: t.v > .5 && (pc === null || pc > 0), e: c === TODO ? 'à classer' : t.v < -.5 ? 'remboursé' : pc === null ? 'nouveau' : pc > 400 ? '× ' + Math.round(pc / 100 + 1) : (pc > 0 ? '+' : pc < 0 ? '−' : '') + Math.abs(pc) + ' %' };
  }).filter((r) => Math.abs(r.v) >= .5 || r.m >= 3).sort((x, y) => y.v - x.v);
  const N = S.wk ? 7 : 31, varia = base.filter((o) => !estFixe(o));
  const cum = (k) => { const a = Array(N + 1).fill(0); varia.forEach((o) => { if (cle(o) === k) { const j = S.wk ? ecart(k, o.d) + 1 : o.d.slice(0, 7) > k ? 31 : o.d.slice(0, 7) < k ? 1 : +o.d.slice(8); a[Math.min(N, Math.max(1, j))] -= o.v; } }); for (let q = 1; q <= N; q++) a[q] += a[q - 1]; return a; };
  const cur = cum(p), A = av.map(cum), moy = cur.map((_, q) => A.length ? somme(A, (x) => x[q]) / A.length : 0);
  const der = derniere(), jour = auj() > der ? auj() : der, fin = S.wk ? Math.min(7, Math.max(1, ecart(p, jour) + 1)) : jour.slice(0, 7) > p ? 31 : +jour.slice(8);
  const lue = (S.wk ? der < plus(p, 6) : der.slice(0, 7) === p && der < p + '-' + finMois(p)) ? der : null;
  const vars = {}; varia.forEach((o) => { if (o.c !== TODO) { const k = cle(o), t = vars[o.c] = vars[o.c] || { v: 0, m: 0 }; if (k === p) t.v -= o.v; else if (av.includes(k)) t.m -= o.v / av.length; } });
  const vs = Object.entries(vars).map(([c, t]) => ({ c, v: t.v, d: t.v - t.m }));
  return { P, i, p, k: av.length, rows, t: somme(rows, (r) => r.v), m: somme(rows, (r) => r.m), cur: cur.slice(0, fin + 1), moy, N, fin, lue, gap: cur[fin] - moy[fin], up: vs.filter((r) => r.d > 4).sort((a, b) => b.d - a.d).slice(0, 3), dn: vs.filter((r) => r.d < -4).sort((a, b) => a.d - b.d).slice(0, 3) };
}

// ---------- écrans ----------
const barre = (p, cible) => `<span class="bar"><i style="width:${Math.max(0, Math.min(100, p))}%"></i>${cible ? '<u></u>' : ''}</span>`;
const LOGO = '<button class="logo" data-go="accueil" aria-label="Magot, retour à l’accueil"><svg viewBox="42 52 118 108" width="30" height="28" aria-hidden="true"><rect x="46" y="126" width="104" height="28" rx="14" fill="#1C1A14"/><rect x="56" y="92" width="100" height="28" rx="14" fill="#1C1A14"/><rect x="48" y="58" width="98" height="28" rx="14" fill="#F0522B"/></svg></button>';
const titreH = (t, retour) => `<div class="tt">${LOGO}${retour ? `<button class="ic ret" data-act="retour" aria-label="Retour">${FL(GAU)}</button>` : ''}<h1>${t}</h1></div>`;
const tete = (t, retour) => `<div class="top">${titreH(t, retour)}<button class="maj" data-act="maj" aria-label="Banque lue jusqu’au ${jm(derniere())}. Actualiser">${partiel ? 'Partiel, ' : ''}au ${jm(derniere())} <svg style="flex:none" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2v3h-3" fill="none" stroke="#5F5C55" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>`;
const V = {
  accueil() {
    const l = lundi(auj()), A = semaineAuto(), w = A && A.w, dep = depenseSemaine(l), m = moisCourant();
    const rec = recurrents().vivants.filter((r) => r.q >= auj()), mr = OPS.some((o) => o.mois === m && o.c === 'Revenus') ? m : derniere().slice(0, 7), rev = somme(OPS.filter((o) => o.mois === mr && o.c === 'Revenus'), (o) => o.v), reste = rev - depenseMois(mr);
    const C = Object.entries(caps()).map(([c, x]) => ({ c, x, v: Math.max(0, depenseMois(m, c)) })).sort((a, b) => b.v / b.x - a.v / a.x).slice(0, 3);
    const classer = OPS.filter((o) => o.c === TODO).length;
    return tete('<span class="tel">Magot</span><span class="ord">Accueil</span>') + '<div class="cols"><div class="col">' + (w ? `<section class="card jaune"><p style="font-weight:500">${dep > w ? 'Budget dépassé d’environ' : 'Tu peux encore dépenser environ'}</p><p class="big" data-n="${Math.round(Math.abs(w - dep))}">${eur(Math.abs(w - dep))}</p><p style="font-weight:500;margin-bottom:16px">${dep > w ? 'cette semaine' : 'jusqu’à dimanche'}${A.e ? `, après ${eur(A.e)} d’épargne par mois` : ''}</p>${barre(dep / w * 100)}<div class="row s" style="margin-top:10px"><span>${eur(dep)} sur ${eur(w)}</span><span>Moyenne : ${eur(moyenneSemaines(l))}</span></div></section>` : '')
      + `<div class="deux"><section class="card"><h2>Reste ${MOIS[+mr.slice(5) - 1]}</h2><p class="mid">${eur(reste)}</p><p class="xs">${eur(rev)} reçus</p></section><button class="card" data-go="avenir"><h2>À venir</h2><p class="mid">${eur(somme(rec, (r) => r.v))}</p><p class="xs">${rec.length} prélèvement${rec.length > 1 ? 's' : ''}</p></button></div>`
      + `<button class="card ord-x" data-go="plafonds"><span class="row" style="align-items:center"><h2>Mes plafonds, ${MOIS[+m.slice(5) - 1]}</h2>${FL(DRO)}</span>${C.map((c) => `<span class="${c.v >= .8 * c.x ? 'hot' : ''}" style="display:block;margin-top:12px"><span class="row s" style="margin-bottom:6px"><span class="b">${esc(c.c)}</span><span class="${c.v >= .8 * c.x ? 'r b' : ''}">${Math.abs(c.v - c.x) < .5 ? 'atteint' : c.v > c.x ? 'dépassé de ' + eur(c.v - c.x) : 'reste ' + eur(c.x - c.v)}</span></span>${barre(c.v / c.x * 100)}</span>`).join('')}</button>`
      + (classer ? `<button class="card rose" data-act="classer"><span class="row" style="align-items:center"><span class="b">${classer} opération${classer > 1 ? 's' : ''} à classer</span>${FL(DRO, '#A8320F')}</span></button>` : '')
      + '</div><div class="col ord">' + `<div class="row" style="align-items:center;padding:0 4px"><h2>Dernières opérations</h2><button class="s b" style="min-height:40px" data-go="operations">Tout voir</button></div>${lignes(7)}` + '</div></div>';
  },
  plafonds() {
    const m = moisCourant(), A = semaineAuto();
    return tete('Plafonds', 1) + '<div class="grille">' + Object.entries(caps()).map(([c, x]) => { const v = Math.max(0, depenseMois(m, c)), h = v >= .8 * x; return `<button class="card ${h ? 'rose hot' : ''}" data-cap="${esc(c)}"><span class="row"><span class="b">${esc(c)}</span><span class="s">${eur(v)} sur ${eur(x)}</span></span><span class="grand" style="display:block;font-size:32px;margin:4px 0 10px">${v > x ? 'Dépassé de ' + eur(v - x) : 'Encore ' + eur(x - v)}</span>${barre(v / x * 100, 1)}</button>`; }).join('') + '</div>'
      + `<p class="s m" style="padding:0 4px">Le trait marque 80 % : l’alerte s’affiche à partir de là. Touche un plafond pour le modifier.</p><button class="btn court" data-cap="">Ajouter un plafond</button>`
      + `<button class="card moitie" data-act="semaine"><h2>Budget et épargne</h2><p class="mid">${A ? eur(A.w) + ' par semaine' : 'À définir'}</p><p class="s m">${A ? `${eur(A.s)} de revenu, moins ${eur(A.f)} de charges fixes et ${eur(A.e)} d’épargne par mois.` : 'Aucun salaire trouvé dans tes opérations.'} Touche pour modifier.</p></button>`;
  },
  avenir() {
    const { vivants, finis } = recurrents(), R = vivants.filter((r) => r.q >= auj()), P = vivants.filter((r) => r.q < auj());
    const li = (a) => a.map((r) => `<div class="li"><span class="b">${esc(r.n)}<span class="xs m" style="display:block;font-weight:400">vers le ${jm(r.q)}</span></span><span class="b">${eur2(r.v)}</span></div>`).join('');
    return tete('À venir', 1) + '<div class="cols etroit"><div class="col">' + `<section class="card jaune"><p class="s" style="font-weight:500">Déjà engagés</p><p class="grand">${eur(somme(R, (r) => r.v))}</p><p class="s">Dates et montants estimés d’après les derniers prélèvements.</p></section>` + (finis.length ? `<section class="card rose ord"><p class="b">Ne devrait plus tomber</p>${finis.map((r) => `<p class="s">${esc(r.n)}, ${eur2(r.v)} : le contrat a été remboursé. Vérifie qu’il ne revient pas.</p>`).join('')}</section>` : '')
      + '</div><div class="col">' + (R.length ? `<div class="list">${li(R)}</div>` : '<p class="card">Aucun prélèvement attendu pour l’instant.</p>')
      + (P.length ? `<h2 style="padding:6px 4px 0">Sans doute déjà passés</h2><div class="list">${li(P)}</div>` : '')
      + (finis.length ? `<section class="card rose tel"><p class="b">Ne devrait plus tomber</p>${finis.map((r) => `<p class="s">${esc(r.n)}, ${eur2(r.v)} : le contrat a été remboursé. Vérifie qu’il ne revient pas.</p>`).join('')}</section>` : '') + '</div></div>';
  },
  suivi() {
    const s = suivi(), W = 320, H = 150, top = Math.max(1, ...s.cur, ...s.moy) * 1.06, X = (i) => (i / s.N * W).toFixed(1), Y = (v) => (8 + H - Math.max(0, v) / top * H).toFixed(1);
    const path = (a) => 'M' + a.map((v, i) => X(i) + ' ' + Y(v)).join('L'), pc = s.m > 3 ? Math.round((s.t / s.m - 1) * 100) : null;
    const sens = (t, a, k, g) => a.length ? `<section class="card"><h2 class="${k}" style="margin-bottom:4px">${t}</h2>${a.map((r) => `<div class="row" style="min-height:38px;align-items:center"><span style="flex:1;font-weight:500">${esc(r.c)}</span><span class="m">${eur(r.v)}</span><span class="b ${k}" style="width:70px;text-align:right">${g}${eur(Math.abs(r.d))}</span></div>`).join('')}</section>` : '';
    return `<div class="top">${titreH('Suivi')}<div class="seg"><button data-wk="0" class="${S.wk ? '' : 'on'}" aria-pressed="${!S.wk}">Mois</button><button data-wk="1" class="${S.wk ? 'on' : ''}" aria-pressed="${S.wk}">Semaine</button></div></div>`
      + `<div class="nav2"><button class="ic" data-p="1" aria-label="Période précédente" ${s.i >= s.P.length - 2 ? 'disabled' : ''}>${FL(GAU)}</button><span>${S.wk ? 'Semaine du ' + jm(s.p) : nomMois(s.p)}</span><button class="ic" data-p="-1" aria-label="Période suivante" ${s.i <= 0 ? 'disabled' : ''}>${FL(DRO)}</button></div>`
      + '<div class="cols"><div class="col">' + `<section class="card" style="border-radius:28px"><p class="grand">${eur(Math.abs(s.gap))}</p><p>${s.gap < 0 ? 'de moins' : 'de plus'} que d’habitude</p><svg viewBox="-3 0 330 170" width="100%" style="display:block;margin-top:10px;overflow:visible" role="img" aria-label="Dépenses cumulées comparées à la moyenne"><path d="${path(s.moy)}" fill="none" stroke="#B9B5AB" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/><path class="trace" pathLength="1" d="${path(s.cur)}" fill="none" stroke="#1C1A14" stroke-width="4" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"/><circle class="pt" cx="${X(s.fin)}" cy="${Y(s.cur[s.fin])}" r="8" fill="#FFD23F" stroke="#1C1A14" stroke-width="4"/></svg><div class="row xs m">${(S.wk ? ['lundi', 'jeudi', 'dimanche'] : ['1er', '15', '31']).map((x) => `<span>${x}</span>`).join('')}</div><p class="s m" style="margin-top:8px">${eur(s.cur[s.fin])} hors charges fixes. En pointillé, ta moyenne sur ${S.wk ? s.k + ' semaines' : s.k + ' mois'}.</p>${s.lue ? `<p class="s m">Banque lue jusqu’au ${+s.lue.slice(8) === 1 ? '1er' : +s.lue.slice(8)} ${MOIS[+s.lue.slice(5, 7) - 1].toLowerCase()}.</p>` : ''}</section>`
      + sens('Ce qui monte', s.up, 'r', '+') + sens('Ce qui baisse', s.dn, 'v', '−') + '</div><div class="col">'
      + `<div class="row" style="padding:8px 4px 0;align-items:center"><span><span class="mid">${eur(s.t)}</span><span class="s m" style="display:block">${S.wk ? 'Hors charges fixes' : 'Toutes les dépenses'}, moyenne ${eur(s.m)}</span></span>${pc === null ? '' : `<span class="b" style="background:var(--jaune);border-radius:15px;padding:6px 12px">${pc > 0 ? '+' : pc < 0 ? '−' : ''}${Math.abs(pc)} %</span>`}</div>`
      + `<div class="pills">${['Toutes', 'En hausse', 'En baisse'].map((x, i) => `<button class="pill ${(S.f || 0) === i ? 'on' : ''}" data-f="${i}">${x}</button>`).join('')}</div>`
      + `<div class="list">${s.rows.filter((r) => !S.f || (S.f === 1) === r.up).map((r) => `<button class="li" data-voir="${esc(r.c)}"><span class="b">${esc(r.c)}<span class="xs m" style="display:block;font-weight:400">Moyenne : ${eur(r.m)}</span></span><span style="text-align:right"><span class="b" style="display:block">${eur(r.v)}</span><span class="xs b ${r.up ? 'r' : 'v'}">${r.e}</span></span></button>`).join('')}</div>` + '</div></div>';
  },
  operations() {
    const n = OPS.filter((o) => o.c === TODO).length, ch = (l, k, h) => `<button class="pill ${h ? 'hotp' : ''} ${S.cat === k ? 'on' : ''}" data-cat="${esc(k ?? '')}">${esc(l)}</button>`;
    const mm = [...new Set(OPS.map((o) => o.mois))].sort().reverse();
    return tete('Opérations') + '<div class="filtres">' + `<input class="find" id="q" type="search" placeholder="Rechercher" aria-label="Rechercher une opération" value="${esc(S.q)}">`
      + `<div class="champ"><select id="mois" aria-label="Période" style="background:#fff"><option value="">Toute la période</option>${mm.map((m) => `<option value="${m}" ${S.mois === m ? 'selected' : ''}>${nomMois(m)}</option>`).join('')}</select></div>` + '</div>'
      + `<div class="pills">${ch('Toutes', null)}${n ? ch(n + ' à classer', TODO, 1) : ''}${CATS.filter((c) => OPS.some((o) => o.c === c)).map((c) => ch(c, c)).join('')}</div><div id="ops">${liste()}</div>`;
  },
  alertes() {
    const T = alertes(), A = T.filter((a) => !MASQ.includes(a.k)), n = T.length - A.length;
    return tete('Alertes') + (A.length ? '<div class="grille g2">' + A.map((a) => `<div class="alw" data-al="${esc(a.k)}"><button class="bin" data-act="masque" aria-label="Supprimer l’alerte ${esc(a.n)}"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="cv" d="M4 6.5h16M9 6.5V4h6v2.5"/><path d="M6 6.5l1 13.5h10l1-13.5M10 10.5v6M14 10.5v6"/></svg></button><section class="card al ${a.h ? 'rose' : ''}"><button class="corb" data-act="masque" aria-label="Supprimer l’alerte ${esc(a.n)}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6.5h16M9 6.5V4h6v2.5M6 6.5l1 13.5h10l1-13.5M10 10.5v6M14 10.5v6"/></svg></button><div class="s b ${a.h ? 'r' : 'm'}">${esc(a.t)}<span style="font-weight:400">, ${esc(a.d)}</span></div><p style="font-size:17px;font-weight:700;margin:4px 0">${esc(a.n)}</p><p class="s">${esc(a.x)}</p>${a.y ? `<p class="s m" style="margin-top:4px">${esc(a.y)}</p>` : ''}</section></div>`).join('') + '</div><p class="s m tel" style="text-align:center;padding:4px">Glisse une alerte vers la gauche pour la supprimer.</p>' : '<p class="card">Rien à signaler.</p>')
      + (n ? `<button class="btn alt" style="background:none;font-size:15px" data-act="remontre">Réafficher ${n > 1 ? 'les ' + n + ' alertes supprimées' : 'l’alerte supprimée'}</button>` : '');
  }
};
// Clé d'une alerte : si son contenu change (nouveau montant, nouveau mois, plafond dépassé), elle revient.
function alertes() {
  const m = moisCourant(), A = [], ok = (s) => s.replace(/^[^\p{L}]+/u, '');
  Object.entries(caps()).forEach(([c, x]) => { const v = depenseMois(m, c); if (v >= .8 * x) A.push({ k: ['plafond', c, m, v > x ? 'depasse' : '80'].join('|'), h: 1, t: v > x ? 'Plafond dépassé' : 'Plafond à ' + Math.round(v / x * 100) + ' %', d: MOIS[+m.slice(5) - 1], n: `${c} : ${v > x ? 'dépassé de ' + eur(v - x) : 'reste ' + eur(x - v)}`, x: `${eur(v)} dépensés sur ${eur(x)}.${attente().some((s) => s.c === c && s.d.slice(0, 7) === m) ? ' Estimation, avec des dépenses en attente.' : ''}` }); });
  AL.forEach((r) => { if (!r[3]) return; const t = String(r[1] || ''), dt = /^(\d\d)\/(\d\d)\/(\d{4})/.exec(r[2] || ''); A.push({ k: [ok(t), r[2], r[3], r[4]].join('|'), h: /🔴|🟠/u.test(t), t: ok(t) || 'À prévoir', d: dt ? jm(`${dt[3]}-${dt[2]}-${dt[1]}`) : String(r[2] || '').replace(/^V/, 'v'), n: r[3] + (r[4] ? ' : ' + r[4] : ''), x: r[5], y: r[6] }); });
  return A;
}
function lignes(n) {
  const L = OPS.map((o) => ({ o, d: o.d, v: o.v })).concat(attente().map((s) => ({ s, d: s.d, v: -s.a }))).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0).slice(0, n);
  return `<div class="list">${L.map((x) => { const c = x.o ? x.o.c : x.s.c; return `<button class="li" ${x.o ? `data-op="${x.o.row}"` : `data-s="${esc(x.s.id)}"`}><span class="b">${esc(x.o ? x.o.n : x.s.n)}${x.s ? '<span class="tag">En attente</span>' : ''}<span class="xs m" style="display:block;font-weight:400"><i class="dot" style="background:${c === TODO ? '#E0461F' : DOT[c] || '#8B877D'}"></i>${c === TODO ? 'À classer' : esc(c)}, ${jm(x.d)}</span></span><span class="b ${x.v > 0 ? 'v' : ''}" style="white-space:nowrap">${eur2(x.v, 1)}</span></button>`; }).join('')}</div>`;
}
function liste() {
  const q = S.q.trim().toLowerCase(), hit = (n, c, l) => (!S.cat || S.cat === c) && (!q || (n + ' ' + c + ' ' + l).toLowerCase().includes(q));
  const L = OPS.filter((o) => (!S.mois || o.mois === S.mois) && hit(o.n, o.c, o.l)).map((o) => ({ o, d: o.d, v: o.v }))
    .concat(attente().filter((s) => (!S.mois || s.d.slice(0, 7) === S.mois) && hit(s.n, s.c, '')).map((s) => ({ s, d: s.d, v: -s.a }))).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
  let h = `<div class="row s m" style="padding:4px 4px 8px"><span>${L.length} opération${L.length > 1 ? 's' : ''}</span><span class="b">${eur2(somme(L, (x) => x.v), 1)}</span></div>`, j = null;
  L.slice(0, S.max).forEach((x) => {
    if (x.d !== j) { h += (j ? '</div>' : '') + `<h2 style="padding:8px 4px 6px">${jourLong(x.d)}</h2><div class="list">`; j = x.d; }
    const c = x.o ? x.o.c : x.s.c, td = c === TODO;
    h += `<button class="li" ${x.o ? `data-op="${x.o.row}"` : `data-s="${esc(x.s.id)}"`}><span class="b" style="overflow-wrap:anywhere">${esc(x.o ? x.o.n : x.s.n)}${x.s ? '<span class="tag">En attente</span>' : ''}<span class="xs ${td ? 'r' : 'm'}" style="display:block;font-weight:400"><i class="dot" style="background:${td ? '#E0461F' : DOT[c] || '#8B877D'}"></i>${td ? 'À classer' : esc(c)}</span></span><span class="b ${x.v > 0 ? 'v' : ''}" style="white-space:nowrap">${eur2(x.v, 1)}</span></button>`;
  });
  if (j) h += '</div>'; else h += '<p class="card">Aucune opération trouvée.</p>';
  if (L.length > S.max) h += '<button class="btn alt" style="background:#fff;margin-top:14px" data-act="plus80">Afficher plus</button>';
  return h;
}
const ICO = { accueil: '<rect x="4" y="4" width="15" height="4.6" rx="2.3" fill="currentColor"/><rect x="5.5" y="10" width="15" height="4.6" rx="2.3" fill="currentColor"/><rect x="4" y="16" width="15" height="4.6" rx="2.3" fill="currentColor"/>', suivi: '<path d="M5 20V11M12 20V4M19 20v-6" stroke-width="3.4"/>', operations: '<path d="M8.5 6H20M8.5 12H20M8.5 18H20M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.6"/>', alertes: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4" stroke-width="2.2"/>' };
function dessine() {
  if (!OPS) return; if (!V[S.v]) S.v = 'accueil';
  const f = document.activeElement && document.activeElement.id === 'q' ? $('q').selectionStart : null;
  $('vue').innerHTML = V[S.v](); if (f !== null && $('q')) { $('q').focus(); $('q').setSelectionRange(f, f); }
  onglets();
}
const ORD = ['accueil', 'suivi', 'operations', 'alertes'], PERE = { plafonds: 'accueil', avenir: 'accueil' };
const tab = (v) => PERE[v] || v;
function onglets() {
  if (!$('tabs').firstChild) {
    const t = (k, l) => `<button data-go="${k}" data-tab="${k}"><svg class="i-${k}" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="${k === 'accueil' ? 'none' : 'currentColor'}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k]}</svg>${l}</button>`;
    $('tabs').innerHTML = '<i id="bulle"></i>' + `<div class="marque">${LOGO}<b>Magot</b></div>` + t('accueil', 'Accueil') + t('suivi', 'Suivi') + `<button class="plus" data-act="ajout" aria-label="Ajouter une dépense"><svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d="M13 5v16M5 13h16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg><span class="ord">Ajouter une dépense</span></button>` + t('operations', 'Opérations') + t('alertes', 'Alertes');
  }
  const a = tab(S.v); $('tabs').querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === a; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); if (on) $('bulle').style.transform = grand.matches ? `translateY(${b.offsetTop}px)` : `translateX(${b.offsetLeft + b.offsetWidth / 2 - 27}px)`; });
}

// ---------- mouvement ----------
const calme = matchMedia('(prefers-reduced-motion: reduce)'), grand = matchMedia('(min-width: 900px)');
const DOUX = 'cubic-bezier(.22,1,.36,1)';
const anime = (el, k, o) => { if (el && el.animate && !calme.matches) return el.animate(k, { easing: DOUX, fill: 'backwards', ...o }); };
const joue = (el, c = 'joue') => { if (!el || calme.matches) return; el.classList.remove(c); void el.getBoundingClientRect(); el.classList.add(c); };
function entree(dx, dy = 0) { // les blocs visibles arrivent l'un après l'autre, dans le sens de la navigation
  const V0 = $('vue'), E = [...V0.children].flatMap((x) => x.matches('.cols') ? [...x.children].flatMap((c) => [...c.children]) : x.matches('.grille') ? [...x.children] : [x]).filter((x) => !x.classList.contains('top') && x.offsetParent !== null).slice(0, grand.matches ? 12 : 7);
  if (grand.matches && dx) { dy = Math.abs(dx) / 2; dx = 0; }
  anime(V0.querySelector('.tt h1'), [{ opacity: 0, transform: `translateX(${dx / 3}px)` }, { opacity: 1, transform: 'none' }], { duration: 260 });
  E.forEach((x, i) => anime(x, [{ opacity: 0, transform: `translate(${dx}px,${dy}px)` }, { opacity: 1, transform: 'none' }], { duration: 360, delay: i * 28 }));
  V0.querySelectorAll('.bar i').forEach((x, i) => anime(x, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 650, delay: 90 + i * 45 }));
  anime(V0.querySelector('.trace'), [{ strokeDasharray: '0 1' }, { strokeDasharray: '1 1' }], { duration: 850, delay: 80, easing: 'cubic-bezier(.4,0,.2,1)' });
  anime(V0.querySelector('.pt'), [{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 820 });
  const n = V0.querySelector('[data-n]'); if (n && !calme.matches) { const f = +n.dataset.n, t0 = performance.now(), pas = (t) => { if (!n.isConnected) return; const k = Math.min(1, Math.max(0, (t - t0) / 650)); n.textContent = eur(f * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(pas); }; n.textContent = eur(0); requestAnimationFrame(pas); }
}
const YS = {}; let avant = 'accueil';
const aller = (v, x = {}, retour) => {
  const de = S.v, meme = de === v; YS[de] = scrollY;
  if (meme && !Object.keys(x).length && scrollY > 0) return scrollTo({ top: 0, behavior: calme.matches ? 'auto' : 'smooth' });
  if (!meme && !retour) avant = de;
  Object.assign(S, { max: 80 }, x, { v }); try { history.replaceState(null, '', '#' + v); } catch {}
  dessine(); scrollTo(0, retour ? YS[v] || 0 : 0); if (meme) return;
  const a = ORD.indexOf(tab(de)), b = ORD.indexOf(tab(v)); entree(retour ? -34 : PERE[v] ? 34 : a === b ? -34 : b > a ? 34 : -34); if (v === 'alertes') apercu();
};

// ---------- fenêtres ----------
const dlg = $('dlg');
const ouvre = (h, ok) => { dlg.innerHTML = `<form method="dialog" novalidate><i class="poignee"></i>${h}</form>`; dlg.querySelector('form').onsubmit = (e) => { e.preventDefault(); ok && ok(e); }; if (!dlg.open) { dlg.showModal(); anime(dlg, grand.matches ? [{ transform: 'translateY(18px) scale(.97)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: grand.matches ? 260 : 380 }); } dlg.scrollTop = 0; };
const ferme = () => { if (!dlg.open) return; const h = dlg.offsetHeight, a = anime(dlg, [{ transform: getComputedStyle(dlg).transform === 'none' ? 'none' : getComputedStyle(dlg).transform }, grand.matches ? { transform: 'translateY(12px) scale(.98)', opacity: 0 } : { transform: `translateY(${h}px)` }], { duration: grand.matches ? 160 : 230, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }); dlg.classList.add('part'); const f = () => { dlg.close(); dlg.classList.remove('part'); dlg.style.transform = ''; if (a) a.cancel(); }; a ? (a.onfinish = f) : f(); };
const enTete = (t, s) => `<div class="row" style="align-items:flex-start"><div><p style="font:700 24px/1.25 var(--num);overflow-wrap:anywhere">${t}</p>${s ? `<p class="s m">${s}</p>` : ''}</div><button type="button" class="ic" style="background:var(--bg);flex:none" data-act="ferme" aria-label="Fermer">${FL(CROIX)}</button></div>`;
const choix = (L, c) => `<div class="choix" role="group" aria-label="Catégorie">${L.map((x) => `<button type="button" data-ch="${esc(x)}" class="${x === c ? 'on' : ''}" aria-pressed="${x === c}">${esc(x)}</button>`).join('')}</div>`;
let pick = null;
const dep = () => CATS.filter((c) => !HORS.includes(c));

function feuilleOp(o) {
  pick = o.c;
  const cb = /^(PAIEMENT|PRELEVEMENT)/.test(o.l);
  ouvre(enTete(esc(o.n), `${eur2(o.v, 1)}, ${jourLong(o.d).toLowerCase()}`) + `<p class="xs m" style="overflow-wrap:anywhere">${esc(o.l)}</p>` + choix(CATS, o.c)
    + (cb ? `<label class="chk"><input type="checkbox" id="regle"><span>Appliquer aussi aux prochains imports de ce commerçant</span></label>` : '') + `<button class="btn" id="ok">Enregistrer dans mon Sheets</button>`,
    async () => {
      const regle = $('regle') && $('regle').checked; if (pick === o.c && !regle) return ferme();
      const b = $('ok'); b.disabled = true; b.textContent = 'Enregistrement…';
      try {
        if (pick !== o.c) {
          const r = (await valeurs(`'OPÉRATIONS'!A${o.row}:E${o.row}`, true))[0] || [];
          if (r[0] !== o.brut0 || r[2] !== o.l || r[3] !== o.montant0) { toast('Ton Sheets a changé entre-temps. Je le relis, recommence ensuite.'); ferme(); return relire(); }
          await ecrit(`'OPÉRATIONS'!E${o.row}`, [[pick]]); o.c = pick;
        }
        const t = regle ? await ajouteRegle(o) : 'Catégorie enregistrée dans ton Sheets.';
        ferme(); dessine(); toast(t); relire(true);
      } catch (e) { b.disabled = false; b.textContent = 'Réessayer'; toast(erreur(e)); relire(true); }
    });
}
async function ajouteRegle(o) {
  const mot = brut(o.l).toUpperCase(), L = await valeurs(R_REG, true), lib = o.l.toUpperCase();
  const deja = L.find((r) => r[0] && lib.includes(String(r[0]).toUpperCase()));
  if (deja) return deja[1] === pick ? 'Catégorie enregistrée. La règle existait déjà.' : `Catégorie enregistrée, mais ta règle « ${deja[0]} » passe avant : modifie-la dans l’onglet RÈGLES.`;
  let i = 0; while (i < 37 && L[i] && L[i][0]) i++;
  if (i >= 37 || mot.length < 3) return 'Catégorie enregistrée, mais je n’ai pas pu ajouter la règle : l’onglet RÈGLES est plein.';
  const f = {}; OPS.forEach((x) => { if (x !== o && x.c === pick && x.s) f[x.s] = (f[x.s] || 0) + 1; });
  await ecrit(`'RÈGLES'!B${7 + i}:D${7 + i}`, [[mot, pick, (Object.entries(f).sort((a, b) => b[1] - a[1])[0] || [pick])[0]]]);
  return `Catégorie enregistrée, et règle « ${mot} » ajoutée.`;
}
function feuilleAjout(s) {
  if (!DB) return toast('L’enregistrement n’est pas disponible ici. Vérifie ta connexion, puis rouvre Magot.');
  pick = s ? s.c : RESTO;
  ouvre(enTete(s ? 'Dépense en attente' : 'Nouvelle dépense', 'Elle disparaît toute seule quand la banque la confirme.')
    + `<label class="champ">Montant<input id="f-a" inputmode="decimal" autocomplete="off" placeholder="12,50" value="${s ? String(s.a).replace('.', ',') : ''}"></label><label class="champ">Où ?<input id="f-n" autocomplete="off" maxlength="60" placeholder="Facultatif" value="${esc(s ? s.n : '')}"></label><label class="champ">Date<input id="f-d" type="date" max="${auj()}" value="${s ? s.d : auj()}"></label>` + choix(dep(), pick)
    + `<button class="btn" id="ok">Enregistrer</button>` + (s ? '<button type="button" class="btn alt" id="sup">Supprimer</button>' : ''),
    async () => {
      const a = nb($('f-a').value), d = $('f-d').value; if (!(a > 0)) { toast('Indique un montant.'); return $('f-a').focus(); } if (!d) return toast('Indique une date.');
      await sauve(() => coll().doc(s ? s.id : undefined).set({ a: Math.round(a * 100) / 100, n: $('f-n').value.trim() || pick, d, c: pick }), s ? 'Dépense modifiée.' : 'Dépense ajoutée.');
    });
  if (s) $('sup').onclick = () => sauve(() => coll().doc(s.id).delete(), 'Dépense supprimée.');
}
function feuillePlafond(c) {
  if (!DB) return toast('L’enregistrement n’est pas disponible ici. Vérifie ta connexion, puis rouvre Magot.');
  const L = dep().filter((x) => !(x in caps())); pick = c || L[0];
  ouvre(enTete(c ? esc(c) : 'Nouveau plafond', 'Montant maximum par mois') + (c ? '' : choix(L, pick)) + `<label class="champ">Plafond en euros<input id="f-x" inputmode="decimal" autocomplete="off" value="${c ? caps()[c] : ''}"></label><button class="btn" id="ok">Enregistrer</button>` + (c ? '<button type="button" class="btn alt" id="sup">Retirer ce plafond</button>' : ''),
    () => { const x = nb($('f-x').value); if (!(x > 0)) return toast('Indique un montant.'); regle({ caps: { ...caps(), [pick]: x } }, 'Plafond enregistré.'); });
  if (c) $('sup').onclick = () => { const n = { ...caps() }; delete n[c]; regle({ caps: n }, 'Plafond retiré.'); };
}
function feuilleSemaine() {
  if (!DB) return toast('L’enregistrement n’est pas disponible ici.');
  const A = semaineAuto();
  ouvre(enTete('Budget et épargne', 'Les autres recettes ne sont pas comptées') + `<label class="champ">Revenu par mois<input id="f-r" inputmode="decimal" autocomplete="off" value="${A ? Math.round(A.s) : ''}"></label><label class="champ">Épargne visée par mois<input id="f-e" inputmode="decimal" autocomplete="off" value="${epargne()}"></label><button class="btn" id="ok">Enregistrer</button><button type="button" class="btn alt" id="sup">Reprendre mon salaire automatiquement</button>`,
    () => { const x = nb($('f-r').value), e = nb($('f-e').value || '0'); if (!(x > 0)) return toast('Indique ton revenu.'); if (!(e >= 0)) return toast('Indique un montant d’épargne, ou 0.'); regle({ revenu: x, epargne: e }, 'Budget enregistré.'); });
  $('sup').onclick = () => regle({ revenu: null }, 'Revenu repris de tes salaires.');
}
const coll = () => DB.collection('data/users/' + UID);
const sauve = async (f, t) => { const b = $('ok'); if (b) b.disabled = true; try { await f(); ferme(); toast(t); } catch { if (b) b.disabled = false; toast('Enregistrement impossible. Réessaie dans un instant.'); } };
const regle = (x, t) => sauve(() => DB.doc('data/users/' + UID + '/reglages').set({ caps: caps(), revenu: REG.revenu || null, epargne: epargne(), ...x, type: 'reglages' }), t);

const glisse = (q) => anime(document.querySelector(q), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 280 });

async function gardeMasq(L, t, annule) {
  const av = MASQ; MASQ = L.slice(-300); dessine(); if (t) toast(t, annule);
  try { await coll().doc('masquees').set({ l: MASQ, type: 'masquees' }); } catch { MASQ = av; dessine(); toast('Enregistrement impossible. Réessaie dans un instant.'); }
}
function masque(w) {
  const c = w.querySelector('.al');
  if (!DB) { pose(w, 0, 1); return toast('L’enregistrement n’est pas disponible ici. Vérifie ta connexion, puis rouvre Magot.'); }
  const k = w.dataset.al, h = w.offsetHeight, fin = () => gardeMasq([...MASQ.filter((x) => x !== k), k], 'Alerte supprimée.', () => gardeMasq(MASQ.filter((x) => x !== k)));
  ouverte = null; if (calme.matches || !w.animate) return fin();
  pose(w, -w.offsetWidth - 20, 1);
  setTimeout(() => { w.style.overflow = 'hidden'; anime(w, [{ height: h + 'px', opacity: 1 }, { height: 0, opacity: 0, marginBottom: '-12px' }], { duration: 220, fill: 'forwards' }).onfinish = fin; }, 200);
}
// Glisser une alerte vers la gauche : la corbeille grandit derrière, reste ouverte, puis se touche. Un long glissement supprime directement.
const OUV = 88; let ouverte = null, gl = null;
function pose(w, x, doux) { w.classList.toggle('doux', !!doux); w.querySelector('.al').style.transform = x ? `translateX(${x}px)` : ''; const b = w.querySelector('.bin'); b.style.width = Math.max(0, -x - 8) + 'px'; b.classList.toggle('pretb', x <= -OUV + 24); }
const ferreAl = () => { if (ouverte && ouverte.isConnected) pose(ouverte, 0, 1); ouverte = null; };
const ouvreAl = (w) => { if (ouverte !== w) ferreAl(); ouverte = w; pose(w, -OUV, 1); };
$('vue').addEventListener('pointerdown', (e) => { const w = e.target.closest('.alw'); if (ouverte && ouverte !== w) ferreAl(); gl = w && !e.target.closest('.bin') && !e.button ? { w, x: e.clientX, y: e.clientY, d: ouverte === w ? -OUV : 0, dx: 0 } : null; });
$('vue').addEventListener('pointermove', (e) => { if (!gl) return; const x = e.clientX - gl.x, y = e.clientY - gl.y; if (!gl.on) { if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(y)) return; gl.on = 1; try { $('vue').setPointerCapture(e.pointerId); } catch {} } gl.dx = Math.min(0, gl.d + x); pose(gl.w, gl.dx); });
const finGl = (e) => { if (!gl) return; const { w, on, dx, d } = gl; gl = null; if (!on) { if (d) ferreAl(); return; } if (e.type === 'pointerup' && dx < -w.offsetWidth * .62) return masque(w); dx < -OUV / 2 ? ouvreAl(w) : (pose(w, 0, 1), ouverte = null); };
$('vue').addEventListener('pointerup', finGl); $('vue').addEventListener('pointercancel', finGl);
$('vue').addEventListener('focusin', (e) => { if (e.target.matches('.bin:focus-visible')) ouvreAl(e.target.closest('.alw')); });
let vuGeste = false; // petit aperçu du geste, une fois par ouverture
function apercu() { const w = document.querySelector('.alw'); if (vuGeste || !w || calme.matches || grand.matches) return; vuGeste = true; setTimeout(() => { if (w.isConnected && !ouverte && !gl) { pose(w, -62, 1); setTimeout(() => { if (w.isConnected && ouverte !== w && !gl) pose(w, 0, 1); }, 480); } }, 650); }

// ---------- appuis ----------
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.tab) joue(b.querySelector('svg')); if (b.classList.contains('logo')) joue(b);
  if (d.go) return aller(d.go, d.go === 'operations' && S.v !== 'operations' ? { cat: null, q: '', mois: null } : {});
  if (d.wk) { const w = d.wk === '1'; if (w === S.wk) return; S.wk = w; S.p = 0; dessine(); const o = document.querySelector('.seg .on'), p = o.parentNode.querySelector('button:not(.on)'); anime(o, [{ transform: `translateX(${p.offsetLeft - o.offsetLeft}px)` }, { transform: 'none' }], { duration: 300 }); return entree(0, 14); }
  if (d.p) { S.p = Math.max(0, S.p + +d.p); const y = scrollY; dessine(); scrollTo(0, y); return entree(d.p > 0 ? -34 : 34); }
  if (d.f) { S.f = +d.f; const y = scrollY; dessine(); scrollTo(0, y); return glisse('#vue .col:last-child .list'); }
  if (d.voir) { return aller('operations', { cat: d.voir, q: '', mois: S.wk ? null : suivi().p }); }
  if ('cat' in d) { S.cat = d.cat || null; S.max = 80; const x = b.parentNode.scrollLeft; dessine(); document.querySelector('#vue .pills').scrollLeft = x; return glisse('#ops'); }
  if (d.op) return feuilleOp(OPS.find((o) => o.row === +d.op));
  if (d.s) return feuilleAjout(SAISIES.find((s) => s.id === d.s));
  if ('cap' in d) return feuillePlafond(d.cap || null);
  if (d.ch) { pick = d.ch; b.parentNode.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); return; }
  ({ masque: () => masque(b.closest('.alw')), remontre: () => { gardeMasq([]); glisse('#vue .grille'); }, annule: () => { const f = defait; $('toast').classList.remove('on'); f && f(); }, retour: () => aller(PERE[S.v] || avant, {}, 1), ferme, ajout: () => { joue(b.querySelector('svg')); feuilleAjout(); }, semaine: feuilleSemaine, classer: () => aller('operations', { cat: TODO, q: '', mois: null }), plus80: () => { S.max += 80; $('ops').innerHTML = liste(); }, maj: async () => { b.classList.add('tourne'); joue(document.querySelector('.logo')); await relire(); b.classList.remove('tourne'); } }[d.act] || (() => {}))();
});
document.addEventListener('input', (e) => { if (e.target.id === 'q') { S.q = e.target.value; S.max = 80; $('ops').innerHTML = liste(); } });
document.addEventListener('change', (e) => { if (e.target.id === 'mois') { S.mois = e.target.value || null; S.max = 80; $('ops').innerHTML = liste(); } });
dlg.addEventListener('click', (e) => { if (e.target === dlg) ferme(); });
let y0 = null, dy = 0;
dlg.addEventListener('touchstart', (e) => { y0 = dlg.scrollTop <= 0 && !e.target.closest('input') ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
dlg.addEventListener('touchmove', (e) => { if (y0 === null) return; dy = e.touches[0].clientY - y0; if (dy <= 0) { dy = 0; dlg.style.transform = ''; return; } e.preventDefault(); dlg.style.transform = `translateY(${dy}px)`; }, { passive: false });
const lache = () => { if (y0 === null) return; y0 = null; if (dy > 110) return ferme(); if (dy > 0) anime(dlg, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260 }); dlg.style.transform = ''; };
dlg.addEventListener('touchend', lache); dlg.addEventListener('touchcancel', lache);
dlg.addEventListener('cancel', (e) => { e.preventDefault(); ferme(); });
addEventListener('resize', () => OPS && onglets());
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (V[h] && h !== S.v) aller(h); });

// ---------- connexion au Sheets ----------
const contenu = (r) => { let p = r.payload; if (p === undefined || typeof p === 'string') { const t = typeof p === 'string' ? p : ((r.content || []).find((b) => b.type === 'text') || {}).text; p = JSON.parse(t); } p = p.content && !p.values ? p.content : p; return p.values || []; };
const valeurs = async (range, frais) => contenu(await MCP.callTool(SRV, 'get_values', { spreadsheetId: SID, range }, frais ? { cache: { refresh: true } } : { cache: { staleTime: 60000 } }));
const ecrit = (range, values) => MCP.callTool(SRV, 'update_values', { spreadsheetId: SID, range, values });
const erreur = (e) => ({
  needs_reauth: 'Ta connexion à Google Sheets a expiré. Reconnecte-la .',
  server_not_connected: 'Google Sheets n’est pas connecté. Connecte-le .',
  selection_required: 'Tu as plusieurs comptes Google Sheets connectés. Choisis celui à utiliser.',
  approval_required: 'Autorise Magot à utiliser Google Sheets, puis réessaie.', consent_required: 'Autorise Magot à utiliser Google Sheets, puis réessaie.',
  blocked_by_policy: 'Ton organisation bloque Google Sheets .', rate_limited: 'Trop de demandes. Réessaie dans une minute.',
  tool_error: 'Google Sheets a refusé la demande : ' + String((e && e.message) || '').slice(0, 140)
}[e && e.code] || (e && e.fr) || 'Je n’arrive pas à joindre ton Sheets. Réessaie dans un instant.');
async function charge(frais) {
  let rows; partiel = false;
  try { rows = await valeurs(R_OPS, frais); } catch (e) { if (e.code !== 'response_too_large') throw e; rows = await valeurs(R_OPS_COURT, frais); partiel = true; }
  const o = lire(rows, 7); if (!o.length) throw new Error('vide'); OPS = o;
  try { AL = await valeurs(R_AL, frais); } catch { AL = []; }
  try { const c = (await valeurs(R_CAT, frais)).map((x) => x[0]).filter((x) => x && x !== TODO); if (c.length > 3) CATS = [...new Set([RESTO, ...c])]; } catch { /* liste par défaut */ }
}
async function relire(muet) { try { await charge(true); if (!dlg.open) dessine(); if (!muet) toast('C’est à jour.'); } catch (e) { if (!muet) toast(erreur(e)); } }
async function demarre() {
  $('retry').hidden = true; $('msg').textContent = 'Je lis ton budget…'; const t0 = Date.now(), lent = setTimeout(() => { $('msg').textContent = 'Google met un peu de temps à répondre…'; }, 6000);
  try {
    MCP = MCP || (window.claude && await window.claude.use('mcp'));
    if (!MCP) throw { code: 'absent' };
    await charge(false); await new Promise((r) => setTimeout(r, Math.max(0, 1500 - (Date.now() - t0))));
    dessine(); $('splash').classList.add('off'); entree(0, 26); document.body.classList.add('pret'); setTimeout(() => { $('splash').hidden = true; $('splash').style.display = 'none'; }, 350);
  } catch (e) { $('msg').textContent = e.code === 'absent' ? 'Ouvre Magot dans l’app Claude, connecté à ton compte, pour lire ton Sheets.' : e.message === 'vide' ? 'Je n’ai trouvé aucune opération dans l’onglet OPÉRATIONS.' : erreur(e); $('retry').hidden = false; }
  clearTimeout(lent);
}
async function stockage() {
  try {
    const [db, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')]); if (!db || !u) return; UID = await u.id(); if (!UID) return; DB = db;
    coll().onSnapshot((q) => { SAISIES = []; REG = {}; MASQ = []; q.docs.forEach((x) => { const v = x.data(); if (x.id === 'reglages') REG = v; else if (x.id === 'masquees') MASQ = Array.isArray(v.l) ? v.l : []; else if (v && v.a > 0 && /^\d{4}-\d\d-\d\d$/.test(v.d)) SAISIES.push({ ...v, id: x.id }); }); if (!dlg.open) dessine(); else dlg.addEventListener('close', dessine, { once: true }); }, () => { DB = null; });
  } catch { /* sans stockage, la lecture du Sheets marche quand même */ }
}
$('retry').onclick = demarre;
const h0 = location.hash.slice(1); if (V[h0]) S.v = h0;
const go = (d) => { if (d && d.S) Object.assign(S, d.S); demarre(); if (window.claude) stockage(); if (window.MAGOT_LOCAL) setTimeout(() => OPS && relire(true), 1800); };
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ S }));
hot && hot.ready ? hot.ready(go) : go(hot && hot.data);
document.addEventListener('visibilitychange', () => { if (!document.hidden && OPS && !dlg.open) relire(true); });
}
