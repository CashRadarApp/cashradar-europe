import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Radar, Users, Crown, Wallet, ClipboardList, RefreshCw,
  LockKeyhole, PlusCircle, CheckCircle2, XCircle, CreditCard,
  Handshake
} from 'lucide-react';
import './style.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';

function Admin() {
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [applications, setApplications] = useState([]);
  const [tab, setTab] = useState('overview');
  const [msg, setMsg] = useState('Vérification de ton compte Telegram…');
  const [busy, setBusy] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [telegramId, setTelegramId] = useState('');
  const [initData, setInitData] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [adjustingUser, setAdjustingUser] = useState('');
  const [adjustmentEuro, setAdjustmentEuro] = useState('');
  const [adjustmentPoints, setAdjustmentPoints] = useState('');
  const [adjustmentNote, setAdjustmentNote] = useState('');
  const [partnerNotes, setPartnerNotes] = useState({});
  const [quizForm, setQuizForm] = useState({
    title: '', question: '', options: ['', '', '', ''],
    correct_index: '0', kind: 'free'
  });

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
        call('/admin/overview'),
        call('/admin/users'),
        call('/admin/withdrawals'),
        call('/admin/partner-applications')
      ]);
      setData(overview);
      setUsers(Array.isArray(userList) ? userList : (userList.users || []));
      setWithdrawals(Array.isArray(withdrawalList) ? withdrawalList : (withdrawalList.withdrawals || []));
      setApplications(Array.isArray(partnerList) ? partnerList : (partnerList.applications || []));
      setMsg(showSuccess ? 'Données actualisées.' : '');
    } catch (error) {
      setMsg(error.message);
      setData(null);
      if (error.message.includes('Accès administrateur') || error.message.includes('Session Telegram')) {
        setAuthorized(false);
      }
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
      setMsg('Le nombre de points doit être un nombre entier.'); return;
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
      setAdjustmentEuro(''); setAdjustmentPoints(''); setAdjustmentNote('');
      await load(false);
      setMsg(result.message || `${action} effectué : ${amount} ${unit}. Une notification a été enregistrée pour l’utilisateur.`);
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
        method: 'POST',
        body: JSON.stringify({ status, admin_note: note })
      });
      await load(false);
      setMsg(status === 'approved'
        ? `Candidature acceptée. ${result.referral_code ? 'Code partenaire : ' + result.referral_code : 'Le statut partenaire est activé.'}`
        : 'Candidature refusée.');
    } catch (error) { setMsg(error.message); }
    finally { setBusy(false); }
  }

  function updateOption(index, value) {
    setQuizForm(current => ({
      ...current, options: current.options.map((option, i) => i === index ? value : option)
    }));
  }

  async function createQuiz(event) {
    event.preventDefault();
    const options = quizForm.options.map(option => option.trim()).filter(Boolean);
    const correctIndex = Number(quizForm.correct_index);
    if (!quizForm.title.trim() || !quizForm.question.trim()) {
      setMsg('Renseigne le titre et la question.'); return;
    }
    if (options.length < 2) { setMsg('Un quiz doit contenir au moins deux réponses.'); return; }
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      setMsg('Choisis une bonne réponse parmi les options renseignées.'); return;
    }
    setBusy(true);
    try {
      const result = await call('/admin/quizzes', {
        method: 'POST',
        body: JSON.stringify({
          title: quizForm.title.trim(), question: quizForm.question.trim(),
          options, correct_index: correctIndex, kind: quizForm.kind
        })
      });
      setQuizForm({ title: '', question: '', options: ['', '', '', ''], correct_index: '0', kind: 'free' });
      await load(false);
      setMsg(`Quiz créé avec succès${result.quiz_id ? ` (n° ${result.quiz_id})` : ''}.`);
      setTab('quizzes');
    } catch (error) { setMsg(error.message); }
    finally { setBusy(false); }
  }

  const pendingWithdrawals = withdrawals.filter(item => item.status === 'pending');
  const approvedWithdrawals = withdrawals.filter(item => item.status === 'approved');
  const pendingApplications = applications.filter(item => item.status === 'pending');
  const approvedApplications = applications.filter(item => item.status === 'approved');
  const withdrawalsEnabled = Boolean(data?.withdrawals_enabled ?? data?.rewards_enabled);
  const filteredUsers = users.filter(user => {
    const query = userSearch.trim().toLowerCase();
    if (!query) return true;
    return [user.telegram_id, user.username, user.first_name, user.referral_code]
      .some(value => String(value ?? '').toLowerCase().includes(query));
  });

  return (
    <div className="app admin-console">
      <style>{`
        .admin-console { --admin-accent:#a879f5; --admin-accent-2:#70dfa8; max-width:1100px; margin:0 auto; padding-bottom:40px; }
        .admin-console header { border-bottom:1px solid rgba(168,121,245,.22); }
        .admin-console .brand { gap:12px; }
        .admin-console .logo { box-shadow:0 0 24px rgba(168,121,245,.18); }
        .admin-console .page-title { margin-bottom:22px; }
        .admin-console .page-title h1 { letter-spacing:-.04em; }
        .admin-console .eyebrow { color:var(--admin-accent); letter-spacing:.16em; font-weight:800; }
        .admin-console .apply-card { border:1px solid rgba(168,121,245,.2); border-radius:18px; box-shadow:0 12px 32px rgba(0,0,0,.12); }
        .admin-console .balance-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(145px,1fr)); gap:12px; margin:18px 0 22px; }
        .admin-console .balance-card { min-width:0; border:1px solid rgba(168,121,245,.18); border-radius:17px; padding:16px; background:linear-gradient(145deg,rgba(168,121,245,.11),rgba(255,255,255,.025)); box-shadow:0 8px 24px rgba(0,0,0,.08); }
        .admin-console .balance-card.points { background:linear-gradient(145deg,rgba(112,223,168,.10),rgba(255,255,255,.025)); }
        .admin-console .balance-card span { display:block; font-size:12px; opacity:.78; line-height:1.35; }
        .admin-console .balance-card strong { display:block; font-size:clamp(24px,5vw,32px); line-height:1.2; margin:8px 0; font-weight:850; }
        .admin-console .balance-card small { display:flex; align-items:center; gap:6px; opacity:.72; font-size:11px; }
        .admin-console .switch { display:flex; gap:7px; padding:6px; margin:18px 0; border:1px solid rgba(168,121,245,.18); border-radius:15px; background:rgba(0,0,0,.12); overflow-x:auto; scrollbar-width:thin; }
        .admin-console .switch button { flex:0 0 auto; border-radius:10px; white-space:nowrap; padding:10px 13px; }
        .admin-console .switch button.active { background:var(--admin-accent); color:#171020; font-weight:800; box-shadow:0 5px 16px rgba(168,121,245,.22); }
        .admin-console .notice-box { border:1px solid rgba(168,121,245,.22); border-radius:14px; padding:13px 15px; line-height:1.55; }
        .admin-console .subhead { margin:22px 0 12px; font-size:17px; letter-spacing:-.02em; }
        .admin-console .history { border:1px solid rgba(168,121,245,.17); border-radius:16px; padding:15px; margin:10px 0; background:rgba(255,255,255,.025); box-shadow:0 7px 20px rgba(0,0,0,.07); }
        .admin-console .history b { font-size:14px; }
        .admin-console .history small { display:block; margin-top:5px; line-height:1.45; overflow-wrap:anywhere; }
        .admin-console .history p { margin:14px 0; padding:12px; border-radius:11px; background:rgba(0,0,0,.13); overflow-wrap:anywhere; }
        .admin-console .badge { display:inline-flex; align-items:center; padding:6px 10px; border-radius:999px; background:rgba(245,190,91,.13); border:1px solid rgba(245,190,91,.35); color:#f5c46e; font-size:10px; font-weight:850; letter-spacing:.08em; }
        .admin-console textarea, .admin-console input, .admin-console select { border-radius:11px; }
        .admin-console button { transition:transform .16s ease,filter .16s ease,opacity .16s ease; }
        .admin-console button:active { transform:scale(.98); }
        .admin-console button:disabled { opacity:.5; cursor:not-allowed; }
        .admin-console button.primary { box-shadow:0 6px 18px rgba(168,121,245,.18); }
        .admin-console .empty { border:1px dashed rgba(168,121,245,.25); border-radius:14px; padding:20px; text-align:center; opacity:.7; }
        .admin-console .fineprint { font-size:12px; line-height:1.6; opacity:.68; margin:14px 2px 22px; }
        .admin-console .admin-section-label { color:var(--admin-accent); font-size:11px; font-weight:850; letter-spacing:.12em; text-transform:uppercase; margin:20px 0 8px; }
        .admin-console .admin-actions { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; }
        .admin-console .admin-actions button { min-height:40px; }
        @media (max-width:520px) {
          .admin-console .balance-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:9px; }
          .admin-console .balance-card { padding:12px; }
          .admin-console .history { padding:12px; }
          .admin-console .switch { margin-left:-2px; margin-right:-2px; }
        }
      `}</style>
      <header>
        <div className="brand">
          <div className="logo"><Radar /></div>
          <div><b>CACHE <em>RADAR</em></b><small>CONSOLE ADMINISTRATEUR</small></div>
        </div>
        <LockKeyhole color="#c89aff" />
      </header>

      <div className="page-title">
        <span className="eyebrow">ESPACE PRIVÉ</span>
        <h1>Administration</h1>
        <p>Gestion opérationnelle de Cache Radar.</p>
      </div>

      <div className="apply-card">
        <b>Connexion sécurisée par Telegram</b>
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
          <div className="balance-card points"><span>Membres VIP</span><strong>{data.vip_users ?? 0}</strong><small><Crown size={13} /> Comptes marqués VIP</small></div>
          <div className="balance-card"><span>Quiz</span><strong>{data.quiz_count ?? '—'}</strong><small><ClipboardList size={13} /> Banque de questions</small></div>
          <div className="balance-card points"><span>Retraits à traiter</span><strong>{pendingWithdrawals.length}</strong><small><Wallet size={13} /> En attente de vérification</small></div>
          <div className="balance-card"><span>Candidatures partenaires</span><strong>{pendingApplications.length}</strong><small><Handshake size={13} /> En attente</small></div>
          <div className="balance-card points"><span>Partenaires actifs</span><strong>{approvedApplications.length}</strong><small><CheckCircle2 size={13} /> Approuvés</small></div>
        </div>

        <div className="switch" style={{ flexWrap: 'nowrap' }}>
          <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>Vue générale</button>
          <button className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>Utilisateurs</button>
          <button className={tab === 'withdrawals' ? 'active' : ''} onClick={() => setTab('withdrawals')}>Retraits</button>
          <button className={tab === 'partners' ? 'active' : ''} onClick={() => setTab('partners')}>Partenaires ({pendingApplications.length})</button>
          <button className={tab === 'quizzes' ? 'active' : ''} onClick={() => setTab('quizzes')}>Quiz</button>
        </div>

        {tab === 'overview' && <div className="notice-box">
          <RefreshCw size={17} />
          <small>
            Chaque bonne réponse rapporte 1 point et 0,33 €. Chaque tranche complète de 100 points est convertie automatiquement en 10 €.
            {' '}Les demandes de retrait sont {withdrawalsEnabled ? 'activées.' : 'désactivées pour le moment.'}
            {' '}Les paiements de retrait sont manuels : effectue le paiement hors application avant de sélectionner « Payé ».
            {approvedWithdrawals.length > 0 ? ` ${approvedWithdrawals.length} demande(s) approuvée(s) attendent le paiement.` : ''}
            {pendingApplications.length > 0 ? ` ${pendingApplications.length} candidature(s) partenaire(s) attendent ton examen.` : ''}
          </small>
        </div>}

        {tab === 'partners' && <>
          <div className="admin-section-label">Réseau partenaire</div>
          <h3 className="subhead">Candidatures en attente ({pendingApplications.length})</h3>
          {pendingApplications.map(application => (
            <div className="history" key={application.id} style={{ display: 'block', marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <span>
                  <b>{application.username ? '@' + application.username : application.first_name || application.telegram_id}</b>
                  <small>ID Telegram {application.telegram_id} · Demande n° {application.id}</small>
                  {application.created_at && <small>Déposée le {new Date(application.created_at).toLocaleString('fr-FR')}</small>}
                </span>
                <span className="badge">EN ATTENTE</span>
              </div>
              <p style={{ lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{application.message || 'Aucun message fourni.'}</p>
              <label style={{ display: 'block', marginBottom: 6 }}>Note administrative / motif de refus</label>
              <textarea
                rows={2}
                maxLength={500}
                value={partnerNotes[application.id] || ''}
                onChange={event => setPartnerNotes(current => ({ ...current, [application.id]: event.target.value }))}
                placeholder="Facultatif pour accepter, obligatoire pour refuser"
                style={{ width: '100%', boxSizing: 'border-box' }}
              />
              <div className="admin-actions">
                <button className="primary" disabled={busy} onClick={() => decidePartner(application, 'approved')}>
                  <CheckCircle2 size={15} /> Accepter
                </button>
                <button disabled={busy} onClick={() => decidePartner(application, 'rejected')}>
                  <XCircle size={15} /> Refuser
                </button>
              </div>
            </div>
          ))}
          {!pendingApplications.length && <div className="empty">Aucune candidature en attente.</div>}

          <div className="admin-section-label">Partenaires du réseau</div>
          <h3 className="subhead">Partenaires approuvés ({approvedApplications.length})</h3>
          {approvedApplications.map(application => (
            <div className="history" key={application.id}>
              <span>
                <b>{application.username ? '@' + application.username : application.first_name || application.telegram_id}</b>
                <small>ID Telegram {application.telegram_id} · Partenaire actif</small>
                {application.admin_note && <small>Note admin : {application.admin_note}</small>}
              </span>
              <strong><CheckCircle2 size={16} /> Actif</strong>
            </div>
          ))}
          {!approvedApplications.length && <div className="empty">Aucun partenaire approuvé pour le moment.</div>}
          <p className="fineprint">L’acceptation active le statut partenaire côté serveur. Le code de parrainage personnel existant est alors utilisé pour le lien partenaire. Le refus enregistre le motif saisi.</p>
        </>}

        {tab === 'users' && <>
          <h3 className="subhead">Utilisateurs ({filteredUsers.length} / {users.length})</h3>
          <input type="search" value={userSearch} onChange={event => setUserSearch(event.target.value)}
            placeholder="Rechercher par ID Telegram, pseudo, prénom ou code" aria-label="Rechercher un utilisateur"
            style={{ width: '100%', boxSizing: 'border-box', marginBottom: 12 }} />
          {filteredUsers.map(user => (
            <div className="history" key={user.telegram_id} style={{ display: 'block' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <span>
                  <b>{user.username ? '@' + user.username : user.first_name || user.telegram_id}</b>
                  <small>ID {user.telegram_id} · {user.points} points · {Number(user.balance_eur || 0).toFixed(2)} € · Code {user.referral_code}</small>
                  <span className="admin-user-badges">
                    {user.vip && <span className="admin-status vip">VIP</span>}
                    {user.partner_status === 'approved' && <span className="admin-status partner">PARTENAIRE</span>}
                    {!user.vip && user.partner_status !== 'approved' && <span className="admin-status free">GRATUIT</span>}
                  </span>
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="code-card" style={{ padding: 8, margin: 0 }} disabled={busy} onClick={() => vip(user.telegram_id, !user.vip)}>
                    {user.vip ? 'Désactiver VIP' : 'Activer VIP · 30 j'}
                  </button>
                  <button className="code-card" style={{ padding: 8, margin: 0 }} disabled={busy}
                    onClick={() => {
                      setAdjustingUser(current => current === String(user.telegram_id) ? '' : String(user.telegram_id));
                      setAdjustmentEuro(''); setAdjustmentPoints(''); setAdjustmentNote('');
                    }}>
                    {adjustingUser === String(user.telegram_id) ? 'Fermer' : 'Gérer euros & points'}
                  </button>
                </div>
              </div>
              {adjustingUser === String(user.telegram_id) && <div className="apply-card" style={{ marginTop: 12 }}>
                <b>Ajuster le compte de {user.username ? '@' + user.username : user.first_name || user.telegram_id}</b>
                <small>Chaque opération est enregistrée dans l’historique comptable et déclenche une notification personnelle à l’utilisateur. Le motif sera affiché dans cette notification.</small>
                <label style={{ display: 'block', marginTop: 10 }}>Motif de l’opération</label>
                <input value={adjustmentNote} onChange={event => setAdjustmentNote(event.target.value)} maxLength={200}
                  placeholder="Ex. Geste commercial" style={{ width: '100%', boxSizing: 'border-box' }} />
                <label style={{ display: 'block', marginTop: 12 }}>Montant en euros</label>
                <input type="number" min="0.01" step="0.01" value={adjustmentEuro}
                  onChange={event => setAdjustmentEuro(event.target.value)} placeholder="Ex. 5.00"
                  style={{ width: '100%', boxSizing: 'border-box' }} />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  <button disabled={busy} onClick={() => adjustUser(user.telegram_id, 'euro', 1)}>Ajouter €</button>
                  <button disabled={busy} onClick={() => adjustUser(user.telegram_id, 'euro', -1)}>Retirer €</button>
                </div>
                <label style={{ display: 'block', marginTop: 12 }}>Nombre de points</label>
                <input type="number" min="1" step="1" value={adjustmentPoints}
                  onChange={event => setAdjustmentPoints(event.target.value)} placeholder="Ex. 100"
                  style={{ width: '100%', boxSizing: 'border-box' }} />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  <button disabled={busy} onClick={() => adjustUser(user.telegram_id, 'points', 1)}>Ajouter points</button>
                  <button disabled={busy} onClick={() => adjustUser(user.telegram_id, 'points', -1)}>Retirer points</button>
                </div>
              </div>}
            </div>
          ))}
          {!filteredUsers.length && <div className="empty">Aucun utilisateur correspondant à cette recherche.</div>}
        </>}

        {tab === 'withdrawals' && <>
          <h3 className="subhead">Demandes de retrait</h3>
          <div className="notice-box"><CreditCard size={17} /><small>Vérifie les coordonnées du bénéficiaire. Après avoir effectué le virement manuellement, reviens ici et marque la demande comme « Payée ».</small></div>
          {withdrawals.map(withdrawal => (
            <div className="history" key={withdrawal.id}>
              <span>
                <b>{Number(withdrawal.amount_eur || 0).toFixed(2)} € · {withdrawal.status}</b>
                <small>ID {withdrawal.telegram_id} · {withdrawal.method || 'Moyen non précisé'} · {withdrawal.destination || 'Destination non précisée'}</small>
                {withdrawal.created_at && <small>Demandé le {new Date(withdrawal.created_at).toLocaleString('fr-FR')}</small>}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, justifyContent: 'flex-end' }}>
                {withdrawal.status === 'pending' && <>
                  <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'approved')}><CheckCircle2 size={13} /> Approuver</button>
                  <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'rejected')}><XCircle size={13} /> Refuser</button>
                </>}
                {withdrawal.status === 'approved' && <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'paid')}><Wallet size={13} /> Marquer payée</button>}
                {withdrawal.status === 'paid' && <small>Paiement confirmé</small>}
                {withdrawal.status === 'rejected' && <small>Demande refusée</small>}
              </div>
            </div>
          ))}
          {!withdrawals.length && <div className="empty">Aucune demande de retrait.</div>}
          <p className="fineprint">« Approuver » valide la demande mais ne transfère aucun argent. Le paiement est effectué manuellement par l’administrateur. N’utilise « Marquer payée » qu’après le virement effectif.</p>
        </>}

        {tab === 'quizzes' && <>
          <h3 className="subhead">Ajouter un quiz</h3>
          <form className="apply-card" onSubmit={createQuiz}>
            <b>Titre / catégorie</b>
            <input required minLength={2} maxLength={100} value={quizForm.title}
              onChange={event => setQuizForm(current => ({ ...current, title: event.target.value }))} placeholder="Ex. Culture générale" />
            <b>Question</b>
            <textarea required minLength={5} maxLength={1000} value={quizForm.question}
              onChange={event => setQuizForm(current => ({ ...current, question: event.target.value }))} placeholder="Écris la question" rows={3} />
            <b>Réponses possibles</b>
            {quizForm.options.map((option, index) => <input key={index} value={option}
              onChange={event => updateOption(index, event.target.value)} placeholder={`Réponse ${index + 1}`} />)}
            <b>Numéro de la bonne réponse</b>
            <select value={quizForm.correct_index} onChange={event => setQuizForm(current => ({ ...current, correct_index: event.target.value }))}>
              {quizForm.options.map((option, index) => <option key={index} value={index} disabled={!option.trim()}>{index + 1} — {option.trim() || '(option vide)'}</option>)}
            </select>
            <b>Accès au quiz</b>
            <select value={quizForm.kind} onChange={event => setQuizForm(current => ({ ...current, kind: event.target.value }))}>
              <option value="free">Gratuit</option><option value="vip">VIP</option>
            </select>
            <button className="primary" type="submit" disabled={busy}><PlusCircle size={17} /> {busy ? 'Création…' : 'Créer le quiz'}</button>
          </form>
          <p className="fineprint">Ajoute régulièrement des questions variées pour renouveler la banque. Le serveur distribue jusqu’à 15 quiz gratuits et 30 quiz VIP par jour civil, avec renouvellement à minuit (heure de Paris).</p>
        </>}
      </>}
      <style>{`
        .admin-console .admin-user-badges { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
        .admin-console .admin-status { display:inline-flex; align-items:center; border-radius:999px; padding:4px 8px; font-size:10px; font-weight:850; letter-spacing:.06em; border:1px solid transparent; }
        .admin-console .admin-status.vip { color:#e7c2ff; background:rgba(183,119,255,.13); border-color:rgba(183,119,255,.35); }
        .admin-console .admin-status.partner { color:#8ce8bd; background:rgba(112,223,168,.12); border-color:rgba(112,223,168,.35); }
        .admin-console .admin-status.free { color:#c3c7d2; background:rgba(180,190,205,.08); border-color:rgba(180,190,205,.2); }
      `}</style>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Admin />);
