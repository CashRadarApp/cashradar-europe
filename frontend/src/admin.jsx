import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Radar, Users, Crown, Wallet, ClipboardList, RefreshCw, LockKeyhole, MessageSquare,
  PlusCircle, CheckCircle2, XCircle, CreditCard, Handshake, Search,
  LayoutDashboard, ChevronDown, Clock3, ShieldCheck, ArrowLeft, Newspaper, Pin, Pencil, Trash2
} from 'lucide-react';
import './style.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';

function Admin() {
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [applications, setApplications] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [supportFilter, setSupportFilter] = useState('all');
  const [supportReplies, setSupportReplies] = useState({});
  const [supportStatuses, setSupportStatuses] = useState({});
  const [newsArticles, setNewsArticles] = useState([]);
  const [newsForm, setNewsForm] = useState({
    id: null, title: '', summary: '', content: '', category: 'actualite',
    is_published: false, is_pinned: false
  });
  const [newsEditing, setNewsEditing] = useState(false);
  const [tab, setTab] = useState('overview');
  const [msg, setMsg] = useState('Vérification de ton compte Telegram…');
  const [busy, setBusy] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [telegramId, setTelegramId] = useState('');
  const [initData, setInitData] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [withdrawalFilter, setWithdrawalFilter] = useState('all');
  const [partnerFilter, setPartnerFilter] = useState('pending');
  const [expandedUser, setExpandedUser] = useState('');
  const [adjustingUser, setAdjustingUser] = useState('');
  const [adjustmentEuro, setAdjustmentEuro] = useState('');
  const [adjustmentPoints, setAdjustmentPoints] = useState('');
  const [adjustmentNote, setAdjustmentNote] = useState('');
  const [partnerNotes, setPartnerNotes] = useState({});
  const [quizForm, setQuizForm] = useState({
    title: '', question: '', options: ['', '', '', ''],
    correct_index: '0', kind: 'free'
  });

  function returnToApp() {
    // L'application principale est servie à la racine du même domaine.
    window.location.assign('/');
  }

  async function call(path, options = {}) {
    let response;
    try {
      response = await fetch(API + path, {
        ...options,
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Init-Data': initData,
          ...(options.headers || {})
        }
      });
    } catch {
      throw new Error('Serveur inaccessible. Vérifie le service backend et réessaie.');
    }
    let result;
    try { result = await response.json(); }
    catch { throw new Error('Réponse invalide du serveur.'); }
    if (!response.ok) throw new Error(result.detail || 'Erreur serveur.');
    return result;
  }

  async function load(showSuccess = true) {
    if (!authorized || !initData) {
      setMsg('Ouvre cette page depuis ton compte Telegram administrateur.');
      return;
    }
    setBusy(true);
    try {
      const [overview, userList, withdrawalList, partnerList] = await Promise.all([
        call('/admin/overview'), call('/admin/users'),
        call('/admin/withdrawals'), call('/admin/partner-applications')
      ]);
      setData(overview);
      setUsers(Array.isArray(userList) ? userList : (userList.users || []));
      setWithdrawals(Array.isArray(withdrawalList) ? withdrawalList : (withdrawalList.withdrawals || []));
      setApplications(Array.isArray(partnerList) ? partnerList : (partnerList.applications || []));
      setMsg(showSuccess ? 'Données actualisées.' : '');
    } catch (error) {
      setMsg(error.message);
      setData(null);
      if (error.message.includes('Accès administrateur') || error.message.includes('Session Telegram')) setAuthorized(false);
    } finally { setBusy(false); }
  }

  useEffect(() => {
    const telegram = window.Telegram?.WebApp;
    telegram?.ready?.();
    telegram?.expand?.();
    const signedInitData = telegram?.initData || '';
    if (!signedInitData) {
      setMsg('Authentification Telegram absente. Ouvre cette page depuis le bouton de ton application Telegram, avec le compte administrateur.');
      return;
    }
    setInitData(signedInitData);
    let cancelled = false;
    async function authenticate() {
      try {
        const response = await fetch(API + '/admin/auth', {
          method: 'GET',
          headers: { 'X-Telegram-Init-Data': signedInitData }
        });
        let result;
        try { result = await response.json(); }
        catch { throw new Error('Réponse invalide du serveur.'); }
        if (!response.ok) throw new Error(result.detail || 'Accès administrateur refusé.');
        if (cancelled) return;
        setAuthorized(true);
        setTelegramId(String(result.telegram_id || ''));
        setMsg('Compte administrateur vérifié.');
      } catch (error) {
        if (cancelled) return;
        setAuthorized(false);
        setMsg(error.message);
      }
    }
    authenticate();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (authorized && initData) load(false);
  }, [authorized, initData]);

  async function vip(id, enabled) {
    setBusy(true);
    try {
      await call(`/admin/users/${encodeURIComponent(id)}/vip?enabled=${enabled}&days=30`, { method: 'POST' });
      await load(false);
      setMsg(enabled ? 'Accès VIP activé pour 30 jours.' : 'Accès VIP désactivé.');
    } catch (error) { setMsg(error.message); }
    finally { setBusy(false); }
  }

  async function adjustUser(id, type, direction) {
    const rawAmount = type === 'euro' ? adjustmentEuro : adjustmentPoints;
    const amount = Number(rawAmount);
    if (!rawAmount || !Number.isFinite(amount) || amount <= 0) {
      setMsg(`Saisis un montant de ${type === 'euro' ? 'euros' : 'points'} supérieur à zéro.`);
      return;
    }
    if (type === 'points' && !Number.isInteger(amount)) {
      setMsg('Le nombre de points doit être un nombre entier.');
      return;
    }
    const note = adjustmentNote.trim();
    if (!note) {
      setMsg('Indique le motif de l’opération : il sera affiché à l’utilisateur dans sa notification.');
      return;
    }
    const payload = {
      euro_delta: type === 'euro' ? amount * direction : 0,
      points_delta: type === 'points' ? amount * direction : 0,
      note
    };
    const action = direction > 0 ? 'Ajouter' : 'Retirer';
    const unit = type === 'euro' ? '€' : 'points';
    if (!window.confirm(`${action} ${amount} ${unit} pour l’utilisateur ${id} ?\nMotif : ${note}`)) return;
    setBusy(true);
    try {
      const result = await call(`/admin/users/${encodeURIComponent(id)}/adjust`, {
        method: 'POST', body: JSON.stringify(payload)
      });
      setAdjustmentEuro('');
      setAdjustmentPoints('');
      setAdjustmentNote('');
      await load(false);
      setMsg(result.message || `${action} effectué : ${amount} ${unit}.`);
    } catch (error) { setMsg(error.message); }
    finally { setBusy(false); }
  }

  async function updateWithdrawal(id, status) {
    const labels = {
      approved: 'Demande approuvée. Effectue le paiement manuellement, puis marque-la « Payée ».',
      rejected: 'Demande refusée et solde recrédité.',
      paid: 'Retrait marqué comme payé.'
    };
    if (status === 'paid' && !window.confirm('Confirmer que le paiement a bien été effectué hors de l’application ?')) return;
    if (status === 'rejected' && !window.confirm('Refuser cette demande ? Le solde sera recrédité à l’utilisateur.')) return;
    setBusy(true);
    try {
      await call(`/admin/withdrawals/${encodeURIComponent(id)}/status?status=${encodeURIComponent(status)}`, { method: 'POST' });
      await load(false);
      setMsg(labels[status] || 'Statut mis à jour.');
    } catch (error) { setMsg(error.message); }
    finally { setBusy(false); }
  }

  async function decidePartner(application, status) {
    const note = String(partnerNotes[application.id] || '').trim();
    if (status === 'rejected' && !note) {
      setMsg('Indique un motif avant de refuser cette candidature.');
      return;
    }
    const label = status === 'approved' ? 'accepter' : 'refuser';
    if (!window.confirm(`Confirmer que tu souhaites ${label} la candidature de ${application.username ? '@' + application.username : application.first_name || application.telegram_id} ?`)) return;
    setBusy(true);
    try {
      const result = await call(`/admin/partner-applications/${encodeURIComponent(application.id)}/decision`, {
        method: 'POST', body: JSON.stringify({ status, admin_note: note })
      });
      await load(false);
      setMsg(status === 'approved'
        ? `Candidature acceptée. ${result.referral_code ? 'Code partenaire : ' + result.referral_code : 'Le statut partenaire est activé.'}`
        : 'Candidature refusée.');
    } catch (error) { setMsg(error.message); }
    finally { setBusy(false); }
  }

  async function loadNews() {
    try {
      const result = await call('/admin/news');
      setNewsArticles(Array.isArray(result) ? result : (result.articles || []));
      setMsg('Actualités Cache Radar actualisées.');
    } catch (error) {
      setMsg(error.message);
    }
  }

  function resetNewsForm() {
    setNewsForm({
      id: null, title: '', summary: '', content: '', category: 'actualite',
      is_published: false, is_pinned: false
    });
    setNewsEditing(false);
  }

  function editNews(article) {
    setNewsForm({
      id: article.id, title: article.title || '', summary: article.summary || '',
      content: article.content || '', category: article.category || 'actualite',
      is_published: Boolean(article.is_published), is_pinned: Boolean(article.is_pinned)
    });
    setNewsEditing(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveNews(event) {
    event.preventDefault();
    const payload = {
      title: newsForm.title.trim(),
      summary: newsForm.summary.trim(),
      content: newsForm.content.trim(),
      category: newsForm.category,
      is_published: Boolean(newsForm.is_published),
      is_pinned: Boolean(newsForm.is_pinned)
    };
    if (payload.title.length < 3 || payload.summary.length < 3 || payload.content.length < 5) {
      setMsg('Renseigne un titre, un résumé et un contenu suffisamment détaillés.');
      return;
    }
    setBusy(true);
    try {
      const editing = newsEditing && newsForm.id;
      await call(editing ? `/admin/news/${encodeURIComponent(newsForm.id)}` : '/admin/news', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(payload)
      });
      resetNewsForm();
      await loadNews();
      setMsg(editing ? 'Actualité mise à jour.' : (payload.is_published
        ? 'Actualité publiée et notification envoyée aux membres.'
        : 'Actualité enregistrée en brouillon.'));
    } catch (error) {
      setMsg(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteNews(article) {
    if (!window.confirm(`Supprimer définitivement l’actualité « ${article.title} » ?`)) return;
    setBusy(true);
    try {
      await call(`/admin/news/${encodeURIComponent(article.id)}`, { method: 'DELETE' });
      if (newsForm.id === article.id) resetNewsForm();
      await loadNews();
      setMsg('Actualité supprimée.');
    } catch (error) {
      setMsg(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadSupportTickets() {
    try {
      const result = await call('/admin/support/tickets');
      const list = Array.isArray(result) ? result : (result.tickets || []);
      setSupportTickets(list);
      setMsg('Demandes du Centre d’aide actualisées.');
    } catch (error) {
      setMsg(error.message);
    }
  }

  async function replySupportTicket(ticket) {
    const message = String(supportReplies[ticket.id] || '').trim();
    if (!message) {
      setMsg('Écris une réponse avant de l’envoyer.');
      return;
    }
    const status = supportStatuses[ticket.id] || 'answered';
    setBusy(true);
    try {
      await call(`/admin/support/tickets/${encodeURIComponent(ticket.id)}/reply`, {
        method: 'POST',
        body: JSON.stringify({ message, status })
      });
      setSupportReplies(current => ({ ...current, [ticket.id]: '' }));
      await loadSupportTickets();
      setMsg(`Réponse envoyée à la demande #${ticket.id}.`);
    } catch (error) {
      setMsg(error.message);
    } finally {
      setBusy(false);
    }
  }

  function updateOption(index, value) {
    setQuizForm(current => ({
      ...current,
      options: current.options.map((option, i) => i === index ? value : option)
    }));
  }

  async function createQuiz(event) {
    event.preventDefault();
    const options = quizForm.options.map(option => option.trim()).filter(Boolean);
    const correctIndex = Number(quizForm.correct_index);
    if (!quizForm.title.trim() || !quizForm.question.trim()) {
      setMsg('Renseigne le titre et la question.');
      return;
    }
    if (options.length < 2) {
      setMsg('Un quiz doit contenir au moins deux réponses.');
      return;
    }
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      setMsg('Choisis une bonne réponse parmi les options renseignées.');
      return;
    }
    setBusy(true);
    try {
      const result = await call('/admin/quizzes', {
        method: 'POST',
        body: JSON.stringify({
          title: quizForm.title.trim(),
          question: quizForm.question.trim(),
          options,
          correct_index: correctIndex,
          kind: quizForm.kind
        })
      });
      setQuizForm({ title: '', question: '', options: ['', '', '', ''], correct_index: '0', kind: 'free' });
      await load(false);
      setMsg(`Quiz créé avec succès${result.quiz_id ? ` (n° ${result.quiz_id})` : ''}.`);
      setTab('quizzes');
    } catch (error) { setMsg(error.message); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (authorized && initData && tab === 'support') loadSupportTickets();
    if (authorized && initData && tab === 'news') loadNews();
  }, [authorized, initData, tab]);

  const pendingWithdrawals = withdrawals.filter(item => item.status === 'pending');
  const approvedWithdrawals = withdrawals.filter(item => item.status === 'approved');
  const pendingApplications = applications.filter(item => item.status === 'pending');
  const approvedApplications = applications.filter(item => item.status === 'approved');
  const rejectedApplications = applications.filter(item => item.status === 'rejected');
  const withdrawalsEnabled = Boolean(data?.withdrawals_enabled ?? data?.rewards_enabled);

  const filteredUsers = useMemo(() => users.filter(user => {
    const query = userSearch.trim().toLowerCase();
    const matchesSearch = !query || [user.telegram_id, user.username, user.first_name, user.referral_code]
      .some(value => String(value ?? '').toLowerCase().includes(query));
    const matchesFilter = userFilter === 'all' ||
      (userFilter === 'vip' && user.vip) ||
      (userFilter === 'nonvip' && !user.vip) ||
      (userFilter === 'partner' && user.partner_status === 'approved');
    return matchesSearch && matchesFilter;
  }), [users, userSearch, userFilter]);

  const shownWithdrawals = withdrawalFilter === 'all'
    ? withdrawals : withdrawals.filter(item => item.status === withdrawalFilter);
  const shownApplications = partnerFilter === 'all'
    ? applications : applications.filter(item => item.status === partnerFilter);
  const money = value => `${Number(value || 0).toFixed(2)} €`;
  const date = value => value ? new Date(value).toLocaleString('fr-FR') : 'Date indisponible';

  const tabs = [
    ['overview', 'Vue générale', LayoutDashboard],
    ['users', 'Utilisateurs', Users],
    ['withdrawals', 'Retraits', Wallet],
    ['partners', 'Partenaires', Handshake],
    ['quizzes', 'Quiz', ClipboardList],
    ['support', 'Centre d’aide', MessageSquare],
    ['news', 'Actualités', Newspaper]
  ];

  return (
    <div className="app admin-console">
      <style>{`
        .admin-console { --admin-accent:#a879f5; --admin-accent-2:#70dfa8; max-width:1180px; margin:0 auto; padding:0 14px 42px; }
        .admin-console header { display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; padding:12px 0; border-bottom:1px solid rgba(168,121,245,.22); }
        .admin-console .brand { gap:12px; min-width:0; flex:1 1 auto; }
        .admin-console .logo { box-shadow:0 0 24px rgba(168,121,245,.18); }
        .admin-console .admin-return-button { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:42px; padding:9px 13px; border:1px solid rgba(168,121,245,.35); border-radius:12px; background:rgba(168,121,245,.10); color:inherit; font:inherit; font-weight:750; cursor:pointer; white-space:nowrap; }
        .admin-console .admin-return-button:hover { background:rgba(168,121,245,.19); }
        .admin-console .page-title { margin:22px 0; }
        .admin-console .page-title h1 { letter-spacing:-.04em; }
        .admin-console .eyebrow,.admin-console .admin-section-label { color:var(--admin-accent); letter-spacing:.14em; font-weight:800; }
        .admin-console .apply-card { border:1px solid rgba(168,121,245,.2); border-radius:18px; box-shadow:0 12px 32px rgba(0,0,0,.12); }
        .admin-console .balance-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(145px,1fr)); gap:12px; margin:18px 0 22px; }
        .admin-console .balance-card { min-width:0; border:1px solid rgba(168,121,245,.18); border-radius:17px; padding:16px; background:linear-gradient(145deg,rgba(168,121,245,.11),rgba(255,255,255,.025)); box-shadow:0 8px 24px rgba(0,0,0,.08); }
        .admin-console .balance-card.points { background:linear-gradient(145deg,rgba(112,223,168,.10),rgba(255,255,255,.025)); }
        .admin-console .balance-card span { display:block; font-size:12px; opacity:.78; line-height:1.35; }
        .admin-console .balance-card strong { display:block; font-size:clamp(24px,5vw,32px); line-height:1.2; margin:8px 0; font-weight:850; }
        .admin-console .balance-card small { display:flex; align-items:center; gap:6px; opacity:.72; font-size:11px; }
        .admin-console .switch { display:flex; gap:7px; padding:6px; margin:18px 0; border:1px solid rgba(168,121,245,.18); border-radius:15px; background:rgba(0,0,0,.12); overflow-x:auto; scrollbar-width:thin; }
        .admin-console .switch button { flex:0 0 auto; display:flex; align-items:center; gap:7px; border-radius:10px; white-space:nowrap; padding:10px 13px; }
        .admin-console .switch button.active { background:var(--admin-accent); color:#171020; font-weight:800; box-shadow:0 5px 16px rgba(168,121,245,.22); }
        .admin-console .notice-box { border:1px solid rgba(168,121,245,.22); border-radius:14px; padding:13px 15px; line-height:1.55; margin:12px 0; }
        .admin-console .subhead { margin:22px 0 12px; font-size:17px; letter-spacing:-.02em; }
        .admin-console .history { border:1px solid rgba(168,121,245,.17); border-radius:16px; padding:15px; margin:10px 0; background:rgba(255,255,255,.025); box-shadow:0 7px 20px rgba(0,0,0,.07); }
        .admin-console .history b { font-size:14px; }
        .admin-console .history small { display:block; margin-top:5px; line-height:1.45; overflow-wrap:anywhere; }
        .admin-console .history p { margin:14px 0; padding:12px; border-radius:11px; background:rgba(0,0,0,.13); overflow-wrap:anywhere; }
        .admin-console .badge { display:inline-flex; align-items:center; padding:5px 9px; border-radius:999px; background:rgba(245,190,91,.13); border:1px solid rgba(245,190,91,.35); color:#f5c46e; font-size:10px; font-weight:850; letter-spacing:.07em; }
        .admin-console textarea,.admin-console input,.admin-console select { border-radius:11px; max-width:100%; }
        .admin-console button { transition:transform .16s ease,filter .16s ease,opacity .16s ease; }
        .admin-console button:active { transform:scale(.98); }
        .admin-console button:disabled { opacity:.5; cursor:not-allowed; }
        .admin-console button.primary { box-shadow:0 6px 18px rgba(168,121,245,.18); }
        .admin-console .empty { border:1px dashed rgba(168,121,245,.25); border-radius:14px; padding:20px; text-align:center; opacity:.7; }
        .admin-console .fineprint { font-size:12px; line-height:1.6; opacity:.68; margin:14px 2px 22px; }
        .admin-console .admin-section-label { font-size:11px; text-transform:uppercase; margin:20px 0 8px; }
        .admin-console .admin-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; }
        .admin-console .admin-actions button { min-height:40px; }
        .admin-console .toolbar { display:flex; gap:9px; flex-wrap:wrap; align-items:center; margin:12px 0; }
        .admin-console .toolbar > * { min-width:0; }
        .admin-console .toolbar input { flex:1 1 220px; }
        .admin-console .toolbar select { flex:0 1 190px; }
        .admin-console .quick-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:10px; margin:14px 0; }
        .admin-console .quick-link { text-align:left; display:flex; align-items:center; gap:12px; width:100%; padding:14px; border:1px solid rgba(168,121,245,.18); border-radius:14px; background:rgba(255,255,255,.025); }
        .admin-console .quick-link small { display:block; opacity:.65; margin-top:3px; }
        .admin-console .status-pill { display:inline-flex; align-items:center; gap:5px; padding:5px 8px; border-radius:20px; font-size:10px; font-weight:800; text-transform:uppercase; background:rgba(255,255,255,.07); }
        .admin-console .status-pill.pending { color:#f4c66d; background:rgba(244,198,109,.1); }
        .admin-console .status-pill.approved,.admin-console .status-pill.paid { color:#82e0b0; background:rgba(112,223,168,.1); }
        .admin-console .status-pill.rejected { color:#ff9999; background:rgba(255,100,100,.1); }
        .admin-console .admin-user-badges { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
        .admin-console .admin-status { display:inline-flex; align-items:center; border-radius:999px; padding:4px 8px; font-size:10px; font-weight:850; letter-spacing:.06em; border:1px solid transparent; }
        .admin-console .admin-status.vip { color:#e7c2ff; background:rgba(183,119,255,.13); border-color:rgba(183,119,255,.35); }
        .admin-console .admin-status.partner { color:#8ce8bd; background:rgba(112,223,168,.12); border-color:rgba(112,223,168,.35); }
        .admin-console .admin-status.free { color:#c3c7d2; background:rgba(180,190,205,.08); border-color:rgba(180,190,205,.2); }
        .admin-console .user-card-top { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; flex-wrap:wrap; }
        .admin-console .muted { opacity:.68; font-size:12px; line-height:1.5; }
        @media (max-width:520px) {
          .admin-console { padding-left:11px; padding-right:11px; }
          .admin-console .balance-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:9px; }
          .admin-console .balance-card { padding:12px; }
          .admin-console .history { padding:12px; }
          .admin-console .switch { margin-left:-2px; margin-right:-2px; }
          .admin-console .admin-return-button { min-height:40px; padding:8px 10px; font-size:12px; }
        }
      `}</style>

      <header>
        <button type="button" className="admin-return-button" onClick={returnToApp}
          aria-label="Retourner à l’application" title="Retourner à l’application">
          <ArrowLeft size={17} />
          <span>Retour à l’application</span>
        </button>
        <div className="brand">
          <div className="logo"><Radar /></div>
          <div><b>CACHE <em>RADAR</em></b><small>CONSOLE ADMINISTRATEUR</small></div>
        </div>
        <LockKeyhole color="#c89aff" />
      </header>

      <div className="page-title">
        <span className="eyebrow">ESPACE PRIVÉ · ADMIN XXL</span>
        <h1>Administration</h1>
        <p>Centre de contrôle et de gestion de Cache Radar.</p>
      </div>

      <div className="apply-card">
        <b><ShieldCheck size={17} style={{ verticalAlign: 'middle', marginRight: 7 }} />Connexion sécurisée par Telegram</b>
        {authorized ? <>
          <p>Compte administrateur vérifié · ID Telegram {telegramId}</p>
          <button className="primary" onClick={() => load()} disabled={busy}>
            <RefreshCw size={16} /> {busy ? 'Chargement…' : 'Actualiser les données'}
          </button>
        </> : <p>Cette console est réservée au compte Telegram administrateur autorisé. Ouvre-la depuis Telegram pour vérifier ton identité.</p>}
      </div>

      {msg && <div className="notice-box" role="status">{msg}</div>}

      {data && <>
        <div className="balance-grid">
          <div className="balance-card"><span>Utilisateurs</span><strong>{data.users ?? users.length}</strong><small><Users size={13} /> Comptes inscrits</small></div>
          <div className="balance-card points"><span>Membres VIP</span><strong>{data.vip_users ?? 0}</strong><small><Crown size={13} /> VIP actuellement actifs</small></div>
          <div className="balance-card"><span>Quiz</span><strong>{data.quiz_count ?? '—'}</strong><small><ClipboardList size={13} /> Banque de questions</small></div>
          <div className="balance-card points"><span>Retraits à traiter</span><strong>{pendingWithdrawals.length}</strong><small><Wallet size={13} /> En attente</small></div>
          <div className="balance-card"><span>Candidatures partenaires</span><strong>{pendingApplications.length}</strong><small><Clock3 size={13} /> En attente</small></div>
          <div className="balance-card points"><span>Partenaires approuvés</span><strong>{data.partner_users ?? approvedApplications.length}</strong><small><Handshake size={13} /> Statut actif</small></div>
        </div>

        <nav className="switch" aria-label="Navigation administration">
          {tabs.map(([key, label, Icon]) => (
            <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
              <Icon size={15} />{label}{key === 'partners' && pendingApplications.length > 0 ? ` (${pendingApplications.length})` : ''}
            </button>
          ))}
        </nav>

        {tab === 'overview' && <>
          <div className="admin-section-label">Vue d'ensemble</div>
          <div className="notice-box">
            <RefreshCw size={17} style={{ verticalAlign: 'middle', marginRight: 7 }} />
            <small>Chaque bonne réponse rapporte 1 point et 0,33 €. Chaque tranche complète de 100 points est convertie automatiquement en 10 €.
              {' '}Les demandes de retrait sont {withdrawalsEnabled ? 'activées.' : 'désactivées pour le moment.'}
              {' '}Les paiements de retrait sont manuels : effectue le paiement hors application avant de sélectionner « Payé ».
              {approvedWithdrawals.length > 0 ? ` ${approvedWithdrawals.length} demande(s) approuvée(s) attendent le paiement.` : ''}
              {pendingApplications.length > 0 ? ` ${pendingApplications.length} candidature(s) partenaire(s) attendent ton examen.` : ''}
            </small>
          </div>
          <h3 className="subhead">Accès rapide</h3>
          <div className="quick-grid">
            <button className="quick-link" onClick={() => setTab('users')}><Users /><span><b>Gérer les utilisateurs</b><small>Rechercher un compte, ajuster ses points et son solde</small></span></button>
            <button className="quick-link" onClick={() => setTab('withdrawals')}><Wallet /><span><b>Traiter les retraits</b><small>{pendingWithdrawals.length} demande(s) en attente</small></span></button>
            <button className="quick-link" onClick={() => setTab('partners')}><Handshake /><span><b>Réseau partenaire</b><small>{pendingApplications.length} candidature(s) à examiner</small></span></button>
            <button className="quick-link" onClick={() => setTab('quizzes')}><ClipboardList /><span><b>Créer un quiz</b><small>Ajouter une question gratuite ou VIP</small></span></button>
          </div>
          <h3 className="subhead">Suivi des opérations</h3>
          <div className="quick-grid">
            <div className="history"><b>Retraits en attente</b><strong style={{ display: 'block', fontSize: 25, marginTop: 8 }}>{pendingWithdrawals.length}</strong><small>À vérifier avant approbation.</small></div>
            <div className="history"><b>Retraits approuvés</b><strong style={{ display: 'block', fontSize: 25, marginTop: 8 }}>{approvedWithdrawals.length}</strong><small>Paiement manuel restant à effectuer.</small></div>
            <div className="history"><b>Candidatures partenaires</b><strong style={{ display: 'block', fontSize: 25, marginTop: 8 }}>{pendingApplications.length}</strong><small>Demandes en attente de décision.</small></div>
          </div>
        </>}

        {tab === 'partners' && <>
          <div className="admin-section-label">Réseau partenaire</div>
          <div className="toolbar">
            <h3 className="subhead" style={{ margin: 0, flex: 1 }}>Candidatures et partenaires</h3>
            <select value={partnerFilter} onChange={event => setPartnerFilter(event.target.value)} aria-label="Filtrer les candidatures">
              <option value="pending">En attente ({pendingApplications.length})</option>
              <option value="approved">Approuvées ({approvedApplications.length})</option>
              <option value="rejected">Refusées ({rejectedApplications.length})</option>
              <option value="all">Toutes ({applications.length})</option>
            </select>
          </div>
          {shownApplications.map(application => (
            <div className="history" key={application.id}>
              <div className="user-card-top">
                <span><b>{application.username ? '@' + application.username : application.first_name || application.telegram_id}</b>
                  <small>ID Telegram {application.telegram_id} · Demande n° {application.id}</small>
                  {application.created_at && <small>Déposée le {date(application.created_at)}</small>}
                </span>
                <span className={`status-pill ${application.status}`}>{application.status === 'pending' ? 'En attente' : application.status === 'approved' ? 'Approuvée' : 'Refusée'}</span>
              </div>
              <p style={{ lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{application.message || 'Aucun message fourni.'}</p>
              {application.admin_note && <small>Note administrative : {application.admin_note}</small>}
              {application.status === 'pending' && <>
                <label style={{ display: 'block', marginBottom: 6 }}>Note administrative / motif de refus</label>
                <textarea rows={2} maxLength={500} value={partnerNotes[application.id] || ''}
                  onChange={event => setPartnerNotes(current => ({ ...current, [application.id]: event.target.value }))}
                  placeholder="Facultatif pour accepter, obligatoire pour refuser" style={{ width: '100%', boxSizing: 'border-box' }} />
                <div className="admin-actions">
                  <button className="primary" disabled={busy} onClick={() => decidePartner(application, 'approved')}><CheckCircle2 size={15} /> Accepter</button>
                  <button disabled={busy} onClick={() => decidePartner(application, 'rejected')}><XCircle size={15} /> Refuser</button>
                </div>
              </>}
            </div>
          ))}
          {!shownApplications.length && <div className="empty">Aucune candidature dans cette catégorie.</div>}
          <p className="fineprint">L’acceptation active le statut partenaire côté serveur. Le code de parrainage personnel existant est utilisé pour le lien partenaire. Le refus conserve le motif saisi.</p>
        </>}

        {tab === 'users' && <>
          <div className="admin-section-label">Gestion des comptes</div>
          <div className="toolbar">
            <h3 className="subhead" style={{ margin: 0, flex: 1 }}>Utilisateurs ({filteredUsers.length} / {users.length})</h3>
          </div>
          <div className="toolbar">
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search size={16} style={{ position: 'absolute', left: 12, top: 13, opacity: .55 }} />
              <input type="search" value={userSearch} onChange={event => setUserSearch(event.target.value)}
                placeholder="ID Telegram, pseudo, prénom, code…" aria-label="Rechercher un utilisateur"
                style={{ width: '100%', boxSizing: 'border-box', paddingLeft: 36 }} />
            </div>
            <select value={userFilter} onChange={event => setUserFilter(event.target.value)} aria-label="Filtrer les utilisateurs">
              <option value="all">Tous les comptes</option><option value="vip">VIP actifs</option>
              <option value="nonvip">Sans VIP</option><option value="partner">Partenaires approuvés</option>
            </select>
          </div>
          {filteredUsers.map(user => (
            <div className="history" key={user.telegram_id}>
              <div className="user-card-top">
                <span>
                  <b>{user.username ? '@' + user.username : user.first_name || user.telegram_id}</b>
                  <small>ID {user.telegram_id} · {user.points} points · {money(user.balance_eur)}</small>
                  <small>Code de parrainage : {user.referral_code || 'Non défini'}</small>
                  <span className="admin-user-badges">
                    {user.vip && <span className="admin-status vip">VIP</span>}
                    {user.partner_status === 'approved' && <span className="admin-status partner">PARTENAIRE</span>}
                    {!user.vip && user.partner_status !== 'approved' && <span className="admin-status free">GRATUIT</span>}
                  </span>
                </span>
                <div className="admin-actions" style={{ marginTop: 0 }}>
                  <button disabled={busy} onClick={() => vip(user.telegram_id, !user.vip)}>{user.vip ? 'Désactiver VIP' : 'Activer VIP · 30 j'}</button>
                  <button className="code-card" style={{ padding: 8, margin: 0 }}
                    onClick={() => setExpandedUser(current => current === String(user.telegram_id) ? '' : String(user.telegram_id))}>
                    <ChevronDown size={14} /> {expandedUser === String(user.telegram_id) ? 'Masquer' : 'Gérer le compte'}
                  </button>
                </div>
              </div>
              {expandedUser === String(user.telegram_id) && <>
                <div className="notice-box" style={{ marginTop: 14 }}>
                  <b>Résumé du compte</b>
                  <small style={{ display: 'block', marginTop: 6 }}>Solde actuel : {money(user.balance_eur)} · Points : {user.points ?? 0} · VIP : {user.vip ? 'Actif' : 'Inactif'}</small>
                  <small style={{ display: 'block', marginTop: 4 }}>Statut partenaire : {user.partner_status === 'approved' ? 'Approuvé' : 'Gratuit / non partenaire'}</small>
                </div>
                <div className="apply-card" style={{ marginTop: 12 }}>
                  <b>Ajuster le compte</b>
                  <p className="muted">Chaque opération est enregistrée dans l’historique comptable et déclenche une notification personnelle à l’utilisateur. Le motif sera affiché dans cette notification.</p>
                  <label style={{ display: 'block', marginTop: 10 }}>Motif de l’opération</label>
                  <input value={adjustingUser === String(user.telegram_id) ? adjustmentNote : ''}
                    onChange={event => { setAdjustingUser(String(user.telegram_id)); setAdjustmentNote(event.target.value); }}
                    maxLength={200} placeholder="Ex. Geste commercial" style={{ width: '100%', boxSizing: 'border-box' }} />
                  <label style={{ display: 'block', marginTop: 12 }}>Montant en euros</label>
                  <input type="number" min="0.01" step="0.01"
                    value={adjustingUser === String(user.telegram_id) ? adjustmentEuro : ''}
                    onChange={event => { setAdjustingUser(String(user.telegram_id)); setAdjustmentEuro(event.target.value); }}
                    placeholder="Ex. 5.00" style={{ width: '100%', boxSizing: 'border-box' }} />
                  <div className="admin-actions">
                    <button disabled={busy} onClick={() => { setAdjustingUser(String(user.telegram_id)); adjustUser(user.telegram_id, 'euro', 1); }}>Ajouter €</button>
                    <button disabled={busy} onClick={() => { setAdjustingUser(String(user.telegram_id)); adjustUser(user.telegram_id, 'euro', -1); }}>Retirer €</button>
                  </div>
                  <label style={{ display: 'block', marginTop: 12 }}>Nombre de points</label>
                  <input type="number" min="1" step="1"
                    value={adjustingUser === String(user.telegram_id) ? adjustmentPoints : ''}
                    onChange={event => { setAdjustingUser(String(user.telegram_id)); setAdjustmentPoints(event.target.value); }}
                    placeholder="Ex. 100" style={{ width: '100%', boxSizing: 'border-box' }} />
                  <div className="admin-actions">
                    <button disabled={busy} onClick={() => { setAdjustingUser(String(user.telegram_id)); adjustUser(user.telegram_id, 'points', 1); }}>Ajouter points</button>
                    <button disabled={busy} onClick={() => { setAdjustingUser(String(user.telegram_id)); adjustUser(user.telegram_id, 'points', -1); }}>Retirer points</button>
                  </div>
                </div>
              </>}
            </div>
          ))}
          {!filteredUsers.length && <div className="empty">Aucun utilisateur correspondant à cette recherche.</div>}
          <p className="fineprint">La liste actuelle est limitée aux 500 comptes les plus récents par l’API. Les fonctions de recherche et de filtre portent sur les comptes chargés.</p>
        </>}

        {tab === 'withdrawals' && <>
          <div className="admin-section-label">Gestion des paiements</div>
          <div className="toolbar">
            <h3 className="subhead" style={{ margin: 0, flex: 1 }}>Demandes de retrait ({shownWithdrawals.length})</h3>
            <select value={withdrawalFilter} onChange={event => setWithdrawalFilter(event.target.value)} aria-label="Filtrer les retraits">
              <option value="all">Tous ({withdrawals.length})</option>
              <option value="pending">En attente ({pendingWithdrawals.length})</option>
              <option value="approved">Approuvés ({approvedWithdrawals.length})</option>
              <option value="paid">Payés</option><option value="rejected">Refusés</option>
            </select>
          </div>
          <div className="notice-box"><CreditCard size={17} style={{ verticalAlign: 'middle', marginRight: 7 }} /><small>Vérifie les coordonnées du bénéficiaire. Après avoir effectué le virement manuellement, reviens ici et marque la demande comme « Payée ».</small></div>
          {shownWithdrawals.map(withdrawal => (
            <div className="history" key={withdrawal.id}>
              <div className="user-card-top">
                <span><b>{money(withdrawal.amount_eur)} · demande #{withdrawal.id}</b>
                  <small>ID Telegram {withdrawal.telegram_id} · {withdrawal.method || 'Moyen non précisé'}</small>
                  <small>Destination : {withdrawal.destination || 'Non précisée'}</small>
                  {withdrawal.created_at && <small>Demandé le {date(withdrawal.created_at)}</small>}
                </span>
                <span className={`status-pill ${withdrawal.status}`}>{withdrawal.status === 'pending' ? 'En attente' : withdrawal.status === 'approved' ? 'Approuvé' : withdrawal.status === 'paid' ? 'Payé' : 'Refusé'}</span>
              </div>
              <div className="admin-actions">
                {withdrawal.status === 'pending' && <>
                  <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'approved')}><CheckCircle2 size={13} /> Approuver</button>
                  <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'rejected')}><XCircle size={13} /> Refuser</button>
                </>}
                {withdrawal.status === 'approved' && <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'paid')}><Wallet size={13} /> Marquer payée</button>}
                {withdrawal.status === 'paid' && <small>Paiement confirmé</small>}
                {withdrawal.status === 'rejected' && <small>Demande refusée · solde recrédité</small>}
              </div>
            </div>
          ))}
          {!shownWithdrawals.length && <div className="empty">Aucune demande dans cette catégorie.</div>}
          <p className="fineprint">« Approuver » valide la demande mais ne transfère aucun argent. Le paiement est effectué manuellement par l’administrateur. N’utilise « Marquer payée » qu’après le virement effectif.</p>
        </>}

        {tab === 'news' && <>
          <div className="admin-section-label">Communication membres</div>
          <div className="toolbar">
            <h3 className="subhead" style={{ margin: 0, flex: 1 }}>Actualités Cache Radar</h3>
            <button type="button" onClick={loadNews} disabled={busy}><RefreshCw size={14} /> Actualiser</button>
          </div>
          <form className="apply-card" onSubmit={saveNews}>
            <b>{newsEditing ? `Modifier l’actualité #${newsForm.id}` : 'Créer une actualité'}</b>
            <label style={{ display: 'block', marginTop: 12 }}>Titre</label>
            <input required minLength={3} maxLength={140} value={newsForm.title}
              onChange={event => setNewsForm(current => ({ ...current, title: event.target.value }))}
              placeholder="Ex. Une nouveauté arrive sur Cache Radar" />
            <label style={{ display: 'block', marginTop: 12 }}>Résumé</label>
            <textarea required minLength={3} maxLength={300} rows={2} value={newsForm.summary}
              onChange={event => setNewsForm(current => ({ ...current, summary: event.target.value }))}
              placeholder="Un court résumé affiché dans la liste des actualités." />
            <label style={{ display: 'block', marginTop: 12 }}>Contenu complet</label>
            <textarea required minLength={5} maxLength={6000} rows={6} value={newsForm.content}
              onChange={event => setNewsForm(current => ({ ...current, content: event.target.value }))}
              placeholder="Rédige l’annonce complète…" />
            <label style={{ display: 'block', marginTop: 12 }}>Catégorie</label>
            <select value={newsForm.category}
              onChange={event => setNewsForm(current => ({ ...current, category: event.target.value }))}>
              <option value="actualite">Actualité</option>
              <option value="nouveaute">Nouveauté</option>
              <option value="evenement">Événement</option>
              <option value="important">Important</option>
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 14 }}>
              <input type="checkbox" checked={newsForm.is_pinned}
                onChange={event => setNewsForm(current => ({ ...current, is_pinned: event.target.checked }))} />
              Épingler cette actualité
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 10 }}>
              <input type="checkbox" checked={newsForm.is_published}
                onChange={event => setNewsForm(current => ({ ...current, is_published: event.target.checked }))} />
              Publier immédiatement et notifier les membres
            </label>
            <div className="admin-actions">
              <button className="primary" type="submit" disabled={busy}>
                <PlusCircle size={16} /> {busy ? 'Enregistrement…' : newsEditing ? 'Enregistrer les modifications' : 'Enregistrer l’actualité'}
              </button>
              {newsEditing && <button type="button" disabled={busy} onClick={resetNewsForm}>Annuler</button>}
            </div>
            <p className="fineprint">La publication crée une notification dans la cloche des membres. Un brouillon n’envoie aucune notification. La republication d’un brouillon déclenche la notification prévue par le serveur.</p>
          </form>

          <h3 className="subhead">Historique des actualités ({newsArticles.length})</h3>
          {newsArticles.map(article => (
            <div className="history" key={article.id}>
              <div className="user-card-top">
                <span>
                  <b>{article.title}</b>
                  <small>{article.summary}</small>
                  <small>{({ actualite: 'Actualité', nouveaute: 'Nouveauté', evenement: 'Événement', important: 'Important' })[article.category] || article.category} · {date(article.published_at || article.created_at)}</small>
                </span>
                <span className={`status-pill ${article.is_published ? 'approved' : 'pending'}`}>
                  {article.is_published ? 'Publiée' : 'Brouillon'}
                </span>
              </div>
              {article.is_pinned && <small className="badge"><Pin size={11} style={{ marginRight: 5 }} /> Épinglée</small>}
              <p style={{ whiteSpace: 'pre-wrap' }}>{article.content}</p>
              <div className="admin-actions">
                <button type="button" disabled={busy} onClick={() => editNews(article)}><Pencil size={14} /> Modifier</button>
                <button type="button" disabled={busy} onClick={() => deleteNews(article)}><Trash2 size={14} /> Supprimer</button>
              </div>
            </div>
          ))}
          {!newsArticles.length && <div className="empty">Aucune actualité enregistrée pour le moment.</div>}
        </>}

        {tab === 'support' && <>
          <div className="admin-section-label">Service membres</div>
          <h3 className="subhead">Demandes du Centre d’aide</h3>
          <div className="toolbar">
            <select value={supportFilter} onChange={event => setSupportFilter(event.target.value)} aria-label="Filtrer les demandes">
              <option value="all">Tous les statuts</option>
              <option value="received">Reçues</option>
              <option value="in_progress">En cours</option>
              <option value="answered">Répondues</option>
              <option value="closed">Clôturées</option>
            </select>
            <button type="button" onClick={loadSupportTickets} disabled={busy}><RefreshCw size={14} /> Actualiser</button>
          </div>
          {supportTickets.filter(ticket => supportFilter === 'all' || ticket.status === supportFilter).map(ticket => (
            <div className="history" key={ticket.id}>
              <div className="user-card-top">
                <span>
                  <b>#{ticket.id} · {ticket.subject || 'Demande sans sujet'}</b>
                  <small>Membre : {ticket.username ? '@' + ticket.username : ticket.first_name || ticket.user_id || 'Compte membre'}</small>
                  <small>Catégorie : {ticket.category || 'Autre'} · Créée le {date(ticket.created_at)}</small>
                </span>
                <span className={`status-pill ${ticket.status || 'received'}`}>
                  {({ received: 'Reçue', in_progress: 'En cours', answered: 'Répondu', closed: 'Clôturée' })[ticket.status] || ticket.status || 'Reçue'}
                </span>
              </div>
              {(ticket.messages || []).map((entry, index) => (
                <div key={entry.id || index} className="notice-box">
                  <b>{entry.sender_type === 'admin' ? 'Administration' : 'Membre'}</b>
                  <small> · {date(entry.created_at)}</small>
                  <p>{entry.message}</p>
                </div>
              ))}
              {ticket.status !== 'closed' ? <>
                <textarea rows={3} maxLength={4000} value={supportReplies[ticket.id] || ''}
                  onChange={event => setSupportReplies(current => ({ ...current, [ticket.id]: event.target.value }))}
                  placeholder="Écris ta réponse au membre…" />
                <div className="toolbar">
                  <select value={supportStatuses[ticket.id] || 'answered'}
                    onChange={event => setSupportStatuses(current => ({ ...current, [ticket.id]: event.target.value }))}>
                    <option value="in_progress">Laisser en cours</option>
                    <option value="answered">Marquer comme répondu</option>
                    <option value="closed">Répondre et clôturer</option>
                  </select>
                  <button className="primary" type="button" disabled={busy || !(supportReplies[ticket.id] || '').trim()}
                    onClick={() => replySupportTicket(ticket)}>Envoyer la réponse</button>
                </div>
              </> : <small>Cette demande est clôturée.</small>}
            </div>
          ))}
          {!supportTickets.length && <div className="empty">Aucune demande reçue pour le moment.</div>}
          {supportTickets.length > 0 && !supportTickets.some(ticket => supportFilter === 'all' || ticket.status === supportFilter) &&
            <div className="empty">Aucune demande avec ce statut.</div>}
          <p className="fineprint">Les réponses sont ajoutées à la conversation privée du membre. Une notification lui est envoyée automatiquement par le backend.</p>
        </>}

        {tab === 'quizzes' && <>
          <div className="admin-section-label">Banque de questions</div>
          <h3 className="subhead">Ajouter un quiz</h3>
          <form className="apply-card" onSubmit={createQuiz}>
            <b>Titre / catégorie</b>
            <input required minLength={2} maxLength={100} value={quizForm.title}
              onChange={event => setQuizForm(current => ({ ...current, title: event.target.value }))}
              placeholder="Ex. Culture générale" />
            <b>Question</b>
            <textarea required minLength={5} maxLength={1000} value={quizForm.question}
              onChange={event => setQuizForm(current => ({ ...current, question: event.target.value }))}
              placeholder="Écris la question" rows={3} />
            <b>Réponses possibles</b>
            {quizForm.options.map((option, index) => (
              <input key={index} value={option} onChange={event => updateOption(index, event.target.value)}
                placeholder={`Réponse ${index + 1}`} />
            ))}
            <b>Numéro de la bonne réponse</b>
            <select value={quizForm.correct_index}
              onChange={event => setQuizForm(current => ({ ...current, correct_index: event.target.value }))}>
              {quizForm.options.map((option, index) => (
                <option key={index} value={index} disabled={!option.trim()}>
                  {index + 1} — {option.trim() || '(option vide)'}
                </option>
              ))}
            </select>
            <b>Accès au quiz</b>
            <select value={quizForm.kind}
              onChange={event => setQuizForm(current => ({ ...current, kind: event.target.value }))}>
              <option value="free">Gratuit</option><option value="vip">VIP</option>
            </select>
            <button className="primary" type="submit" disabled={busy}>
              <PlusCircle size={17} /> {busy ? 'Création…' : 'Créer le quiz'}
            </button>
          </form>
          <p className="fineprint">Cette version conserve la création de quiz déjà prise en charge par l’API. La modification et la suppression de quiz nécessiteront des routes backend supplémentaires ; aucun bouton fictif n’est ajouté.</p>
        </>}
      </>}

      {!data && authorized && <div className="empty">Chargement des données d’administration…</div>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Admin />);
