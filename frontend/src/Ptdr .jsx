import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Radar, Users, Crown, Wallet, ClipboardList, RefreshCw,
  LockKeyhole, PlusCircle, CheckCircle2, XCircle, CreditCard
} from 'lucide-react';
import './style.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';

function Admin() {
  const [key, setKey] = useState('');
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [tab, setTab] = useState('overview');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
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
          'X-Admin-Secret': key,
          ...(options.headers || {})
        }
      });
    } catch {
      throw new Error('Serveur inaccessible. Vérifie le service backend et réessaie.');
    }
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error('Réponse invalide du serveur.');
    }
    if (!response.ok) throw new Error(result.detail || 'Erreur serveur.');
    return result;
  }

  async function load(showSuccess = true) {
    if (!key.trim()) {
      setMsg('Saisis la clé administrateur.');
      return;
    }
    setBusy(true);
    try {
      const [overview, userList, withdrawalList] = await Promise.all([
        call('/admin/overview'),
        call('/admin/users'),
        call('/admin/withdrawals')
      ]);
      setData(overview);
      setUsers(userList);
      setWithdrawals(withdrawalList);
      setMsg(showSuccess ? 'Données actualisées.' : '');
    } catch (error) {
      setMsg(error.message);
      setData(null);
    } finally {
      setBusy(false);
    }
  }

  async function vip(telegramId, enabled) {
    setBusy(true);
    try {
      await call(
        `/admin/users/${encodeURIComponent(telegramId)}/vip?enabled=${enabled}&days=30`,
        { method: 'POST' }
      );
      await load(false);
      setMsg(enabled ? 'Accès VIP activé pour 30 jours.' : 'Accès VIP désactivé.');
    } catch (error) {
      setMsg(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function updateWithdrawal(id, status) {
    const actionLabels = {
      approved: 'Demande approuvée.',
      rejected: 'Demande refusée et solde recrédité.',
      paid: 'Retrait marqué comme payé.'
    };
    setBusy(true);
    try {
      await call(
        `/admin/withdrawals/${id}/status?status=${encodeURIComponent(status)}`,
        { method: 'POST' }
      );
      await load(false);
      setMsg(actionLabels[status] || 'Statut mis à jour.');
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
      setQuizForm({
        title: '', question: '', options: ['', '', '', ''],
        correct_index: '0', kind: 'free'
      });
      await load(false);
      setMsg(`Quiz créé avec succès (n° ${result.quiz_id}).`);
      setTab('quizzes');
    } catch (error) {
      setMsg(error.message);
    } finally {
      setBusy(false);
    }
  }

  const pendingWithdrawals = withdrawals.filter(item => item.status === 'pending');

  return (
    <div className="app">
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
        <b>Clé administrateur</b>
        <input
          type="password"
          value={key}
          onChange={event => setKey(event.target.value)}
          placeholder="ADMIN_SECRET"
          autoComplete="current-password"
        />
        <button className="primary" onClick={() => load()} disabled={!key.trim() || busy}>
          {busy ? 'Chargement…' : 'Se connecter / Actualiser'}
        </button>
      </div>

      {msg && <div className="notice-box" role="status">{msg}</div>}

      {data && <>
        <div className="balance-grid">
          <div className="balance-card">
            <span>Utilisateurs</span><strong>{data.users}</strong>
            <small><Users size={13} /> Comptes inscrits</small>
          </div>
          <div className="balance-card points">
            <span>Membres VIP</span><strong>{data.vip_users}</strong>
            <small><Crown size={13} /> Comptes marqués VIP</small>
          </div>
          <div className="balance-card">
            <span>Quiz</span><strong>{data.quiz_count}</strong>
            <small><ClipboardList size={13} /> Banque de questions</small>
          </div>
          <div className="balance-card points">
            <span>Retraits en attente</span><strong>{data.pending_withdrawals}</strong>
            <small><Wallet size={13} /> À examiner</small>
          </div>
        </div>

        <div className="switch">
          <button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>Vue générale</button>
          <button className={tab === 'users' ? 'active' : ''} onClick={() => setTab('users')}>Utilisateurs</button>
          <button className={tab === 'withdrawals' ? 'active' : ''} onClick={() => setTab('withdrawals')}>Retraits</button>
          <button className={tab === 'quizzes' ? 'active' : ''} onClick={() => setTab('quizzes')}>Quiz</button>
        </div>

        {tab === 'overview' && <div className="notice-box">
          <RefreshCw size={17} />
          <small>
            Les actions sensibles sont protégées côté serveur. Les paiements réels sont actuellement
            {data.rewards_enabled ? ' activés.' : ' désactivés.'}
            {' '}Les demandes de retrait ne doivent être marquées « payées » qu'après paiement effectivement réalisé.
          </small>
        </div>}

        {tab === 'users' && <>
          <h3 className="subhead">Utilisateurs ({users.length})</h3>
          {users.map(user => (
            <div className="history" key={user.telegram_id}>
              <span>
                <b>{user.username ? '@' + user.username : user.first_name || user.telegram_id}</b>
                <small>
                  ID {user.telegram_id} · {user.points} points · {user.balance_eur} € · Code {user.referral_code}
                </small>
              </span>
              <button
                className="code-card"
                style={{ padding: 8, margin: 0 }}
                disabled={busy}
                onClick={() => vip(user.telegram_id, !user.vip)}
              >
                {user.vip ? 'Désactiver VIP' : 'Activer VIP · 30 j'}
              </button>
            </div>
          ))}
          {!users.length && <div className="empty">Aucun utilisateur enregistré.</div>}
        </>}

        {tab === 'withdrawals' && <>
          <h3 className="subhead">Demandes de retrait</h3>
          {withdrawals.map(withdrawal => (
            <div className="history" key={withdrawal.id}>
              <span>
                <b>{withdrawal.amount_eur} € · {withdrawal.status}</b>
                <small>
                  ID {withdrawal.telegram_id} · {withdrawal.method} · {withdrawal.destination}
                </small>
              </span>
              {withdrawal.status === 'pending' ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'approved')}>Approuver</button>
                  <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'rejected')}>Refuser</button>
                  <button disabled={busy} onClick={() => updateWithdrawal(withdrawal.id, 'paid')}>Payé</button>
                </div>
              ) : <small>Demande déjà traitée</small>}
            </div>
          ))}
          {!withdrawals.length && <div className="empty">Aucune demande de retrait.</div>}
          {pendingWithdrawals.length > 0 && (
            <p className="fineprint">
              Attention : « Approuver » ne réalise pas un paiement. Utilise « Payé » uniquement après avoir effectué le virement.
            </p>
          )}
        </>}

        {tab === 'quizzes' && <>
          <h3 className="subhead">Ajouter un quiz</h3>
          <form className="apply-card" onSubmit={createQuiz}>
            <b>Titre / catégorie</b>
            <input
              required minLength={2} maxLength={100}
              value={quizForm.title}
              onChange={event => setQuizForm(current => ({ ...current, title: event.target.value }))}
              placeholder="Ex. Culture générale"
            />
            <b>Question</b>
            <textarea
              required minLength={5} maxLength={1000}
              value={quizForm.question}
              onChange={event => setQuizForm(current => ({ ...current, question: event.target.value }))}
              placeholder="Écris la question"
              rows={3}
            />
            <b>Réponses possibles</b>
            {quizForm.options.map((option, index) => (
              <input
                key={index}
                value={option}
                onChange={event => updateOption(index, event.target.value)}
                placeholder={`Réponse ${index + 1}`}
              />
            ))}
            <b>Numéro de la bonne réponse</b>
            <select
              value={quizForm.correct_index}
              onChange={event => setQuizForm(current => ({ ...current, correct_index: event.target.value }))}
            >
              {quizForm.options.map((option, index) => (
                <option key={index} value={index} disabled={!option.trim()}>
                  {index + 1} — {option.trim() || '(option vide)'}
                </option>
              ))}
            </select>
            <b>Accès au quiz</b>
            <select
              value={quizForm.kind}
              onChange={event => setQuizForm(current => ({ ...current, kind: event.target.value }))}
            >
              <option value="free">Gratuit</option>
              <option value="vip">VIP</option>
            </select>
            <button className="primary" type="submit" disabled={busy}>
              <PlusCircle size={17} /> {busy ? 'Création…' : 'Créer le quiz'}
            </button>
          </form>
          <p className="fineprint">
            Le quiz est ajouté à la banque de questions du backend. Le serveur limite actuellement l'affichage à 15 quiz gratuits et 30 quiz VIP.
          </p>
        </>}
      </>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Admin />);
