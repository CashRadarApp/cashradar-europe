import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Radar, Wallet, Users, Crown, House, Gamepad2, UserRound, ArrowUpRight,
  Lock, CheckCircle2, Copy, Clock3, Gift, ChevronRight, Coins,
  ShieldCheck, Star, RefreshCw, XCircle, Flame
} from 'lucide-react';
import './style.css';

const API = import.meta.env.VITE_API_URL || 'http://localhost:8000';
const BOT_USERNAME = import.meta.env.VITE_TELEGRAM_BOT_USERNAME || '';
const FLAME_REWARDS = [5, 10, 15, 20, 25, 30, 50];

function AccountBadge({ type }) {
  const themes = {
    VIP: { tone: 'vip', label: 'VIP', title: 'Membre VIP' },
    PARTENAIRE: { tone: 'partner', label: 'PARTENAIRE', title: 'Partenaire Cache Radar' },
    GRATUIT: { tone: 'free', label: 'GRATUIT', title: 'Compte gratuit' }
  };
  const theme = themes[type] || themes.GRATUIT;
  return (
    <span className={`account-badge account-badge-${theme.tone}`} title={theme.title} aria-label={theme.title}>
      <span className="account-badge-dot" aria-hidden="true" />
      {theme.label}
    </span>
  );
}

function App() {
  const tg = window.Telegram?.WebApp;
  const init = tg?.initData || '';
  const demo = !init;

  const [tab, setTab] = useState('home');
  const [user, setUser] = useState({
    telegram_id: '—', username: 'Visiteur', first_name: 'Bienvenue',
    vip: false, vip_until: null, points: 0, balance_eur: '0.00',
    referral_code: 'CR-DEMO'
  });
  const [quizzes, setQuizzes] = useState([]);
  const [kind, setKind] = useState('free');
  const [locked, setLocked] = useState(false);
  const [quizLimit, setQuizLimit] = useState(15);
  const [quizRemaining, setQuizRemaining] = useState(15);
  const [quizCompleted, setQuizCompleted] = useState(0);
  const [nextRenewalAt, setNextRenewalAt] = useState(null);
  const [clockNow, setClockNow] = useState(Date.now());
  const [wallet, setWallet] = useState(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [answerResult, setAnswerResult] = useState(null);
  const [withdrawalResult, setWithdrawalResult] = useState(null);
  const [christmasWheel, setChristmasWheel] = useState(null);
  const [christmasWheelOpen, setChristmasWheelOpen] = useState(false);
  const [christmasWheelBusy, setChristmasWheelBusy] = useState(false);
  const [christmasWheelDraw, setChristmasWheelDraw] = useState(null);
  const [christmasWheelRotation, setChristmasWheelRotation] = useState(0);
  const [christmasWheelError, setChristmasWheelError] = useState('');
  const [flameStatus, setFlameStatus] = useState(null);
  const [flameBusy, setFlameBusy] = useState(false);
  const [flameResult, setFlameResult] = useState(null);
  const [mysteryChestStatus, setMysteryChestStatus] = useState(null);
  const [mysteryChestBusy, setMysteryChestBusy] = useState(false);
  const [mysteryChestReveal, setMysteryChestReveal] = useState(null);
  const [mysteryChestError, setMysteryChestError] = useState('');
  const [weeklyLeaderboard, setWeeklyLeaderboard] = useState(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState('');
  const [missionResult, setMissionResult] = useState(null);
  const [adminNotifications, setAdminNotifications] = useState([]);
  const [activeAdminNotification, setActiveAdminNotification] = useState(null);
  const [activeNewsArticle, setActiveNewsArticle] = useState(null);
  const [newsArticleLoading, setNewsArticleLoading] = useState(false);

  useEffect(() => {
    if (tab !== 'profile' || demo) return;
    let cancelled = false;
    async function loadSecurityHistory() {
      setSecurityLoading(true);
      setSecurityError('');
      try {
        const data = await api('/security/logins');
        if (!cancelled) setSecurityLogins(Array.isArray(data.items) ? data.items : []);
      } catch (error) {
        if (!cancelled) setSecurityError(error.message || 'Impossible de charger l’historique.');
      } finally {
        if (!cancelled) setSecurityLoading(false);
      }
    }
    loadSecurityHistory();
    return () => { cancelled = true; };
  }, [tab, demo]);

  useEffect(() => {
    let cancelled = false;
    async function loadNewsArticle() {
      const notification = activeAdminNotification;
      if (!notification || notification.notification_type !== 'news' || !notification.related_id || demo) {
        setActiveNewsArticle(null);
        setNewsArticleLoading(false);
        return;
      }
      setNewsArticleLoading(true);
      try {
        const data = await api(`/news/${encodeURIComponent(notification.related_id)}`);
        if (!cancelled) setActiveNewsArticle(data.article || null);
      } catch (error) {
        if (!cancelled) setActiveNewsArticle(null);
        console.warn('Actualité indisponible :', error.message);
      } finally {
        if (!cancelled) setNewsArticleLoading(false);
      }
    }
    loadNewsArticle();
    return () => { cancelled = true; };
  }, [activeAdminNotification, demo]);
  const [realActivity, setRealActivity] = useState([]);
  const [partnerData, setPartnerData] = useState(null);
  const [partnerCommissions, setPartnerCommissions] = useState([]);
  const [partnerCommissionsLoading, setPartnerCommissionsLoading] = useState(false);
  const [partnerCommissionsError, setPartnerCommissionsError] = useState('');
  const [partnerCommissionsHasMore, setPartnerCommissionsHasMore] = useState(false);
  const [partnerCommissionFilter, setPartnerCommissionFilter] = useState('all');
  const [friendsReferralData, setFriendsReferralData] = useState(null);
  const [friendsReferralLoading, setFriendsReferralLoading] = useState(false);
  const [friendsReferralError, setFriendsReferralError] = useState('');
  const [partnerMessage, setPartnerMessage] = useState('');
  const [partnerBusy, setPartnerBusy] = useState(false);
  const [supportFaq, setSupportFaq] = useState([]);
  const [supportTickets, setSupportTickets] = useState([]);
  const [supportLoading, setSupportLoading] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [supportCategory, setSupportCategory] = useState('Compte');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSending, setSupportSending] = useState(false);
  const [supportSelectedTicket, setSupportSelectedTicket] = useState(null);
  const [supportReply, setSupportReply] = useState('');
  const [supportFaqCategory, setSupportFaqCategory] = useState('Compte');
  const [supportFaqOpen, setSupportFaqOpen] = useState(null);
  const [securityLogins, setSecurityLogins] = useState([]);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityError, setSecurityError] = useState('');
  const [securityPageOpen, setSecurityPageOpen] = useState(false);
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [profileCustomization, setProfileCustomization] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cr_profile_customization') || '{}'); }
    catch { return {}; }
  });
  const [profileDraft, setProfileDraft] = useState(profileCustomization);
  const [profilePhotoError, setProfilePhotoError] = useState('');
  const [cosmeticShopItems, setCosmeticShopItems] = useState([]);
  const [cosmeticInventory, setCosmeticInventory] = useState([]);
  const [cosmeticShopLoading, setCosmeticShopLoading] = useState(false);
  const [cosmeticShopBusyId, setCosmeticShopBusyId] = useState('');
  const [cosmeticShopMessage, setCosmeticShopMessage] = useState('');
  const [cosmeticShopCategory, setCosmeticShopCategory] = useState('all');
  const [levelProgressData, setLevelProgressData] = useState(null);
  const [levelProgressLoading, setLevelProgressLoading] = useState(false);
  const [levelProgressError, setLevelProgressError] = useState('');
  const [levelRewardBusy, setLevelRewardBusy] = useState(null);
  const [levelRewardNotice, setLevelRewardNotice] = useState(null);
  const previousProfileLevel = useRef(null);

  const [refCode, setRefCode] = useState('');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState('');
  const [withdrawDestination, setWithdrawDestination] = useState('');
  const [walletFilter, setWalletFilter] = useState('all');
  const [telegramMissionCompleted, setTelegramMissionCompleted] = useState(false);
  const [missionBusy, setMissionBusy] = useState(false);
  const [missionAwaitingReturn, setMissionAwaitingReturn] = useState(false);

  const headers = {
    'Content-Type': 'application/json',
    'X-Telegram-Init-Data': init
  };

  async function api(path, opts = {}) {
    if (demo) throw new Error('Ouvre cette Mini App depuis Telegram pour connecter ton compte.');
    let response;
    try {
      response = await fetch(API + path, {
        ...opts,
        headers: { ...headers, ...(opts.headers || {}) }
      });
    } catch {
      throw new Error('Serveur inaccessible. Vérifie la connexion et réessaie.');
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error('Réponse invalide du serveur.');
    }
    if (!response.ok) throw new Error(data.detail || 'Une erreur est survenue.');
    return data;
  }

  async function loadCosmeticShop() {
    if (demo) {
      setCosmeticShopMessage('Ouvre Cache Radar depuis Telegram pour accéder à la boutique.');
      return;
    }
    setCosmeticShopLoading(true);
    setCosmeticShopMessage('');
    try {
      const [shop, inventory] = await Promise.all([api('/cosmetics/shop'), api('/cosmetics/inventory')]);
      setCosmeticShopItems(Array.isArray(shop.items) ? shop.items : []);
      setCosmeticInventory(Array.isArray(inventory.items) ? inventory.items : []);
      if (shop.balance_eur !== undefined) setWallet(current => ({ ...(current || {}), balance_eur: Number(shop.balance_eur) }));
    } catch (error) {
      setCosmeticShopMessage(error.message || 'Impossible de charger la boutique.');
    } finally {
      setCosmeticShopLoading(false);
    }
  }

  async function loadLevelProgress() {
    if (demo) {
      setLevelProgressData(null);
      return;
    }
    setLevelProgressLoading(true);
    setLevelProgressError('');
    try {
      const data = await api('/levels/progress');
      setLevelProgressData(data);
    } catch (error) {
      setLevelProgressError(error.message || 'Impossible de charger ta progression.');
    } finally {
      setLevelProgressLoading(false);
    }
  }

  async function claimLevelReward(level) {
    if (!level || levelRewardBusy !== null) return;
    setLevelRewardBusy(level);
    setLevelProgressError('');
    try {
      const result = await api(`/levels/rewards/${encodeURIComponent(level)}/claim`, { method: 'POST' });
      await Promise.all([loadLevelProgress(), loadCosmeticShop()]);
      setLevelRewardNotice(null);
      setCosmeticShopCategory('inventory');
      setCosmeticShopMessage(result.already_claimed ? 'Ce cadeau est déjà dans ton inventaire.' : `${result.item?.name || 'Cadeau'} ajouté à ton inventaire !`);
      setProfileEditorOpen(true);
    } catch (error) {
      setLevelProgressError(error.message || 'Impossible de récupérer ce cadeau.');
    } finally {
      setLevelRewardBusy(null);
    }
  }

  function openRewardInventory() {
    setCosmeticShopCategory('inventory');
    setProfileEditorOpen(true);
    loadCosmeticShop();
  }

  async function purchaseCosmetic(item) {
    if (!item || cosmeticShopBusyId) return;
    if (!window.confirm(`Acheter « ${item.name} » pour ${Number(item.price_eur).toFixed(2).replace('.', ',')} € ?`)) return;
    setCosmeticShopBusyId(item.id);
    setCosmeticShopMessage('');
    try {
      const result = await api('/cosmetics/purchase', { method:'POST', body:JSON.stringify({ item_id:item.id }) });
      setCosmeticShopMessage(result.message || 'Achat effectué.');
      if (result.balance_eur !== undefined) setWallet(current => ({ ...(current || {}), balance_eur:Number(result.balance_eur) }));
      await loadCosmeticShop();
    } catch (error) {
      setCosmeticShopMessage(error.message || 'Achat impossible.');
    } finally {
      setCosmeticShopBusyId('');
    }
  }

  async function toggleCosmetic(item) {
    if (!item || cosmeticShopBusyId) return;
    const ownedItem = cosmeticInventory.find(owned => String(owned.id) === String(item.id));
    const currentlyEquipped = Boolean(ownedItem?.equipped ?? item.equipped);
    setCosmeticShopBusyId(item.id);
    setCosmeticShopMessage('');
    try {
      await api('/cosmetics/equip', { method:'POST', body:JSON.stringify({ item_id:item.id, equipped:!currentlyEquipped }) });
      await loadCosmeticShop();
      setCosmeticShopMessage(item.equipped ? 'Objet retiré de ton profil.' : 'Objet équipé sur ton profil.');
    } catch (error) {
      setCosmeticShopMessage(error.message || 'Impossible de modifier cet équipement.');
    } finally {
      setCosmeticShopBusyId('');
    }
  }

  useEffect(() => {
    if (profileEditorOpen) loadCosmeticShop();
  }, [profileEditorOpen]);

  async function loadWeeklyLeaderboard() {
    if (demo) return;
    setLeaderboardLoading(true);
    setLeaderboardError('');
    try {
      const data = await api('/leaderboard/weekly');
      setWeeklyLeaderboard(data);
    } catch (error) {
      setLeaderboardError(error.message || 'Classement indisponible pour le moment.');
    } finally {
      setLeaderboardLoading(false);
    }
  }

  async function loadRealActivity() {
    try {
      // Cette route est publique : elle ne nécessite pas de données Telegram.
      const response = await fetch(API + '/activity');
      if (!response.ok) return;
      const data = await response.json();
      if (Array.isArray(data)) setRealActivity(data);
    } catch {
      // En cas d'indisponibilité, ne jamais remplacer les données par des exemples.
    }
  }

  useEffect(() => {
    loadRealActivity();
    const interval = window.setInterval(loadRealActivity, 45000);
    return () => window.clearInterval(interval);
  }, []);

  function formatActivityAmount(value) {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '';
    return amount.toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }) + ' €';
  }

  function activityPresentation(item) {
    if (item.event_type === 'flame') {
      return { icon: '🔥', type: 'flame', text: 'Flamme récupérée · ' + formatActivityAmount(item.amount_eur) };
    }
    if (item.event_type === 'withdrawal') {
      return { icon: '↗', type: 'withdrawal', text: 'Retrait effectué · ' + formatActivityAmount(item.amount_eur) };
    }
    return { icon: '💰', type: 'gain', text: (item.label || 'Gain') + ' · ' + formatActivityAmount(item.amount_eur) };
  }

  function flash(message) {
    setNotice(message);
    window.setTimeout(() => setNotice(current => current === message ? '' : current), 1200);
  }

  async function loadAdminNotifications() {
    if (demo) return;
    try {
      const data = await api('/notifications');
      const items = Array.isArray(data) ? data : (data.notifications || []);
      setAdminNotifications(items);
      setActiveAdminNotification(items[0] || null);
    } catch (error) {
      console.warn('Notifications du compte indisponibles :', error.message);
    }
  }

  async function dismissAdminNotification() {
    const item = activeAdminNotification;
    if (!item) return;
    try {
      await api(`/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST', body: JSON.stringify({}) });
      const remaining = adminNotifications.filter(notification => String(notification.id) !== String(item.id));
      setAdminNotifications(remaining);
      setActiveAdminNotification(remaining[0] || null);
    } catch (error) {
      flash(error.message);
    }
  }

  async function loadMe() {
    if (demo) return;
    try {
      const data = await api('/me');
      setUser(data);
    } catch (error) {
      flash(error.message);
    }
  }

  async function loadQuizzes(requestedKind = kind) {
    if (demo) return;
    setKind(requestedKind);
    setSelected(null);
    setAnswer(null);
    try {
      const data = await api('/quizzes?kind=' + requestedKind);
      setLocked(!!data.locked);
      setQuizzes(data.quizzes || []);
      const limit = Number(data.limit || (requestedKind === 'vip' ? 30 : 15));
      const completed = Number(data.completed ?? Math.max(0, limit - Number(data.remaining ?? limit)));
      if (requestedKind === 'free') {
        setQuizLimit(limit);
        setQuizCompleted(completed);
        setQuizRemaining(Number(data.remaining ?? Math.max(0, limit - completed)));
        setNextRenewalAt(data.next_renewal_at || data.next_reset_at || null);
      } else {
        setVipQuizCompleted(completed);
        setVipQuizRemaining(Number(data.remaining ?? Math.max(0, limit - completed)));
      }
    } catch (error) {
      if (requestedKind === 'free') {
        setQuizzes([]);
        setQuizCompleted(0);
        setQuizRemaining(0);
        setNextRenewalAt(null);
      }
      setLocked(requestedKind === 'vip' && !user.vip);
      if (!demo) flash(error.message);
    }
  }

  const [vipQuizCompleted, setVipQuizCompleted] = useState(0);
  const [vipQuizRemaining, setVipQuizRemaining] = useState(30);

  async function loadSupportCenter() {
    if (demo) return;
    setSupportLoading(true);
    setSupportError('');
    try {
      const [faqData, ticketData] = await Promise.all([
        api('/support/faq'),
        api('/support/tickets')
      ]);
      setSupportFaq(faqData.faq || []);
      setSupportTickets(ticketData.tickets || []);
    } catch (error) {
      setSupportError(error.message || "Le Centre d'aide est momentanément indisponible.");
    } finally {
      setSupportLoading(false);
    }
  }

  async function openSupportTicket(ticketId) {
    try {
      const data = await api(`/support/tickets/${encodeURIComponent(ticketId)}`);
      setSupportSelectedTicket(data.ticket || null);
    } catch (error) {
      setSupportError(error.message || 'Impossible de charger cette demande.');
    }
  }

  async function createSupportTicket(event) {
    event.preventDefault();
    if (supportSending) return;
    setSupportSending(true);
    setSupportError('');
    try {
      const data = await api('/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          subject: supportSubject.trim(),
          category: supportCategory,
          message: supportMessage.trim()
        })
      });
      setSupportSubject('');
      setSupportMessage('');
      await loadSupportCenter();
      if (data.ticket?.id) await openSupportTicket(data.ticket.id);
      flash('Demande envoyée à l’administration.');
    } catch (error) {
      setSupportError(error.message || "L'envoi a échoué.");
    } finally {
      setSupportSending(false);
    }
  }

  async function sendSupportReply(event) {
    event.preventDefault();
    if (!supportSelectedTicket?.id || !supportReply.trim()) return;
    setSupportSending(true);
    setSupportError('');
    try {
      await api(`/support/tickets/${encodeURIComponent(supportSelectedTicket.id)}/messages`, {
        method: 'POST',
        body: JSON.stringify({ message: supportReply.trim() })
      });
      setSupportReply('');
      await openSupportTicket(supportSelectedTicket.id);
      await loadSupportCenter();
      flash('Message envoyé.');
    } catch (error) {
      setSupportError(error.message || "Le message n'a pas pu être envoyé.");
    } finally {
      setSupportSending(false);
    }
  }

  async function loadFriendsReferralDashboard() {
    if (demo) return;
    setFriendsReferralLoading(true);
    setFriendsReferralError('');
    try {
      const data = await api('/referrals/dashboard');
      setFriendsReferralData(data);
    } catch (error) {
      setFriendsReferralError(error.message || 'Tableau de bord indisponible pour le moment.');
    } finally {
      setFriendsReferralLoading(false);
    }
  }

  useEffect(() => {
    if (tab === 'partner' && !demo && partnerData?.partner_status === 'approved' && partnerCommissions.length === 0) {
      loadPartnerCommissions(true);
    }
  }, [tab, demo, partnerData?.partner_status]);

  async function loadPartnerStatus() {
    if (demo) return;
    try {
      const data = await api('/partners/status');
      setPartnerData(data);
    } catch (error) {
      flash(error.message);
    }
  }

  async function loadPartnerCommissions(reset = false) {
    if (demo || partnerCommissionsLoading) return;
    setPartnerCommissionsLoading(true);
    setPartnerCommissionsError('');
    const offset = reset ? 0 : partnerCommissions.length;
    try {
      const data = await api(`/partners/commissions?limit=20&offset=${offset}`);
      const items = Array.isArray(data.items) ? data.items : [];
      setPartnerCommissions(current => reset ? items : [...current, ...items]);
      setPartnerCommissionsHasMore(!!data.has_more);
    } catch (error) {
      setPartnerCommissionsError(error.message || "Impossible de charger l'historique.");
    } finally {
      setPartnerCommissionsLoading(false);
    }
  }

  async function applyPartner() {
    if (partnerBusy) return;
    setPartnerBusy(true);
    try {
      const data = await api('/partners/apply', {
        method: 'POST',
        body: JSON.stringify({ message: partnerMessage.trim() })
      });
      flash(data.message || 'Candidature envoyée.');
      setPartnerMessage('');
      await loadPartnerStatus();
    } catch (error) {
      flash(error.message);
      await loadPartnerStatus();
    } finally {
      setPartnerBusy(false);
    }
  }

  async function loadWallet() {
    if (demo) return;
    try {
      const data = await api('/wallet');
      setWallet(data);
    } catch (error) {
      flash(error.message);
    }
  }

  async function loadFlameStatus() {
    if (demo) return;
    try {
      const data = await api('/missions/flames/status');
      setFlameStatus(data);
    } catch (error) {
      console.warn('Statut des flammes indisponible :', error.message);
    }
  }

  async function claimFlame() {
    if (flameBusy || !flameStatus?.eligible || flameStatus?.claimed_today || demo) return;
    setFlameBusy(true);
    try {
      const data = await api('/missions/flames/claim', {
        method: 'POST',
        body: JSON.stringify({})
      });
      setFlameResult({
        day: Number(data.flame_day),
        reward: Number(data.reward_eur),
        message: data.message || `Flamme ${data.flame_day}/7 récupérée !`
      });
      await Promise.all([loadFlameStatus(), refreshAccount()]);
    } catch (error) {
      flash(error.message);
      await loadFlameStatus();
    } finally {
      setFlameBusy(false);
    }
  }

  async function loadMysteryChestStatus() {
    if (demo) return;
    try {
      const data = await api('/chests/status');
      setMysteryChestStatus(data);
      setMysteryChestError('');
    } catch (error) {
      setMysteryChestError(error.message || 'Impossible de charger le coffre mystère.');
    }
  }

  async function openMysteryChest() {
    if (demo || mysteryChestBusy || !mysteryChestStatus?.available) return;
    setMysteryChestBusy(true);
    setMysteryChestError('');
    try {
      const data = await api('/chests/open', {
        method: 'POST',
        body: JSON.stringify({})
      });
      if (data.draw) {
        setMysteryChestStatus(current => ({
          ...(current || {}),
          available: false,
          draw: data.draw
        }));
        if (!data.already_opened) setMysteryChestReveal(data.draw);
      }
      await Promise.all([loadMe(), loadWallet(), loadMysteryChestStatus()]);
    } catch (error) {
      setMysteryChestError(error.message || 'Impossible d’ouvrir le coffre. Réessaie.');
      await loadMysteryChestStatus();
    } finally {
      setMysteryChestBusy(false);
    }
  }

  const mysteryChestRarityLabel = rarity => ({
    rare: 'RARE',
    epique: 'ÉPIQUE',
    legendaire: 'LÉGENDAIRE'
  }[rarity] || 'MYSTÈRE');

  async function loadChristmasWheel() {
    if (demo) return;
    try {
      const data = await api('/events/christmas-wheel/status');
      setChristmasWheel(data);
      if (data.active && data.available) {
        setChristmasWheelDraw(data.draw || null);
        setChristmasWheelOpen(true);
      }
    } catch (error) {
      console.warn('Roue de Noël indisponible :', error.message);
    }
  }

  async function spinChristmasWheel() {
    if (christmasWheelBusy || christmasWheelDraw) return;
    setChristmasWheelBusy(true);
    setChristmasWheelError('');
    try {
      const data = await api('/events/christmas-wheel/spin', {method:'POST',body:JSON.stringify({})});
      setChristmasWheelDraw(data.draw);
      const index = Number(data.draw?.prize_index || 0);
      const target = (360 - (index * 45 + 22.5) + 360) % 360;
      setChristmasWheelRotation(current => current + 1800 + target);
    } catch (error) {
      setChristmasWheelError(error.message || 'Impossible de lancer la roue.');
    } finally { setChristmasWheelBusy(false); }
  }

  async function claimChristmasWheelPrize() {
    if (christmasWheelBusy || !christmasWheelDraw || christmasWheelDraw.claimed) return;
    setChristmasWheelBusy(true);
    setChristmasWheelError('');
    try {
      const data = await api('/events/christmas-wheel/claim', {method:'POST',body:JSON.stringify({})});
      setChristmasWheelDraw(data.draw || christmasWheelDraw);
      setChristmasWheel(current => ({...(current||{}),available:false,draw:data.draw||christmasWheelDraw}));
      await Promise.all([loadMe(),loadWallet(),loadCosmeticShop()]);
      setChristmasWheelOpen(false);
    } catch (error) {
      setChristmasWheelError(error.message || 'Impossible de récupérer ce cadeau.');
    } finally { setChristmasWheelBusy(false); }
  }

  async function refreshAccount() {
    await Promise.all([loadMe(), loadWallet()]);
  }

  useEffect(() => {
    tg?.ready();
    tg?.expand();
    if (!demo) {
      loadMe();
      loadWallet();
      loadAdminNotifications();
      loadQuizzes('free');
      loadTelegramMissionStatus();
      loadFlameStatus();
      loadMysteryChestStatus();
      loadChristmasWheel();
      loadPartnerStatus();
    }
  }, []);

  useEffect(() => {
    if (tab === 'home') {
      loadQuizzes('free');
      loadFlameStatus();
      loadMysteryChestStatus();
      loadWeeklyLeaderboard();
    }
    if (tab === 'quiz') loadQuizzes('free');
    if (tab === 'vip') loadQuizzes('vip');
    if (tab === 'wallet') loadWallet();
    if (tab === 'referral' || tab === 'profile') refreshAccount();
    if (tab === 'referral') loadFriendsReferralDashboard();
    if (tab === 'partner') loadPartnerStatus();
    if (tab === 'profile') { loadSupportCenter(); loadLevelProgress(); }
  }, [tab]);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!nextRenewalAt || demo) return undefined;
    const target = new Date(nextRenewalAt).getTime();
    if (!Number.isFinite(target)) return undefined;
    let refreshed = false;
    const timer = window.setInterval(() => {
      if (!refreshed && Date.now() >= target) {
        refreshed = true;
        loadQuizzes('free');
        loadFlameStatus();
        if (tab === 'vip') loadQuizzes('vip');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [nextRenewalAt, tab, demo]);

  useEffect(() => {
    if (!answerResult) return undefined;
    const timer = window.setTimeout(() => {
      setAnswerResult(null);
      setSelected(null);
      setAnswer(null);
      loadQuizzes(kind);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [answerResult]);

  useEffect(() => {
    if (!flameResult) return undefined;
    const timer = window.setTimeout(() => setFlameResult(null), 1800);
    return () => window.clearTimeout(timer);
  }, [flameResult]);

  useEffect(() => {
    if (!missionResult) return undefined;
    const timer = window.setTimeout(() => setMissionResult(null), 1800);
    return () => window.clearTimeout(timer);
  }, [missionResult]);

  async function submitAnswer() {
    if (!selected || answer === null || busy || answerResult) return;
    setBusy(true);
    try {
      const data = await api('/quizzes/' + selected.id + '/answer', {
        method: 'POST',
        body: JSON.stringify({ option_index: answer })
      });
      const reward = Number(data.reward_eur || 0);
      const convertedPoints = Number(data.converted_points || 0);
      const conversionEur = Number(data.conversion_eur || 0);
      setAnswerResult({
        correct: !!data.correct,
        reward,
        points: data.correct ? 1 : 0,
        convertedPoints,
        conversionEur,
        quizTitle: selected.title || 'Quiz'
      });
      if (kind === 'free') {
        const completed = Number(data.completed ?? quizCompleted + 1);
        setQuizCompleted(completed);
        setQuizRemaining(Number(data.remaining ?? Math.max(0, quizRemaining - 1)));
        if (completed >= 15) await loadFlameStatus();
      } else {
        setVipQuizCompleted(Number(data.completed ?? vipQuizCompleted + 1));
        setVipQuizRemaining(Number(data.remaining ?? Math.max(0, vipQuizRemaining - 1)));
      }
      await Promise.all([loadMe(), loadWallet()]);
    } catch (error) {
      flash(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function subscribeVip() {
    setBusy(true);
    try {
      const data = await api('/vip/create-invoice', {
        method: 'POST',
        body: JSON.stringify({})
      });
      if (tg?.openInvoice) {
        tg.openInvoice(data.invoice_url, async status => {
          if (status === 'paid') {
            flash('Paiement confirmé. Actualisation de ton accès VIP…');
            await refreshAccount();
            await loadQuizzes('vip');
            setTab('vip');
          } else if (status === 'failed') {
            flash('Le paiement a échoué. Tu peux réessayer.');
          } else if (status === 'cancelled') {
            flash('Paiement annulé.');
          }
        });
      } else {
        window.location.href = data.invoice_url;
      }
    } catch (error) {
      flash(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function applyReferral() {
    if (!refCode.trim()) {
      flash('Saisis un code de parrainage.');
      return;
    }
    setBusy(true);
    try {
      const data = await api('/referrals/apply', {
        method: 'POST',
        body: JSON.stringify({ code: refCode.trim().toUpperCase() })
      });
      flash(data.message || 'Code de parrainage enregistré.');
      setRefCode('');
      await refreshAccount();
    } catch (error) {
      flash(error.message);
    } finally {
      setBusy(false);
    }
  }

  async function loadTelegramMissionStatus() {
    if (demo) return;
    try {
      const data = await api('/missions/telegram/status');
      setTelegramMissionCompleted(!!data.completed);
    } catch (error) {
      // La mission reste affichée même si son statut n'est pas encore disponible.
    }
  }

  async function verifyTelegramMission() {
    if (missionBusy || telegramMissionCompleted) return;
    setMissionBusy(true);
    try {
      const data = await api('/missions/telegram/claim', {
        method: 'POST',
        body: JSON.stringify({})
      });
      if (data.completed || data.success) {
        setTelegramMissionCompleted(true);
        setMissionResult({ reward: Number(data.reward_eur ?? data.reward ?? 200) });
        await refreshAccount();
      } else {
        flash(data.message || 'Abonne-toi au canal Telegram puis réessaie.');
      }
    } catch (error) {
      flash(error.message);
    } finally {
      setMissionBusy(false);
    }
  }

  useEffect(() => {
    if (!missionAwaitingReturn) return;
    const checkAfterReturn = () => {
      if (document.visibilityState === 'visible') {
        setMissionAwaitingReturn(false);
        verifyTelegramMission();
      }
    };
    document.addEventListener('visibilitychange', checkAfterReturn);
    window.addEventListener('focus', checkAfterReturn);
    return () => {
      document.removeEventListener('visibilitychange', checkAfterReturn);
      window.removeEventListener('focus', checkAfterReturn);
    };
  }, [missionAwaitingReturn]);

  async function requestWithdrawal() {
    const amount = Number(withdrawAmount);
    const minimum = Number(wallet?.minimum_withdrawal_eur ?? 2000);
    const available = Number(wallet?.balance_eur ?? user.balance_eur ?? 0);
    if (!Number.isFinite(amount) || amount < minimum) {
      setWithdrawalResult({
        type: 'error',
        title: 'MONTANT INSUFFISANT',
        message: `Le montant minimum pour effectuer un retrait est de ${minimum.toLocaleString('fr-FR')} €.`
      });
      return;
    }
    if (amount > available) {
      setWithdrawalResult({ type: 'error', title: 'SOLDE INSUFFISANT',
        message: `Ton solde disponible est de ${available.toFixed(2).replace('.', ',')} €.` });
      return;
    }
    if (!['IBAN', 'PayPal'].includes(withdrawMethod) || !withdrawDestination.trim()) {
      setWithdrawalResult({
        type: 'error',
        title: 'INFORMATIONS MANQUANTES',
        message: 'Choisis IBAN ou PayPal et renseigne les coordonnées correspondantes.'
      });
      return;
    }
    if (withdrawMethod === 'PayPal' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(withdrawDestination.trim())) {
      setWithdrawalResult({
        type: 'error',
        title: 'ADRESSE PAYPAL INVALIDE',
        message: 'L’adresse e-mail PayPal saisie semble incorrecte. Vérifie-la puis réessaie.'
      });
      return;
    }
    if (!window.confirm(`Confirmer la demande de retrait de ${amount.toFixed(2).replace('.', ',')} € via ${withdrawMethod} ?`)) return;
    setBusy(true);
    try {
      const data = await api('/withdrawals', {
        method: 'POST',
        body: JSON.stringify({
          amount_eur: withdrawAmount,
          method: withdrawMethod.trim(),
          destination: withdrawDestination.trim()
        })
      });
      setWithdrawalResult({
        type: 'success',
        title: 'DEMANDE ENVOYÉE',
        message: data.message || 'Ta demande de retrait a bien été prise en compte.'
      });
      setWithdrawAmount('');
      setWithdrawMethod('');
      setWithdrawDestination('');
      await refreshAccount();
    } catch (error) {
      const detail = String(error.message || 'Une erreur est survenue.');
      const normalized = detail.toLowerCase();
      let title = 'RETRAIT IMPOSSIBLE';
      let message = detail;
      if (normalized.includes('iban') || normalized.includes('rib')) {
        title = 'IBAN INVALIDE';
        message = 'Le RIB ou IBAN saisi est incorrect. Vérifie les coordonnées bancaires puis réessaie.';
      } else if (normalized.includes('paypal') || normalized.includes('email') || normalized.includes('e-mail')) {
        title = 'ADRESSE PAYPAL INVALIDE';
        message = 'L’adresse e-mail PayPal saisie est incorrecte. Vérifie-la puis réessaie.';
      } else if (normalized.includes('2000') || normalized.includes('minimum')) {
        title = 'MONTANT INSUFFISANT';
        message = 'Le montant minimum pour effectuer un retrait est de 2 000 €.';
      }
      setWithdrawalResult({ type: 'error', title, message });
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!withdrawalResult) return undefined;
    const timer = window.setTimeout(() => setWithdrawalResult(null), 1400);
    return () => window.clearTimeout(timer);
  }, [withdrawalResult]);

  function copyReferralCode() {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(user.referral_code)
        .then(() => flash('Code copié !'))
        .catch(() => flash('Copie impossible : ' + user.referral_code));
    } else {
      flash('Ton code : ' + user.referral_code);
    }
  }

  function shareReferral() {
    if (!BOT_USERNAME) {
      copyReferralCode();
      flash('Code copié. Le lien du bot sera disponible après configuration.');
      return;
    }
    const url = 'https://t.me/' + BOT_USERNAME + '?start=' + encodeURIComponent(user.referral_code);
    const shareUrl = 'https://t.me/share/url?url=' + encodeURIComponent(url);
    if (tg?.openTelegramLink) tg.openTelegramLink(shareUrl);
    else window.open(shareUrl, '_blank', 'noopener,noreferrer');
  }

  const displayName = user.username ? '@' + user.username : (user.first_name || 'Utilisateur');
  const profileThemes = {
    violet: { label: 'Violet', background: 'radial-gradient(circle at 90% 0%, rgba(190,130,255,.30), transparent 45%), linear-gradient(145deg,#28213d,#171827)' },
    blue: { label: 'Bleu', background: 'radial-gradient(circle at 90% 0%, rgba(90,160,255,.28), transparent 45%), linear-gradient(145deg,#1d3046,#151b29)' },
    midnight: { label: 'Minuit', background: 'radial-gradient(circle at 90% 0%, rgba(255,255,255,.10), transparent 45%), linear-gradient(145deg,#292d38,#141821)' },
    emerald: { label: 'Émeraude', background: 'radial-gradient(circle at 90% 0%, rgba(75,220,165,.25), transparent 45%), linear-gradient(145deg,#173b35,#141d25)' },
    rose: { label: 'Rose', background: 'radial-gradient(circle at 90% 0%, rgba(255,125,180,.28), transparent 45%), linear-gradient(145deg,#48263b,#1d1725)' },
    ocean: { label: 'Océan', background: 'radial-gradient(circle at 90% 0%, rgba(70,205,225,.28), transparent 45%), linear-gradient(145deg,#183d50,#141d2a)' },
    gold: { label: 'Or VIP', background: 'radial-gradient(circle at 90% 0%, rgba(255,205,105,.32), transparent 45%), linear-gradient(145deg,#45351e,#191a22)' },
    aurora: { label: 'Aurore VIP', background: 'radial-gradient(circle at 15% 0%,rgba(83,230,207,.28),transparent 42%),radial-gradient(circle at 90% 20%,rgba(191,115,255,.30),transparent 45%),linear-gradient(145deg,#202044,#151827)' },
    ruby: { label: 'Rubis VIP', background: 'radial-gradient(circle at 90% 0%,rgba(255,90,120,.32),transparent 45%),linear-gradient(145deg,#4a202e,#191722)' }
  };
  const profileBanners = {
    none: { label: 'Aucune bannière', backgroundImage: 'none', vip: false },
    stars: { label: 'Ciel étoilé', backgroundImage: 'radial-gradient(circle at 15% 25%,#fff 0 1px,transparent 2px),radial-gradient(circle at 75% 35%,#fff 0 1px,transparent 2px),radial-gradient(circle at 45% 70%,#fff 0 1px,transparent 2px),linear-gradient(110deg,rgba(117,76,180,.45),rgba(22,28,48,.15))', vip: false },
    waves: { label: 'Vagues', backgroundImage: 'radial-gradient(ellipse at 10% 110%,rgba(65,170,255,.55),transparent 55%),radial-gradient(ellipse at 100% 0%,rgba(50,220,210,.25),transparent 50%)', vip: false },
    sunset: { label: 'Coucher de soleil', backgroundImage: 'linear-gradient(115deg,rgba(255,132,90,.42),rgba(155,76,180,.2),transparent)', vip: false },
    galaxy: { label: 'Galaxie VIP', backgroundImage: 'radial-gradient(circle at 20% 20%,rgba(255,255,255,.7) 0 1px,transparent 2px),radial-gradient(ellipse at 80% 10%,rgba(180,105,255,.65),transparent 55%),linear-gradient(120deg,#17143e,#25204c)', vip: true },
    goldwave: { label: 'Onde dorée VIP', backgroundImage: 'radial-gradient(ellipse at 90% 0%,rgba(255,205,105,.6),transparent 55%),linear-gradient(120deg,#32251b,#171827)', vip: true }
  };
  const profileAccents = [{ key: 'purple', label: 'Violet', color: '#bd91ff' }, { key: 'blue', label: 'Bleu', color: '#70b7ff' }, { key: 'pink', label: 'Rose', color: '#ff91c8' }, { key: 'green', label: 'Vert', color: '#69dfb5' }, { key: 'gold', label: 'Or VIP', color: '#edc56e', vip: true }];

  // Catalogue cosmétique : aucun achat en argent réel ou avec le portefeuille.
  // Les éléments gratuits sont accessibles à tous ; les éléments VIP vérifient le statut VIP.
  const profileCosmetics = [
    ...Object.entries(profileThemes).map(([key, item]) => ({ id: `theme-${key}`, type: 'theme', value: key, label: item.label, icon: '🎨', vip: ['gold', 'aurora', 'ruby'].includes(key) })),
    ...[['classic','Classique','⚪',false],['silver','Argent','🥈',false],['gold','Or','🥇',true],['neon','Néon','💜',true]].map(([value,label,icon,vip]) => ({ id:`frame-${value}`, type:'frame', value, label:`Cadre ${label}`, icon, vip })),
    ...Object.entries(profileBanners).filter(([key]) => key !== 'none').map(([key,item]) => ({ id:`banner-${key}`, type:'banner', value:key, label:item.label, icon:'🌌', vip:item.vip })),
    ...profileAccents.map(item => ({ id:`accent-${item.key}`, type:'accent', value:item.key, label:`Accent ${item.label}`, icon:'🖌️', vip:!!item.vip })),
    { id:'effect-glow', type:'effect', value:'glow', label:'Halo lumineux', icon:'✨', vip:true }
  ];


  const profileTheme = profileCustomization.theme || 'violet';
  const profileFrame = profileCustomization.frame || 'classic';
  const profileAvatar = profileCustomization.avatar || '';
  const profileTitle = (profileCustomization.nickname || '').trim() || displayName;
  const profileBio = (profileCustomization.bio || '').trim();
  const profileBanner = profileBanners[profileCustomization.banner || 'stars'] || profileBanners.stars;
  const profileAccent = profileAccents.find(item => item.key === profileCustomization.accent) || profileAccents[0];
  const profileTagline = (profileCustomization.tagline || '').trim();
  const profileShowStats = profileCustomization.showStats !== false;

  // Les objets achetés sont équipés par emplacement indépendant :
  // un cadre ne remplace jamais une bannière, et inversement.
  const equippedCosmetic = (category) =>
    cosmeticInventory.find(item => item.category === category && item.equipped) || null;
  const equippedCosmeticFrame = equippedCosmetic('cadre');
  const equippedCosmeticBanner = equippedCosmetic('banniere');
  const equippedCosmeticEffect = equippedCosmetic('effet');

  const cosmeticVisuals = {
    france: 'linear-gradient(110deg,#173b91 0 33%,#f8f8f8 33% 66%,#d52b36 66%)',
    paris: 'radial-gradient(circle at 50% 25%,#ffe6a1,transparent 35%),linear-gradient(135deg,#14234c,#6d4b8c)',
    royal: 'linear-gradient(135deg,#172b65,#d6ad53,#f7f0d7)',
    diamond: 'linear-gradient(135deg,#b7f4ff,#477fc2,#f8ffff)',
    fire: 'linear-gradient(135deg,#47151a,#ff6a25,#ffd36a)',
    wolf: 'linear-gradient(135deg,#101b36,#5a72c9,#7ff7ff)',
    galaxy: 'radial-gradient(circle at 20% 25%,#fff 0 1px,transparent 2px),linear-gradient(135deg,#19123e,#743c91,#171c45)',
    tricolor: 'linear-gradient(110deg,#183d91,#f6f6f6,#d72d3d)',
    aurora: 'linear-gradient(135deg,#174f57,#3dc5ad,#314c91)',
    gold: 'linear-gradient(135deg,#21180d,#bd8c35,#f7e6a4)',
    electric: 'linear-gradient(135deg,#14234b,#3275d9,#9cecff)',
    holo: 'linear-gradient(135deg,#ef8bd9,#75e7ed,#a58cff,#f8e6a4)'
  };
  const cosmeticBannerBackground = equippedCosmeticBanner
    ? (cosmeticVisuals[equippedCosmeticBanner.visual] || 'linear-gradient(120deg,#193c77,#7b4aa5)')
    : null;
  const cosmeticFrameColor = equippedCosmeticFrame
    ? ({ france:'#f4f4f4', tricolor:'#f4f4f4', paris:'#e8c879', royal:'#e7c56e', diamond:'#b7f4ff', fire:'#ff8a45', wolf:'#79eaff', gold:'#e8bd65' }[equippedCosmeticFrame.visual] || '#cba7ff')
    : null;

  const profileFrameStyle = cosmeticFrameColor ? `4px solid ${cosmeticFrameColor}` : profileFrame === 'gold' ? '2px solid #e8bd65' : profileFrame === 'silver' ? '2px solid #c9d2df' : profileFrame === 'neon' ? '2px solid #b98aff' : '2px solid rgba(198,154,255,.75)';
  const profileLevel = Math.max(1, Number(levelProgressData?.level ?? 1));
  const levelXpPerLevel = Math.max(1, Number(levelProgressData?.xp_per_level ?? 10));
  const levelXpInLevel = Math.max(0, Number(levelProgressData?.xp_in_level ?? 0));
  const levelProgressPercent = Math.min(100, (levelXpInLevel / levelXpPerLevel) * 100);
  const levelMilestones = Array.isArray(levelProgressData?.milestones) ? levelProgressData.milestones : [];
  const nextLevelGift = levelMilestones.find(item => item.status === 'available') || levelMilestones.find(item => Number(item.level) > profileLevel);
  useEffect(() => {
    if (!levelProgressData) return;
    const currentLevel = Math.max(1, Number(levelProgressData.level ?? 1));
    let previousLevel = previousProfileLevel.current;
    if (previousLevel === null) {
      try {
        const storedLevel = Number(window.localStorage.getItem('cr_profile_level_seen'));
        previousLevel = storedLevel > 0 ? storedLevel : null;
      } catch { /* stockage local indisponible */ }
    }
    if (previousLevel !== null && currentLevel > previousLevel) {
      const unlockedReward = (Array.isArray(levelProgressData.milestones) ? levelProgressData.milestones : []).find(item => item.status === 'available');
      if (unlockedReward) setLevelRewardNotice(unlockedReward);
    }
    previousProfileLevel.current = currentLevel;
    try { window.localStorage.setItem('cr_profile_level_seen', String(currentLevel)); } catch { /* stockage local indisponible */ }
  }, [levelProgressData]);
  useEffect(() => {
    if (!levelRewardNotice) return undefined;
    const timeout = window.setTimeout(() => setLevelRewardNotice(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [levelRewardNotice]);
  const partnerApproved = partnerData?.partner_status === 'approved' || user.partner_status === 'approved';
  const accountBadges = [partnerApproved && 'PARTENAIRE', user.vip && 'VIP'];
  if (!partnerApproved && !user.vip) accountBadges.push('GRATUIT');
  const progress = quizLimit ? Math.min(100, (quizCompleted / quizLimit) * 100) : 0;
  const pointValue = Number(wallet?.point_value_eur ?? '0.33');
  const pointsPerConversion = Number(wallet?.points_per_conversion ?? 100);
  const conversionReward = Number(wallet?.conversion_reward_eur ?? 10);
  const withdrawalsEnabled = !!wallet?.withdrawals_enabled;
  const minimumWithdrawal = Number(wallet?.minimum_withdrawal_eur ?? 2000);
  const walletAvailable = Number(wallet?.balance_eur ?? user.balance_eur ?? 0);
  const walletActivity = [
    ...(wallet?.ledger || []).map(entry => ({
      ...entry,
      activityType: entry.kind === 'withdrawal_request' || entry.kind === 'withdrawal_refund'
        ? 'withdrawals' : (entry.kind || '').includes('commission') ? 'commissions' : 'euros',
      activityId: `eur-${entry.id ?? entry.date}-${entry.kind}`,
      activityAmount: Number(entry.amount_eur || 0),
    })),
    ...(wallet?.points_ledger || []).map(entry => ({
      ...entry, activityType: 'points',
      activityId: `pts-${entry.id ?? entry.date}-${entry.kind}`,
      activityAmount: Number(entry.points_delta || 0),
    })),
  ].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
  const filteredWalletActivity = walletActivity.filter(entry =>
    walletFilter === 'all' || entry.activityType === walletFilter
  );
  const renewalTimestamp = nextRenewalAt ? new Date(nextRenewalAt).getTime() : NaN;
  const secondsUntilRenewal = Number.isFinite(renewalTimestamp)
    ? Math.max(0, Math.floor((renewalTimestamp - clockNow) / 1000)) : null;
  const countdownText = secondsUntilRenewal === null
    ? 'En attente de synchronisation'
    : `${String(Math.floor(secondsUntilRenewal / 3600)).padStart(2, '0')}:${String(Math.floor((secondsUntilRenewal % 3600) / 60)).padStart(2, '0')}:${String(secondsUntilRenewal % 60).padStart(2, '0')}`;
  const nextRenewalText = nextRenewalAt
    ? new Date(nextRenewalAt).toLocaleString('fr-FR', {
        timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short'
      })
    : 'minuit, heure de Paris';

  const resultPanelStyle = answerResult?.correct
    ? {
        background: 'linear-gradient(135deg, #123f31, #0d2b24)',
        border: '2px solid #42d69a',
        color: '#eafff5'
      }
    : {
        background: 'linear-gradient(135deg, #4a1d2a, #2b111b)',
        border: '2px solid #f16b7c',
        color: '#fff0f2'
      };

  const flameDay = Number(flameStatus?.next_flame_day || 1);
  const flameReward = Number(flameStatus?.next_reward_eur ?? FLAME_REWARDS[flameDay - 1]);
  const flameEligible = !!flameStatus?.eligible;
  const flameClaimedToday = !!flameStatus?.claimed_today;

  function saveProfileCustomization() {
    const next = { ...profileDraft };
    if (!user.vip) {
      if (['gold', 'aurora', 'ruby'].includes(next.theme)) next.theme = 'violet';
      if (next.frame === 'gold' || next.frame === 'neon') next.frame = 'classic';
      if (profileBanners[next.banner]?.vip) next.banner = 'stars';
      if (profileAccents.find(item => item.key === next.accent)?.vip) next.accent = 'purple';
      if (next.effect === 'glow') next.effect = 'none';
    }
    try { localStorage.setItem('cr_profile_customization', JSON.stringify(next)); } catch { setProfilePhotoError('La photo est trop volumineuse pour être enregistrée sur cet appareil.'); return; }
    setProfileCustomization(next);
    setProfileEditorOpen(false);
  }

  function handleProfilePhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setProfilePhotoError('');
    if (!file.type.startsWith('image/')) { setProfilePhotoError('Choisis un fichier image.'); return; }
    if (file.size > 8 * 1024 * 1024) { setProfilePhotoError('Image trop volumineuse (8 Mo maximum).'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 420 / Math.max(image.width, image.height));
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        setProfileDraft(current => ({ ...current, photo: canvas.toDataURL('image/jpeg', 0.78), avatar: '' }));
      };
      image.onerror = () => setProfilePhotoError('Impossible de lire cette image.');
      image.src = reader.result;
    };
    reader.onerror = () => setProfilePhotoError('Impossible de charger cette image.');
    reader.readAsDataURL(file);
  }

  return (
    <div className="app">
      <header>
        <div className="brand">
          <div className="logo"><Radar size={25} /></div>
          <div><b> CACHE <em>RADAR</em></b><small>TON ESPACE QUIZ & RÉCOMPENSES</small></div>
        </div>
        <div className="online"><i /> EN LIGNE</div>
      </header>

      {notice && <div className="toast" role="status" onClick={() => setNotice('')}>{notice}</div>}
      {activeAdminNotification && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10010, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#000b' }}>
          <section role="alertdialog" aria-modal="true" aria-live="assertive" style={{ width: '100%', maxWidth: 420, maxHeight: '85vh', overflowY: 'auto', padding: '25px 22px', borderRadius: 20, background: activeAdminNotification.notification_type === 'news' ? 'linear-gradient(145deg, #29204f, #17132f)' : 'linear-gradient(135deg, #123f31, #0d2b24)', border: activeAdminNotification.notification_type === 'news' ? '1px solid #8b75e8' : '2px solid #42d69a', color: '#f7f5ff', boxShadow: '0 16px 48px #0009', animation: 'cacheRadarResultPop 180ms ease-out' }}>
            {activeAdminNotification.notification_type === 'news' ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                  <span style={{ width: 42, height: 42, borderRadius: 14, display: 'grid', placeItems: 'center', background: '#8b75e833', color: '#c9bcff', fontSize: 23 }}>📰</span>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: 18, lineHeight: 1.2 }}>ACTUALITÉ CACHE RADAR</strong>
                    <span style={{ color: '#c5bce9', fontSize: 12 }}>Annonce officielle</span>
                  </div>
                </div>
                {newsArticleLoading ? (
                  <p style={{ color: '#d8d1f4' }}>Chargement de l’actualité…</p>
                ) : activeNewsArticle ? (
                  <>
                    <div style={{ display: 'inline-flex', padding: '5px 9px', borderRadius: 999, background: '#8b75e833', color: '#d9d0ff', fontSize: 11, fontWeight: 800, textTransform: 'uppercase', marginBottom: 10 }}>
                      {activeNewsArticle.category || 'Actualité'}
                    </div>
                    <h2 style={{ margin: '0 0 9px', fontSize: 21, lineHeight: 1.25 }}>{activeNewsArticle.title}</h2>
                    {activeNewsArticle.summary && <p style={{ margin: '0 0 12px', color: '#d8d1f4', fontWeight: 600, lineHeight: 1.45 }}>{activeNewsArticle.summary}</p>}
                    <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 14, lineHeight: 1.65, color: '#f0edff' }}>{activeNewsArticle.content}</div>
                    {activeNewsArticle.published_at && <p style={{ margin: '14px 0 0', color: '#b8afd9', fontSize: 11 }}>{new Date(activeNewsArticle.published_at).toLocaleString('fr-FR')}</p>}
                  </>
                ) : (
                  <p style={{ color: '#d8d1f4', lineHeight: 1.5 }}>{activeAdminNotification.message || 'Une nouvelle actualité est disponible.'}</p>
                )}
              </>
            ) : (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                  <CheckCircle2 size={34} strokeWidth={2.5} />
                  <strong style={{ fontSize: 19, lineHeight: 1.2 }}>MISE À JOUR DE TON COMPTE</strong>
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 15, lineHeight: 1.5 }}>{activeAdminNotification.note || activeAdminNotification.message || 'Une opération a été effectuée sur ton compte.'}</p>
                {activeAdminNotification.euro_delta !== undefined && Number(activeAdminNotification.euro_delta) !== 0 && (
                  <p style={{ margin: '7px 0', fontWeight: 800, fontSize: 17 }}>{Number(activeAdminNotification.euro_delta) > 0 ? '+' : ''}{Number(activeAdminNotification.euro_delta).toFixed(2).replace('.', ',')} €</p>
                )}
                {activeAdminNotification.points_delta !== undefined && Number(activeAdminNotification.points_delta) !== 0 && (
                  <p style={{ margin: '7px 0', fontWeight: 800, fontSize: 17 }}>{Number(activeAdminNotification.points_delta) > 0 ? '+' : ''}{Number(activeAdminNotification.points_delta)} points</p>
                )}
              </>
            )}
            <button className="primary" style={{ width: '100%', marginTop: 16 }} onClick={dismissAdminNotification}>J’ai compris</button>
          </section>
        </div>
      )}
      {withdrawalResult && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10001, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#0009' }}>
          <section role="alert" aria-live="assertive" style={{
            display: 'flex', alignItems: 'center', gap: 15, width: '100%', maxWidth: 420,
            padding: '26px 22px', borderRadius: 20,
            background: withdrawalResult.type === 'success' ? 'linear-gradient(135deg, #123f31, #0d2b24)' : 'linear-gradient(135deg, #4a1d2a, #2b111b)',
            border: withdrawalResult.type === 'success' ? '2px solid #42d69a' : '2px solid #f16b7c',
            color: withdrawalResult.type === 'success' ? '#eafff5' : '#fff0f2',
            boxShadow: '0 16px 48px #0009', textAlign: 'left', animation: 'cacheRadarResultPop 180ms ease-out'
          }}>
            {withdrawalResult.type === 'success' ? <CheckCircle2 size={46} strokeWidth={2.5} /> : <XCircle size={46} strokeWidth={2.5} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ display: 'block', fontSize: 20, fontWeight: 800, lineHeight: 1.2, marginBottom: 7 }}>{withdrawalResult.title}</strong>
              <span style={{ display: 'block', fontSize: 14, lineHeight: 1.45 }}>{withdrawalResult.message}</span>
            </div>
          </section>
        </div>
      )}
      {answerResult && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#0009', pointerEvents: 'auto' }}>
          <section role="alert" aria-live="assertive" style={{
            ...resultPanelStyle, display: 'flex', alignItems: 'center', justifyContent: 'center',
            gap: 15, width: '100%', maxWidth: 420, padding: '26px 22px',
            borderRadius: 20, boxShadow: '0 16px 48px #0009', textAlign: 'left',
            animation: 'cacheRadarResultPop 180ms ease-out'
          }}>
            {answerResult.correct ? <CheckCircle2 size={46} strokeWidth={2.5} /> : <XCircle size={46} strokeWidth={2.5} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ display: 'block', fontSize: 21, fontWeight: 800, lineHeight: 1.2, marginBottom: 7 }}>
                {answerResult.correct ? 'BRAVO ! BONNE RÉPONSE' : 'MAUVAISE RÉPONSE'}
              </strong>
              <span style={{ display: 'block', fontSize: 14, lineHeight: 1.45 }}>
                {answerResult.correct
                  ? `+${answerResult.points} point${answerResult.points > 1 ? 's' : ''} et +${answerResult.reward.toFixed(2).replace('.', ',')} € ajoutés !`
                  : '0 point · 0 € de récompense.'}
              </span>
              {answerResult.convertedPoints > 0 && (
                <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, background: 'rgba(66,214,154,.14)', border: '1px solid rgba(66,214,154,.55)' }}>
                  <strong style={{ display: 'block', fontSize: 15 }}>Conversion automatique !</strong>
                  <span style={{ display: 'block', fontSize: 14, lineHeight: 1.4 }}>
                    {answerResult.convertedPoints} points convertis · +{answerResult.conversionEur.toFixed(2).replace('.', ',')} € ajoutés à ton portefeuille.
                  </span>
                </div>
              )}
            </div>
          </section>
          <style>{`@keyframes cacheRadarResultPop { from { opacity: 0; transform: scale(.88); } to { opacity: 1; transform: scale(1); } }`}</style>
        </div>
      )}
      {missionResult && (
        <div role="status" aria-live="polite" style={{ position: 'fixed', inset: 0, zIndex: 10003, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#0009', pointerEvents: 'none' }}>
          <section style={{ display: 'flex', alignItems: 'center', gap: 15, width: '100%', maxWidth: 420, padding: '24px 22px', borderRadius: 20, background: 'linear-gradient(135deg, #123f31, #0d2b24)', border: '2px solid #42d69a', color: '#eafff5', boxShadow: '0 16px 48px #0009', animation: 'cacheRadarResultPop 180ms ease-out' }}>
            <CheckCircle2 size={46} strokeWidth={2.5} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ display: 'block', fontSize: 20, fontWeight: 800, lineHeight: 1.2, marginBottom: 7 }}>MISSION VALIDÉE !</strong>
              <span style={{ display: 'block', fontSize: 15, lineHeight: 1.45 }}>+{missionResult.reward.toFixed(2).replace('.', ',')} € ajoutés à ton portefeuille.</span>
            </div>
          </section>
        </div>
      )}
      {flameResult && (
        <div role="status" aria-live="polite" style={{ position: 'fixed', inset: 0, zIndex: 10002, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24, background: '#0009', pointerEvents: 'none' }}>
          <section style={{ width: '100%', maxWidth: 420, padding: '24px 22px', borderRadius: 20, background: 'linear-gradient(135deg, #482313, #25150f)', border: '2px solid #ff9a42', color: '#fff3e8', textAlign: 'center', boxShadow: '0 16px 48px #0009', animation: 'cacheRadarResultPop 180ms ease-out' }}>
            <Flame size={42} fill="#ff8a32" color="#ffb15e" />
            <strong style={{ display: 'block', fontSize: 20, margin: '8px 0' }}>FLAMME {flameResult.day}/7 RÉCUPÉRÉE !</strong>
            <span>+{flameResult.reward.toFixed(2).replace('.', ',')} € ajoutés à ton portefeuille.</span>
          </section>
        </div>
      )}
      {demo && <div className="demo">APERÇU — ouvre depuis Telegram pour connecter ton vrai compte</div>}

      {tab === 'home' && <>
        <section className="welcome">
          <div className="eyebrow">TABLEAU DE BORD</div>
          <h1 className="welcome-greeting">
            <span>Salut, {user.first_name || 'toi'} <span>✦</span></span>
            <span className="account-badges-inline">{accountBadges.filter(Boolean).map(badge => <AccountBadge key={badge} type={badge} />)}</span>
          </h1>
          <p>Prêt à relever les défis du jour ?</p>
        </section>
        {realActivity.length > 0 && <section className="activity-ticker" aria-label="Activité réelle Cache Radar">
          <span className="activity-ticker-label">EN DIRECT</span>
          <div className="activity-ticker-window">
            <div className="activity-ticker-track">
              {realActivity.map((item, index) => {
                const display = activityPresentation(item);
                return <span className={'activity-ticker-item ' + display.type} key={(item.created_at || 'event') + '-' + index}>
                  <span aria-hidden="true">{display.icon}</span>
                  <b>{item.username || 'Un membre'}</b>
                  <strong>{display.text}</strong>
                  <i>•</i>
                </span>;
              })}
              {realActivity.length > 1 && realActivity.map((item, index) => {
                const display = activityPresentation(item);
                return <span className={'activity-ticker-item ' + display.type} key={'repeat-' + (item.created_at || 'event') + '-' + index} aria-hidden="true">
                  <span>{display.icon}</span>
                  <b>{item.username || 'Un membre'}</b>
                  <strong>{display.text}</strong>
                  <i>•</i>
                </span>;
              })}
            </div>
          </div>
        </section>}
        <style>{`
          .activity-ticker {
            display: flex;
            align-items: center;
            gap: 9px;
            width: 100%;
            min-width: 0;
            box-sizing: border-box;
            margin: 10px 0 14px;
            padding: 9px 10px;
            overflow: hidden;
            border: 1px solid rgba(255, 255, 255, .10);
            border-radius: 11px;
            background: rgba(255, 255, 255, .045);
          }
          .activity-ticker-label, .activity-ticker-disclaimer {
            flex: 0 0 auto;
            font-size: 8px;
            line-height: 1;
            font-weight: 900;
            letter-spacing: .07em;
            color: #ffb16e;
          }
          .activity-ticker-disclaimer { color: rgba(255,255,255,.48); }
          .activity-ticker-window { flex: 1 1 auto; min-width: 0; overflow: hidden; }
          .activity-ticker-track {
            display: flex;
            align-items: center;
            width: max-content;
            animation: cacheRadarTickerScroll 42s linear infinite;
          }
          .activity-ticker:hover .activity-ticker-track { animation-play-state: paused; }
          .activity-ticker-item {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding-right: 13px;
            white-space: nowrap;
            font-size: 10px;
            color: rgba(255,255,255,.78);
          }
          .activity-ticker-item b { font-weight: 700; color: rgba(255,255,255,.92); }
          .activity-ticker-item strong { font-size: 10px; font-weight: 800; }
          .activity-ticker-item.gain strong { color: #70dfa8; }
          .activity-ticker-item.flame strong { color: #ffad65; }
          .activity-ticker-item.withdrawal strong { color: #f0a0a8; }
          .activity-ticker-item i { margin-left: 5px; font-style: normal; opacity: .35; }
          @keyframes cacheRadarTickerScroll {
            from { transform: translateX(0); }
            to { transform: translateX(-50%); }
          }
          @media (prefers-reduced-motion: reduce) {
            .activity-ticker-track { animation: none; }
          }
        `}</style>
        <div className="balance-grid">
          <div className="balance-card">
            <span>Solde comptabilisé</span>
            <strong>{Number(user.balance_eur || 0).toFixed(2).replace('.', ',')} €</strong>
            <small><Wallet size={13} /> Portefeuille · retrait dès 2 000 €</small>
          </div>
          <div className="balance-card points">
            <span>Mes points</span>
            <strong>{user.points} <small>pts</small></strong>
            <small><Coins size={13} /> Bonne réponse = 1 point + {pointValue.toFixed(2).replace('.', ',')} €</small>
          </div>
        </div>
        <div style={{ marginTop: 12, padding: '13px 15px', borderRadius: 14, background: 'rgba(66,214,154,.09)', border: '1px solid rgba(66,214,154,.3)' }}>
          <b style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Conversion automatique des points</b>
          <small style={{ display: 'block', lineHeight: 1.5, opacity: .9 }}>
            Dès que tu atteins {pointsPerConversion} points, ils sont convertis automatiquement en {conversionReward.toFixed(2).replace('.', ',')} € et ajoutés à ton portefeuille. Les points restants sont conservés.
          </small>
        </div>


        {mysteryChestReveal && (
          <div className="mystery-chest-overlay" role="dialog" aria-modal="true" aria-labelledby="mystery-chest-result-title">
            <section className={`mystery-chest-result rarity-${mysteryChestReveal.rarity || 'rare'}`}>
              <button type="button" className="mystery-chest-close" aria-label="Fermer" onClick={() => setMysteryChestReveal(null)}>×</button>
              <div className="mystery-chest-result-glow" aria-hidden="true" />
              <div className="mystery-chest-result-icon" aria-hidden="true">🎉</div>
              <span className="mystery-chest-result-kicker">TU AS DÉCOUVERT UN COFFRE</span>
              <h2 id="mystery-chest-result-title">{mysteryChestRarityLabel(mysteryChestReveal.rarity)}</h2>
              <div className="mystery-chest-result-reward">{mysteryChestReveal.reward_label}</div>
              <p>Ta récompense a été ajoutée à ton compte.</p>
              <button type="button" className="mystery-chest-result-button" onClick={() => setMysteryChestReveal(null)}>Génial !</button>
            </section>
          </div>
        )}

        <style>{`
          .mystery-chest-card {
            position: relative; overflow: hidden; margin: 16px 0 18px; padding: 18px;
            border: 1px solid rgba(220, 184, 112, .34); border-radius: 20px;
            background: radial-gradient(ellipse at 50% 0%, rgba(201, 153, 69, .18), transparent 58%), linear-gradient(145deg, #24202a, #17151d 72%);
            box-shadow: 0 12px 30px rgba(0,0,0,.18);
          }
          .mystery-chest-heading { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
          .mystery-chest-eyebrow { color:#e7c783; font-size:9px; font-weight:900; letter-spacing:.16em; }
          .mystery-chest-heading h2 { margin:5px 0 4px; font-size:20px; }
          .mystery-chest-heading p { margin:0; max-width:260px; color:rgba(255,255,255,.68); font-size:11px; line-height:1.5; }
          .mystery-chest-heading-icon { color:#f0d18d; font-size:27px; }
          .mystery-chest-art { position:relative; display:grid; place-items:center; height:112px; margin:4px 0 0; }
          .mystery-chest-gift { display:block; font-size:76px; line-height:1; filter:drop-shadow(0 10px 16px rgba(0,0,0,.42)); transform-origin:50% 80%; }
          .mystery-chest-art.is-opening .mystery-chest-gift { animation:mysteryChestShake .55s ease-in-out infinite; }
          .mystery-chest-spark { position:absolute; color:#f8d98d; font-size:21px; animation:mysteryChestSpark 2s ease-in-out infinite; }
          .mystery-chest-spark-one { top:14px; left:27%; }
          .mystery-chest-spark-two { right:25%; bottom:13px; animation-delay:.7s; }
          .mystery-chest-copy { display:grid; gap:4px; text-align:center; margin:0 0 13px; }
          .mystery-chest-copy strong { font-size:14px; }
          .mystery-chest-copy span { color:rgba(255,255,255,.68); font-size:11px; line-height:1.45; }
          .mystery-chest-open, .mystery-chest-result-button {
            display:flex; align-items:center; justify-content:center; gap:9px; width:100%; min-height:46px;
            border:1px solid rgba(255,225,164,.5); border-radius:13px; color:#21190d; font-weight:900; font-size:13px;
            background:linear-gradient(135deg,#f6d991,#c9943f); box-shadow:0 7px 18px rgba(196,145,55,.2);
          }
          .mystery-chest-open:disabled { opacity:.62; cursor:not-allowed; }
          .mystery-chest-claimed { display:flex; align-items:center; justify-content:center; gap:7px; padding:12px 8px 2px; color:#9fe0b8; font-size:11px; font-weight:700; }
          .mystery-chest-error { display:block; margin-top:9px; color:#ffaaa2; text-align:center; font-size:11px; }
          .mystery-chest-overlay { position:fixed; inset:0; z-index:10020; display:grid; place-items:center; padding:22px; background:rgba(4,5,9,.82); backdrop-filter:blur(8px); }
          .mystery-chest-result { position:relative; isolation:isolate; overflow:hidden; width:100%; max-width:360px; box-sizing:border-box; padding:28px 22px 22px; border:1px solid rgba(255,255,255,.2); border-radius:23px; text-align:center; color:#fff; background:linear-gradient(155deg,#25232d,#12131a); box-shadow:0 22px 70px rgba(0,0,0,.55); animation:mysteryChestReveal .42s cubic-bezier(.2,.8,.2,1) both; }
          .mystery-chest-result.rarity-rare { border-color:rgba(99,183,255,.65); }
          .mystery-chest-result.rarity-epique { border-color:rgba(194,126,255,.72); }
          .mystery-chest-result.rarity-legendaire { border-color:rgba(255,207,105,.85); background:linear-gradient(155deg,#3b2b13,#17151b 72%); }
          .mystery-chest-close { position:absolute; z-index:2; top:10px; right:12px; border:0; background:transparent; color:#fff; font-size:27px; line-height:1; opacity:.72; }
          .mystery-chest-result-glow { position:absolute; z-index:-1; top:-80px; left:50%; width:240px; height:180px; transform:translateX(-50%); border-radius:50%; background:rgba(255,211,119,.18); filter:blur(35px); }
          .mystery-chest-result-icon { margin:0 auto 12px; font-size:64px; animation:mysteryChestPop .55s .1s both; }
          .mystery-chest-result-kicker { color:rgba(255,255,255,.65); font-size:9px; font-weight:900; letter-spacing:.16em; }
          .mystery-chest-result h2 { margin:7px 0 14px; font-size:25px; letter-spacing:.04em; }
          .rarity-rare .mystery-chest-result-kicker, .rarity-rare h2 { color:#8ccfff; }
          .rarity-epique .mystery-chest-result-kicker, .rarity-epique h2 { color:#d5a4ff; }
          .rarity-legendaire .mystery-chest-result-kicker, .rarity-legendaire h2 { color:#f5d17c; }
          .mystery-chest-result-reward { margin:0 0 10px; font-size:34px; font-weight:950; letter-spacing:-.04em; }
          .mystery-chest-result p { margin:0 0 20px; color:rgba(255,255,255,.7); font-size:12px; }
          .mystery-chest-result-button { margin-top:5px; }
          @keyframes mysteryChestShake { 0%,100% { transform:rotate(0) translateY(0); } 25% { transform:rotate(-7deg) translateY(-3px); } 75% { transform:rotate(7deg) translateY(-3px); } }
          @keyframes mysteryChestSpark { 0%,100% { opacity:.35; transform:scale(.75) rotate(0); } 50% { opacity:1; transform:scale(1.2) rotate(25deg); } }
          @keyframes mysteryChestReveal { from { opacity:0; transform:translateY(14px) scale(.92); } to { opacity:1; transform:translateY(0) scale(1); } }
          @keyframes mysteryChestPop { 0% { opacity:0; transform:scale(.35) rotate(-12deg); } 70% { transform:scale(1.15) rotate(5deg); } 100% { opacity:1; transform:scale(1) rotate(0); } }
          @media (prefers-reduced-motion: reduce) { .mystery-chest-art.is-opening .mystery-chest-gift, .mystery-chest-spark, .mystery-chest-result, .mystery-chest-result-icon { animation:none !important; } }
        `}</style>

        <div className="user-strip">
          <div className="avatar">{(user.first_name || 'C').slice(0, 1).toUpperCase()}</div>
          <div className="user-info"><b>{displayName}</b><small>ID Telegram : {user.telegram_id}</small><span className="account-badges-inline">{accountBadges.filter(Boolean).map(badge => <AccountBadge key={badge} type={badge} />)}</span></div>
          <ShieldCheck size={18} className="verified" />
        </div>
        <section className="section-head">
          <div><span className="eyebrow">À TOI DE JOUER</span><h2>Les quiz du jour</h2></div>
          <span className="reset"><RefreshCw size={13} /> MINUIT</span>
        </section>
        <div className="daily-card home-daily-card">
          <div><b>Progression des quiz gratuits</b><small>{quizCompleted} / {quizLimit} quiz utilisés · {quizRemaining} restants</small></div>
          <div className="progress wide"><i style={{ width: progress + '%' }} /></div>
          <small>Renouvellement à {nextRenewalText} (heure de Paris).</small>
          <strong className="quiz-countdown">{countdownText}</strong>
        </div>

        <div className="quiz-tile" onClick={() => setTab('quiz')}>
          <div className="tile-icon"><Gamepad2 /></div>
          <div className="tile-text">
            <b>Quiz gratuits</b><small>15 questions renouvelées chaque jour à minuit (heure de Paris)</small>
            <span className="progress"><i style={{ width: progress + '%' }} /></span>
          </div>
          <ChevronRight />
        </div>
        <div className="vip-tile" onClick={() => setTab('vip')}>
          <div className="crown"><Crown size={24} /></div>
          <div className="tile-text">
            <b>Espace VIP</b><small>30 quiz supplémentaires, renouvelés chaque jour à minuit</small>
            <span className="vip-cta">{user.vip ? 'Accéder au VIP' : 'Découvrir le VIP'} <ArrowUpRight size={14} /></span>
          </div>
          <Lock size={18} />
        </div>
        <div className="mission-card">
          <div className="mission-heading">
            <div className="mission-gift"><Gift size={26} /></div>
            <div className="mission-copy">
              <b>Mission spéciale</b><strong>Abonnement Telegram</strong>
              <small>Rejoins notre canal officiel pour recevoir ta récompense.</small>
            </div>
            <strong className="mission-reward">200 €</strong>
          </div>
          <button className="primary mission-join" disabled={missionBusy || telegramMissionCompleted || demo} onClick={() => {
            setMissionAwaitingReturn(true);
            const url = 'https://t.me/cashradarfr';
            if (tg?.openTelegramLink) tg.openTelegramLink(url);
            else window.open(url, '_blank', 'noopener,noreferrer');
          }}>
            {telegramMissionCompleted ? 'Mission validée ✓' : missionBusy ? 'Vérification…' : 'Rejoindre et recevoir 200 €'}
            {!telegramMissionCompleted && <ArrowUpRight size={17} />}
          </button>
          <small className="mission-footnote">
            {telegramMissionCompleted ? 'Ton abonnement a été confirmé et la récompense créditée.' : 'La vérification se lance automatiquement à ton retour dans l’application.'}
          </small>
          {demo && <small className="mission-footnote">Ouvre l’application depuis Telegram pour valider la mission.</small>}
        </div>
        <p className="fineprint">Une bonne réponse rapporte 1 point et {pointValue.toFixed(2).replace('.', ',')} €. Une mauvaise réponse est comptée dans les 15 quiz quotidiens, sans point ni récompense. Le compteur se renouvelle à minuit, heure de Paris.</p>
        <section className="flame-rewards-card" style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 16, padding: 18, border: '1px solid #f08a3c', background: 'linear-gradient(135deg, rgba(91,45,19,.48), rgba(38,25,19,.92))', borderRadius: 18, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <div style={{ width: 48, height: 48, flex: '0 0 48px', borderRadius: 15, display: 'grid', placeItems: 'center', background: 'rgba(255,137,53,.16)', color: '#ff9b4a' }}><Flame size={29} fill="#ff8a32" /></div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ display: 'block', fontSize: 17 }}>Flammes quotidiennes</b>
              <small style={{ display: 'block', opacity: .8 }}>Termine tes 15 quiz gratuits pour récupérer ta récompense du jour.</small>
            </div>
            <strong style={{ color: '#ffad65', whiteSpace: 'nowrap' }}>{flameReward.toFixed(2).replace('.', ',')} €</strong>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 6, width: '100%', boxSizing: 'border-box', margin: '12px 0 15px' }}>
            {FLAME_REWARDS.map((reward, index) => {
              const day = index + 1;
              const done = flameClaimedToday ? day <= Number(flameStatus?.claimed_day || 0) : day < flameDay;
              const current = !flameClaimedToday && day === flameDay;
              return <div key={day} style={{ minWidth: 0, padding: '9px 1px', boxSizing: 'border-box', textAlign: 'center', borderRadius: 10, background: done ? 'rgba(255,145,65,.2)' : current ? 'rgba(255,145,65,.12)' : 'rgba(255,255,255,.045)', border: current ? '1px solid #ff9b4a' : '1px solid rgba(255,255,255,.08)', opacity: done || current ? 1 : .58 }}>
                <Flame size={17} color={done || current ? '#ff9b4a' : 'currentColor'} fill={done ? '#ff9b4a' : 'none'} />
                <b style={{ display: 'block', fontSize: 10, marginTop: 3 }}>J{day}</b>
                <small style={{ display: 'block', fontSize: 9, whiteSpace: 'nowrap' }}>{reward} €</small>
                {done && <CheckCircle2 size={11} color="#7be0ad" />}
              </div>;
            })}
          </div>
          {flameClaimedToday ? (
            <div style={{ textAlign: 'center', padding: '10px 4px', color: '#8fe0b1', fontWeight: 700 }}><CheckCircle2 size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />Flamme du jour déjà récupérée. Reviens demain !</div>
          ) : <>
            <button className="primary" style={{ width: '100%', background: flameEligible ? 'linear-gradient(135deg, #f08a3c, #c95d22)' : undefined, borderColor: flameEligible ? '#ffb16e' : undefined }} disabled={!flameEligible || flameBusy || demo || !flameStatus} onClick={claimFlame}>
              <Flame size={17} />{flameBusy ? 'Récupération…' : flameEligible ? `Récupérer ma flamme · ${flameReward.toFixed(2).replace('.', ',')} €` : demo ? 'Disponible depuis Telegram' : 'Termine les 15 quiz pour débloquer'}
            </button>
            <small style={{ display: 'block', textAlign: 'center', marginTop: 9, opacity: .75 }}>
              {flameStatus ? `${flameStatus.completed_free_quizzes || 0}/15 quiz terminés aujourd’hui · progression conservée si tu manques un jour.` : 'Chargement de ta progression…'}
            </small>
          </>}
        </section>

        <section style={{ marginTop: 12, padding: '12px 14px', borderRadius: 15, border: '1px solid rgba(255,255,255,.10)', background: 'rgba(255,255,255,.035)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
              <span style={{ fontSize: 17 }}>🏆</span>
              <b style={{ fontSize: 13 }}>Classement de la semaine</b>
            </div>
            <button type="button" onClick={loadWeeklyLeaderboard} disabled={leaderboardLoading || demo} style={{ border: 0, background: 'transparent', color: 'inherit', opacity: .7, fontSize: 11, padding: '4px 2px' }}>
              {leaderboardLoading ? '…' : 'Actualiser'}
            </button>
          </div>
          {demo ? (
            <small style={{ opacity: .7 }}>Connecte-toi depuis Telegram pour voir le classement réel.</small>
          ) : leaderboardError ? (
            <small style={{ color: '#ffb0a5' }}>{leaderboardError}</small>
          ) : leaderboardLoading && !weeklyLeaderboard ? (
            <small style={{ opacity: .7 }}>Chargement du classement…</small>
          ) : weeklyLeaderboard && weeklyLeaderboard.total_players > 0 ? (
            <>
              <div style={{ display: 'grid', gap: 5 }}>
                {weeklyLeaderboard.leaderboard.map((member) => (
                  <div key={`${member.rank}-${member.username || member.name}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 7px', borderRadius: 9, background: member.is_me ? 'rgba(255,190,92,.10)' : 'rgba(255,255,255,.025)', border: member.is_me ? '1px solid rgba(255,190,92,.28)' : '1px solid transparent' }}>
                    <span style={{ width: 23, flex: '0 0 23px', fontSize: 12, textAlign: 'center' }}>{member.rank === 1 ? '🥇' : member.rank === 2 ? '🥈' : member.rank === 3 ? '🥉' : `#${member.rank}`}</span>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 12, fontWeight: member.is_me ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{member.name}{member.is_me ? ' · Toi' : ''}</span>
                    <span style={{ fontSize: 11, whiteSpace: 'nowrap', opacity: .8 }}>{member.correct_answers} bonne{member.correct_answers > 1 ? 's' : ''} réponse{member.correct_answers > 1 ? 's' : ''}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 10, opacity: .72 }}>
                <span>{weeklyLeaderboard.my_rank ? `Ton rang : #${weeklyLeaderboard.my_rank}` : 'Pas encore classé cette semaine'}</span>
                <span>{weeklyLeaderboard.total_players} participant{weeklyLeaderboard.total_players > 1 ? 's' : ''}</span>
              </div>
              <small style={{ display: 'block', marginTop: 5, fontSize: 9, opacity: .55 }}>Badges symboliques · classement remis à zéro chaque lundi.</small>
            </>
          ) : weeklyLeaderboard ? (
            <small style={{ opacity: .7 }}>Pas encore de bonnes réponses cette semaine. Le classement se remplira au fil des quiz !</small>
          ) : (
            <small style={{ opacity: .7 }}>Le classement hebdomadaire apparaîtra ici.</small>
          )}
        </section>
        <section className="mystery-chest-card">
          <div className="mystery-chest-heading">
            <div>
              <span className="mystery-chest-eyebrow">RÉCOMPENSE QUOTIDIENNE</span>
              <h2>Coffre mystère</h2>
              <p>Un coffre, une surprise. Découvre ta récompense du jour !</p>
            </div>
            <span className="mystery-chest-heading-icon" aria-hidden="true">✦</span>
          </div>
          <div className={`mystery-chest-art ${mysteryChestBusy ? 'is-opening' : ''}`} aria-hidden="true">
            <span className="mystery-chest-spark mystery-chest-spark-one">✦</span>
            <span className="mystery-chest-spark mystery-chest-spark-two">✧</span>
            <span className="mystery-chest-gift">🎁</span>
          </div>
          <div className="mystery-chest-copy">
            {mysteryChestStatus?.available ? (
              <>
                <strong>Ton cadeau t’attend</strong>
                <span>Ouvre ton coffre quotidien et découvre ce que tu as gagné.</span>
              </>
            ) : mysteryChestStatus?.draw ? (
              <>
                <strong>Coffre du jour déjà ouvert</strong>
                <span>Tu as obtenu {mysteryChestStatus.draw.reward_label} dans un coffre {mysteryChestRarityLabel(mysteryChestStatus.draw.rarity).toLowerCase()}.</span>
              </>
            ) : (
              <>
                <strong>{demo ? 'Ton coffre quotidien' : 'Préparation de ton coffre…'}</strong>
                <span>{demo ? 'Ouvre CashRadar depuis Telegram pour récupérer ta surprise.' : 'Ton coffre est en cours de chargement.'}</span>
              </>
            )}
          </div>
          {mysteryChestStatus?.available ? (
            <button
              type="button"
              className="mystery-chest-open"
              onClick={openMysteryChest}
              disabled={mysteryChestBusy || demo}
            >
              <Gift size={18} />
              {mysteryChestBusy ? 'Ouverture en cours…' : 'Ouvrir mon coffre'}
            </button>
          ) : mysteryChestStatus?.draw ? (
            <div className="mystery-chest-claimed">
              <CheckCircle2 size={17} />
              <span>Prochain coffre disponible demain</span>
            </div>
          ) : (
            <button type="button" className="mystery-chest-open" disabled>
              <Gift size={18} />
              {demo ? 'Disponible depuis Telegram' : 'Chargement…'}
            </button>
          )}
          {mysteryChestError && <small className="mystery-chest-error" role="alert">{mysteryChestError}</small>}
        </section>

      </>}

      {(tab === 'quiz' || tab === 'vip') && <>
        <div className="page-title">
          <span className="eyebrow">{tab === 'vip' ? 'ESPACE PRIVILÈGE' : 'DÉFIS QUOTIDIENS'}</span>
          <h1>{tab === 'vip' ? 'Quiz VIP' : 'Quiz gratuits'}</h1>
          <p>{tab === 'vip' ? '30 quiz supplémentaires, renouvelés chaque jour à minuit (heure de Paris).' : '15 quiz accessibles à tous, renouvelés chaque jour à minuit (heure de Paris).'}</p>
        </div>
        <div className="switch">
          <button className={kind === 'free' ? 'active' : ''} onClick={() => { setAnswerResult(null); loadQuizzes('free'); }}>Gratuits · 15</button>
          <button className={kind === 'vip' ? 'active' : ''} onClick={() => { setAnswerResult(null); loadQuizzes('vip'); }}>VIP · 30</button>
        </div>
        {locked ? <div className="locked" style={{padding:0,overflow:'hidden',border:'1px solid rgba(220,177,91,.38)',background:'linear-gradient(155deg,#211b14 0%,#111116 58%,#19151e 100%)',borderRadius:22}}>
          <div style={{padding:'25px 20px 20px',textAlign:'center',background:'radial-gradient(ellipse at 50% 0%,rgba(226,184,99,.20),transparent 68%)'}}>
            <div style={{width:66,height:66,margin:'0 auto 13px',borderRadius:22,display:'grid',placeItems:'center',color:'#f5d58b',background:'linear-gradient(145deg,rgba(236,199,119,.22),rgba(145,102,40,.12))',border:'1px solid rgba(236,199,119,.42)',boxShadow:'0 8px 30px rgba(0,0,0,.22)'}}><Crown size={32}/></div>
            <span style={{fontSize:10,fontWeight:900,letterSpacing:'.2em',color:'#e8c77f'}}>CACHE RADAR · PRIVILÈGE</span>
            <h2 style={{margin:'9px 0 7px',fontSize:27,letterSpacing:'-.04em',color:'#fff'}}>Passe au niveau VIP</h2>
            <p style={{maxWidth:330,margin:'0 auto',fontSize:13,lineHeight:1.6,color:'rgba(255,255,255,.72)'}}>Débloque 30 quiz supplémentaires chaque jour et profite de ton accès VIP pendant 30 jours.</p>
          </div>
          <div style={{margin:'0 16px',padding:'16px',borderRadius:16,background:'rgba(255,255,255,.045)',border:'1px solid rgba(255,255,255,.09)'}}>
            <div style={{display:'flex',alignItems:'baseline',justifyContent:'center',gap:7}}><strong style={{fontSize:32,color:'#f2d18a'}}>1 500</strong><span style={{fontSize:13,color:'#f2d18a',fontWeight:800}}>⭐ Stars</span></div>
            <div style={{textAlign:'center',fontSize:11,color:'rgba(255,255,255,.62)'}}>pour 30 jours d’accès VIP</div>
            <div style={{height:1,margin:'14px 0',background:'rgba(255,255,255,.10)'}}/>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10}}>
              <div style={{textAlign:'center'}}><strong style={{display:'block',fontSize:18,color:'#fff'}}>30</strong><small style={{color:'rgba(255,255,255,.62)'}}>quiz VIP par jour</small></div>
              <div style={{textAlign:'center'}}><strong style={{display:'block',fontSize:18,color:'#fff'}}>30 jours</strong><small style={{color:'rgba(255,255,255,.62)'}}>d’accès</small></div>
            </div>
          </div>
          <div style={{padding:'16px 18px 19px'}}>
            <button className="gold-btn" style={{width:'100%',justifyContent:'center',minHeight:48,borderRadius:13,fontWeight:900}} disabled={busy} onClick={subscribeVip}><Crown size={17}/> {busy ? 'Préparation du paiement…' : 'Activer mon accès VIP'}</button>
            <small style={{display:'block',marginTop:11,textAlign:'center',lineHeight:1.5,color:'rgba(255,255,255,.56)'}}>Paiement sécurisé via Telegram Stars. Ton accès sera activé après confirmation de Telegram.</small>
          </div>
        </div> : selected ? <div className="question-card">
          <div className="q-meta">{selected.title} <span>Bonne réponse : +1 point et récompense · Mauvaise réponse : 0</span></div>
          <h2>{selected.question}</h2>
          {selected.options.map((option, index) => <button key={index} className={'option ' + (answer === index ? 'chosen' : '')} disabled={!!answerResult || busy} onClick={() => setAnswer(index)}>{option}<span>{String.fromCharCode(65 + index)}</span></button>)}
          {!answerResult && <button className="primary" disabled={answer === null || busy} onClick={submitAnswer}>{busy ? 'Validation…' : 'Valider ma réponse'}</button>}
        </div> : <>
          {kind === 'vip' ? (
            <section style={{position:'relative',overflow:'hidden',margin:'16px 0 14px',padding:'20px 18px',borderRadius:24,background:'radial-gradient(ellipse at 90% 0%,rgba(190,139,255,.22),transparent 48%),linear-gradient(145deg,#241333 0%,#171020 58%,#21132c 100%)',border:'1px solid rgba(202,160,255,.28)',boxShadow:'0 16px 38px rgba(0,0,0,.24)'}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:48,height:48,flex:'0 0 48px',display:'grid',placeItems:'center',borderRadius:16,background:'linear-gradient(145deg,#f3d48b,#bd8c43)',color:'#2a1835',boxShadow:'0 6px 20px rgba(215,174,103,.2)'}}><Crown size={25}/></div>
                <div style={{minWidth:0,flex:1}}>
                  <small style={{display:'block',fontSize:9,fontWeight:900,letterSpacing:'.2em',color:'#d8b8ff'}}>CACHE RADAR · PRIVILÈGE</small>
                  <strong style={{display:'block',fontSize:20,color:'#fff',marginTop:3}}>Espace VIP</strong>
                </div>
                <span style={{fontSize:9,fontWeight:900,letterSpacing:'.08em',padding:'7px 10px',borderRadius:99,color:'#9cf0c4',background:'rgba(91,211,151,.12)',border:'1px solid rgba(115,226,169,.25)'}}>ACTIF ✓</span>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:9,marginTop:19}}>
                <div style={{padding:'12px',borderRadius:15,background:'rgba(255,255,255,.055)',border:'1px solid rgba(255,255,255,.07)'}}>
                  <small style={{display:'block',fontSize:9,color:'rgba(255,255,255,.62)',letterSpacing:'.08em'}}>QUIZ DISPONIBLES</small>
                  <strong style={{display:'block',fontSize:23,color:'#fff',marginTop:4}}>30 <span style={{fontSize:11,fontWeight:500,color:'#cdb1ed'}}>par jour</span></strong>
                </div>
                <div style={{padding:'12px',borderRadius:15,background:'rgba(255,255,255,.055)',border:'1px solid rgba(255,255,255,.07)'}}>
                  <small style={{display:'block',fontSize:9,color:'rgba(255,255,255,.62)',letterSpacing:'.08em'}}>PROGRESSION DU JOUR</small>
                  <strong style={{display:'block',fontSize:23,color:'#fff',marginTop:4}}>{vipQuizCompleted}<span style={{fontSize:12,color:'#cdb1ed'}}> / 30</span></strong>
                </div>
              </div>
              <div style={{marginTop:15}}>
                <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:11,color:'rgba(255,255,255,.76)',marginBottom:8}}>
                  <span>Défis VIP complétés</span><b style={{color:'#e4c9ff'}}>{vipQuizRemaining} restants</b>
                </div>
                <div style={{height:8,overflow:'hidden',borderRadius:99,background:'rgba(255,255,255,.12)'}}>
                  <div style={{height:'100%',width:Math.min(100,Math.max(0,(vipQuizCompleted/30)*100))+'%',borderRadius:99,background:'linear-gradient(90deg,#9e63d5,#e0bdff)',transition:'width .25s ease'}}/>
                </div>
              </div>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginTop:16,paddingTop:14,borderTop:'1px solid rgba(255,255,255,.1)'}}>
                <div style={{minWidth:0}}>
                  <small style={{display:'block',fontSize:9,color:'rgba(255,255,255,.58)',letterSpacing:'.08em'}}>RENOUVELLEMENT QUOTIDIEN</small>
                  <b style={{display:'block',fontSize:12,color:'#fff',marginTop:4}}>{nextRenewalText} · Paris</b>
                </div>
                <strong className="quiz-countdown" style={{padding:'10px 13px',borderRadius:13,fontSize:17,color:'#e6caff',background:'rgba(155,99,211,.16)',border:'1px solid rgba(196,150,244,.25)',fontVariantNumeric:'tabular-nums'}}>{countdownText}</strong>
              </div>
            </section>
          ) : (
            <section style={{position:'relative',overflow:'hidden',margin:'16px 0 14px',padding:'20px 18px',borderRadius:24,background:'radial-gradient(ellipse at 90% 0%,rgba(160,139,220,.19),transparent 48%),linear-gradient(145deg,#211b32 0%,#171522 58%,#201b2b 100%)',border:'1px solid rgba(190,174,230,.22)',boxShadow:'0 14px 34px rgba(0,0,0,.2)'}}>
              <div style={{display:'flex',alignItems:'center',gap:12}}>
                <div style={{width:48,height:48,flex:'0 0 48px',display:'grid',placeItems:'center',borderRadius:16,background:'linear-gradient(145deg,#d9d4e8,#8e83ac)',color:'#211a32',boxShadow:'0 6px 18px rgba(160,145,200,.16)'}}><Star size={24}/></div>
                <div style={{minWidth:0,flex:1}}>
                  <small style={{display:'block',fontSize:9,fontWeight:900,letterSpacing:'.2em',color:'#c9b9ed'}}>CACHE RADAR · ACCÈS LIBRE</small>
                  <strong style={{display:'block',fontSize:20,color:'#fff',marginTop:3}}>Espace quiz gratuits</strong>
                </div>
                <span style={{fontSize:9,fontWeight:900,letterSpacing:'.08em',padding:'7px 10px',borderRadius:99,color:'#d9d2ec',background:'rgba(196,185,225,.10)',border:'1px solid rgba(196,185,225,.2)'}}>GRATUIT</span>
              </div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:9,marginTop:19}}>
                <div style={{padding:12,borderRadius:15,background:'rgba(255,255,255,.05)',border:'1px solid rgba(255,255,255,.07)'}}>
                  <small style={{display:'block',fontSize:9,color:'rgba(255,255,255,.62)',letterSpacing:'.08em'}}>QUIZ DISPONIBLES</small>
                  <strong style={{display:'block',fontSize:23,color:'#fff',marginTop:4}}>15 <span style={{fontSize:11,fontWeight:500,color:'#c9b9ed'}}>par jour</span></strong>
                </div>
                <div style={{padding:12,borderRadius:15,background:'rgba(255,255,255,.05)',border:'1px solid rgba(255,255,255,.07)'}}>
                  <small style={{display:'block',fontSize:9,color:'rgba(255,255,255,.62)',letterSpacing:'.08em'}}>PROGRESSION DU JOUR</small>
                  <strong style={{display:'block',fontSize:23,color:'#fff',marginTop:4}}>{quizCompleted}<span style={{fontSize:12,color:'#c9b9ed'}}> / {quizLimit}</span></strong>
                </div>
              </div>
              <div style={{marginTop:15}}>
                <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:11,color:'rgba(255,255,255,.76)',marginBottom:8}}>
                  <span>Quiz gratuits complétés</span><b style={{color:'#ded5f2'}}>{quizRemaining} restants</b>
                </div>
                <div style={{height:8,overflow:'hidden',borderRadius:99,background:'rgba(255,255,255,.12)'}}>
                  <div style={{height:'100%',width:Math.min(100,Math.max(0,progress))+'%',borderRadius:99,background:'linear-gradient(90deg,#8173b0,#d6c9ef)',transition:'width .25s ease'}}/>
                </div>
              </div>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginTop:16,paddingTop:14,borderTop:'1px solid rgba(255,255,255,.1)'}}>
                <div style={{minWidth:0}}>
                  <small style={{display:'block',fontSize:9,color:'rgba(255,255,255,.58)',letterSpacing:'.08em'}}>RENOUVELLEMENT QUOTIDIEN</small>
                  <b style={{display:'block',fontSize:12,color:'#fff',marginTop:4}}>{nextRenewalText} · Paris</b>
                </div>
                <strong className="quiz-countdown" style={{padding:'10px 13px',borderRadius:13,fontSize:17,color:'#ded5f2',background:'rgba(142,126,185,.14)',border:'1px solid rgba(190,174,230,.22)',fontVariantNumeric:'tabular-nums'}}>{countdownText}</strong>
              </div>
            </section>
          )}
          <div className="quiz-list" style={kind === 'vip' ? {display:'grid',gap:10} : undefined}>
            {quizzes.map(quiz => <button key={quiz.id} className="quiz-row" disabled={quiz.done} onClick={() => { setAnswerResult(null); setSelected(quiz); setAnswer(null); }} style={kind === 'vip' ? {borderRadius:18,border:'1px solid rgba(190,145,235,.17)',background:'linear-gradient(120deg,rgba(43,27,58,.92),rgba(22,17,32,.96))',padding:'15px 14px',boxShadow:'0 6px 18px rgba(0,0,0,.12)'} : undefined}>
              <div className="q-badge" style={kind === 'vip' ? {background:'rgba(157,91,210,.17)',color:'#d8adff',border:'1px solid rgba(194,145,235,.16)'} : undefined}><Star size={18} /></div><div><b>{quiz.title}</b><small>{quiz.question}</small></div>
              {quiz.done ? <CheckCircle2 className="done" /> : <ChevronRight style={kind === 'vip' ? {color:'#c99bea'} : undefined} />}
            </button>)}
          </div>
          {!quizzes.length && <p className="empty">{demo ? 'Connecte-toi via Telegram pour charger les quiz.' : 'Tu as terminé les quiz disponibles pour aujourd’hui. De nouvelles questions seront proposées à minuit (heure de Paris).'}</p>}
        </>}
      </>}

      {tab === 'wallet' && <>
        <div className="page-title">
          <span className="eyebrow">TES RÉCOMPENSES</span>
          <h1>Mon wallet</h1>
          <p>Retrouve ton solde, tes points et toutes tes opérations au même endroit.</p>
        </div>

        <section style={{ position: 'relative', overflow: 'hidden', margin: '18px 0 14px', padding: '23px 20px 18px', borderRadius: 25, background: 'radial-gradient(circle at 88% 8%, rgba(205,154,255,.24), transparent 34%), linear-gradient(145deg, #492174 0%, #2d1948 54%, #191323 100%)', border: '1px solid rgba(205,164,255,.38)', boxShadow: '0 18px 42px rgba(12,5,24,.34), inset 0 1px 0 rgba(255,255,255,.10)' }}>
          <div aria-hidden="true" style={{ position: 'absolute', width: 190, height: 190, borderRadius: '50%', right: -75, top: -95, background: 'rgba(207,151,255,.13)', filter: 'blur(2px)' }} />
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <span style={{ display: 'block', color: 'rgba(255,255,255,.72)', fontSize: 11, fontWeight: 800, letterSpacing: '.12em' }}>MON SOLDE</span>
              <strong style={{ display: 'block', marginTop: 8, color: '#fff', fontSize: 'clamp(36px, 8vw, 48px)', lineHeight: 1.04, letterSpacing: '-.05em', fontWeight: 850, fontVariantNumeric: 'tabular-nums', textShadow: '0 3px 18px rgba(0,0,0,.18)' }}>{Number(wallet?.balance_eur ?? user.balance_eur ?? 0).toFixed(2).replace('.', ',')} €</strong>
            </div>
            <div style={{ width: 54, height: 54, flex: '0 0 54px', display: 'grid', placeItems: 'center', borderRadius: 18, background: 'linear-gradient(145deg, rgba(255,255,255,.20), rgba(255,255,255,.07))', border: '1px solid rgba(255,255,255,.16)', color: '#f4ddff', boxShadow: '0 8px 22px rgba(0,0,0,.15)' }}><Wallet size={27} /></div>
          </div>
          <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 21, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,.15)' }}>
            <span style={{ color: 'rgba(255,255,255,.86)', fontSize: 13, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 7 }}><Coins size={16} /> {wallet?.points ?? user.points} points</span>
            <span style={{ color: 'rgba(255,255,255,.72)', fontSize: 12 }}>Seuil de retrait : 2 000 €</span>
          </div>
        </section>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginBottom: 13 }}>
          <div style={{ padding: '14px 13px', borderRadius: 17, background: 'linear-gradient(145deg, rgba(160,91,224,.15), rgba(31,24,48,.8))', border: '1px solid rgba(180,126,230,.24)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: '#cda7f5', fontSize: 11, fontWeight: 700, letterSpacing: '.04em' }}><Coins size={16} /> MES POINTS</div>
            <strong style={{ display: 'block', marginTop: 7, fontSize: 23, color: '#fff', fontVariantNumeric: 'tabular-nums' }}>{wallet?.points ?? user.points}</strong>
            <small style={{ color: 'rgba(235,225,245,.65)', fontSize: 11 }}>Points disponibles</small>
          </div>
          <div style={{ padding: '14px 13px', borderRadius: 17, background: 'linear-gradient(145deg, rgba(68,190,145,.12), rgba(24,35,42,.8))', border: '1px solid rgba(86,210,165,.23)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, color: '#78dfb6', fontSize: 11, fontWeight: 700, letterSpacing: '.04em' }}><RefreshCw size={15} /> CONVERSION</div>
            <strong style={{ display: 'block', marginTop: 7, fontSize: 23, color: '#fff' }}>{conversionReward.toFixed(2).replace('.', ',')} €</strong>
            <small style={{ color: 'rgba(235,245,240,.65)', fontSize: 11 }}>{pointsPerConversion} points</small>
          </div>
        </div>

        <div style={{ margin: '0 0 13px', padding: '16px', borderRadius: 18, background: 'linear-gradient(135deg, rgba(42,180,132,.12), rgba(24,42,43,.52))', border: '1px solid rgba(80,205,158,.28)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 7, color: '#8de5bf' }}><RefreshCw size={18} /><b style={{ fontSize: 14, color: '#f5f0fa' }}>Conversion automatique des points</b></div>
          <p style={{ margin: 0, color: 'rgba(245,240,250,.78)', fontSize: 13, lineHeight: 1.55 }}>Chaque tranche de <b style={{ color: '#fff' }}>{pointsPerConversion} points</b> est automatiquement convertie en <b style={{ color: '#fff' }}>{conversionReward.toFixed(2).replace('.', ',')} €</b> et créditée dans ton portefeuille. Les points restants sont conservés.</p>
        </div>

        <div className="notice-box" style={{ marginBottom: 14, borderRadius: 18, padding: '15px 16px' }}>
          <Lock size={19} />
          <div><b>Retrait à partir de {minimumWithdrawal.toLocaleString('fr-FR')} €</b><small>{withdrawalsEnabled ? `Disponible : ${walletAvailable.toFixed(2).replace('.', ',')} €. La demande sera vérifiée avant tout paiement réel.` : 'Les demandes de retrait ne sont pas encore activées. Ton solde reste comptabilisé.'}</small></div>
        </div>

        {withdrawalsEnabled && <div className="apply-card" style={{ padding: 19, borderRadius: 23, marginBottom: 22, background: 'linear-gradient(150deg, rgba(46,31,66,.96), rgba(25,20,36,.98))', border: '1px solid rgba(190,145,235,.25)', boxShadow: '0 14px 34px rgba(0,0,0,.20), inset 0 1px 0 rgba(255,255,255,.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 17 }}><div style={{ width: 42, height: 42, borderRadius: 14, display: 'grid', placeItems: 'center', background: 'linear-gradient(145deg, rgba(190,128,255,.25), rgba(127,75,180,.12))', border: '1px solid rgba(202,151,255,.22)', color: '#e2c5ff' }}><ArrowUpRight size={21} /></div><div style={{ flex: 1 }}><b style={{ display: 'block', fontSize: 16, letterSpacing: '-.02em' }}>Demander un retrait</b><small style={{ display: 'block', marginTop: 3, opacity: .68 }}>Prépare ta demande en quelques étapes</small></div><span style={{ padding: '5px 8px', borderRadius: 20, background: 'rgba(112,223,176,.10)', border: '1px solid rgba(112,223,176,.18)', color: '#8de5bf', fontSize: 10, fontWeight: 800 }}>SÉCURISÉ</span></div>
          <label style={{ display: 'block', marginBottom: 6, fontSize: 12, fontWeight: 650, opacity: .78 }}>Montant souhaité</label>
          <input style={{ width: '100%', boxSizing: 'border-box', minHeight: 49, padding: '13px 14px', borderRadius: 13, border: '1px solid rgba(198,158,235,.24)', background: 'rgba(10,8,18,.38)', color: '#fff', outline: 'none', fontSize: 16, fontWeight: 650 }} type="number" min={minimumWithdrawal} max={walletAvailable} step="0.01" inputMode="decimal" value={withdrawAmount} onChange={event => setWithdrawAmount(event.target.value)} placeholder={`Minimum ${minimumWithdrawal.toLocaleString('fr-FR')} €`} />
          <small style={{ display: 'block', marginTop: 6, opacity: .65 }}>Montant maximum : {walletAvailable.toFixed(2).replace('.', ',')} € · Les points ne sont pas retirables directement.</small>
          <label style={{ display: 'block', margin: '12px 0 6px', fontSize: 12, fontWeight: 650, opacity: .78 }}>Moyen de paiement</label>
          <select style={{ width: '100%', boxSizing: 'border-box', minHeight: 49, padding: '12px 14px', borderRadius: 13, border: '1px solid rgba(198,158,235,.24)', background: '#21182e', color: '#fff', fontSize: 14 }} value={withdrawMethod} onChange={event => { setWithdrawMethod(event.target.value); setWithdrawDestination(''); }}>
            <option value="">Choisir un moyen de paiement</option><option value="IBAN">Virement bancaire (IBAN)</option><option value="PayPal">PayPal</option>
          </select>
          <label style={{ display: 'block', margin: '12px 0 6px', fontSize: 12, fontWeight: 650, opacity: .78 }}>Coordonnées de paiement</label>
          <input style={{ width: '100%', boxSizing: 'border-box', minHeight: 49, padding: '13px 14px', borderRadius: 13, border: '1px solid rgba(198,158,235,.24)', background: 'rgba(10,8,18,.38)', color: '#fff', outline: 'none', fontSize: 14 }} value={withdrawDestination} onChange={event => setWithdrawDestination(event.target.value)} placeholder={withdrawMethod === 'IBAN' ? 'Saisis ton IBAN' : withdrawMethod === 'PayPal' ? 'Adresse e-mail PayPal' : 'Coordonnées de paiement'} type={withdrawMethod === 'PayPal' ? 'email' : 'text'} autoComplete={withdrawMethod === 'IBAN' ? 'off' : 'email'} />
          <button className="primary" style={{ width: '100%', minHeight: 50, marginTop: 17, borderRadius: 14, fontSize: 14, fontWeight: 800, letterSpacing: '.01em', boxShadow: '0 9px 22px rgba(130,76,184,.24)' }} disabled={busy || !withdrawalsEnabled || walletAvailable < minimumWithdrawal} onClick={requestWithdrawal}>{busy ? 'Envoi…' : 'Vérifier et envoyer la demande'}</button>
          <small style={{ display: 'block', marginTop: 9, opacity: .62, lineHeight: 1.45 }}>Le montant est débité du solde disponible uniquement si le serveur accepte la demande. En cas de refus administratif, le remboursement est enregistré dans ton historique.</small>
        </div>}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, margin: '23px 0 10px' }}>
          <div><span className="eyebrow">ACTIVITÉ DU COMPTE</span><h3 className="subhead" style={{ margin: '3px 0 0' }}>Historique complet</h3></div>
          <span style={{ padding: '5px 9px', borderRadius: 20, background: 'rgba(176,125,229,.13)', color: '#d5b2f6', fontSize: 11, fontWeight: 700 }}>{walletActivity.length} mouvement(s)</span>
        </div>
        <div style={{ display: 'flex', gap: 7, overflowX: 'auto', paddingBottom: 10, marginBottom: 5 }}>
          {[
            ['all', 'Tout'], ['euros', 'Euros'], ['points', 'Points'],
            ['commissions', 'Commissions'], ['withdrawals', 'Retraits']
          ].map(([value, label]) => (
            <button key={value} type="button" onClick={() => setWalletFilter(value)}
              style={{ flex: '0 0 auto', border: walletFilter === value ? '1px solid rgba(202,151,255,.65)' : '1px solid rgba(190,165,220,.15)',
                borderRadius: 20, padding: '8px 12px', background: walletFilter === value ? 'rgba(176,125,229,.22)' : 'rgba(255,255,255,.035)',
                color: walletFilter === value ? '#ead7ff' : 'rgba(245,238,250,.72)', fontSize: 12, fontWeight: 700 }}>
              {label}
            </button>
          ))}
        </div>
        <div style={{ padding: '3px 14px', borderRadius: 19, background: 'rgba(255,255,255,.025)', border: '1px solid rgba(190,165,220,.12)' }}>
          {filteredWalletActivity.length ? filteredWalletActivity.map((entry, index) => {
            const isPoints = entry.activityType === 'points';
            const amount = entry.activityAmount;
            const positive = amount >= 0;
            const dateLabel = entry.date ? new Date(entry.date).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date indisponible';
            return <div className="history" key={entry.activityId} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '14px 0', borderBottom: index === filteredWalletActivity.length - 1 ? 0 : '1px solid rgba(220,205,235,.09)' }}>
              <span style={{ width: 36, height: 36, flex: '0 0 36px', borderRadius: 12, display: 'grid', placeItems: 'center',
                background: positive ? 'rgba(65,205,150,.12)' : 'rgba(235,115,130,.12)', color: positive ? '#70dfb0' : '#f19aa7' }}>
                {isPoints ? <Star size={17} /> : positive ? <ArrowUpRight size={17} /> : <ArrowUpRight size={17} style={{ transform: 'rotate(90deg)' }} />}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: 'block', fontSize: 13, lineHeight: 1.4 }}>{entry.note || entry.kind || 'Opération'}</b>
                <small style={{ display: 'block', marginTop: 4, opacity: .62, fontSize: 11 }}>{dateLabel}</small>
              </span>
              <strong style={{ whiteSpace: 'nowrap', fontSize: 13, color: positive ? '#70dfb0' : '#f19aa7', fontVariantNumeric: 'tabular-nums' }}>
                {positive ? '+' : ''}{isPoints ? `${amount.toLocaleString('fr-FR')} pts` : `${amount.toFixed(2).replace('.', ',')} €`}
              </strong>
            </div>;
          }) : <div className="empty" style={{ padding: '20px 4px' }}>Aucun mouvement dans cette catégorie pour le moment.</div>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '22px 0 10px' }}>
          <Clock3 size={17} color="#c9a0f1" /><h3 className="subhead" style={{ margin: 0 }}>Suivi des demandes de retrait</h3>
        </div>
        <div style={{ padding: '3px 14px', borderRadius: 19, background: 'rgba(255,255,255,.025)', border: '1px solid rgba(190,165,220,.12)' }}>
          {wallet?.withdrawals?.length ? wallet.withdrawals.map((item, index) => {
            const statusLabels = { pending: 'En attente', approved: 'Approuvé', paid: 'Payé', rejected: 'Refusé' };
            const statusColors = { pending: '#e8c879', approved: '#8ec8ff', paid: '#70dfb0', rejected: '#f19aa7' };
            return <div className="history" key={item.id || index} style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '14px 0', borderBottom: index === wallet.withdrawals.length - 1 ? 0 : '1px solid rgba(220,205,235,.09)' }}>
              <span style={{ width: 36, height: 36, flex: '0 0 36px', borderRadius: 12, display: 'grid', placeItems: 'center', background: 'rgba(177,135,230,.13)', color: '#d4b0fa' }}><Clock3 size={17} /></span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <b style={{ display: 'block', fontSize: 13 }}>Retrait #{item.id} · {statusLabels[item.status] || item.status}</b>
                <small style={{ display: 'block', marginTop: 4, opacity: .62, fontSize: 11 }}>{item.date ? new Date(item.date).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : 'Date indisponible'} · {item.method === 'iban' ? 'Virement bancaire' : item.method}</small>
              </span>
              <strong style={{ whiteSpace: 'nowrap', fontSize: 13, color: statusColors[item.status] || '#e5d1f7' }}>{Number(item.amount_eur || 0).toFixed(2).replace('.', ',')} €</strong>
            </div>;
          }) : <div className="empty" style={{ padding: '20px 4px' }}>Aucune demande de retrait pour le moment.</div>}
        </div>
      </>}

      {tab === 'referral' && <>
        <div className="page-title"><span className="eyebrow">FAIS GRANDIR LA COMMUNAUTÉ</span><h1>Inviter des amis</h1><p>Partage ton invitation et retrouve ici les inscriptions liées à ton code.</p></div>

        <section style={{position:'relative',overflow:'hidden',padding:'22px 18px',borderRadius:24,background:'radial-gradient(circle at 88% 0%,rgba(95,220,174,.18),transparent 38%),linear-gradient(145deg,#302047 0%,#21172f 58%,#17121f 100%)',border:'1px solid rgba(174,139,211,.30)',boxShadow:'0 16px 38px rgba(0,0,0,.22)',marginBottom:14}}>
          <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:14}}>
            <span style={{width:48,height:48,flexShrink:0,borderRadius:16,display:'grid',placeItems:'center',background:'linear-gradient(145deg,#9b72d5,#68429a)',color:'#fff',boxShadow:'0 8px 22px rgba(130,85,190,.25)'}}><Users size={24}/></span>
            <div style={{minWidth:0}}><small style={{display:'block',fontSize:10,letterSpacing:1.4,color:'#d8c0f2',fontWeight:800}}>INVITATION PERSONNELLE</small><h2 style={{fontSize:19,lineHeight:1.2,margin:'4px 0 0'}}>Invite tes amis sur Cache Radar</h2></div>
          </div>
          <p style={{fontSize:12,lineHeight:1.6,color:'rgba(255,255,255,.72)',margin:'0 0 17px'}}>Envoie ton code à tes proches. Tu pourras suivre les inscriptions et les éventuels bonus réellement attribués depuis ton tableau de bord.</p>
          <div style={{padding:14,borderRadius:16,background:'rgba(8,6,14,.30)',border:'1px solid rgba(255,255,255,.10)'}}>
            <small style={{display:'block',fontSize:9,letterSpacing:1.5,fontWeight:800,color:'rgba(255,255,255,.62)'}}>TON CODE DE PARRAINAGE</small>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginTop:7}}>
              <strong style={{fontSize:25,letterSpacing:'.10em',color:'#fff',overflowWrap:'anywhere'}}>{user.referral_code || '—'}</strong>
              <button type="button" onClick={copyReferralCode} style={{flexShrink:0,display:'inline-flex',alignItems:'center',gap:7,padding:'10px 12px',borderRadius:12,border:'1px solid rgba(211,185,240,.25)',background:'rgba(174,132,220,.16)',color:'#f1e4ff',fontWeight:750,fontSize:11}}><Copy size={15}/> Copier</button>
            </div>
          </div>
          <button type="button" className="share" onClick={shareReferral} style={{width:'100%',minHeight:49,marginTop:12,borderRadius:14,display:'flex',alignItems:'center',justifyContent:'center',gap:9,fontWeight:800,boxShadow:'0 9px 22px rgba(66,180,132,.16)'}}>Inviter sur Telegram <ArrowUpRight size={17}/></button>
        </section>

        <section className="apply-card" style={{padding:17,borderRadius:20,background:'linear-gradient(145deg,rgba(49,37,66,.92),rgba(27,22,37,.96))',border:'1px solid rgba(190,155,220,.20)',boxShadow:'0 12px 28px rgba(0,0,0,.16)'}}>
          <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:11}}><span style={{width:36,height:36,borderRadius:12,display:'grid',placeItems:'center',background:'rgba(174,132,220,.15)',color:'#dfc2ff'}}><Gift size={18}/></span><div><b style={{display:'block',fontSize:14}}>Tu as reçu un code ?</b><small style={{opacity:.68,fontSize:11}}>Ajoute-le ici pour associer ton parrainage.</small></div></div>
          <input value={refCode} onChange={event => setRefCode(event.target.value.toUpperCase())} placeholder="Saisis le code de ton parrain" style={{width:'100%',boxSizing:'border-box',minHeight:47,padding:'12px 13px',borderRadius:12,border:'1px solid rgba(198,158,235,.24)',background:'rgba(10,8,18,.38)',color:'#fff',outline:'none',fontSize:14,letterSpacing:'.04em'}} />
          <button type="button" className="primary" disabled={busy} onClick={applyReferral} style={{width:'100%',minHeight:46,marginTop:10,borderRadius:13,fontWeight:800}}>{busy ? 'Validation…' : 'Valider le code'}</button>
        </section>

        <section style={{marginTop:19}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,marginBottom:10}}>
            <div><small style={{fontSize:9,letterSpacing:1.3,fontWeight:800,opacity:.58}}>TES RÉSULTATS</small><h3 style={{fontSize:16,margin:'3px 0 0'}}>Mon réseau d'amis</h3></div>
            <button type="button" onClick={loadFriendsReferralDashboard} disabled={friendsReferralLoading || demo} style={{border:'1px solid rgba(190,155,220,.22)',borderRadius:11,padding:'8px 10px',background:'rgba(255,255,255,.045)',color:'inherit',fontSize:11,fontWeight:700,opacity:.85}}>{friendsReferralLoading ? 'Chargement…' : '↻ Actualiser'}</button>
          </div>
          {demo ? <p className="fineprint">Ouvre l'application depuis Telegram pour consulter tes statistiques réelles.</p>
          : friendsReferralError ? <p className="fineprint" style={{color:'#ffb0a5'}}>{friendsReferralError}</p>
          : friendsReferralLoading && !friendsReferralData ? <p className="fineprint">Chargement de tes invitations…</p>
          : friendsReferralData ? <>
            <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:9}}>
              <div style={{padding:15,borderRadius:17,background:'linear-gradient(145deg,rgba(115,82,151,.24),rgba(49,36,67,.48))',border:'1px solid rgba(190,155,220,.19)'}}><small style={{display:'block',fontSize:9,letterSpacing:1,fontWeight:800,opacity:.66}}>AMIS INSCRITS</small><strong style={{display:'block',fontSize:27,marginTop:5}}>{friendsReferralData.referrals_count ?? 0}</strong></div>
              <div style={{padding:15,borderRadius:17,background:'linear-gradient(145deg,rgba(68,160,125,.17),rgba(35,67,57,.28))',border:'1px solid rgba(112,223,176,.17)'}}><small style={{display:'block',fontSize:9,letterSpacing:1,fontWeight:800,opacity:.66}}>BONUS ATTRIBUÉS</small><strong style={{display:'block',fontSize:25,marginTop:5,color:'#80e0b2'}}>{Number(friendsReferralData.bonus_total_eur || 0).toFixed(2).replace('.',',')} €</strong></div>
            </div>
            <div style={{marginTop:9,padding:'13px 14px',borderRadius:15,background:'rgba(255,255,255,.035)',border:'1px solid rgba(255,255,255,.075)',display:'grid',gap:9}}>
              <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:12}}><span style={{opacity:.7}}>Bonus parrain</span><b>{Number(friendsReferralData.referrer_bonus_eur || 0).toFixed(2).replace('.',',')} €</b></div>
              <div style={{display:'flex',justifyContent:'space-between',gap:8,fontSize:12}}><span style={{opacity:.7}}>Bonus nouvel ami</span><b>{Number(friendsReferralData.new_member_bonus_eur || 0).toFixed(2).replace('.',',')} €</b></div>
            </div>
            <section style={{marginTop:18}}>
              <h3 style={{fontSize:14,margin:'0 0 10px'}}>Évolution des invitations · 6 mois</h3>
              {Array.isArray(friendsReferralData.evolution) && friendsReferralData.evolution.length ? <div style={{display:'grid',gap:10,padding:14,borderRadius:16,background:'rgba(255,255,255,.035)',border:'1px solid rgba(255,255,255,.07)'}}>
                {friendsReferralData.evolution.map(month => {
                  const maxReferrals = Math.max(1,...friendsReferralData.evolution.map(item => Number(item.referrals || 0)));
                  const label = new Date(`${month.month}-02T12:00:00`).toLocaleDateString('fr-FR',{month:'short',year:'2-digit'});
                  return <div key={month.month} style={{display:'grid',gridTemplateColumns:'54px 1fr auto',alignItems:'center',gap:8,fontSize:11}}>
                    <span style={{opacity:.7,textTransform:'capitalize'}}>{label}</span>
                    <div style={{height:7,borderRadius:99,background:'rgba(255,255,255,.09)',overflow:'hidden'}}><div style={{height:'100%',width:`${Math.max(0,Number(month.referrals || 0)/maxReferrals*100)}%`,background:'linear-gradient(90deg,#45c89a,#91e6bd)',borderRadius:99}} /></div>
                    <b>{Number(month.referrals || 0)}</b>
                  </div>;
                })}
                <div style={{fontSize:11,opacity:.72,paddingTop:8,borderTop:'1px solid rgba(255,255,255,.08)'}}>Bonus sur la période : {friendsReferralData.evolution.reduce((sum,item)=>sum+Number(item.bonus_eur || 0),0).toFixed(2).replace('.',',')} €</div>
              </div> : <p className="fineprint">L'évolution apparaîtra au fil des inscriptions et des bonus.</p>}
            </section>
            <section style={{marginTop:18}}>
              <h3 style={{fontSize:14,margin:'0 0 9px'}}>Mes derniers amis inscrits</h3>
              {Array.isArray(friendsReferralData.referrals) && friendsReferralData.referrals.length ? <div style={{display:'grid',gap:7}}>
                {friendsReferralData.referrals.slice(0,10).map((member,index) => <div key={`${member.joined_at || 'friend'}-${index}`} className="settings-row" style={{margin:0,borderRadius:13,padding:'11px 12px'}}>
                  <span style={{minWidth:0,overflow:'hidden',textOverflow:'ellipsis'}}>{member.name}<small style={{display:'block',opacity:.65}}>{member.joined_at ? new Date(member.joined_at).toLocaleDateString('fr-FR') : 'Date inconnue'}</small></span>
                  <b style={{fontSize:10,whiteSpace:'nowrap'}}>{member.vip ? 'VIP' : member.partner ? 'PARTENAIRE' : 'MEMBRE'}</b>
                </div>)}
              </div> : <p className="fineprint">Aucun ami inscrit pour le moment.</p>}
            </section>
          </> : <p className="fineprint">Le tableau de bord apparaîtra ici.</p>}
        </section>
      </>}

      {tab === 'partner' && <>
        <div className="page-title"><span className="eyebrow">PROGRAMME PARTENAIRE</span><h1>Devenir partenaire</h1><p>Développe ton réseau et suis tes récompenses.</p></div>
        <section style={{position:'relative',overflow:'hidden',padding:'22px 18px',borderRadius:24,background:'radial-gradient(circle at 85% 0%,rgba(168,85,247,.25),transparent 42%),linear-gradient(145deg,#211333 0%,#171020 58%,#100d18 100%)',border:'1px solid rgba(192,132,252,.38)',boxShadow:'0 16px 38px rgba(0,0,0,.24)'}}>
          <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:16}}>
            <span style={{width:48,height:48,flexShrink:0,borderRadius:16,display:'grid',placeItems:'center',background:'linear-gradient(145deg,#a855f7,#6d28d9)',color:'#fff',boxShadow:'0 8px 22px rgba(168,85,247,.28)'}}><ShieldCheck size={25}/></span>
            <div style={{minWidth:0}}><small style={{display:'block',fontSize:9,letterSpacing:1.6,color:'#d8b4fe',fontWeight:800}}>CACHE RADAR · AMBASSADEURS</small><h2 style={{fontSize:20,lineHeight:1.2,margin:'4px 0 0'}}>Rejoins le programme partenaire</h2></div>
          </div>
          <p style={{fontSize:13,lineHeight:1.65,color:'rgba(255,255,255,.72)',margin:'0 0 17px'}}>Développe ton réseau autour de Cache Radar et retrouve tes filleuls, tes commissions et tes résultats dans un espace dédié après validation de ta candidature.</p>
          <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:9}}>
            {[['🔗','Lien personnel','Partage ton lien de parrainage'],['📊','Suivi du réseau','Consulte tes inscriptions'],['💶','Commissions','Retrouve les gains enregistrés'],['🛡️','Espace dédié','Un tableau de bord partenaire']].map(([icon,title,description])=><div key={title} style={{padding:'11px 10px',borderRadius:14,background:'rgba(255,255,255,.055)',border:'1px solid rgba(255,255,255,.08)',minWidth:0}}><div style={{fontSize:18,marginBottom:6}}>{icon}</div><b style={{display:'block',fontSize:12}}>{title}</b><small style={{display:'block',fontSize:10,lineHeight:1.45,color:'rgba(255,255,255,.58)',marginTop:3}}>{description}</small></div>)}
          </div>
        </section>
        <section style={{marginTop:13,padding:'16px 15px',borderRadius:18,background:'linear-gradient(145deg,rgba(168,85,247,.12),rgba(255,255,255,.025))',border:'1px solid rgba(192,132,252,.22)'}}>
          <div style={{display:'flex',alignItems:'center',gap:9,marginBottom:12}}>
            <span style={{width:34,height:34,borderRadius:11,display:'grid',placeItems:'center',background:'rgba(168,85,247,.16)',color:'#d8b4fe'}}>💜</span>
            <div><small style={{display:'block',fontSize:9,letterSpacing:1.2,color:'#d8b4fe',fontWeight:800}}>TES AVANTAGES</small><b style={{fontSize:14}}>Ce que tu gagnes comme partenaire</b></div>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:9}}>
            <div style={{padding:'12px 11px',borderRadius:14,background:'rgba(255,255,255,.055)',border:'1px solid rgba(255,255,255,.08)'}}>
              <div style={{fontSize:21,fontWeight:850,color:'#d8b4fe'}}>50 %</div>
              <b style={{display:'block',fontSize:12,marginTop:3}}>Commission partenaire</b>
              <small style={{display:'block',fontSize:10,lineHeight:1.45,color:'rgba(255,255,255,.62)',marginTop:4}}>Sur les opérations éligibles prévues par le programme.</small>
            </div>
            <div style={{padding:'12px 11px',borderRadius:14,background:'rgba(255,255,255,.055)',border:'1px solid rgba(255,255,255,.08)'}}>
              <div style={{fontSize:21,fontWeight:850,color:'#d8b4fe'}}>10 %</div>
              <b style={{display:'block',fontSize:12,marginTop:3}}>Commission de parrainage</b>
              <small style={{display:'block',fontSize:10,lineHeight:1.45,color:'rgba(255,255,255,.62)',marginTop:4}}>Selon les conditions et opérations éligibles.</small>
            </div>
            <div style={{padding:'12px 11px',borderRadius:14,background:'rgba(255,255,255,.055)',border:'1px solid rgba(255,255,255,.08)'}}>
              <div style={{fontSize:21,fontWeight:850,color:'#8ce4ba'}}>50 €</div>
              <b style={{display:'block',fontSize:12,marginTop:3}}>Bonus de parrainage</b>
              <small style={{display:'block',fontSize:10,lineHeight:1.45,color:'rgba(255,255,255,.62)',marginTop:4}}>Pour chaque parrainage qui remplit les conditions du programme.</small>
            </div>
            <div style={{padding:'12px 11px',borderRadius:14,background:'rgba(255,255,255,.055)',border:'1px solid rgba(255,255,255,.08)'}}>
              <div style={{fontSize:21,fontWeight:850,color:'#d8b4fe'}}>📊</div>
              <b style={{display:'block',fontSize:12,marginTop:3}}>Suivi de tes résultats</b>
              <small style={{display:'block',fontSize:10,lineHeight:1.45,color:'rgba(255,255,255,.62)',marginTop:4}}>Lien personnel, filleuls, commissions et bonus dans ton espace dédié.</small>
            </div>
          </div>
          <p style={{fontSize:10,lineHeight:1.5,color:'rgba(255,255,255,.48)',margin:'11px 1px 0'}}>Candidature soumise à validation. Les commissions et bonus sont crédités uniquement lorsque les conditions du programme sont remplies.</p>
        </section>
        {partnerData?.partner_status === 'approved' ? <>
          <section style={{position:'relative',overflow:'hidden',padding:'20px 18px',borderRadius:22,background:'linear-gradient(135deg,#17131f 0%,#28203a 52%,#15131b 100%)',border:'1px solid rgba(211,177,255,.24)',boxShadow:'0 14px 36px rgba(0,0,0,.22)'}}>
            <div style={{position:'absolute',right:-28,top:-38,width:145,height:145,borderRadius:'50%',background:'radial-gradient(circle,rgba(190,145,255,.22),transparent 68%)',pointerEvents:'none'}} />
            <div style={{display:'flex',alignItems:'center',gap:9,marginBottom:15}}>
              <span style={{width:38,height:38,borderRadius:13,display:'grid',placeItems:'center',background:'rgba(193,153,255,.15)',color:'#d9b8ff'}}><Crown size={20}/></span>
              <span><small style={{display:'block',letterSpacing:1.4,fontSize:9,opacity:.7}}>CACHE RADAR · RÉSEAU</small><b style={{fontSize:15}}>Espace partenaire</b></span>
              <span style={{marginLeft:'auto',fontSize:9,fontWeight:800,letterSpacing:.7,color:'#8ce4ba',padding:'6px 9px',borderRadius:99,background:'rgba(112,223,168,.12)',border:'1px solid rgba(112,223,168,.2)'}}>ACTIF ✓</span>
            </div>
            <small style={{display:'block',opacity:.68,fontSize:10,marginBottom:5}}>GAINS CUMULÉS</small>
            <strong style={{display:'block',fontSize:34,lineHeight:1.1,letterSpacing:-1,color:'#f0dcff',fontVariantNumeric:'tabular-nums'}}>{Number(partnerData.referral_gains_total_eur || 0).toFixed(2).replace('.', ',')} €</strong>
            <div style={{display:'flex',alignItems:'center',gap:7,marginTop:12,fontSize:11,opacity:.8}}><ShieldCheck size={14}/> Ton compte partenaire est activé.</div>
          </section>

          <section style={{marginTop:13,padding:15,borderRadius:18,background:'rgba(255,255,255,.035)',border:'1px solid rgba(190,165,220,.13)'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginBottom:10}}>
              <div><small style={{display:'block',fontSize:9,letterSpacing:1,opacity:.6}}>TON LIEN PERSONNEL</small><b style={{fontSize:13}}>Développe ton réseau</b></div>
              <span style={{color:'#d7b4ff'}}><Users size={19}/></span>
            </div>
            <div style={{fontSize:12,overflowWrap:'anywhere',opacity:.82,padding:'10px 11px',borderRadius:11,background:'rgba(0,0,0,.18)'}}>{partnerData.referral_link || (BOT_USERNAME ? `https://t.me/${BOT_USERNAME}?start=${partnerData.referral_code}` : partnerData.referral_code)}</div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginTop:9}}>
              <button onClick={() => { const link = partnerData.referral_link || `https://t.me/${BOT_USERNAME}?start=${partnerData.referral_code}`; navigator.clipboard?.writeText(link).then(() => flash('Lien partenaire copié !')).catch(() => flash(link)); }} style={{display:'flex',alignItems:'center',justifyContent:'center',gap:7}}><Copy size={15}/> Copier le lien</button>
              <button className="share" style={{margin:0,display:'flex',alignItems:'center',justifyContent:'center',gap:7}} onClick={() => { const link = partnerData.referral_link || `https://t.me/${BOT_USERNAME}?start=${partnerData.referral_code}`; const share = 'https://t.me/share/url?url=' + encodeURIComponent(link); if (tg?.openTelegramLink) tg.openTelegramLink(share); else window.open(share,'_blank','noopener,noreferrer'); }}>Partager <ArrowUpRight size={15}/></button>
            </div>
          </section>

          <section style={{marginTop:17}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:9}}>
              <h3 style={{fontSize:15,margin:0}}>Vue d’ensemble</h3>
              <small style={{opacity:.55,fontSize:10}}>Données enregistrées</small>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:9}}>
              <div className="code-card" style={{margin:0}}><small>FILLEULS INSCRITS</small><strong>{partnerData.referrals_count ?? 0}</strong></div>
              <div className="code-card" style={{margin:0}}><small>COMMISSIONS</small><strong>{Number(partnerData.commission_total_eur || 0).toFixed(2).replace('.', ',')} €</strong></div>
              <div className="code-card" style={{margin:0}}><small>BONUS REÇUS</small><strong>{Number(partnerData.bonus_total_eur || 0).toFixed(2).replace('.', ',')} €</strong></div>
              <div className="code-card" style={{margin:0}}><small>GAINS CUMULÉS</small><strong style={{color:'#70dfa8'}}>{Number(partnerData.referral_gains_total_eur || 0).toFixed(2).replace('.', ',')} €</strong></div>
            </div>
          </section>

          <section style={{marginTop:17,padding:'13px 15px',borderRadius:16,background:'rgba(255,255,255,.025)',border:'1px solid rgba(190,165,220,.11)'}}>
            <h3 style={{fontSize:14,margin:'0 0 9px'}}>Conditions partenaire</h3>
            <div className="settings-row"><span>Taux de commission</span><b>{(Number(partnerData.commission_rate || 0) * 100).toLocaleString('fr-FR')} %</b></div>
            <div className="settings-row"><span>Bonus parrain</span><b>{Number(partnerData.referrer_bonus_eur || 0).toFixed(2).replace('.', ',')} €</b></div>
            <div className="settings-row"><span>Bonus nouveau filleul</span><b>{Number(partnerData.new_member_bonus_eur || 0).toFixed(2).replace('.', ',')} €</b></div>
          </section>

          <section style={{marginTop:18}}>
            <h3 style={{fontSize:15,margin:'0 0 9px'}}>Évolution du réseau · 6 mois</h3>
            {Array.isArray(partnerData.evolution) && partnerData.evolution.length ? (
              <div style={{display:'grid',gap:8,padding:14,borderRadius:16,background:'rgba(255,255,255,.025)',border:'1px solid rgba(190,165,220,.11)'}}>
                {partnerData.evolution.map((month) => {
                  const maxReferrals = Math.max(1, ...partnerData.evolution.map(item => Number(item.referrals || 0)));
                  const monthLabel = new Date(`${month.month}-02T12:00:00`).toLocaleDateString('fr-FR',{month:'short',year:'2-digit'});
                  return <div key={month.month} style={{display:'grid',gridTemplateColumns:'58px 1fr auto',alignItems:'center',gap:8,fontSize:11}}>
                    <span style={{opacity:.7,textTransform:'capitalize'}}>{monthLabel}</span>
                    <div style={{height:8,borderRadius:99,background:'rgba(255,255,255,.09)',overflow:'hidden'}}><div style={{height:'100%',width:`${Math.max(0,Number(month.referrals || 0)/maxReferrals*100)}%`,borderRadius:99,background:'linear-gradient(90deg,#9b72d5,#d8b8ff)'}} /></div>
                    <b>{Number(month.referrals || 0)} filleul{Number(month.referrals || 0)>1?'s':''}</b>
                  </div>;
                })}
                <div style={{fontSize:11,opacity:.75,display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap',paddingTop:8,borderTop:'1px solid rgba(255,255,255,.08)'}}>
                  <span>Commissions : {partnerData.evolution.reduce((sum,item)=>sum+Number(item.commission_eur||0),0).toFixed(2).replace('.',',')} €</span>
                  <span>Bonus : {partnerData.evolution.reduce((sum,item)=>sum+Number(item.bonus_eur||0),0).toFixed(2).replace('.',',')} €</span>
                </div>
              </div>
            ) : <p className="fineprint">L’évolution apparaîtra ici au fil des inscriptions et des gains.</p>}
          </section>

          <section style={{marginTop:18}}>
            <h3 style={{fontSize:15,margin:'0 0 9px'}}>Mes derniers filleuls</h3>
            {Array.isArray(partnerData.referrals) && partnerData.referrals.length ? (
              <div style={{display:'grid',gap:7}}>
                {partnerData.referrals.slice(0,10).map((member,index) => <div key={`${member.joined_at || 'member'}-${index}`} className="settings-row" style={{margin:0}}>
                  <span style={{minWidth:0,overflow:'hidden',textOverflow:'ellipsis'}}>{member.name}<small style={{display:'block',opacity:.65}}>{member.joined_at ? new Date(member.joined_at).toLocaleDateString('fr-FR') : 'Date inconnue'}</small></span>
                  <b style={{fontSize:10,whiteSpace:'nowrap'}}>{member.vip ? 'VIP' : member.partner ? 'PARTENAIRE' : 'MEMBRE'}</b>
                </div>)}
              </div>
            ) : <p className="fineprint">Aucun filleul inscrit pour le moment.</p>}
          </section>

          <section style={{marginTop:18,padding:15,borderRadius:18,background:'rgba(255,255,255,.025)',border:'1px solid rgba(190,165,220,.13)'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:10}}>
              <div><h3 style={{fontSize:15,margin:0}}>Historique des commissions</h3><small style={{display:'block',opacity:.6,marginTop:3}}>Opérations réellement enregistrées</small></div>
              <span style={{fontSize:11,opacity:.7}}>{partnerCommissions.length} affichée(s)</span>
            </div>
            <div style={{display:'flex',gap:7,marginBottom:12}}>
              {[
                ['all','Tout'],
                ['commission','Commissions'],
                ['bonus','Bonus']
              ].map(([value,label]) => <button key={value} type="button" onClick={() => setPartnerCommissionFilter(value)} style={{flex:1,padding:'8px 6px',borderRadius:10,border:partnerCommissionFilter===value?'1px solid #c9a6f5':'1px solid rgba(255,255,255,.12)',background:partnerCommissionFilter===value?'rgba(190,145,255,.17)':'rgba(255,255,255,.035)',color:'inherit',fontSize:11,fontWeight:700}}>{label}</button>)}
            </div>
            {partnerCommissionsError && <p role="alert" style={{fontSize:12,color:'#ff9a9a'}}>{partnerCommissionsError}</p>}
            {partnerCommissionsLoading && partnerCommissions.length===0 ? <p className="fineprint">Chargement de l'historique…</p> : null}
            {partnerCommissions.filter(item => partnerCommissionFilter==='all' || item.type===partnerCommissionFilter).length ? (
              <div style={{display:'grid',gap:8}}>
                {partnerCommissions.filter(item => partnerCommissionFilter==='all' || item.type===partnerCommissionFilter).map(item => (
                  <div key={item.id} style={{display:'flex',alignItems:'center',gap:10,padding:'11px 10px',borderRadius:12,background:'rgba(0,0,0,.15)',border:'1px solid rgba(255,255,255,.055)'}}>
                    <span style={{width:34,height:34,flexShrink:0,borderRadius:11,display:'grid',placeItems:'center',background:item.type==='bonus'?'rgba(255,194,104,.13)':'rgba(190,145,255,.14)',fontSize:17}}>{item.type==='bonus'?'🎁':'↗'}</span>
                    <span style={{minWidth:0,flex:1}}>
                      <b style={{display:'block',fontSize:12}}>{item.label || (item.type==='bonus'?'Bonus partenaire':'Commission partenaire')}</b>
                      <small style={{display:'block',fontSize:10,opacity:.65,overflowWrap:'anywhere'}}>{item.referral_name ? `Filleul : ${item.referral_name} · ` : ''}{item.created_at ? new Date(item.created_at).toLocaleString('fr-FR') : 'Date indisponible'}</small>
                      <small style={{display:'block',fontSize:10,opacity:.65}}>{item.status_label || 'Créditée au portefeuille'}</small>
                    </span>
                    <b style={{whiteSpace:'nowrap',fontSize:13,color:'#83e2b1'}}>+{Number(item.amount_eur||0).toFixed(2).replace('.',',')} €</b>
                  </div>
                ))}
              </div>
            ) : (!partnerCommissionsLoading && <p className="fineprint">{partnerCommissionFilter==='all' ? "Aucune commission ou aucun bonus enregistré pour le moment." : "Aucune opération dans cette catégorie."}</p>)}
            {partnerCommissionsHasMore && <button type="button" onClick={() => loadPartnerCommissions(false)} disabled={partnerCommissionsLoading} style={{width:'100%',marginTop:11}}>{partnerCommissionsLoading?'Chargement…':'Charger plus'}</button>}
            {!partnerCommissionsHasMore && partnerCommissions.length>0 && <small style={{display:'block',textAlign:'center',opacity:.5,marginTop:10}}>Fin de l'historique disponible</small>}
          </section>
        </> : <section style={{marginTop:14,padding:16,borderRadius:22,background:'linear-gradient(155deg,rgba(35,25,48,.98),rgba(20,16,29,.98))',border:'1px solid rgba(190,150,225,.2)',boxShadow:'0 12px 30px rgba(0,0,0,.18)'}}>
          <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:14}}>
            <span style={{width:40,height:40,flexShrink:0,borderRadius:13,display:'grid',placeItems:'center',background:partnerData?.application?.status==='pending'?'rgba(250,204,21,.14)':partnerData?.application?.status==='rejected'?'rgba(248,113,113,.13)':'rgba(168,85,247,.17)',color:partnerData?.application?.status==='pending'?'#facc15':partnerData?.application?.status==='rejected'?'#fca5a5':'#d8b4fe'}}>{partnerData?.application?.status==='pending'?'◷':partnerData?.application?.status==='rejected'?'!':'✦'}</span>
            <div style={{minWidth:0,flex:1}}>
              <small style={{display:'block',fontSize:9,letterSpacing:1.3,opacity:.62,fontWeight:800}}>CANDIDATURE PARTENAIRE</small>
              <b style={{display:'block',fontSize:17,marginTop:3}}>{partnerData?.application?.status === 'pending' ? 'Demande en cours d’examen' : partnerData?.application?.status === 'rejected' ? 'Une nouvelle candidature' : 'Présente ton projet'}</b>
            </div>
            <span style={{fontSize:9,fontWeight:800,letterSpacing:.5,padding:'6px 8px',borderRadius:99,background:partnerData?.application?.status==='pending'?'rgba(250,204,21,.12)':partnerData?.application?.status==='rejected'?'rgba(248,113,113,.12)':'rgba(168,85,247,.14)',color:partnerData?.application?.status==='pending'?'#fde68a':partnerData?.application?.status==='rejected'?'#fecaca':'#e9d5ff',whiteSpace:'nowrap'}}>{partnerData?.application?.status==='pending'?'EN ATTENTE':partnerData?.application?.status==='rejected'?'REFUSÉE':'OUVERTE'}</span>
          </div>
          {partnerData?.application?.status === 'pending' ? <div style={{padding:14,borderRadius:15,background:'rgba(250,204,21,.07)',border:'1px solid rgba(250,204,21,.16)'}}><p style={{fontSize:13,lineHeight:1.6,margin:0,color:'rgba(255,255,255,.78)'}}>Ta demande a bien été transmise. L’équipe administrative doit encore l’examiner. Tu retrouveras ici son statut après traitement.</p></div> : <>
            {partnerData?.application?.status === 'rejected' && <div style={{padding:12,borderRadius:14,marginBottom:13,background:'rgba(248,113,113,.07)',border:'1px solid rgba(248,113,113,.15)'}}><p style={{fontSize:12,lineHeight:1.55,margin:0,color:'#fecaca'}}>{partnerData.application.admin_note || 'Tu peux envoyer une nouvelle candidature.'}</p></div>}
            <label style={{display:'block',fontSize:12,fontWeight:700,marginBottom:8}}>Comment souhaites-tu faire connaître Cache Radar ?</label>
            <textarea value={partnerMessage} onChange={event => setPartnerMessage(event.target.value)} maxLength={1000} placeholder="Présente-toi, indique tes idées et les moyens que tu souhaites utiliser pour promouvoir Cache Radar…" rows={5} style={{display:'block',width:'100%',boxSizing:'border-box',resize:'vertical',minHeight:126,padding:14,borderRadius:15,background:'rgba(7,5,12,.55)',border:'1px solid rgba(192,132,252,.28)',color:'inherit',fontSize:13,lineHeight:1.55,outline:'none'}} />
            <div style={{display:'flex',justifyContent:'space-between',gap:8,alignItems:'center',margin:'7px 2px 13px'}}><small style={{fontSize:10,opacity:.55}}>1000 caractères maximum</small><small style={{fontSize:10,opacity:.65,fontVariantNumeric:'tabular-nums'}}>{partnerMessage.length}/1000</small></div>
            <button className="primary" disabled={partnerBusy || demo || !partnerMessage.trim()} onClick={applyPartner} style={{width:'100%',minHeight:54,borderRadius:15,display:'flex',alignItems:'center',justifyContent:'center',gap:9,fontWeight:800,letterSpacing:.1,boxShadow:'0 8px 22px rgba(147,51,234,.22)'}}>{partnerBusy ? <><RefreshCw size={16} className="spin"/> Envoi en cours…</> : <>Envoyer ma candidature <ArrowUpRight size={17}/></>}</button>
          </>}
          {demo && <small style={{display:'block',marginTop:12,color:'#fcd34d'}}>Ouvre l’application depuis Telegram pour envoyer ta candidature.</small>}
        </section>}
        <div style={{display:'flex',alignItems:'flex-start',gap:8,margin:'15px 3px 4px',padding:'11px 12px',borderRadius:13,background:'rgba(255,255,255,.025)',border:'1px solid rgba(255,255,255,.06)'}}><ShieldCheck size={15} style={{flexShrink:0,color:'#c4a1ef',marginTop:1}}/><p className="fineprint" style={{margin:0,lineHeight:1.5}}>Ton statut VIP reste indépendant : tu peux être à la fois PARTENAIRE et VIP.</p></div>
      </>}

      {tab === 'profile' && <>
        <div className="page-title">
          <span className="eyebrow">TON COMPTE</span>
          <h1>Mon profil</h1>
          <p>Retrouve ici ton identité, tes récompenses et ton activité.</p>
        </div>

        <section className="profile-hero" style={{ background: profileThemes[profileTheme]?.background || profileThemes.violet.background, backgroundImage: cosmeticBannerBackground ? `${cosmeticBannerBackground}, ${profileThemes[profileTheme]?.background || profileThemes.violet.background}` : `${profileBanner.backgroundImage}, ${profileThemes[profileTheme]?.background || profileThemes.violet.background}`, border: `1px solid ${profileAccent.color}55`, boxShadow: (profileCustomization.effect === 'glow' && user.vip) || equippedCosmeticEffect ? `0 0 24px ${profileAccent.color}55` : undefined }}>
          <div className="profile-hero-top">
            {(profileCustomization.photo || (profileCustomization.avatar ? null : tg?.initDataUnsafe?.user?.photo_url)) ? (
              <img className="profile-photo" style={{ border: profileFrameStyle }} src={profileCustomization.photo || tg?.initDataUnsafe?.user?.photo_url} alt="Avatar du profil" />
            ) : (
              <div className="profile-photo profile-photo-fallback" style={{ border: profileFrameStyle }}>{profileCustomization.avatar || (user.first_name || user.username || 'C').slice(0, 1).toUpperCase()}</div>
            )}
            <div className="profile-identity">
              <h2>{profileTitle}</h2>
              <div className="profile-level-inline">
                <span style={{ color: profileAccent.color }}>Membre Cache Radar · Niveau {profileLevel}</span>
                <div className="profile-level-inline-progress" aria-label={`Progression niveau ${profileLevel} : ${Math.round(levelProgressPercent)} pour cent`}>
                  <div className="profile-level-inline-track"><i style={{ width: `${levelProgressPercent}%` }} /></div>
                  <strong>{Math.round(levelProgressPercent)}%</strong>
                </div>
                {nextLevelGift?.status === 'available' && <div className="profile-inline-reward">🎁 {nextLevelGift.item?.name || `Cadeau niveau ${nextLevelGift.level}`} est disponible <button type="button" disabled={levelRewardBusy !== null} onClick={() => claimLevelReward(Number(nextLevelGift.level))}>{levelRewardBusy === Number(nextLevelGift.level) ? '…' : 'Récupérer'}</button></div>}
                {levelProgressError && <small className="profile-level-error">{levelProgressError}</small>}
              </div>
              {profileTagline && <p style={{ margin: '5px 0 0', color: 'rgba(255,255,255,.82)', fontSize: 12 }}>{profileTagline}</p>}
              {(equippedCosmeticFrame || equippedCosmeticBanner || equippedCosmeticEffect) && <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginTop:7 }}>
                {equippedCosmeticFrame && <span style={{ fontSize:10, padding:'4px 7px', borderRadius:20, background:'rgba(0,0,0,.32)', border:'1px solid rgba(255,255,255,.24)' }}>🖼️ {equippedCosmeticFrame.name}</span>}
                {equippedCosmeticBanner && <span style={{ fontSize:10, padding:'4px 7px', borderRadius:20, background:'rgba(0,0,0,.32)', border:'1px solid rgba(255,255,255,.24)' }}>🏳️ {equippedCosmeticBanner.name}</span>}
                {equippedCosmeticEffect && <span style={{ fontSize:10, padding:'4px 7px', borderRadius:20, background:'rgba(0,0,0,.32)', border:'1px solid rgba(255,255,255,.24)' }}>✨ {equippedCosmeticEffect.name}</span>}
              </div>}
              {profileBio && <p style={{ margin: '7px 0 0', color: 'rgba(255,255,255,.72)', fontSize: 12, lineHeight: 1.4 }}>{profileBio}</p>}
              <div className="account-badges-profile">
                {accountBadges.filter(Boolean).map(badge => <AccountBadge key={badge} type={badge} />)}
              </div>
            </div>
          </div>
          <button type="button" onClick={() => { setProfileDraft({ ...profileCustomization }); setProfilePhotoError(''); setProfileEditorOpen(true); }} style={{ marginTop: 14, display: 'inline-flex', alignItems: 'center', gap: 7, border: '1px solid rgba(255,255,255,.18)', borderRadius: 11, padding: '9px 12px', color: '#fff', background: 'rgba(255,255,255,.08)', fontWeight: 750, cursor: 'pointer' }}>Personnaliser mon profil <ChevronRight size={16} /></button>
          <div className="profile-telegram-id">
            <span>IDENTIFIANT TELEGRAM</span>
            <strong>{user.telegram_id}</strong>
          </div>
        </section>

        {levelRewardNotice && <div className="profile-level-reward-toast" role="status" aria-live="polite">
          <button type="button" className="profile-level-reward-close" aria-label="Fermer" onClick={() => setLevelRewardNotice(null)}>×</button>
          <span className="eyebrow">🎉 NOUVEAU PALIER ATTEINT !</span>
          <strong>Tu as débloqué : {levelRewardNotice.item?.name || `Récompense niveau ${levelRewardNotice.level}`}</strong>
          <small>Ta récompense t’attend. Récupère-la pour l’ajouter à ton inventaire.</small>
          <button type="button" className="profile-claim-button" disabled={levelRewardBusy !== null} onClick={() => claimLevelReward(Number(levelRewardNotice.level))}>{levelRewardBusy === Number(levelRewardNotice.level) ? 'Récupération…' : '🎁 Récupérer'}</button>
        </div>}

        {profileEditorOpen && <div role="dialog" aria-modal="true" aria-label="Personnaliser mon profil" style={{ position: 'fixed', inset: 0, zIndex: 11000, overflowY: 'auto', background: '#10131b', color: '#fff', padding: 'max(20px, env(safe-area-inset-top)) 16px max(24px, env(safe-area-inset-bottom))' }}>
          <div style={{ maxWidth: 620, margin: '0 auto' }}>
            <button type="button" onClick={() => setProfileEditorOpen(false)} style={{ border: 0, background: 'transparent', color: '#fff', padding: '8px 0 18px', cursor: 'pointer' }}>‹ Retour au profil</button>
            <span className="eyebrow">TON IDENTITÉ</span><h1 style={{ margin: '5px 0 8px', fontSize: 25 }}>Personnaliser mon profil</h1>
            <p className="support-intro">Choisis ton apparence. Les options VIP sont signalées ; ton statut et tes récompenses ne sont pas modifiés.</p>
            <section className="profile-details-card" style={{ padding: 16, marginTop: 14 }}>
              <b>Avatar</b><div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '12px 0' }}>
                <div className="profile-photo profile-photo-fallback" style={{ border: profileDraft.frame === 'gold' && user.vip ? '2px solid #e8bd65' : '2px solid rgba(198,154,255,.75)' }}>{profileDraft.photo ? <img src={profileDraft.photo} alt="Aperçu avatar" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : (profileDraft.avatar || (user.first_name || 'C').slice(0,1).toUpperCase())}</div>
                <label style={{ fontSize: 12, color: '#cba7ff', cursor: 'pointer' }}>Importer une photo<input type="file" accept="image/*" onChange={handleProfilePhoto} style={{ display: 'block', maxWidth: 190, marginTop: 6, color: '#fff', fontSize: 11 }} /></label>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{['🦊','🐼','🦁','🐺','🐸','🚀','⭐','💎'].map(avatar => <button key={avatar} type="button" onClick={() => setProfileDraft(current => ({ ...current, avatar, photo: '' }))} style={{ width: 43, height: 43, borderRadius: 12, border: profileDraft.avatar === avatar ? '2px solid #cba7ff' : '1px solid rgba(255,255,255,.14)', background: 'rgba(255,255,255,.06)', fontSize: 23 }}>{avatar}</button>)}<button type="button" onClick={() => setProfileDraft(current => ({ ...current, avatar: '', photo: '' }))} style={{ borderRadius: 10, border: '1px solid rgba(255,255,255,.14)', color: '#fff', background: 'rgba(255,255,255,.06)', padding: '8px 10px', fontSize: 11 }}>Avatar Telegram</button></div>
            </section>
            <section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <b>Nom affiché</b><input value={profileDraft.nickname || ''} onChange={event => setProfileDraft(current => ({ ...current, nickname: event.target.value }))} placeholder={displayName} maxLength={30} style={{ width: '100%', boxSizing: 'border-box', margin: '8px 0 14px', padding: 12, borderRadius: 10, border: '1px solid rgba(255,255,255,.15)', background: '#171c29', color: '#fff' }} />
              <b>Petite description</b><textarea value={profileDraft.bio || ''} onChange={event => setProfileDraft(current => ({ ...current, bio: event.target.value }))} placeholder="Présente-toi en quelques mots…" maxLength={100} rows={3} style={{ width: '100%', boxSizing: 'border-box', marginTop: 8, padding: 12, borderRadius: 10, border: '1px solid rgba(255,255,255,.15)', background: '#171c29', color: '#fff', resize: 'vertical' }} />
            </section>
            <section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <b>Thème du profil</b><div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 9, marginTop: 12 }}>
                {Object.entries(profileThemes).map(([key, theme]) => { const vipOnly = ['gold', 'aurora', 'ruby'].includes(key); return <button key={key} type="button" onClick={() => !vipOnly || user.vip ? setProfileDraft(current => ({ ...current, theme: key })) : null} style={{ padding: 12, borderRadius: 11, border: (profileDraft.theme || 'violet') === key ? '2px solid #cba7ff' : '1px solid rgba(255,255,255,.13)', background: theme.background, color: '#fff', textAlign: 'left', opacity: vipOnly && !user.vip ? .45 : 1 }}><b>{theme.label}</b><small style={{ display: 'block', marginTop: 4 }}>{vipOnly ? '👑 VIP' : 'Gratuit'}</small></button>; })}
              </div>
            </section>
            <section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <b>Cadre d’avatar</b><div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                {[['classic','Classique',false],['silver','Argent',false],['gold','Or VIP',true],['neon','Néon VIP',true]].map(([key,label,vipOnly]) => <button key={key} type="button" onClick={() => !vipOnly || user.vip ? setProfileDraft(current => ({ ...current, frame: key })) : null} style={{ padding: '10px 12px', borderRadius: 10, border: (profileDraft.frame || 'classic') === key ? '2px solid #cba7ff' : '1px solid rgba(255,255,255,.14)', color: '#fff', background: 'rgba(255,255,255,.06)', opacity: vipOnly && !user.vip ? .45 : 1 }}>{label}{vipOnly ? ' 👑' : ''}</button>)}
              </div>
            </section>
            <section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <b>Phrase de profil</b>
              <input value={profileDraft.tagline || ''} onChange={event => setProfileDraft(current => ({ ...current, tagline: event.target.value }))} placeholder="Ex. Toujours prêt à relever un défi !" maxLength={60} style={{ width: '100%', boxSizing: 'border-box', marginTop: 8, padding: 12, borderRadius: 10, border: '1px solid rgba(255,255,255,.15)', background: '#171c29', color: '#fff' }} />
              <small style={{ display: 'block', marginTop: 6, color: '#aeb5c5' }}>{(profileDraft.tagline || '').length}/60 caractères</small>
            </section>
            <section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <b>Galerie de bannières</b>
              <p className="fineprint">Choisis le décor affiché derrière ton identité.</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 9, marginTop: 10 }}>
                {Object.entries(profileBanners).map(([key, item]) => <button key={key} type="button" onClick={() => !item.vip || user.vip ? setProfileDraft(current => ({ ...current, banner: key })) : null} style={{ minHeight: 65, borderRadius: 11, border: (profileDraft.banner || 'stars') === key ? '2px solid #cba7ff' : '1px solid rgba(255,255,255,.14)', backgroundImage: `${item.backgroundImage},linear-gradient(135deg,#29213d,#171827)`, color: '#fff', opacity: item.vip && !user.vip ? .42 : 1, textAlign: 'left', padding: 10 }}><b>{item.label}</b><small style={{ display: 'block', marginTop: 5 }}>{item.vip ? '👑 Exclusif VIP' : 'Gratuit'}</small></button>)}
              </div>
            </section>
            <section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <b>Couleur d'accent</b>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
                {profileAccents.map(item => <button key={item.key} type="button" aria-label={item.label} title={item.label + (item.vip ? ' · VIP' : '')} onClick={() => !item.vip || user.vip ? setProfileDraft(current => ({ ...current, accent: item.key })) : null} style={{ width: 39, height: 39, borderRadius: '50%', background: item.color, border: (profileDraft.accent || 'purple') === item.key ? '3px solid white' : '2px solid transparent', boxShadow: (profileDraft.accent || 'purple') === item.key ? `0 0 0 3px ${item.color}66` : 'none', opacity: item.vip && !user.vip ? .4 : 1 }} />)}
              </div>
            </section>
            <section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <b>Effets visuels</b>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, marginTop: 10 }}>
                <button type="button" onClick={() => setProfileDraft(current => ({ ...current, effect: 'none' }))} style={{ padding: 11, borderRadius: 10, color: '#fff', background: 'rgba(255,255,255,.06)', border: (profileDraft.effect || 'none') === 'none' ? '2px solid #cba7ff' : '1px solid #ffffff22' }}>Classique</button>
                <button type="button" onClick={() => user.vip && setProfileDraft(current => ({ ...current, effect: 'glow' }))} style={{ padding: 11, borderRadius: 10, color: '#fff', background: 'rgba(255,255,255,.06)', border: profileDraft.effect === 'glow' ? '2px solid #cba7ff' : '1px solid #ffffff22', opacity: user.vip ? 1 : .45 }}>Halo lumineux 👑</button>
              </div>
            </section>
                        <section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10 }}>
                <div><b>🛍️ Boutique exclusive</b><p className="fineprint" style={{ margin:'5px 0 0' }}>Cadres, bannières et effets inédits à acheter avec ton solde Cache Radar.</p></div>
                <button type="button" onClick={loadCosmeticShop} disabled={cosmeticShopLoading} style={{ border:'1px solid #ffffff25', borderRadius:9, padding:'7px 10px', background:'#ffffff0c', color:'#fff' }}>{cosmeticShopLoading ? '…' : 'Actualiser'}</button>
              </div>
              <div style={{ display:'flex', flexWrap:'wrap', gap:7, marginTop:13 }}>
                {[['all','Tout'],['cadre','Cadres'],['banniere','Bannières'],['effet','Effets'],['inventory','Mon inventaire']].map(([key,label]) => <button key={key} type="button" onClick={() => setCosmeticShopCategory(key)} style={{ border:cosmeticShopCategory===key?'1px solid #cba7ff':'1px solid #ffffff22', borderRadius:20, padding:'7px 11px', background:cosmeticShopCategory===key?'rgba(155,105,220,.24)':'rgba(255,255,255,.05)', color:'#fff', fontSize:12, fontWeight:750 }}>{label}</button>)}
              </div>
              {cosmeticShopMessage && <p role="status" style={{ margin:'11px 0 0', padding:10, borderRadius:9, background:'rgba(203,167,255,.10)', color:'#e8d9ff', fontSize:12 }}>{cosmeticShopMessage}</p>}
              {cosmeticShopLoading ? <p className="fineprint" style={{ marginTop:12 }}>Chargement des articles…</p> : (
                <div style={{ display:'grid', gridTemplateColumns:'repeat(2,minmax(0,1fr))', gap:9, marginTop:13 }}>
                  {(cosmeticShopCategory === 'inventory' ? cosmeticInventory : cosmeticShopItems.filter(item => cosmeticShopCategory === 'all' || item.category === cosmeticShopCategory)).map(item => {
                    const owned = item.owned || cosmeticInventory.some(ownedItem => ownedItem.id === item.id);
                    const equipped = cosmeticInventory.some(ownedItem => String(ownedItem.id) === String(item.id) && Boolean(ownedItem.equipped)) || Boolean(item.equipped);
                    const visualStyles = {
                      france:'linear-gradient(135deg,#173b91 0 33%,#f8f8f8 33% 66%,#d52b36 66%)',
                      paris:'radial-gradient(circle at 50% 25%,#ffe6a1,transparent 35%),linear-gradient(135deg,#14234c,#6d4b8c)',
                      royal:'linear-gradient(135deg,#172b65,#d6ad53,#f7f0d7)',
                      diamond:'linear-gradient(135deg,#b7f4ff,#477fc2,#f8ffff)',
                      fire:'linear-gradient(135deg,#47151a,#ff6a25,#ffd36a)',
                      wolf:'linear-gradient(135deg,#101b36,#5a72c9,#7ff7ff)',
                      galaxy:'radial-gradient(circle at 20% 25%,#fff 0 1px,transparent 2px),linear-gradient(135deg,#19123e,#743c91,#171c45)',
                      tricolor:'linear-gradient(110deg,#183d91,#f6f6f6,#d72d3d)',
                      aurora:'linear-gradient(135deg,#174f57,#3dc5ad,#314c91)',
                      gold:'linear-gradient(135deg,#21180d,#bd8c35,#f7e6a4)',
                      electric:'linear-gradient(135deg,#14234b,#3275d9,#9cecff)',
                      holo:'linear-gradient(135deg,#ef8bd9,#75e7ed,#a58cff,#f8e6a4)'
                    };
                    const rarityLabel = { rare:'RARE', epique:'ÉPIQUE', legendaire:'LÉGENDAIRE' }[item.rarity] || 'COLLECTION';
                    return <article key={item.id} style={{ minWidth:0, minHeight:250, display:'flex', flexDirection:'column', overflow:'hidden', borderRadius:13, border:equipped?'2px solid #69dfb5':'1px solid rgba(255,255,255,.14)', background:'rgba(255,255,255,.045)' }}>
                      <div style={{ height:76, background:visualStyles[item.visual] || 'linear-gradient(135deg,#252b43,#65528b)', position:'relative', display:'flex', alignItems:'center', justifyContent:'center' }}>
                        {item.category==='cadre' ? <div style={{ width:48,height:48,borderRadius:'50%',border:'5px solid rgba(255,255,255,.9)',boxShadow:'0 0 13px rgba(255,255,255,.55)',display:'grid',placeItems:'center',fontSize:20 }}>👤</div> : item.category==='banniere' ? <span style={{fontSize:27}}>🌌</span> : <span style={{fontSize:28}}>✨</span>}
                        <span style={{ position:'absolute',top:7,right:7,padding:'3px 6px',borderRadius:8,background:'rgba(0,0,0,.5)',fontSize:9,fontWeight:850 }}>{rarityLabel}</span>
                      </div>
                      <div style={{ padding:10, display:'flex', flex:1, flexDirection:'column' }}>
                        <b style={{ display:'block',fontSize:12,lineHeight:1.3,minHeight:31 }}>{item.name}</b>
                        <small style={{ display:'block',minHeight:32,marginTop:5,color:'#aeb5c5',fontSize:10,lineHeight:1.4 }}>{item.description}</small>
                        <div style={{ display:'flex',justifyContent:'space-between',alignItems:'center',gap:5,marginTop:'auto',paddingTop:8 }}>
                          <strong style={{fontSize:13,color:'#8fe0b3'}}>{Number(item.price_eur).toFixed(2).replace('.',',')} €</strong>
                          {item.vip_only && <small style={{color:'#edc56e'}}>👑 VIP</small>}
                        </div>
                        {owned ? <button type="button" disabled={!!cosmeticShopBusyId} onClick={() => toggleCosmetic(item)} style={{width:'100%',marginTop:9,padding:8,border:0,borderRadius:9,background:equipped?'#275b49':'#58417a',color:'#fff',fontWeight:800,fontSize:11}}>{cosmeticShopBusyId===item.id?'…':equipped?'✓ Équipé · Retirer':'Équiper'}</button> :
                          <button type="button" disabled={!!cosmeticShopBusyId || cosmeticShopCategory==='inventory'} onClick={() => purchaseCosmetic(item)} style={{width:'100%',marginTop:9,padding:8,border:0,borderRadius:9,background:'#7954b2',color:'#fff',fontWeight:800,fontSize:11,opacity:cosmeticShopCategory==='inventory'?.5:1}}>{cosmeticShopBusyId===item.id?'Achat…':'Acheter'}</button>}
                      </div>
                    </article>;
                  })}
                </div>
              )}
              {!cosmeticShopLoading && (cosmeticShopCategory === 'inventory' ? cosmeticInventory.length===0 : cosmeticShopItems.filter(item => cosmeticShopCategory==='all' || item.category===cosmeticShopCategory).length===0) && <p className="fineprint" style={{ marginTop:12 }}>Aucun article dans cette catégorie pour le moment.</p>}
              <p className="fineprint" style={{ marginTop:11 }}>Les achats sont débités côté serveur. Les objets achetés restent dans ton inventaire.</p>
            </section>
<section className="profile-details-card" style={{ padding: 16, marginTop: 12 }}>
              <b>Affichage du profil</b>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, color: '#e8eaf2', fontSize: 13 }}>
                <input type="checkbox" checked={profileDraft.showStats !== false} onChange={event => setProfileDraft(current => ({ ...current, showStats: event.target.checked }))} />
                Afficher mes cartes de statistiques sur mon profil
              </label>
            </section>
            {profilePhotoError && <p style={{ color: '#ff9eaa', fontSize: 12 }}>{profilePhotoError}</p>}
            <button type="button" onClick={saveProfileCustomization} style={{ width: '100%', marginTop: 16, padding: 14, border: 0, borderRadius: 12, background: 'linear-gradient(90deg,#9565d5,#6f86d8)', color: '#fff', fontWeight: 850, cursor: 'pointer' }}>Enregistrer ma personnalisation</button>
            <p className="fineprint" style={{ marginTop: 10 }}>Pour cette première étape, les choix sont enregistrés sur cet appareil. La synchronisation entre appareils pourra être ajoutée dans une étape backend ultérieure.</p>
          </div>
        </div>}

        {profileShowStats && <div className="profile-stats-grid">
          <section className="profile-stat-card">
            <span><Wallet size={15} /> SOLDE COMPTABILISÉ</span>
            <strong>{Number(wallet?.balance_eur ?? user.balance_eur ?? 0).toFixed(2).replace('.', ',')} €</strong>
            <small>Portefeuille Cache Radar</small>
          </section>
          <section className="profile-stat-card profile-points-card">
            <span><Coins size={15} /> MES POINTS</span>
            <strong>{Number(wallet?.points ?? user.points ?? 0).toLocaleString('fr-FR')} <small>pts</small></strong>
            <small>{pointsPerConversion} pts = {conversionReward.toFixed(2).replace('.', ',')} €</small>
          </section>
        </div>} 

        <section className="profile-progress-card">
          <div className="profile-section-heading">
            <div><span className="eyebrow">TON RYTHME</span><h3>Quiz gratuits du jour</h3></div>
            <strong>{quizCompleted}/{quizLimit}</strong>
          </div>
          <div className="progress wide"><i style={{ width: progress + '%' }} /></div>
          <div className="profile-progress-foot">
            <span>{quizRemaining} quiz restant{quizRemaining > 1 ? 's' : ''}</span>
            <span>{Math.round(progress)} % terminé</span>
          </div>
        </section>

        <section className="profile-details-card">
          <div className="profile-section-heading">
            <div><span className="eyebrow">MES INFORMATIONS</span><h3>Mon compte</h3></div>
            <UserRound size={19} />
          </div>
          <div className="profile-detail-row">
            <span>Statut VIP</span>
            <b className={user.vip ? 'active-text' : ''}>{user.vip ? 'Actif' : 'Non activé'}</b>
          </div>
          <div className="profile-detail-row">
            <span>Fin de l’accès VIP</span>
            <b>{user.vip_until ? new Date(user.vip_until).toLocaleDateString('fr-FR') : '—'}</b>
          </div>
          <div className="profile-detail-row">
            <span>Statut partenaire</span>
            <b className={partnerApproved ? 'active-text' : ''}>{partnerApproved ? 'Partenaire actif' : partnerData?.application?.status === 'pending' ? 'Candidature en attente' : 'Non partenaire'}</b>
          </div>
          <div className="profile-detail-row">
            <span>Code de parrainage</span>
            <b className="profile-code-value">{user.referral_code || '—'}</b>
          </div>
          <div className="profile-detail-row">
            <span>Valeur par bonne réponse</span>
            <b>{pointValue.toFixed(2).replace('.', ',')} €</b>
          </div>
          <div className="profile-detail-row">
            <span>Conversion automatique</span>
            <b>{pointsPerConversion} pts = {conversionReward.toFixed(2).replace('.', ',')} €</b>
          </div>
          <div className="profile-detail-row">
            <span>Version</span>
            <b>Cache Radar</b>
          </div>
        </section>

        <button
          type="button"
          className="profile-details-card security-history-card"
          onClick={() => setSecurityPageOpen(true)}
          style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, textAlign: 'left', cursor: 'pointer', color: 'inherit', background: 'rgba(255,255,255,.035)', border: '1px solid rgba(255,255,255,.10)', borderRadius: 16, padding: 16, margin: '0 0 12px' }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <span style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'rgba(120,170,255,.12)', flexShrink: 0 }}><ShieldCheck size={21} /></span>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <b>Sécurité du compte</b>
              <small style={{ color: 'rgba(255,255,255,.58)' }}>Historique de tes connexions</small>
            </span>
          </span>
          <ChevronRight size={21} style={{ flexShrink: 0, opacity: .7 }} />
        </button>

        {securityPageOpen && (
          <div role="dialog" aria-modal="true" aria-label="Sécurité du compte" style={{ position: 'fixed', inset: 0, zIndex: 10000, overflowY: 'auto', background: '#10131b', color: '#fff', padding: 'max(20px, env(safe-area-inset-top)) 16px max(24px, env(safe-area-inset-bottom))' }}>
            <div style={{ maxWidth: 680, margin: '0 auto' }}>
              <button type="button" onClick={() => setSecurityPageOpen(false)} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, border: 0, background: 'transparent', color: '#fff', padding: '10px 0 18px', cursor: 'pointer', fontSize: 15 }}>
                <ChevronRight size={19} style={{ transform: 'rotate(180deg)' }} /> Retour au profil
              </button>
              <div style={{ marginBottom: 22 }}>
                <span className="eyebrow">PROTECTION</span>
                <h1 style={{ margin: '5px 0 6px', fontSize: 25 }}>Sécurité du compte</h1>
                <p className="support-intro">Consulte les connexions à Cache Radar enregistrées via Telegram.</p>
              </div>
              <section className="profile-details-card" style={{ padding: 16, borderRadius: 16 }}>
                {demo ? (
                  <p className="support-muted">Ouvre Cache Radar depuis Telegram pour consulter ton historique réel.</p>
                ) : securityLoading ? (
                  <p className="support-muted">Chargement de l’historique des connexions…</p>
                ) : securityError ? (
                  <div>
                    <p className="support-muted">{securityError}</p>
                    <button type="button" className="profile-see-wallet" onClick={() => window.location.reload()}>Réessayer</button>
                  </div>
                ) : securityLogins.length ? (
                  <div className="support-ticket-list">
                    {securityLogins.map((login) => (
                      <div className="support-ticket-row" key={login.id}>
                        <span className="support-ticket-main">
                          <b>📱 {login.source || 'Connexion Telegram'}</b>
                          <small>{login.device || 'Appareil non identifié'}</small>
                        </span>
                        <span className="support-status support-status-answered">
                          {login.connected_at ? new Date(login.connected_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'Date indisponible'}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="support-muted">Aucune connexion enregistrée pour le moment. Les prochaines connexions seront ajoutées automatiquement.</p>
                )}
              </section>
              <p className="fineprint" style={{ marginTop: 14 }}>Cet historique concerne les connexions observées par Cache Radar. Pour gérer ou fermer tes sessions Telegram, utilise les paramètres de sécurité de Telegram.</p>
            </div>
          </div>
        )}

        <section className="profile-activity-card">
          <div className="profile-section-heading">
            <div><span className="eyebrow">TON PORTEFEUILLE</span><h3>Dernières opérations</h3></div>
            <button type="button" className="profile-see-wallet" onClick={() => setTab('wallet')}>Voir tout <ChevronRight size={15} /></button>
          </div>
          {wallet?.ledger?.length ? wallet.ledger.slice(0, 4).map((entry, index) => {
            const amount = Number(entry.amount_eur);
            return <div className="profile-activity-row" key={entry.id || `${entry.date || 'operation'}-${index}`}>
              <span className="profile-activity-icon"><Coins size={16} /></span>
              <span className="profile-activity-label">
                <b>{entry.note || entry.kind || 'Opération'}</b>
                <small>{entry.date ? new Date(entry.date).toLocaleDateString('fr-FR') : 'Date indisponible'}</small>
              </span>
              <strong className={amount >= 0 ? 'profile-positive' : 'profile-negative'}>{amount >= 0 ? '+' : ''}{Number.isFinite(amount) ? amount.toFixed(2).replace('.', ',') : '0,00'} €</strong>
            </div>;
          }) : <p className="profile-no-activity">Aucune opération enregistrée pour le moment.</p>}
        </section>

        <section className="support-center-card">
          <div className="profile-section-heading">
            <div><span className="eyebrow">BESOIN D’AIDE ?</span><h3>Centre d’aide</h3></div>
            <span className="support-center-icon">?</span>
          </div>
          <p className="support-intro">Consulte les réponses aux questions fréquentes ou échange directement avec l’administration.</p>

          <div className="support-subheading"><b>Questions fréquentes</b></div>
          {supportLoading && !supportFaq.length ? <p className="support-muted">Chargement du Centre d’aide…</p> : <>
            <div className="support-faq-categories">
              {['Compte', 'Quiz', 'Points', 'Portefeuille', 'Retrait', 'VIP', 'Parrainage', 'Support'].map(category =>
                <button type="button" key={category} className={supportFaqCategory === category ? 'active' : ''} onClick={() => { setSupportFaqCategory(category); setSupportFaqOpen(null); }}>{category}</button>
              )}
            </div>
            <div className="support-faq-list">
              {supportFaq.filter(item => item.category === supportFaqCategory).map((item, index) => {
                const key = `${item.category}-${index}`;
                return <div className="support-faq-item" key={key}>
                  <button type="button" onClick={() => setSupportFaqOpen(supportFaqOpen === key ? null : key)}>
                    <span>{item.question}</span><b>{supportFaqOpen === key ? '−' : '+'}</b>
                  </button>
                  {supportFaqOpen === key && <p>{item.answer}</p>}
                </div>;
              })}
              {!supportFaq.some(item => item.category === supportFaqCategory) && <p className="support-muted">Aucune question dans cette catégorie.</p>}
            </div>
          </>}

          <div className="support-divider" />
          <div className="support-subheading"><b>Mes demandes</b><span>{supportTickets.length}</span></div>
          {supportTickets.length ? <div className="support-ticket-list">
            {supportTickets.map(ticket => <button type="button" className={`support-ticket-row ${supportSelectedTicket?.id === ticket.id ? 'selected' : ''}`} key={ticket.id} onClick={() => openSupportTicket(ticket.id)}>
              <span className="support-ticket-main"><b>{ticket.subject}</b><small>{ticket.category} · {ticket.updated_at ? new Date(ticket.updated_at).toLocaleDateString('fr-FR') : 'Date indisponible'}</small></span>
              <span className={`support-status support-status-${ticket.status}`}>{({ received: 'Reçue', in_progress: 'En cours', answered: 'Répondue', closed: 'Clôturée' })[ticket.status] || ticket.status}</span>
            </button>)}
          </div> : <p className="support-muted">Tu n’as pas encore envoyé de demande.</p>}

          {supportSelectedTicket && <div className="support-conversation">
            <div className="support-conversation-head"><b>{supportSelectedTicket.subject}</b><button type="button" onClick={() => setSupportSelectedTicket(null)}>Fermer</button></div>
            {(supportSelectedTicket.messages || []).map((message, index) => <div className={`support-message ${message.sender === 'admin' ? 'from-admin' : 'from-user'}`} key={`${message.created_at || 'msg'}-${index}`}>
              <small>{message.sender === 'admin' ? 'Administration' : 'Moi'} · {message.created_at ? new Date(message.created_at).toLocaleString('fr-FR') : ''}</small>
              <p>{message.message}</p>
            </div>)}
            {supportSelectedTicket.status !== 'closed' ? <form className="support-reply-form" onSubmit={sendSupportReply}>
              <textarea value={supportReply} onChange={event => setSupportReply(event.target.value)} placeholder="Écris ta réponse…" minLength={1} maxLength={4000} required />
              <button type="submit" disabled={supportSending || !supportReply.trim()}>{supportSending ? 'Envoi…' : 'Envoyer le message'}</button>
            </form> : <p className="support-muted">Cette demande est clôturée. Pour reprendre contact, crée une nouvelle demande.</p>}
          </div>}

          <div className="support-divider" />
          <div className="support-subheading"><b>Contacter l’administration</b></div>
          <form className="support-create-form" onSubmit={createSupportTicket}>
            <label>Sujet de la demande</label>
            <input value={supportSubject} onChange={event => setSupportSubject(event.target.value)} placeholder="Ex. Problème avec mon portefeuille" minLength={3} maxLength={120} required />
            <label>Catégorie</label>
            <select value={supportCategory} onChange={event => setSupportCategory(event.target.value)}>
              {['Compte', 'Quiz', 'Portefeuille', 'Retrait', 'VIP', 'Parrainage', 'Autre'].map(category => <option key={category} value={category}>{category}</option>)}
            </select>
            <label>Message</label>
            <textarea value={supportMessage} onChange={event => setSupportMessage(event.target.value)} placeholder="Explique-nous ta demande (10 caractères minimum)…" minLength={10} maxLength={4000} required />
            <button type="submit" disabled={supportSending || supportSubject.trim().length < 3 || supportMessage.trim().length < 10}>{supportSending ? 'Envoi…' : 'Envoyer ma demande'}</button>
          </form>
          {supportError && <p className="support-error">{supportError}</p>}
        </section>

        <div className="notice-box"><ShieldCheck size={18} /><small>Ton identifiant est récupéré automatiquement par Telegram lors de l’ouverture de l’application. Ne partage jamais tes données de connexion.</small></div>
        {String(user.telegram_id) === '1825884250' && <button className="primary" onClick={() => { window.location.href = '/admin.html'; }}>Ouvrir le panneau administrateur <ShieldCheck size={17} /></button>}

        <style>{`
          .profile-hero, .profile-stat-card, .profile-progress-card, .profile-details-card, .profile-activity-card {
            box-sizing: border-box;
            width: 100%;
            min-width: 0;
            border: 1px solid rgba(255,255,255,.10);
            border-radius: 17px;
            background: linear-gradient(145deg, rgba(255,255,255,.075), rgba(255,255,255,.025));
          }
          .profile-level-inline { display:flex; flex-direction:column; gap:6px; margin-top:3px; min-width:0; }
          .profile-level-inline-progress { display:flex; align-items:center; gap:7px; max-width:210px; }
          .profile-level-inline-track { flex:1; height:5px; overflow:hidden; border-radius:20px; background:rgba(255,255,255,.16); }
          .profile-level-inline-track i { display:block; height:100%; border-radius:20px; background:linear-gradient(90deg,#a77be8,#e1b8ff); transition:width .7s ease; }
          .profile-level-inline-progress strong { min-width:28px; color:rgba(255,255,255,.72); font-size:10px; font-weight:800; }
          .profile-inline-reward { display:flex; align-items:center; flex-wrap:wrap; gap:7px; margin-top:3px; color:#f0d9ff; font-size:10px; }
          .profile-inline-reward button { border:0; border-radius:20px; padding:5px 9px; color:#fff; background:linear-gradient(90deg,#9565d5,#6f86d8); font-size:10px; font-weight:800; }
          .profile-level-reward-toast { position:fixed; z-index:12000; top:calc(env(safe-area-inset-top) + 18px); left:16px; right:16px; max-width:460px; margin:0 auto; display:flex; flex-direction:column; gap:8px; padding:17px; border:1px solid rgba(213,176,255,.48); border-radius:17px; color:#fff; background:linear-gradient(145deg,#39205b,#201631); box-shadow:0 16px 45px rgba(0,0,0,.48); animation:profileRewardPop .28s ease-out; }
          .profile-level-reward-toast strong { font-size:15px; }
          .profile-level-reward-toast small { color:rgba(255,255,255,.72); font-size:11px; line-height:1.45; }
          .profile-level-reward-toast .profile-claim-button { align-self:flex-start; padding:9px 15px; font-size:12px; }
          .profile-level-reward-close { position:absolute; top:7px; right:10px; border:0; background:transparent; color:#fff; font-size:22px; cursor:pointer; }
          @keyframes profileRewardPop { from { opacity:0; transform:translateY(-10px) scale(.98); } to { opacity:1; transform:translateY(0) scale(1); } }
          .profile-level-card {
            box-sizing:border-box; width:100%; min-width:0; padding:16px; margin:0 0 12px;
            border:1px solid rgba(198,154,255,.24); border-radius:17px;
            background:linear-gradient(145deg,rgba(132,91,190,.16),rgba(255,255,255,.025));
          }
          .profile-level-pill { flex:0 0 auto; padding:6px 9px; border-radius:20px; color:#e4d3ff; background:rgba(198,154,255,.12); font-size:10px; font-weight:800; }
          .profile-level-track { height:11px; overflow:hidden; border-radius:20px; background:rgba(255,255,255,.10); margin:12px 0 8px; }
          .profile-level-track i { display:block; height:100%; border-radius:20px; background:linear-gradient(90deg,#9a70e1,#e1b8ff); transition:width .7s cubic-bezier(.2,.8,.2,1); box-shadow:0 0 14px rgba(198,154,255,.35); }
          .profile-next-gift { display:flex; flex-direction:column; gap:5px; margin-top:14px; padding:12px; border-radius:12px; background:rgba(255,255,255,.045); }
          .profile-next-gift strong { font-size:13px; }
          .profile-next-gift small { color:rgba(255,255,255,.58); font-size:10px; line-height:1.45; }
          .profile-level-error { margin:10px 0 0; color:#ffabb5; font-size:11px; }
          .profile-milestone-list { display:flex; flex-direction:column; gap:7px; }
          .profile-milestone { display:flex; align-items:center; gap:10px; min-width:0; padding:9px; border:1px solid rgba(255,255,255,.07); border-radius:11px; background:rgba(0,0,0,.12); }
          .profile-milestone.is-available { border-color:rgba(198,154,255,.38); background:rgba(160,115,220,.10); }
          .profile-milestone.is-claimed { border-color:rgba(112,223,168,.20); }
          .profile-milestone-level { display:grid; place-items:center; width:39px; height:36px; flex:0 0 39px; border-radius:9px; color:#e4d3ff; background:rgba(198,154,255,.13); font-size:11px; font-weight:900; }
          .profile-milestone-info { display:flex; flex:1; flex-direction:column; gap:3px; min-width:0; }
          .profile-milestone-info strong { font-size:11px; }
          .profile-milestone-info small { color:rgba(255,255,255,.52); font-size:9px; line-height:1.35; }
          .profile-milestone-status { flex:0 0 auto; color:rgba(255,255,255,.55); font-size:10px; font-weight:800; }
          .profile-milestone.is-claimed .profile-milestone-status { color:#70dfa8; }
          .profile-claim-button, .profile-inventory-button { display:inline-flex; align-items:center; justify-content:center; gap:6px; border:0; border-radius:9px; padding:8px 10px; color:#fff; background:linear-gradient(90deg,#9565d5,#6f86d8); font-size:10px; font-weight:800; cursor:pointer; }
          .profile-claim-button:disabled { opacity:.55; cursor:wait; }
          .profile-inventory-button { width:100%; margin-top:13px; padding:11px; background:rgba(198,154,255,.13); border:1px solid rgba(198,154,255,.25); }
          .profile-hero {
            padding: 19px;
            margin: 4px 0 13px;
            background: radial-gradient(circle at 90% 0%, rgba(153,111,220,.19), transparent 42%), linear-gradient(145deg, #202638, #151b29);
          }
          .profile-hero-top { display:flex; align-items:center; gap:14px; min-width:0; }
          .profile-photo {
            display:block; width:68px; height:68px; flex:0 0 68px; border-radius:50%;
            object-fit:cover; border:2px solid rgba(198,154,255,.75);
            box-shadow:0 5px 18px rgba(0,0,0,.25);
          }
          .profile-photo-fallback {
            display:grid; place-items:center; color:#fff; font-size:27px; font-weight:850;
            background:linear-gradient(135deg,#8964c8,#4d70a8);
          }
          .profile-identity { min-width:0; }
          .profile-identity h2 { margin:0 0 4px; font-size:20px; overflow-wrap:anywhere; }
          .profile-identity > span { color:rgba(255,255,255,.62); font-size:12px; }
          .profile-identity .account-badges-profile { justify-content:flex-start; margin:8px 0 0; }
          .profile-telegram-id {
            display:flex; justify-content:space-between; align-items:center; gap:12px;
            margin-top:17px; padding-top:13px; border-top:1px solid rgba(255,255,255,.10);
          }
          .profile-telegram-id span { color:rgba(255,255,255,.55); font-size:9px; font-weight:800; letter-spacing:.08em; }
          .profile-telegram-id strong { font-size:13px; overflow-wrap:anywhere; }
          .profile-stats-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; margin-bottom:12px; }
          .profile-stat-card { padding:14px 13px; }
          .profile-stat-card > span { display:flex; align-items:center; gap:6px; color:rgba(255,255,255,.62); font-size:9px; font-weight:850; letter-spacing:.045em; }
          .profile-stat-card > strong { display:block; margin:9px 0 4px; font-size:clamp(20px,5vw,25px); line-height:1.1; overflow-wrap:anywhere; }
          .profile-stat-card > strong small { display:inline; font-size:12px; color:rgba(255,255,255,.65); }
          .profile-stat-card > small { color:rgba(255,255,255,.55); font-size:10px; line-height:1.4; }
          .profile-points-card { background:linear-gradient(145deg,rgba(198,154,255,.13),rgba(255,255,255,.025)); }
          .profile-progress-card, .profile-details-card, .profile-activity-card { padding:16px; margin:0 0 12px; }
          .profile-section-heading { display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:13px; }
          .profile-section-heading h3 { margin:3px 0 0; font-size:16px; }
          .profile-section-heading > svg { color:rgba(255,255,255,.55); }
          .profile-progress-card .progress { margin:12px 0 8px; }
          .profile-progress-foot { display:flex; justify-content:space-between; gap:10px; color:rgba(255,255,255,.58); font-size:11px; }
          .profile-detail-row { display:flex; justify-content:space-between; align-items:flex-start; gap:14px; padding:11px 0; border-top:1px solid rgba(255,255,255,.075); font-size:12px; }
          .profile-detail-row:first-of-type { border-top:0; }
          .profile-detail-row span { color:rgba(255,255,255,.60); }
          .profile-detail-row b { text-align:right; overflow-wrap:anywhere; }
          .profile-code-value { color:#cba7ff; }
          .profile-see-wallet { display:inline-flex; align-items:center; gap:2px; padding:5px 0 5px 8px; border:0; background:transparent; color:#cba7ff; font:inherit; font-size:11px; font-weight:750; cursor:pointer; }
          .profile-activity-row { display:flex; align-items:center; gap:10px; padding:10px 0; border-top:1px solid rgba(255,255,255,.075); min-width:0; }
          .profile-activity-icon { display:grid; place-items:center; width:34px; height:34px; flex:0 0 34px; border-radius:11px; color:#cba7ff; background:rgba(198,154,255,.12); }
          .profile-activity-label { display:flex; flex:1; flex-direction:column; gap:3px; min-width:0; }
          .profile-activity-label b { font-size:11px; overflow-wrap:anywhere; }
          .profile-activity-label small { color:rgba(255,255,255,.52); font-size:10px; }
          .profile-activity-row > strong { flex:0 0 auto; font-size:11px; white-space:nowrap; }
          .profile-positive { color:#70dfa8; }
          .profile-negative { color:#f19aa5; }
          .profile-no-activity { margin:0; padding:8px 0 2px; color:rgba(255,255,255,.55); font-size:12px; }
          @media (max-width:360px) {
            .profile-stats-grid { gap:7px; }
            .profile-stat-card { padding:12px 10px; }
            .profile-detail-row { font-size:11px; }
          }
          .support-center-card { box-sizing:border-box; width:100%; min-width:0; margin:13px 0; padding:16px; border:1px solid rgba(255,255,255,.11); border-radius:17px; background:linear-gradient(145deg,rgba(255,255,255,.075),rgba(255,255,255,.025)); }
          .support-center-icon { display:grid; place-items:center; width:29px; height:29px; border-radius:50%; color:#fff; font-weight:900; background:linear-gradient(135deg,#8964c8,#4d70a8); }
          .support-intro,.support-muted { color:rgba(255,255,255,.58); font-size:11px; line-height:1.5; }
          .support-subheading { display:flex; align-items:center; justify-content:space-between; margin:14px 0 9px; color:#fff; font-size:13px; }
          .support-subheading span { color:rgba(255,255,255,.55); font-size:11px; }
          .support-faq-categories { display:flex; gap:6px; flex-wrap:wrap; margin:10px 0; }
          .support-faq-categories button { border:1px solid rgba(255,255,255,.12); border-radius:20px; padding:6px 10px; color:rgba(255,255,255,.72); background:rgba(255,255,255,.04); font-size:10px; }
          .support-faq-categories button.active { color:#fff; border-color:rgba(174,137,239,.75); background:rgba(143,102,206,.28); }
          .support-faq-item { border-top:1px solid rgba(255,255,255,.08); }
          .support-faq-item > button { display:flex; justify-content:space-between; gap:10px; width:100%; padding:11px 2px; border:0; color:#fff; text-align:left; background:transparent; font-size:11px; }
          .support-faq-item > button b { color:#c5a5ff; font-size:16px; }
          .support-faq-item p { margin:0 0 11px; color:rgba(255,255,255,.63); font-size:11px; line-height:1.55; }
          .support-divider { height:1px; margin:16px 0; background:rgba(255,255,255,.10); }
          .support-ticket-list { display:grid; gap:7px; }
          .support-ticket-row { display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; padding:10px; border:1px solid rgba(255,255,255,.09); border-radius:11px; color:#fff; text-align:left; background:rgba(255,255,255,.035); }
          .support-ticket-row.selected { border-color:rgba(174,137,239,.65); }
          .support-ticket-main { display:grid; gap:4px; min-width:0; }
          .support-ticket-main b { overflow-wrap:anywhere; font-size:11px; }
          .support-ticket-main small,.support-message small { color:rgba(255,255,255,.48); font-size:9px; }
          .support-status { flex:0 0 auto; padding:5px 7px; border-radius:20px; color:#e4d4ff; background:rgba(143,102,206,.20); font-size:9px; }
          .support-status-closed { color:#c6c6c6; background:rgba(255,255,255,.10); }
          .support-status-answered { color:#8ee4b5; background:rgba(69,180,120,.15); }
          .support-conversation { display:grid; gap:9px; margin-top:12px; padding:11px; border-radius:12px; background:rgba(0,0,0,.16); }
          .support-conversation-head { display:flex; justify-content:space-between; gap:8px; color:#fff; font-size:12px; }
          .support-conversation-head button { border:0; color:#c5a5ff; background:transparent; font-size:10px; }
          .support-message { max-width:94%; padding:9px; border-radius:10px; background:rgba(255,255,255,.07); }
          .support-message.from-user { justify-self:end; background:rgba(143,102,206,.19); }
          .support-message p { margin:5px 0 0; color:rgba(255,255,255,.86); white-space:pre-wrap; overflow-wrap:anywhere; font-size:11px; line-height:1.5; }
          .support-create-form,.support-reply-form { display:grid; gap:7px; }
          .support-create-form label { margin-top:5px; color:rgba(255,255,255,.68); font-size:10px; font-weight:700; }
          .support-create-form input,.support-create-form select,.support-create-form textarea,.support-reply-form textarea { box-sizing:border-box; width:100%; min-width:0; padding:10px 11px; border:1px solid rgba(255,255,255,.13); border-radius:10px; outline:none; color:#fff; background:#1b2232; font:inherit; font-size:11px; }
          .support-create-form select option { color:#fff; background:#1b2232; }
          .support-create-form textarea,.support-reply-form textarea { min-height:88px; resize:vertical; }
          .support-create-form button,.support-reply-form button { justify-self:stretch; padding:11px 13px; border:0; border-radius:10px; color:#fff; background:linear-gradient(135deg,#8b68c7,#5c76b2); font-size:11px; font-weight:800; }
          .support-create-form button:disabled,.support-reply-form button:disabled { opacity:.5; }
          .support-error { color:#ff9da8; font-size:11px; line-height:1.5; }
        `}
      </style>
      </>}

      {christmasWheelOpen && christmasWheel?.active && <div role="dialog" aria-modal="true" aria-label="Roue de Noël" style={{position:'fixed',inset:0,zIndex:10000,display:'flex',alignItems:'center',justifyContent:'center',padding:18,background:'rgba(8,5,13,.88)',backdropFilter:'blur(9px)'}}>
        <div style={{position:'relative',width:'100%',maxWidth:390,maxHeight:'92vh',overflowY:'auto',boxSizing:'border-box',padding:20,borderRadius:25,background:'radial-gradient(circle at 50% 0%,rgba(180,75,92,.22),transparent 40%),linear-gradient(155deg,#30203b,#191421 75%)',border:'1px solid rgba(226,190,118,.35)',boxShadow:'0 24px 70px rgba(0,0,0,.55)',color:'#fff',textAlign:'center'}}>
          <button type="button" aria-label="Fermer" onClick={()=>setChristmasWheelOpen(false)} style={{position:'absolute',right:12,top:12,width:34,height:34,borderRadius:12,border:'1px solid rgba(255,255,255,.14)',background:'rgba(255,255,255,.07)',color:'#fff',display:'grid',placeItems:'center'}}><XCircle size={18}/></button>
          <div style={{fontSize:29,marginBottom:2}}>🎄 🎁 ❄️</div>
          <div style={{fontSize:10,letterSpacing:2,fontWeight:900,color:'#e8c77a'}}>ÉDITION SPÉCIALE · NOËL 2026</div>
          <h2 style={{fontSize:25,margin:'8px 0 5px',letterSpacing:'-.04em'}}>La roue des cadeaux</h2>
          <p style={{fontSize:12,lineHeight:1.5,color:'rgba(255,255,255,.70)',margin:'0 0 13px'}}>Un cadeau surprise t'attend aujourd'hui. Chaque membre a son propre tirage !</p>
          <div style={{position:'relative',width:'min(76vw,290px)',height:'min(76vw,290px)',maxWidth:290,maxHeight:290,margin:'0 auto 15px',display:'grid',placeItems:'center'}}>
            <div style={{position:'absolute',top:-5,left:'50%',transform:'translateX(-50%)',zIndex:2,fontSize:27,filter:'drop-shadow(0 3px 4px #000)'}}>▼</div>
            <div style={{width:'100%',height:'100%',borderRadius:'50%',padding:7,boxSizing:'border-box',background:'linear-gradient(135deg,#f5d98b,#9b6b32,#f5d98b)',boxShadow:'0 10px 28px rgba(0,0,0,.42)'}}>
              <div style={{width:'100%',height:'100%',borderRadius:'50%',border:'3px solid #f5d98b',background:'conic-gradient(#a83243 0deg 45deg,#176747 45deg 90deg,#a83243 90deg 135deg,#176747 135deg 180deg,#a83243 180deg 225deg,#176747 225deg 270deg,#a83243 270deg 315deg,#176747 315deg 360deg)',transform:`rotate(${christmasWheelRotation}deg)`,transition:christmasWheelRotation?'transform 4.2s cubic-bezier(.12,.75,.12,1)':'none',position:'relative',display:'grid',placeItems:'center',overflow:'hidden'}}>
                {['10 pts','25 pts','50 pts','100 pts','Cadre Noël','Bannière','Cadre','Aurore'].map((label,index)=><span key={label} style={{position:'absolute',left:'50%',top:'50%',height:'43%',transform:`translate(-50%,-100%) rotate(${index*45+22.5}deg)`,transformOrigin:'50% 100%',fontSize:10,fontWeight:900,color:'#fff',textShadow:'0 1px 3px #000',paddingTop:7,whiteSpace:'nowrap'}}>{label}</span>)}
                <div style={{width:58,height:58,borderRadius:'50%',background:'linear-gradient(145deg,#f7df9d,#b37a37)',border:'4px solid #fff0c8',display:'grid',placeItems:'center',fontSize:25,boxShadow:'0 3px 12px rgba(0,0,0,.35)'}}>🎁</div>
              </div>
            </div>
          </div>
          {christmasWheelDraw ? <div style={{padding:14,borderRadius:16,background:'rgba(226,190,118,.10)',border:'1px solid rgba(226,190,118,.32)',marginBottom:12}}>
            <div style={{fontSize:10,letterSpacing:1.4,color:'#e8c77a',fontWeight:900}}>TON CADEAU DU JOUR</div>
            <div style={{fontSize:21,fontWeight:900,marginTop:5}}>{christmasWheelDraw.emoji||'🎁'} {christmasWheelDraw.prize_name}</div>
            <div style={{fontSize:11,color:'rgba(255,255,255,.68)',marginTop:4}}>Ton cadeau est réservé. Récupère-le pour l'ajouter à ton compte.</div>
            <button type="button" disabled={christmasWheelBusy} onClick={claimChristmasWheelPrize} style={{width:'100%',minHeight:48,marginTop:12,border:0,borderRadius:13,background:'linear-gradient(135deg,#e8c77a,#a97535)',color:'#24180c',fontWeight:900,fontSize:13}}>{christmasWheelBusy?'Ajout en cours…':'🎁 RÉCUPÉRER MON CADEAU'}</button>
          </div> : <button type="button" disabled={christmasWheelBusy} onClick={spinChristmasWheel} style={{width:'100%',minHeight:49,border:0,borderRadius:14,background:'linear-gradient(135deg,#c74655,#8c2638)',color:'#fff',fontWeight:900,fontSize:14,boxShadow:'0 9px 22px rgba(160,42,60,.27)'}}>{christmasWheelBusy?'La roue tourne…':'🎄 LANCER MA ROUE'}</button>}
          {christmasWheelError && <p style={{color:'#ff9ca7',fontSize:11,margin:'10px 0 0'}}>{christmasWheelError}</p>}
          <p style={{fontSize:10,color:'rgba(255,255,255,.48)',margin:'12px 0 0'}}>Un tirage par membre et par jour, selon l'heure de Paris. Les cadeaux sont attribués après récupération.</p>
        </div>
      </div>}

      <nav className="bottom-nav">
        {[
          ['home', House, 'Accueil'], ['quiz', Gamepad2, 'Quiz'],
          ['vip', Crown, 'VIP'], ['wallet', Wallet, 'Wallet'],
          ['referral', Users, 'Amis'], ['partner', ShieldCheck, 'Partenaire'], ['profile', UserRound, 'Profil']
        ].map(([id, Icon, label]) => <button key={id} className={tab === id ? 'selected' : ''} onClick={() => setTab(id)}>
          <Icon size={19} /><small>{label}</small>
        </button>)}
      </nav>
      <style>{`
        .welcome-greeting {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          margin: 8px 0 6px;
          font-size: clamp(25px, 6vw, 34px);
          line-height: 1.12;
          letter-spacing: -.045em;
          font-weight: 850;
        }
        .welcome-greeting > span:first-child {
          display: inline-block;
          color: #fff;
          text-wrap: balance;
        }
        .welcome-greeting > span:first-child > span {
          color: #c69aff;
          font-size: .72em;
          vertical-align: .08em;
        }
        .account-badges-inline, .account-badges-profile {
          display: inline-flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 5px;
        }
        .account-badges-profile {
          justify-content: center;
          margin: 8px 0 12px;
        }
        .account-badge {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          min-height: 19px;
          box-sizing: border-box;
          padding: 3px 7px;
          border: 1px solid transparent;
          border-radius: 999px;
          font-size: 9px;
          line-height: 1;
          font-weight: 850;
          letter-spacing: .055em;
          white-space: nowrap;
          box-shadow: 0 2px 7px rgba(0,0,0,.16);
        }
        .account-badge-dot {
          width: 5px;
          height: 5px;
          flex: 0 0 5px;
          border-radius: 50%;
          background: currentColor;
          box-shadow: 0 0 5px currentColor;
        }
        .account-badge-vip {
          color: #ffe1a0;
          background: rgba(196,139,43,.13);
          border-color: rgba(246,196,91,.38);
        }
        .account-badge-partner {
          color: #9af0c5;
          background: rgba(54,174,121,.13);
          border-color: rgba(112,223,168,.38);
        }
        .account-badge-free {
          color: #c6ceda;
          background: rgba(150,164,185,.10);
          border-color: rgba(180,190,205,.25);
        }
        .user-info .account-badges-inline { margin-top: 6px; }
        .bottom-nav button:nth-child(4) { position: relative; }
        .bottom-nav button:nth-child(4) svg { color: #f6c45b; }
        @media (max-width: 380px) {
          .welcome-greeting { gap: 6px; font-size: 25px; }
          .account-badge { min-height: 18px; padding: 3px 6px; font-size: 8px; }
        }
      `}</style>
      <footer> CACHE <em>RADAR</em> <span>•</span> Joue avec responsabilité</footer>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
