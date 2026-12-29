let mediaRecorder = null;
let voiceChunks = [];
let isRecordingVoice = false;
let voiceCancelled = false;
let voiceTimerInterval = null;
let voiceStartTime = 0;
let chatMsgCache = {};
let typingTimer = null;
let lastTypingSent = 0;
let chatPinBottomUntil = 0;
let chatResizeObserver = null;
let flirtAudioCtx = null;
let chatLiveSyncTimer = null;
let presenceTimer = null;
let badgeSyncTimer = null;
let lastChatBadgeCount = -1;
let lastNotifBadgeCount = -1;
let lastOnlineStripSync = 0;
let activeChatFirstUnreadId = null;
let activeChatUnreadCount = 0;
const EDITED_MSG_MARK = '\u200B';

const UZ_MONTHS = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'
];
const RU_MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

function getDateKey(dateVal) {
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatChatDayLabel(dateVal) {
  const isRu = APP_STATE.lang === 'ru';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return '';

  const now = new Date();
  const todayKey = getDateKey(now);
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  const yestKey = getDateKey(yest);
  const targetKey = getDateKey(d);

  if (targetKey === todayKey) return isRu ? 'Сегодня' : 'Bugun';
  if (targetKey === yestKey) return isRu ? 'Вчера' : 'Kecha';

  const day = d.getDate();
  const month = (isRu ? RU_MONTHS : UZ_MONTHS)[d.getMonth()];
  if (d.getFullYear() !== now.getFullYear()) {
    return `${day}-${month} ${d.getFullYear()}`;
  }
  return isRu ? `${day} ${month}` : `${day}-${month}`;
}

function formatLastSeenDateTime(lastSeenAt) {
  const d = new Date(lastSeenAt);
  if (isNaN(d.getTime())) return '';
  const dayLabel = formatChatDayLabel(d);
  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${dayLabel}, ${timeStr}`;
}

function buildChatDatePillHtml(label) {
  return `
    <div class="flex justify-center my-2">
      <span class="px-3 py-1 rounded-full bg-slate-200/80 text-slate-600 text-[11px] font-bold shadow-2xs">
        ${escapeHtml(label)}
      </span>
    </div>
  `;
}

function buildUnreadDividerHtml(count) {
  const isRu = APP_STATE.lang === 'ru';
  const label = isRu
    ? `Непрочитанные сообщения (${count})`
    : `O'qilmagan xabarlar (${count})`;
  return `
    <div id="chat-unread-divider" class="flex items-center gap-2 my-3">
      <div class="flex-1 h-px bg-teal-300/70"></div>
      <span class="px-3 py-1 rounded-full bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-extrabold whitespace-nowrap shadow-2xs">
        ${escapeHtml(label)}
      </span>
      <div class="flex-1 h-px bg-teal-300/70"></div>
    </div>
  `;
}

function scrollToUnreadDivider() {
  const div = document.getElementById('chat-unread-divider');
  const box = document.getElementById('chat-messages');
  if (!div || !box) return false;
  const topOffset = div.offsetTop - 24;
  box.scrollTop = Math.max(0, topOffset);
  return true;
}

function unlockNotifAudio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!flirtAudioCtx) flirtAudioCtx = new AudioCtx();
      if (flirtAudioCtx.state === 'suspended') {
        flirtAudioCtx.resume().catch(() => {});
      }
    }
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  } catch (e) {}
}

document.addEventListener('touchstart', unlockNotifAudio, { passive: true });
document.addEventListener('click', unlockNotifAudio, { passive: true });

function playNotifSound(pushTitle, pushBody) {
  try {
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success');
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
  } catch (e) {}

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      if (!flirtAudioCtx) flirtAudioCtx = new AudioCtx();
      const triggerBeep = () => {
        const now = flirtAudioCtx.currentTime;
        [660, 880].forEach((freq, i) => {
          const osc = flirtAudioCtx.createOscillator();
          const gain = flirtAudioCtx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.11);
          gain.gain.setValueAtTime(0.2, now + i * 0.11);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.22);
          osc.connect(gain);
          gain.connect(flirtAudioCtx.destination);
          osc.start(now + i * 0.11);
          osc.stop(now + i * 0.11 + 0.23);
        });
      };
      if (flirtAudioCtx.state === 'suspended') {
        flirtAudioCtx.resume().then(triggerBeep).catch(() => {});
      } else {
        triggerBeep();
      }
    }
  } catch (e) {}

  try {
    if (pushTitle && document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(pushTitle, { body: pushBody || '' });
    }
  } catch (e) {}
}

function formatVoiceDur(sec) {
  if (!isFinite(sec) || sec <= 0) return '0:00';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

function isPartnerOnline(lastSeenAt) {
  if (!lastSeenAt) return false;
  return (Date.now() - new Date(lastSeenAt).getTime()) < 120000;
}

function formatPartnerOnlineStatus(lastSeenAt) {
  const isRu = APP_STATE.lang === 'ru';
  if (!lastSeenAt) return isRu ? 'Был(а) недавно' : 'Yaqinda faol edi';
  if (isPartnerOnline(lastSeenAt)) return isRu ? '● В сети' : '● Onlayn';
  return formatLastSeenDateTime(lastSeenAt) || formatTimeAgo(lastSeenAt);
}

function updatePartnerStatusUi(lastSeenAt) {
  const statusEl = document.getElementById('chat-partner-status');
  if (!statusEl) return;
  const txt = formatPartnerOnlineStatus(lastSeenAt);
  const isOnline = txt.includes('Onlayn') || txt.includes('сети');
  statusEl.className = isOnline ? 'text-[11px] text-emerald-600 font-bold' : 'text-[11px] text-slate-500';
  statusEl.textContent = txt;
}

function updateVideoMenuLabel() {
  const menu = document.getElementById('chat-media-menu');
  if (!menu) return;
  const walk = (el) => {
    el.childNodes.forEach(node => {
      if (node.nodeType === 3 && node.nodeValue && node.nodeValue.includes('10s')) {
        node.nodeValue = node.nodeValue.replace('10s', '20s');
      } else if (node.nodeType === 1) {
        walk(node);
      }
    });
  };
  walk(menu);
}

function forceVideoUnmute(v) {
  if (!v) return;
  try {
    v.muted = false;
    v.defaultMuted = false;
    v.volume = 1;
  } catch (e) {}
}

function closeChatActionModal() {
  const el = document.getElementById('flirt-msg-action-modal');
  if (el) el.remove();
}

function showChatActionModal(title, bodyHtml) {
  closeChatActionModal();
  const overlay = document.createElement('div');
  overlay.id = 'flirt-msg-action-modal';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.55);display:flex;align-items:flex-end;justify-content:center;padding:12px;';
  overlay.onclick = (e) => {
    if (e.target === overlay) closeChatActionModal();
  };
  overlay.innerHTML = `
    <div style="width:100%;max-width:420px;background:#ffffff;border-radius:24px;padding:16px;box-shadow:0 20px 40px rgba(0,0,0,0.25);">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
        <div style="font-weight:800;font-size:15px;color:#0f172a;">${title}</div>
        <button type="button" onclick="closeChatActionModal()" style="width:32px;height:32px;border-radius:999px;background:#f1f5f9;border:none;font-weight:700;color:#475569;cursor:pointer;">✕</button>
      </div>
      ${bodyHtml}
    </div>
  `;
  document.body.appendChild(overlay);
}

function openVideoFullscreen(url) {
  const old = document.getElementById('flirt-video-fs-modal');
  if (old) old.remove();
  const modal = document.createElement('div');
  modal.id = 'flirt-video-fs-modal';
  modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000000;display:flex;flex-direction:column;align-items:center;justify-content:center;';
  modal.innerHTML = `
    <button type="button" onclick="document.getElementById('flirt-video-fs-modal')?.remove()" style="position:absolute;top:14px;right:14px;z-index:10;width:40px;height:40px;border-radius:999px;background:rgba(255,255,255,0.2);color:#fff;font-size:18px;font-weight:700;border:none;cursor:pointer;">✕</button>
    <video id="flirt-fs-video-el" src="${url}" controls autoplay playsinline style="width:100%;height:100%;object-fit:contain;"></video>
  `;
  document.body.appendChild(modal);
  const v = document.getElementById('flirt-fs-video-el');
  if (v) {
    forceVideoUnmute(v);
    v.addEventListener('loadedmetadata', () => forceVideoUnmute(v));
    v.addEventListener('play', () => forceVideoUnmute(v));
  }
}

function scrollChatToBottom() {
  const box = document.getElementById('chat-messages');
  if (box) {
    box.scrollTop = box.scrollHeight;
  }
}

function onChatMediaLoad() {
  const box = document.getElementById('chat-messages');
  if (!box) return;
  if (activeChatFirstUnreadId && document.getElementById('chat-unread-divider')) return;
  const nearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 260;
  if (Date.now() < chatPinBottomUntil || nearBottom) {
    scrollChatToBottom();
  }
}

function observeChatInnerResize() {
  const inner = document.getElementById('chat-messages-inner');
  if (!inner || typeof ResizeObserver === 'undefined') return;
  if (chatResizeObserver) chatResizeObserver.disconnect();
  chatResizeObserver = new ResizeObserver(() => {
    if (activeChatFirstUnreadId && document.getElementById('chat-unread-divider')) return;
    if (Date.now() < chatPinBottomUntil) {
      scrollChatToBottom();
    }
  });
  chatResizeObserver.observe(inner);
}

function bindChatLongPress() {
  const box = document.getElementById('chat-messages');
  if (!box || box.dataset.lpBound) return;
  box.dataset.lpBound = '1';

  let lpTimer = null;
  let startX = 0;
  let startY = 0;

  const cancelLp = () => {
    if (lpTimer) {
      clearTimeout(lpTimer);
      lpTimer = null;
    }
  };

  const startLp = (e, clientX, clientY) => {
    cancelLp();
    const bubble = e.target.closest('[data-msg-id]');
    if (!bubble) return;
    const msgId = bubble.dataset.msgId;
    const mine = bubble.dataset.mine === '1';
    startX = clientX;
    startY = clientY;

    lpTimer = setTimeout(() => {
      lpTimer = null;
      window._flirtLongPressFired = Date.now();
      try {
        window.Telegram?.WebApp?.HapticFeedback?.impactOccurred('medium');
        if (navigator.vibrate) navigator.vibrate(40);
      } catch (err) {}
      openMessageActions(msgId, mine);
    }, 1000);
  };

  box.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { cancelLp(); return; }
    startLp(e, e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });

  box.addEventListener('touchmove', (e) => {
    if (!lpTimer || !e.touches.length) return;
    if (Math.abs(e.touches[0].clientX - startX) > 10 || Math.abs(e.touches[0].clientY - startY) > 10) {
      cancelLp();
    }
  }, { passive: true });

  box.addEventListener('touchend', cancelLp, { passive: true });
  box.addEventListener('touchcancel', cancelLp, { passive: true });

  box.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    startLp(e, e.clientX, e.clientY);
  });
  box.addEventListener('mousemove', (e) => {
    if (!lpTimer) return;
    if (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10) {
      cancelLp();
    }
  });
  box.addEventListener('mouseup', cancelLp);
  box.addEventListener('mouseleave', cancelLp);

  box.addEventListener('click', (e) => {
    if (Date.now() - (window._flirtLongPressFired || 0) < 450) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  box.addEventListener('contextmenu', (e) => {
    if (e.target.closest('[data-msg-id]')) {
      e.preventDefault();
    }
  });
}

function syncChatViewportHeight() {
  const roomEl = document.getElementById('chat-room-view');
  if (!roomEl || roomEl.classList.contains('hidden')) return;
  const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  roomEl.style.height = `${h}px`;
  window.scrollTo(0, 0);
  if (activeChatFirstUnreadId && document.getElementById('chat-unread-divider')) {
    scrollToUnreadDivider();
  } else {
    scrollChatToBottom();
  }
}

function setFullscreenChatLayout(isRoomOpen) {
  const roomEl = document.getElementById('chat-room-view');
  const msgBox = document.getElementById('chat-messages');
  const headerEl = document.querySelector('header');
  const navEl = document.querySelector('nav');
  const backBar = document.getElementById('universal-back-bar');

  if (isRoomOpen) {
    document.body.style.overflow = 'hidden';
    if (headerEl) headerEl.classList.add('hidden');
    if (navEl) navEl.classList.add('hidden');
    if (backBar) backBar.classList.add('hidden');
    if (roomEl) {
      roomEl.className = 'fixed top-0 left-0 right-0 z-40 flex flex-col bg-[#effaf5] max-w-md mx-auto px-2.5 pb-2.5 pt-0 gap-2';
      const topPartnerBar = roomEl.firstElementChild;
      if (topPartnerBar && topPartnerBar !== msgBox) {
        topPartnerBar.classList.add('-mx-2.5', '!rounded-none', '!rounded-b-2xl', '!border-t-0', '!border-x-0', '!px-3', '!py-2', 'shrink-0', 'shadow-xs');
      }
      syncChatViewportHeight();
    }
    if (msgBox) {
      msgBox.className = 'flex-1 min-h-0 overflow-y-auto px-1 py-2';
      msgBox.style.height = 'auto';
      msgBox.style.maxHeight = 'none';
      msgBox.style.overflowAnchor = 'none';
      msgBox.style.scrollBehavior = 'auto';
    }
    if (window.visualViewport && !window._flirtVpBound) {
      window.visualViewport.addEventListener('resize', syncChatViewportHeight);
      window._flirtVpBound = true;
    }
  } else {
    document.body.style.overflow = '';
    if (headerEl) headerEl.classList.remove('hidden');
    if (navEl) navEl.classList.remove('hidden');
    if (roomEl) {
      roomEl.className = 'hidden space-y-3';
      roomEl.style.height = '';
    }
    if (chatResizeObserver) {
      chatResizeObserver.disconnect();
      chatResizeObserver = null;
    }
    if (typeof updateBackBar === 'function' && APP_STATE.activeTab) {
      updateBackBar(APP_STATE.activeTab);
    }
  }
}

async function getMatchedUserIds(myId) {
  const { data: matches } = await sb
    .from('matches')
    .select('user1_id, user2_id')
    .or(`user1_id.eq.${myId},user2_id.eq.${myId}`);
  const set = new Set();
  (matches || []).forEach(m => set.add(m.user1_id === myId ? m.user2_id : m.user1_id));
  return set;
}

function renderChatOnlineStrip(partners) {
  const unreadEl = document.getElementById('chat-unread-total');
  const headerCard = unreadEl?.parentElement;
  if (!headerCard) return;

  let strip = document.getElementById('chat-online-strip');
  const onlineUsers = (partners || []).filter(p => isPartnerOnline(p.last_seen_at));

  if (!onlineUsers.length) {
    if (strip) strip.remove();
    return;
  }

  if (!strip) {
    strip = document.createElement('div');
    strip.id = 'chat-online-strip';
    strip.className = 'flex-1 min-w-0 flex items-center gap-2.5 overflow-x-auto px-2 py-0.5';
    strip.style.scrollbarWidth = 'none';
    headerCard.insertBefore(strip, unreadEl);
  }

  strip.innerHTML = onlineUsers.map(p => {
    const photo = p.photos?.[0] || 'https://placehold.co/100';
    return `
      <button type="button" onclick='openChatWithId("${p.id}")' class="flex flex-col items-center shrink-0 active:scale-95 transition">
        <div class="relative">
          <img src="${photo}" class="w-10 h-10 rounded-full object-cover border-2 border-emerald-500 shadow-xs" />
          <span class="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white"></span>
        </div>
        <span class="text-[10px] font-bold text-slate-700 truncate max-w-[46px] mt-0.5">${escapeHtml(p.first_name || '')}</span>
      </button>
    `;
  }).join('');
}

async function refreshChatOnlineStripOnly() {
  if (!APP_STATE.profile || APP_STATE.activeTab !== 'chat' || APP_STATE.activeChatPartner) return;
  const myId = APP_STATE.profile.id;
  const [{ data: matches }, { data: msgs }] = await Promise.all([
    sb.from('matches').select('user1_id, user2_id').or(`user1_id.eq.${myId},user2_id.eq.${myId}`),
    sb.from('messages').select('sender_id, receiver_id').or(`sender_id.eq.${myId},receiver_id.eq.${myId}`).order('created_at', { ascending: false }).limit(80)
  ]);

  const partnerIds = new Set();
  (matches || []).forEach(m => partnerIds.add(m.user1_id === myId ? m.user2_id : m.user1_id));
  (msgs || []).forEach(m => partnerIds.add(m.sender_id === myId ? m.receiver_id : m.sender_id));

  if (!partnerIds.size) {
    renderChatOnlineStrip([]);
    return;
  }

  const { data: partners } = await sb.from('profiles').select('id, first_name, photos, last_seen_at').in('id', Array.from(partnerIds));
  renderChatOnlineStrip(partners || []);
}

// --- 1. LAYK BO'LIMI (TZ 10-band) ---
async function renderLikesTab() {
  const isRu = APP_STATE.lang === 'ru';
  const myId = APP_STATE.profile.id;
  const listEl = document.getElementById('likes-list');
  const countEl = document.getElementById('likes-count-pill');
  listEl.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center text-slate-400 border border-[#dbece4]">${t('loading')}</div>`;

  const [{ data: incoming }, matchedIds] = await Promise.all([
    sb.from('swipes')
      .select('swiper_id, action, created_at')
      .eq('target_id', myId)
      .in('action', ['like', 'superlike'])
      .order('created_at', { ascending: false }),
    getMatchedUserIds(myId),
  ]);

  const items = (incoming || []).filter(x => !matchedIds.has(x.swiper_id));
  countEl.textContent = items.length;

  if (!items.length) {
    listEl.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center text-slate-500 border border-[#dbece4] text-sm">${isRu ? 'Пока новых лайков нет.' : "Hozircha yangi layklar yo'q."}</div>`;
    return;
  }

  const ids = items.map(x => x.swiper_id);
  const { data: users } = await sb.from('profiles').select('*').in('id', ids);
  const userMap = new Map((users || []).map(u => [u.id, u]));

  listEl.innerHTML = items.map(item => {
    const u = userMap.get(item.swiper_id);
    if (!u) return '';
    const photo = u.photos?.[0] || 'https://placehold.co/200x200';
    const badge = item.action === 'superlike'
      ? (isRu ? '⭐ СУПЕР ЛАЙК' : '⭐ SUPER LAYK')
      : (isRu ? '❤️ ЛАЙК' : '❤️ LAYK');

    return `
      <div class="bg-white rounded-2xl p-3 border border-[#dbece4] flex items-center gap-3">
        <img src="${photo}" onclick="openUserProfileModal('${u.id}', 'likes')" class="w-16 h-16 rounded-2xl object-cover border border-[#dbece4] shrink-0 cursor-pointer" />
        <div class="flex-1 min-w-0">
          <div class="font-bold text-sm text-slate-900 truncate">${u.first_name}, ${u.age}</div>
          <div class="text-[11px] text-rose-500 font-bold">${badge}</div>
          <div class="flex gap-2 mt-2">
            <button onclick="openUserProfileModal('${u.id}', 'likes')" class="px-3 py-1.5 rounded-xl bg-[#effaf5] border border-[#dbece4] text-xs font-bold text-slate-700">${isRu ? '👤 Профиль' : '👤 Profil'}</button>
            <button onclick='acceptLikeAndChat("${u.id}")' class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold">${isRu ? '💬 Принять и написать' : '💬 Qabul qilish va yozish'}</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function acceptLikeAndChat(userId) {
  const myId = APP_STATE.profile.id;
  await sb.from('swipes').upsert({
    swiper_id: myId,
    target_id: userId,
    action: 'like',
  }, { onConflict: 'swiper_id,target_id' });

  await sb.from('matches').upsert({
    user1_id: myId < userId ? myId : userId,
    user2_id: myId < userId ? userId : myId,
  }, { onConflict: 'user1_id,user2_id' });

  refreshNotificationBadges();
  openChatWithId(userId);
}

// --- 2. CHAT BO'LIMI (TZ 11-band) ---
async function renderChatTab() {
  const isRu = APP_STATE.lang === 'ru';
  updateVideoMenuLabel();
  if (APP_STATE.activeChatPartner) {
    document.getElementById('chat-list-view').classList.add('hidden');
    setFullscreenChatLayout(true);
    return;
  }
  stopChatLiveSync();
  setFullscreenChatLayout(false);
  document.getElementById('chat-list-view').classList.remove('hidden');

  const listEl = document.getElementById('chat-conversations');
  listEl.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center text-slate-400 border border-[#dbece4]">${t('loading')}</div>`;

  const myId = APP_STATE.profile.id;
  const { data: matches } = await sb
    .from('matches')
    .select('*')
    .or(`user1_id.eq.${myId},user2_id.eq.${myId}`);

  const { data: msgs } = await sb
    .from('messages')
    .select('*')
    .or(`sender_id.eq.${myId},receiver_id.eq.${myId}`)
    .order('created_at', { ascending: false });

  const partnerIds = new Set();
  (matches || []).forEach(m => partnerIds.add(m.user1_id === myId ? m.user2_id : m.user1_id));
  (msgs || []).forEach(m => partnerIds.add(m.sender_id === myId ? m.receiver_id : m.sender_id));

  if (!partnerIds.size) {
    renderChatOnlineStrip([]);
    document.getElementById('chat-unread-total').textContent = '0';
    listEl.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center text-slate-500 border border-[#dbece4] text-sm">${isRu ? 'Пока нет чатов. Ставьте лайки анкетам!' : "Hozircha suhbatlar yo'q. Anketalarga layk bosing!"}</div>`;
    return;
  }

  const { data: partners } = await sb.from('profiles').select('*').in('id', Array.from(partnerIds));
  renderChatOnlineStrip(partners || []);
  let totalUnread = 0;

  listEl.innerHTML = (partners || []).map(p => {
    const pMsgs = (msgs || []).filter(m =>
      (m.sender_id === p.id && m.receiver_id === myId && !m.deleted_by_receiver) ||
      (m.sender_id === myId && m.receiver_id === p.id && !m.deleted_by_sender)
    );
    const lastMsg = pMsgs[0];
    const unread = pMsgs.filter(m => m.sender_id === p.id && !m.is_read).length;
    totalUnread += unread;
    const online = isPartnerOnline(p.last_seen_at);
    const cleanPreviewText = (lastMsg?.text || '').replace(/\u200B+$/g, '');
    const preview = !lastMsg ? (isRu ? 'Начните общение' : 'Suhbatni boshlang') :
      lastMsg.media_type === 'image' ? (isRu ? '🖼️ Фото' : '🖼️ Rasm') :
      lastMsg.media_type === 'video' ? (isRu ? '🎥 Видео' : '🎥 Video') :
      lastMsg.media_type === 'voice' ? (isRu ? '🎙️ Голосовое' : '🎙️ Ovozli xabar') : cleanPreviewText;

    return `
      <div onclick='openChatWithId("${p.id}")' class="bg-white rounded-2xl p-3 border border-[#dbece4] flex items-center gap-3 cursor-pointer active:scale-[0.99] transition">
        <div class="relative shrink-0">
          <img src="${p.photos?.[0] || 'https://placehold.co/100'}" class="w-12 h-12 rounded-full object-cover border border-[#dbece4]" />
          ${online ? `<span class="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white"></span>` : ''}
        </div>
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between">
            <span class="font-bold text-sm text-slate-900 truncate">${p.first_name}, ${p.age}</span>
            <span class="text-[11px] text-slate-400">${lastMsg ? formatTimeAgo(lastMsg.created_at) : ''}</span>
          </div>
          <div class="flex items-center justify-between mt-0.5">
            <span class="text-xs text-slate-500 truncate">${escapeHtml(preview)}</span>
            ${unread > 0 ? `<span class="min-w-[22px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center">${unread}</span>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('chat-unread-total').textContent = totalUnread;
}

async function openChatWithId(userId) {
  const { data } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (data) openChatWithUser(data);
}

function bindChatTypingInput() {
  const inp = document.getElementById('chat-input');
  if (!inp || inp.dataset.typingBound) return;
  inp.addEventListener('input', () => {
    const now = Date.now();
    if (!APP_STATE.activeChatPartner || !APP_STATE.realtimeChannel || now - lastTypingSent < 1400) return;
    lastTypingSent = now;
    APP_STATE.realtimeChannel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { from: APP_STATE.profile.id, to: APP_STATE.activeChatPartner.id },
    });
  });
  inp.addEventListener('focus', () => {
    if (activeChatFirstUnreadId) {
      activeChatFirstUnreadId = null;
      activeChatUnreadCount = 0;
      document.getElementById('chat-unread-divider')?.remove();
    }
    chatPinBottomUntil = Date.now() + 900;
    setTimeout(syncChatViewportHeight, 120);
    setTimeout(syncChatViewportHeight, 320);
  });
  inp.dataset.typingBound = '1';
}

function startChatLiveSync() {
  stopChatLiveSync();
  chatLiveSyncTimer = setInterval(async () => {
    const partner = APP_STATE.activeChatPartner;
    if (!partner || !APP_STATE.profile) return;
    const myId = APP_STATE.profile.id;

    const [{ data: freshPartner }, { data: newIncoming }] = await Promise.all([
      sb.from('profiles').select('last_seen_at').eq('id', partner.id).maybeSingle(),
      sb.from('messages')
        .select('*')
        .or(`and(sender_id.eq.${myId},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${myId})`)
        .order('created_at', { ascending: true }),
    ]);

    if (freshPartner?.last_seen_at) {
      partner.last_seen_at = freshPartner.last_seen_at;
      const statusEl = document.getElementById('chat-partner-status');
      if (statusEl && !statusEl.textContent.includes('✍️')) {
        updatePartnerStatusUi(freshPartner.last_seen_at);
      }
    }

    if (newIncoming) {
      const visible = newIncoming.filter(m =>
        (m.sender_id === myId && !m.deleted_by_sender) ||
        (m.sender_id === partner.id && !m.deleted_by_receiver)
      );
      const hasDiff = visible.length !== Object.keys(chatMsgCache).length ||
        visible.some(m => !chatMsgCache[m.id] || chatMsgCache[m.id].is_read !== m.is_read || chatMsgCache[m.id].text !== m.text);
      if (hasDiff) {
        const unreadIds = visible.filter(m => m.sender_id === partner.id && !m.is_read).map(m => m.id);
        if (unreadIds.length) {
          await sb.from('messages').update({ is_read: true }).in('id', unreadIds);
        }
        renderMessagesFromList(visible);
        refreshNotificationBadges();
      }
    }
  }, 3000);
}

function stopChatLiveSync() {
  if (chatLiveSyncTimer) {
    clearInterval(chatLiveSyncTimer);
    chatLiveSyncTimer = null;
  }
}

async function openChatWithUser(user) {
  APP_STATE.activeChatPartner = user;
  activeChatFirstUnreadId = null;
  activeChatUnreadCount = 0;
  chatPinBottomUntil = Date.now() + 3000;
  if (APP_STATE.activeTab !== 'chat') switchTab('chat');
  else renderChatTab();

  bindChatTypingInput();
  bindChatLongPress();
  updateVideoMenuLabel();
  document.getElementById('chat-partner-avatar').src = user.photos?.[0] || '';
  document.getElementById('chat-partner-name').textContent = `${user.first_name}, ${user.age}`;
  updatePartnerStatusUi(user.last_seen_at);

  const { data: unreadRows } = await sb
    .from('messages')
    .select('id')
    .eq('sender_id', user.id)
    .eq('receiver_id', APP_STATE.profile.id)
    .eq('is_read', false)
    .order('created_at', { ascending: true });

  if (unreadRows && unreadRows.length > 0) {
    activeChatFirstUnreadId = unreadRows[0].id;
    activeChatUnreadCount = unreadRows.length;
    chatPinBottomUntil = 0;
  }

  await sb.from('messages')
    .update({ is_read: true })
    .eq('sender_id', user.id)
    .eq('receiver_id', APP_STATE.profile.id)
    .eq('is_read', false);

  await loadChatMessages();
  refreshNotificationBadges();
  startChatLiveSync();
}

function closeChatRoom() {
  stopChatLiveSync();
  cancelVoiceRecord();
  APP_STATE.activeChatPartner = null;
  activeChatFirstUnreadId = null;
  activeChatUnreadCount = 0;
  closeChatActionModal();
  const picker = document.getElementById('chat-emoji-picker');
  if (picker) picker.classList.add('hidden');
  renderChatTab();
}

function openChatPartnerProfile() {
  if (APP_STATE.activeChatPartner) {
    stopChatLiveSync();
    setFullscreenChatLayout(false);
    openUserProfileModal(APP_STATE.activeChatPartner.id, 'chat');
  }
}

function buildChatBubbleHtml(m) {
  const isRu = APP_STATE.lang === 'ru';
  const myId = APP_STATE.profile.id;
  const mine = m.sender_id === myId;
  const rawText = String(m.text || '');
  const isEdited = Boolean(m.is_edited) || rawText.endsWith(EDITED_MSG_MARK) ||
    (m.updated_at && m.created_at && (new Date(m.updated_at).getTime() - new Date(m.created_at).getTime() > 2000));
  const cleanText = rawText.replace(/\u200B+$/g, '');

  let content = '';
  if (m.media_type === 'image') {
    content = `<img src="${m.media_url}" onload="onChatMediaLoad()" onclick="openLightbox(['${m.media_url}'], 0)" class="w-[210px] h-[240px] object-cover rounded-xl cursor-pointer bg-black/10" />`;
  } else if (m.media_type === 'video') {
    content = `
      <div class="space-y-1.5">
        <video src="${m.media_url}" controls playsinline preload="metadata"
          onclick="forceVideoUnmute(this)"
          onloadedmetadata="forceVideoUnmute(this);onChatMediaLoad()"
          onloadeddata="forceVideoUnmute(this)"
          onplay="forceVideoUnmute(this)"
          onplaying="forceVideoUnmute(this)"
          class="w-[240px] h-[200px] object-contain rounded-xl bg-black"></video>
        <button type="button" onclick="openVideoFullscreen('${m.media_url}')" class="w-full py-1.5 rounded-lg ${mine ? 'bg-white/20 text-white' : 'bg-[#effaf5] text-teal-800 border border-[#dbece4]'} text-xs font-bold">
          ⛶ ${isRu ? 'На весь экран' : 'Katta ekran'}
        </button>
      </div>`;
  } else if (m.media_type === 'voice') {
    content = `
      <div class="space-y-1">
        <audio src="${m.media_url}" controls preload="metadata"
          onplay="this.muted=false;this.volume=1;"
          onloadedmetadata="const d=this.parentElement.querySelector('.voice-dur');if(d)d.textContent=formatVoiceDur(this.duration);"
          class="w-52 h-9"></audio>
        <div class="flex items-center justify-between text-[10px] opacity-85 px-1">
          <span>🎙️ ${isRu ? 'Голосовое' : 'Ovozli xabar'}</span>
          <span class="voice-dur font-bold">--:--</span>
        </div>
      </div>`;
  } else {
    content = `<p class="text-sm break-words">${escapeHtml(cleanText)}</p>`;
  }

  const time = new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const editedLabel = isEdited ? `<span class="italic opacity-80">${isRu ? 'редактирован' : 'tahrirlandi'}</span>` : '';
  const ticks = mine
    ? (m.is_read
      ? `<span class="text-sky-500 font-extrabold text-xs">✓✓</span>`
      : `<span class="text-slate-400 font-bold">✓</span>`)
    : '';

  return `
    <div id="msg-wrap-${m.id}" data-date-key="${getDateKey(m.created_at)}" class="flex flex-col ${mine ? 'items-end' : 'items-start'}">
      <div data-msg-id="${m.id}" data-mine="${mine ? '1' : '0'}"
        style="-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;"
        class="max-w-[80%] rounded-2xl px-3.5 py-2 cursor-pointer active:scale-[0.98] transition ${mine ? 'bg-teal-600 text-white' : 'bg-white border border-[#dbece4] text-slate-900'} shadow-xs">
        ${content}
      </div>
      <div class="flex items-center gap-1.5 mt-0.5 px-1 text-[10px] text-slate-400">
        <span>${time}</span>${editedLabel}${ticks}
      </div>
    </div>
  `;
}

function renderMessagesFromList(msgs) {
  const isRu = APP_STATE.lang === 'ru';
  const box = document.getElementById('chat-messages');
  if (!box) return;
  bindChatLongPress();
  chatMsgCache = {};
  msgs.forEach(m => { chatMsgCache[m.id] = m; });

  if (!msgs.length) {
    box.innerHTML = `<div class="text-center text-xs text-slate-400 py-10">${isRu ? 'Начните общение первым.' : "Suhbatni birinchi bo'lib boshlang."}</div>`;
    return;
  }

  const wasNearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 240;
  let lastDateKey = '';
  let unreadInserted = false;
  const parts = [];

  msgs.forEach(m => {
    const dayKey = getDateKey(m.created_at);
    if (dayKey && dayKey !== lastDateKey) {
      parts.push(buildChatDatePillHtml(formatChatDayLabel(m.created_at)));
      lastDateKey = dayKey;
    }
    if (!unreadInserted && activeChatFirstUnreadId && String(m.id) === String(activeChatFirstUnreadId) && activeChatUnreadCount > 0) {
      parts.push(buildUnreadDividerHtml(activeChatUnreadCount));
      unreadInserted = true;
    }
    parts.push(buildChatBubbleHtml(m));
  });

  box.innerHTML = `<div id="chat-messages-inner" class="space-y-2.5">${parts.join('')}</div>`;
  observeChatInnerResize();

  if (unreadInserted) {
    scrollToUnreadDivider();
    requestAnimationFrame(scrollToUnreadDivider);
  } else if (Date.now() < chatPinBottomUntil || wasNearBottom) {
    scrollChatToBottom();
    requestAnimationFrame(scrollChatToBottom);
  }
}

async function loadChatMessages() {
  const partner = APP_STATE.activeChatPartner;
  if (!partner) return;
  const myId = APP_STATE.profile.id;
  if (!activeChatFirstUnreadId) {
    chatPinBottomUntil = Date.now() + 2500;
  }

  const { data } = await sb
    .from('messages')
    .select('*')
    .or(`and(sender_id.eq.${myId},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${myId})`)
    .order('created_at', { ascending: true });

  const msgs = (data || []).filter(m =>
    (m.sender_id === myId && !m.deleted_by_sender) ||
    (m.sender_id === partner.id && !m.deleted_by_receiver)
  );

  renderMessagesFromList(msgs);
  if (activeChatFirstUnreadId && document.getElementById('chat-unread-divider')) {
    setTimeout(scrollToUnreadDivider, 120);
    setTimeout(scrollToUnreadDivider, 380);
  } else {
    setTimeout(scrollChatToBottom, 150);
    setTimeout(scrollChatToBottom, 450);
  }
}

function appendOptimisticMessage(m) {
  chatMsgCache[m.id] = m;
  chatPinBottomUntil = Date.now() + 1200;
  const inner = document.getElementById('chat-messages-inner');
  const box = document.getElementById('chat-messages');
  const newDayKey = getDateKey(m.created_at);

  if (inner) {
    const wraps = inner.querySelectorAll('[data-date-key]');
    const lastKey = wraps.length ? wraps[wraps.length - 1].dataset.dateKey : '';
    if (newDayKey && newDayKey !== lastKey) {
      inner.insertAdjacentHTML('beforeend', buildChatDatePillHtml(formatChatDayLabel(m.created_at)));
    }
    inner.insertAdjacentHTML('beforeend', buildChatBubbleHtml(m));
    scrollChatToBottom();
  } else if (box) {
    const pill = newDayKey ? buildChatDatePillHtml(formatChatDayLabel(m.created_at)) : '';
    box.innerHTML = `<div id="chat-messages-inner" class="space-y-2.5">${pill}${buildChatBubbleHtml(m)}</div>`;
    observeChatInnerResize();
    scrollChatToBottom();
  }
}

function appendTempUploadBubble(tempId, type, previewUrl) {
  const isRu = APP_STATE.lang === 'ru';
  const label = isRu ? '⏳ Отправка...' : '⏳ Yuborilmoqda...';
  let innerHtml = '';
  if (type === 'image') {
    innerHtml = `<img src="${previewUrl}" class="w-[210px] h-[240px] object-cover rounded-xl opacity-80" />`;
  } else if (type === 'video') {
    innerHtml = `<video src="${previewUrl}" playsinline muted class="w-[240px] h-[200px] object-contain rounded-xl bg-black opacity-80"></video>`;
  } else {
    innerHtml = `<div class="text-xs font-semibold py-1">🎙️ ${label}</div>`;
  }
  const html = `
    <div id="${tempId}" class="flex flex-col items-end">
      <div class="max-w-[80%] rounded-2xl px-3.5 py-2 bg-teal-600/80 text-white shadow-xs">
        ${innerHtml}
        <div class="text-[11px] font-bold mt-1">${label}</div>
      </div>
    </div>
  `;
  const inner = document.getElementById('chat-messages-inner');
  const box = document.getElementById('chat-messages');
  chatPinBottomUntil = Date.now() + 1200;
  if (inner) {
    inner.insertAdjacentHTML('beforeend', html);
    scrollChatToBottom();
  } else if (box) {
    box.innerHTML = `<div id="chat-messages-inner" class="space-y-2.5">${html}</div>`;
    observeChatInnerResize();
    scrollChatToBottom();
  }
}

function openMessageActions(msgId, mine) {
  const isRu = APP_STATE.lang === 'ru';
  const msg = chatMsgCache[msgId];
  if (!msg) return;
  const canEdit = mine && msg.media_type === 'text';

  showChatActionModal(isRu ? 'Действия с сообщением' : 'Xabar amallari', `
    <div style="display:flex;flex-direction:column;gap:10px;">
      ${canEdit ? `
        <button type="button" onclick="openEditMessageForm('${msgId}')" style="width:100%;padding:13px;border-radius:16px;background:#0d9488;color:#ffffff;font-weight:700;font-size:14px;border:none;cursor:pointer;">
          ${isRu ? '✏️ Редактировать' : '✏️ Tahrirlash'}
        </button>
      ` : ''}
      <button type="button" onclick="closeChatActionModal(); deleteChatMessage('${msgId}', ${mine})" style="width:100%;padding:13px;border-radius:16px;background:#f43f5e;color:#ffffff;font-weight:700;font-size:14px;border:none;cursor:pointer;">
        ${isRu ? '🗑 Удалить' : "🗑 O'chirish"}
      </button>
    </div>
  `);
}

function openEditMessageForm(msgId) {
  const isRu = APP_STATE.lang === 'ru';
  const msg = chatMsgCache[msgId];
  if (!msg) return;
  const cleanText = String(msg.text || '').replace(/\u200B+$/g, '');
  showChatActionModal(isRu ? '✏️ Редактировать сообщение' : '✏️ Xabarni tahrirlash', `
    <div style="display:flex;flex-direction:column;gap:12px;">
      <textarea id="edit-msg-input" rows="3" style="width:100%;background:#effaf5;border:1px solid #dbece4;border-radius:16px;padding:12px;font-size:14px;outline:none;box-sizing:border-box;">${escapeHtml(cleanText)}</textarea>
      <button type="button" onclick="saveEditedMessage('${msgId}')" style="width:100%;padding:13px;border-radius:16px;background:#0d9488;color:#ffffff;font-weight:700;font-size:14px;border:none;cursor:pointer;">
        ${isRu ? 'Сохранить' : 'Saqlash'}
      </button>
    </div>
  `);
}

async function saveEditedMessage(msgId) {
  const newText = document.getElementById('edit-msg-input').value.trim().replace(/\u200B+$/g, '');
  if (!newText) return;
  await sb.from('messages').update({ text: newText + EDITED_MSG_MARK }).eq('id', msgId);
  closeChatActionModal();
  loadChatMessages();
}

async function sendTextMessage() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim().replace(/\u200B+$/g, '');
  if (!text || !APP_STATE.activeChatPartner) return;
  input.value = '';
  const picker = document.getElementById('chat-emoji-picker');
  if (picker) picker.classList.add('hidden');

  activeChatFirstUnreadId = null;
  activeChatUnreadCount = 0;
  document.getElementById('chat-unread-divider')?.remove();

  const { data } = await sb.from('messages').insert({
    sender_id: APP_STATE.profile.id,
    receiver_id: APP_STATE.activeChatPartner.id,
    text,
    media_type: 'text',
  }).select().single();

  if (data) appendOptimisticMessage(data);
  else loadChatMessages();
}

function toggleChatMediaMenu() {
  updateVideoMenuLabel();
  document.getElementById('chat-media-menu').classList.toggle('hidden');
}

function insertQuickEmoji() {
  let picker = document.getElementById('chat-emoji-picker');
  if (!picker) {
    const emojis = ['😊', '😍', '🥰', '😘', '❤️', '💕', '🔥', '😂', '🤣', '🥺', '😉', '🤗', '😋', '🥳', '🌹', '💐', '👍', '👏', '🙌', '💯', '✨', '🥂', '💎', '🎉'];
    picker = document.createElement('div');
    picker.id = 'chat-emoji-picker';
    picker.className = 'hidden bg-white border border-[#dbece4] rounded-2xl p-2.5 grid grid-cols-8 gap-1.5 shadow-sm mb-2';
    picker.innerHTML = emojis.map(e => `
      <button type="button" onclick="pickEmoji('${e}')" class="text-xl py-1 rounded-xl hover:bg-[#effaf5] active:scale-90 transition">${e}</button>
    `).join('');
    const mediaMenu = document.getElementById('chat-media-menu');
    mediaMenu.parentNode.insertBefore(picker, mediaMenu);
  }
  picker.classList.toggle('hidden');
}

function pickEmoji(emoji) {
  const inp = document.getElementById('chat-input');
  inp.value += emoji;
  inp.focus();
}

async function sendChatMedia(input, type) {
  const isRu = APP_STATE.lang === 'ru';
  const file = input.files?.[0];
  if (!file || !APP_STATE.activeChatPartner) return;
  document.getElementById('chat-media-menu').classList.add('hidden');
  const partnerId = APP_STATE.activeChatPartner.id;

  activeChatFirstUnreadId = null;
  activeChatUnreadCount = 0;
  document.getElementById('chat-unread-divider')?.remove();

  if (type === 'video') {
    const previewUrl = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = async () => {
      if (v.duration > 21) {
        URL.revokeObjectURL(previewUrl);
        alert(isRu ? 'Видео в чате не должно превышать 20 секунд!' : 'Chatda video 20 soniyadan oshmasligi kerak!');
        return;
      }
      const tempId = `temp_${Date.now()}`;
      appendTempUploadBubble(tempId, 'video', previewUrl);
      const url = await uploadMediaFile(file, 'chat_videos');
      URL.revokeObjectURL(previewUrl);
      await sb.from('messages').insert({
        sender_id: APP_STATE.profile.id,
        receiver_id: partnerId,
        media_url: url,
        media_type: 'video',
      });
      document.getElementById(tempId)?.remove();
      loadChatMessages();
    };
    v.src = previewUrl;
  } else {
    const previewUrl = URL.createObjectURL(file);
    const tempId = `temp_${Date.now()}`;
    appendTempUploadBubble(tempId, 'image', previewUrl);
    const url = await uploadMediaFile(file, 'chat_images');
    URL.revokeObjectURL(previewUrl);
    await sb.from('messages').insert({
      sender_id: APP_STATE.profile.id,
      receiver_id: partnerId,
      media_url: url,
      media_type: 'image',
    });
    document.getElementById(tempId)?.remove();
    loadChatMessages();
  }
  input.value = '';
}

function showVoiceRecordingBar() {
  const isRu = APP_STATE.lang === 'ru';
  const inp = document.getElementById('chat-input');
  const inputRow = inp?.parentElement;
  if (inputRow) inputRow.classList.add('hidden');

  let bar = document.getElementById('flirt-voice-bar');
  if (bar) bar.remove();

  bar = document.createElement('div');
  bar.id = 'flirt-voice-bar';
  bar.className = 'flex items-center justify-between gap-2 bg-white border border-[#dbece4] rounded-2xl px-3 py-2 shadow-xs';
  bar.innerHTML = `
    <button type="button" onclick="cancelVoiceRecord()" class="px-3 py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold active:scale-95 transition">
      🗑 ${isRu ? 'Отмена' : 'Bekor qilish'}
    </button>
    <div class="flex items-center gap-2 font-bold text-sm text-slate-800">
      <span class="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
      <span id="flirt-voice-timer">0:00</span>
    </div>
    <button type="button" onclick="finishAndSendVoiceRecord()" class="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold active:scale-95 transition">
      ➤ ${isRu ? 'Отправить' : 'Yuborish'}
    </button>
  `;
  if (inputRow && inputRow.parentNode) {
    inputRow.parentNode.insertBefore(bar, inputRow.nextSibling);
  }
}

function hideVoiceRecordingBar() {
  if (voiceTimerInterval) {
    clearInterval(voiceTimerInterval);
    voiceTimerInterval = null;
  }
  document.getElementById('flirt-voice-bar')?.remove();
  const inp = document.getElementById('chat-input');
  const inputRow = inp?.parentElement;
  if (inputRow) inputRow.classList.remove('hidden');
}

function cancelVoiceRecord() {
  if (!isRecordingVoice) {
    hideVoiceRecordingBar();
    return;
  }
  voiceCancelled = true;
  isRecordingVoice = false;
  try { mediaRecorder.stop(); } catch (e) {}
  hideVoiceRecordingBar();
  const btn = document.getElementById('btn-voice-rec');
  if (btn) {
    btn.innerHTML = `🎙️ <span>${t('sendVoice')}</span>`;
    btn.classList.remove('bg-rose-100', 'text-rose-700');
  }
}

function finishAndSendVoiceRecord() {
  if (!isRecordingVoice) return;
  voiceCancelled = false;
  isRecordingVoice = false;
  try { mediaRecorder.stop(); } catch (e) {}
  hideVoiceRecordingBar();
  const btn = document.getElementById('btn-voice-rec');
  if (btn) {
    btn.innerHTML = `🎙️ <span>${t('sendVoice')}</span>`;
    btn.classList.remove('bg-rose-100', 'text-rose-700');
  }
}

async function toggleVoiceRecord() {
  const isRu = APP_STATE.lang === 'ru';
  document.getElementById('chat-media-menu')?.classList.add('hidden');
  if (!isRecordingVoice) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceChunks = [];
      voiceCancelled = false;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : (MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '');
      mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) voiceChunks.push(e.data);
      };
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        if (voiceCancelled || !voiceChunks.length) return;
        activeChatFirstUnreadId = null;
        activeChatUnreadCount = 0;
        document.getElementById('chat-unread-divider')?.remove();
        const actualType = mediaRecorder.mimeType || mimeType || 'audio/mp4';
        const ext = actualType.includes('webm') ? 'webm' : 'm4a';
        const blob = new Blob(voiceChunks, { type: actualType });
        const file = new File([blob], `voice_${Date.now()}.${ext}`, { type: actualType });
        const tempId = `temp_${Date.now()}`;
        appendTempUploadBubble(tempId, 'voice', '');
        const url = await uploadMediaFile(file, 'chat_voices');
        await sb.from('messages').insert({
          sender_id: APP_STATE.profile.id,
          receiver_id: APP_STATE.activeChatPartner.id,
          media_url: url,
          media_type: 'voice',
        });
        document.getElementById(tempId)?.remove();
        loadChatMessages();
      };
      mediaRecorder.start();
      isRecordingVoice = true;
      voiceStartTime = Date.now();
      showVoiceRecordingBar();
      voiceTimerInterval = setInterval(() => {
        const el = document.getElementById('flirt-voice-timer');
        if (el) el.textContent = formatVoiceDur((Date.now() - voiceStartTime) / 1000);
      }, 500);
    } catch (e) {
      alert(isRu ? 'Нет доступа к микрофону.' : 'Mikrofonga ruxsat berilmadi.');
    }
  } else {
    finishAndSendVoiceRecord();
  }
}

async function deleteChatMessage(msgId, mine) {
  const field = mine ? 'deleted_by_sender' : 'deleted_by_receiver';
  await sb.from('messages').update({ [field]: true }).eq('id', msgId);
  loadChatMessages();
}

async function blockChatPartner() {
  const isRu = APP_STATE.lang === 'ru';
  if (!APP_STATE.activeChatPartner) return;
  const msg = isRu
    ? `Заблокировать ${APP_STATE.activeChatPartner.first_name}?`
    : `${APP_STATE.activeChatPartner.first_name} ni bloklaysizmi?`;
  if (!confirm(msg)) return;
  await sb.from('blocks').upsert({
    blocker_id: APP_STATE.profile.id,
    blocked_id: APP_STATE.activeChatPartner.id,
  }, { onConflict: 'blocker_id,blocked_id' });
  closeChatRoom();
}

// --- 3. REALTIME VA BILDIRISHNOMALAR (TZ 9-band) ---
function subscribeRealtime() {
  const myId = APP_STATE.profile.id;
  if (APP_STATE.realtimeChannel) sb.removeChannel(APP_STATE.realtimeChannel);

  if (!presenceTimer) {
    presenceTimer = setInterval(() => {
      if (APP_STATE.profile?.id) {
        sb.from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', APP_STATE.profile.id);
      }
    }, 30000);
  }

  if (!badgeSyncTimer) {
    badgeSyncTimer = setInterval(() => {
      refreshNotificationBadges();
      if (APP_STATE.activeTab === 'chat' && !APP_STATE.activeChatPartner && Date.now() - lastOnlineStripSync > 15000) {
        lastOnlineStripSync = Date.now();
        refreshChatOnlineStripOnly();
      }
    }, 5000);
  }

  APP_STATE.realtimeChannel = sb.channel('flirt-realtime')
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (payload?.to === myId && APP_STATE.activeChatPartner?.id === payload.from) {
        const statusEl = document.getElementById('chat-partner-status');
        if (statusEl) {
          const isRu = APP_STATE.lang === 'ru';
          statusEl.className = 'text-[11px] text-teal-600 font-bold';
          statusEl.textContent = isRu ? '✍️ печатает...' : '✍️ xabar yozmoqda...';
          clearTimeout(typingTimer);
          typingTimer = setTimeout(() => {
            if (APP_STATE.activeChatPartner?.id === payload.from) {
              updatePartnerStatusUi(APP_STATE.activeChatPartner.last_seen_at);
            }
          }, 2500);
        }
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${myId}` }, async payload => {
      const isRu = APP_STATE.lang === 'ru';
      const msg = payload.new;
      playNotifSound('Flirt', msg?.text || (isRu ? 'Новое сообщение' : 'Yangi xabar'));
      if (APP_STATE.activeChatPartner && String(APP_STATE.activeChatPartner.id) === String(msg?.sender_id)) {
        if (msg && !chatMsgCache[msg.id]) {
          appendOptimisticMessage(msg);
        }
        await sb.from('messages').update({ is_read: true }).eq('id', msg.id);
      } else if (APP_STATE.activeTab === 'chat' && !APP_STATE.activeChatPartner) {
        renderChatTab();
      }
      refreshNotificationBadges();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `sender_id=eq.${myId}` }, () => {
      if (APP_STATE.activeTab === 'chat' && APP_STATE.activeChatPartner) loadChatMessages();
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `receiver_id=eq.${myId}` }, () => {
      if (APP_STATE.activeTab === 'chat' && APP_STATE.activeChatPartner) loadChatMessages();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'swipes', filter: `target_id=eq.${myId}` }, payload => {
      if (payload.new?.action === 'like' || payload.new?.action === 'superlike') {
        const isRu = APP_STATE.lang === 'ru';
        playNotifSound('Flirt', isRu ? '❤️ Вам поставили лайк!' : '❤️ Sizga yangi layk!');
        refreshNotificationBadges();
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'matches' }, payload => {
      const m = payload.new;
      if (!m || (m.user1_id !== myId && m.user2_id !== myId)) return;
      const isRu = APP_STATE.lang === 'ru';
      playNotifSound('Flirt', isRu ? '🎉 Ваш лайк приняли!' : '🎉 Laykingiz qabul qilindi!');
      refreshNotificationBadges();
      if (APP_STATE.activeTab === 'chat' && !APP_STATE.activeChatPartner) renderChatTab();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'profile_views', filter: `viewed_id=eq.${myId}` }, () => {
      const isRu = APP_STATE.lang === 'ru';
      playNotifSound('Flirt', isRu ? '👀 Новый гость в профиле!' : '👀 Profilingizga mehmon kirdi!');
      refreshNotificationBadges();
    })
    .subscribe();
}

async function refreshNotificationBadges() {
  if (!APP_STATE.profile) return;
  const myId = APP_STATE.profile.id;
  const lastSeenNotif = localStorage.getItem('flirt_notif_seen_at') || new Date(0).toISOString();

  const [{ data: unreadMsgs }, { data: newLikesData }, { count: newViews }, { data: newMatches }, matchedIds, { data: admins }] = await Promise.all([
    sb.from('messages').select('sender_id').eq('receiver_id', myId).eq('is_read', false),
    sb.from('swipes').select('swiper_id').eq('target_id', myId).in('action', ['like', 'superlike']).gt('created_at', lastSeenNotif),
    sb.from('profile_views').select('id', { count: 'exact', head: true }).eq('viewed_id', myId).gt('viewed_at', lastSeenNotif),
    sb.from('matches').select('user1_id, user2_id, created_at').or(`user1_id.eq.${myId},user2_id.eq.${myId}`).gt('created_at', lastSeenNotif),
    getMatchedUserIds(myId),
    sb.from('profiles').select('id').eq('is_admin', true),
  ]);

  const adminIds = new Set((admins || []).map(a => a.id));
  const chatTotal = (unreadMsgs || []).length;
  const unreadAdminCount = (unreadMsgs || []).filter(m => adminIds.has(m.sender_id)).length;
  const newLikesCount = (newLikesData || []).filter(l => !matchedIds.has(l.swiper_id)).length;
  const newMatchesCount = (newMatches || []).length;
  const notifTotal = newLikesCount + (newViews || 0) + unreadAdminCount + newMatchesCount;

  if ((lastChatBadgeCount >= 0 && chatTotal > lastChatBadgeCount) || (lastNotifBadgeCount >= 0 && notifTotal > lastNotifBadgeCount)) {
    playNotifSound('Flirt', APP_STATE.lang === 'ru' ? 'Новое уведомление' : 'Yangi bildirishnoma');
  }
  lastChatBadgeCount = chatTotal;
  lastNotifBadgeCount = notifTotal;

  const chatBadge = document.getElementById('nav-chat-badge');
  const notifBadge = document.getElementById('notif-badge');

  if (chatBadge) {
    chatBadge.textContent = chatTotal;
    chatBadge.classList.toggle('hidden', chatTotal === 0);
  }
  if (notifBadge) {
    notifBadge.textContent = notifTotal;
    notifBadge.classList.toggle('hidden', notifTotal === 0);
  }
}

async function openNotifications() {
  const isRu = APP_STATE.lang === 'ru';
  const title = isRu ? '🔔 Уведомления' : '🔔 Bildirishnomalar';
  const myId = APP_STATE.profile.id;

  localStorage.setItem('flirt_notif_seen_at', new Date().toISOString());

  const [{ data: admins }, { data: unread }, { data: likes }, { data: views }, { data: recentMatches }, matchedIds] = await Promise.all([
    sb.from('profiles').select('id').eq('is_admin', true),
    sb.from('messages').select('sender_id, text, created_at').eq('receiver_id', myId).eq('is_read', false).order('created_at', { ascending: false }).limit(15),
    sb.from('swipes').select('swiper_id, action, created_at').eq('target_id', myId).in('action', ['like', 'superlike']).order('created_at', { ascending: false }).limit(10),
    sb.from('profile_views').select('viewer_id, viewed_at').eq('viewed_id', myId).order('viewed_at', { ascending: false }).limit(10),
    sb.from('matches').select('user1_id, user2_id, created_at').or(`user1_id.eq.${myId},user2_id.eq.${myId}`).order('created_at', { ascending: false }).limit(10),
    getMatchedUserIds(myId),
  ]);

  refreshNotificationBadges();

  const adminIds = new Set((admins || []).map(a => a.id));
  const adminUnread = (unread || []).filter(m => adminIds.has(m.sender_id));
  const pendingLikes = (likes || []).filter(l => !matchedIds.has(l.swiper_id));
  const matchPartnerIds = (recentMatches || []).map(m => (m.user1_id === myId ? m.user2_id : m.user1_id));

  const ids = Array.from(new Set([
    ...adminUnread.map(x => x.sender_id),
    ...pendingLikes.map(x => x.swiper_id),
    ...(views || []).map(x => x.viewer_id),
    ...matchPartnerIds,
  ]));

  if (!ids.length) {
    openGenericModal(title, `<p class="text-slate-500 text-center py-6">${isRu ? 'Новых уведомлений нет.' : 'Yangi bildirishnomalar yo‘q.'}</p>`);
    return;
  }

  const { data: users } = await sb.from('profiles').select('*').in('id', ids);
  const map = new Map((users || []).map(u => [u.id, u]));
  const prem = isUserPremium(APP_STATE.profile);

  let html = '';
  adminUnread.forEach(m => {
    const u = map.get(m.sender_id);
    if (!u) return;
    html += `
      <div class="p-3 rounded-2xl bg-teal-50 border border-teal-200 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <img src="${u.photos?.[0] || ''}" class="w-10 h-10 rounded-full object-cover" />
          <div class="min-w-0"><div class="font-bold text-xs truncate">🛡️ Admin (${u.first_name})</div><div class="text-[11px] text-slate-700 truncate">${escapeHtml(m.text || (isRu ? 'Сообщение' : 'Xabar'))}</div></div>
        </div>
        <button onclick='closeGenericModal(); openChatWithId("${u.id}")' class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold shrink-0">${isRu ? 'Открыть' : 'Ochish'}</button>
      </div>
    `;
  });

  (recentMatches || []).forEach(m => {
    const pid = m.user1_id === myId ? m.user2_id : m.user1_id;
    const u = map.get(pid);
    if (!u) return;
    html += `
      <div class="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <img src="${u.photos?.[0] || ''}" class="w-10 h-10 rounded-full object-cover" />
          <div class="min-w-0"><div class="font-bold text-xs truncate">🎉 ${u.first_name}</div><div class="text-[11px] text-emerald-700">${isRu ? 'Принял(а) ваш запрос!' : 'So‘rovingizni qabul qildi!'}</div></div>
        </div>
        <button onclick='closeGenericModal(); openChatWithId("${u.id}")' class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold shrink-0">${isRu ? 'Написать' : 'Yozish'}</button>
      </div>
    `;
  });

  pendingLikes.forEach(l => {
    const u = map.get(l.swiper_id);
    if (!u) return;
    html += `
      <div class="p-3 rounded-2xl bg-rose-50/60 border border-rose-200 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <img src="${u.photos?.[0] || ''}" class="w-10 h-10 rounded-full object-cover" />
          <div class="min-w-0"><div class="font-bold text-xs truncate">❤️ ${u.first_name}</div><div class="text-[11px] text-rose-600">${l.action === 'superlike' ? (isRu ? 'Поставил(а) супер лайк' : 'Super layk bosdi') : (isRu ? 'Поставил(а) лайк' : 'Layk bosdi')}</div></div>
        </div>
        <button onclick="closeGenericModal(); switchTab('likes')" class="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-600 text-xs font-bold shrink-0">${isRu ? 'Смотреть' : "Ko'rish"}</button>
      </div>
    `;
  });

  const seenViewers = new Set();
  (views || []).forEach(v => {
    if (seenViewers.has(v.viewer_id)) return;
    seenViewers.add(v.viewer_id);
    const u = map.get(v.viewer_id);
    if (!u) return;
    html += `
      <div class="p-3 rounded-2xl bg-amber-50/60 border border-amber-200 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <img src="${u.photos?.[0] || ''}" class="w-10 h-10 rounded-full object-cover ${prem ? '' : 'blur-lock'}" />
          <div class="min-w-0"><div class="font-bold text-xs truncate">👀 ${prem ? u.first_name : '****'}</div><div class="text-[11px] text-amber-700">${isRu ? 'Посмотрел(а) вашу анкету' : "Anketangizni ko'rdi"}</div></div>
        </div>
        <button onclick="closeGenericModal(); ${prem ? `openUserProfileModal('${u.id}', 'guest')` : `switchTab('premium')`}" class="px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-amber-800 text-xs font-bold shrink-0">${prem ? (isRu ? 'Профиль' : 'Profil') : 'Premium'}</button>
      </div>
    `;
  });

  openGenericModal(title, html);
}

// --- 4. ALOHIDA FOYDALANUVCHI PROFIL SAHIFASI ---
function closeUserProfilePage() {
  const view = document.getElementById('view-user-profile');
  if (view) view.classList.add('hidden');
  switchTab(APP_STATE.activeTab || 'likes');
}

function openGuestChat(userId, isMatched) {
  const isRu = APP_STATE.lang === 'ru';
  if (!isMatched && !isUserPremium(APP_STATE.profile)) {
    alert(isRu ? 'Написать гостю могут только Premium подписчики!' : 'Mehmonga xabar yozish faqat Premium obunachilar uchun!');
    switchTab('premium');
    return;
  }
  openChatWithId(userId);
}

async function openUserProfileModal(userId, source) {
  const isRu = APP_STATE.lang === 'ru';
  closeGenericModal();

  const myId = APP_STATE.profile?.id;
  const [{ data: u }, likeRes, matchRes] = await Promise.all([
    sb.from('profiles').select('*').eq('id', userId).maybeSingle(),
    myId
      ? sb.from('swipes').select('id').eq('swiper_id', userId).eq('target_id', myId).in('action', ['like', 'superlike']).maybeSingle()
      : Promise.resolve({ data: null }),
    myId
      ? sb.from('matches').select('id').or(`and(user1_id.eq.${myId},user2_id.eq.${userId}),and(user1_id.eq.${userId},user2_id.eq.${myId})`).maybeSingle()
      : Promise.resolve({ data: null })
  ]);
  if (!u) return;

  const isMatched = !!matchRes?.data;
  const hasIncomingLike = !!likeRes?.data;
  const showAcceptBtn = hasIncomingLike && !isMatched && source !== 'guest';

  ['discover', 'likes', 'chat', 'profile', 'edit-profile', 'premium'].forEach(v => {
    document.getElementById(`view-${v}`).classList.add('hidden');
  });
  const backBar = document.getElementById('universal-back-bar');
  if (backBar) backBar.className = 'hidden';

  let view = document.getElementById('view-user-profile');
  if (!view) {
    view = document.createElement('section');
    view.id = 'view-user-profile';
    view.className = 'space-y-3';
    document.querySelector('main').appendChild(view);
  }
  view.classList.remove('hidden');

  const photos = u.photos?.length ? u.photos : ['https://placehold.co/400x500?text=No+Photo'];
  const backLabel = isRu ? '← Назад' : '← Ortga';
  const statusText = formatPartnerOnlineStatus(u.last_seen_at);
  const isOnline = statusText.includes('Onlayn') || statusText.includes('сети');

  view.innerHTML = `
    <div class="flex items-center justify-between bg-white rounded-2xl px-3.5 py-2.5 border border-[#dbece4] shadow-xs">
      <span class="font-bold text-sm text-slate-800">${u.first_name}, ${u.age}</span>
      <button onclick="closeUserProfilePage()" class="px-3 py-1.5 rounded-xl bg-[#effaf5] border border-[#dbece4] text-xs font-bold text-teal-800 active:scale-95 transition">${backLabel}</button>
    </div>

    <div class="bg-white rounded-3xl overflow-hidden border border-[#dbece4] shadow-sm">
      <div class="relative h-[360px] bg-slate-900">
        <img src="${photos[0]}" onclick="openLightbox(${JSON.stringify(photos).replace(/"/g, '&quot;')}, 0)"
          class="w-full h-full object-cover cursor-pointer no-save" oncontextmenu="return false" />
        <div class="absolute bottom-3 left-3">
          <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${isOnline ? 'bg-emerald-500 text-white' : 'bg-slate-900/75 text-white'}">${statusText}</span>
        </div>
      </div>

      ${photos.length > 1 ? `
        <div class="grid grid-cols-4 gap-2 p-3 bg-[#effaf5] border-b border-[#dbece4]">
          ${photos.map((p, i) => `<img src="${p}" onclick="openLightbox(${JSON.stringify(photos).replace(/"/g, '&quot;')}, ${i})" class="aspect-square rounded-xl object-cover cursor-pointer border border-[#dbece4]" oncontextmenu="return false" />`).join('')}
        </div>
      ` : ''}

      <div class="p-4 space-y-3">
        <div class="flex items-center gap-1.5 flex-wrap">
          <h3 class="text-xl font-extrabold text-slate-900">${u.first_name} ${u.last_name || ''}, ${u.age}</h3>
          ${photos.length >= 2 ? `<span class="w-5 h-5 rounded-full bg-sky-500 text-white text-[10px] flex items-center justify-center font-bold">✓</span>` : ''}
          ${isUserPremium(u) ? `<span class="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-extrabold">PREMIUM</span>` : ''}
        </div>

        <div class="bg-[#effaf5] rounded-2xl p-3 text-xs space-y-1.5 border border-[#dbece4]">
          <div><b>${isRu ? 'Сейчас проживает:' : 'Hozir yashaydi:'}</b> ${u.current_location || '-'}</div>
          <div><b>${isRu ? 'Место рождения:' : "Tug'ilgan joyi:"}</b> ${u.birth_region || '-'}, ${u.birth_city || '-'}</div>
          <div><b>${isRu ? 'Пол:' : 'Jinsi:'}</b> ${u.gender === 'male' ? t('male') : t('female')} · <b>${isRu ? 'Статус:' : 'Holati:'}</b> ${u.marital_status === 'single' ? t('single') : t('married')}</div>
          <div><b>${isRu ? 'Был(а) в браке:' : 'Oldin oila qurganmi:'}</b> ${u.previously_married ? t('yes') : t('no')} · <b>${isRu ? 'Национальность:' : 'Millati:'}</b> ${u.nationality || '-'}</div>
          <div><b>${isRu ? 'Образование:' : "Ma'lumoti:"}</b> ${u.education || '-'} · <b>${isRu ? 'Работа:' : 'Ish joyi:'}</b> ${u.workplace || '-'}</div>
          <div><b>${isRu ? 'Рост:' : "Bo'yi:"}</b> ${u.height_cm || '-'} ${isRu ? 'см' : 'sm'} · <b>${isRu ? 'Вес:' : 'Vazni:'}</b> ${u.weight_kg || '-'} ${isRu ? 'кг' : 'kg'}</div>
        </div>

        <div class="flex flex-wrap gap-1.5">
          ${(u.goals || []).map(g => `<span class="px-2.5 py-1 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold">${t('goal_' + g)}</span>`).join('')}
        </div>

        ${u.interests?.length ? `<div class="text-xs text-slate-600">✨ ${u.interests.join(', ')}</div>` : ''}
        ${u.bio ? `<p class="text-xs text-slate-700 leading-relaxed">${u.bio}</p>` : ''}

        ${u.video_url ? `
          <div class="space-y-1.5 pt-1">
            <div class="text-xs font-bold text-slate-700">${isRu ? '🎥 Видео профиля' : '🎥 Profil videosi'}</div>
            <video src="${u.video_url}" controls playsinline preload="metadata"
              onclick="forceVideoUnmute(this)"
              onloadedmetadata="forceVideoUnmute(this)"
              onloadeddata="forceVideoUnmute(this)"
              onplay="forceVideoUnmute(this)"
              onplaying="forceVideoUnmute(this)"
              class="w-full rounded-2xl max-h-[320px] bg-black"></video>
          </div>
        ` : ''}

        <div class="space-y-2 pt-2">
          ${showAcceptBtn ? `
            <button onclick='acceptLikeAndChat("${u.id}")' class="w-full py-3 rounded-2xl bg-teal-600 text-white font-bold text-sm shadow-sm active:scale-95 transition">
              ${isRu ? '💬 Принять и написать' : '💬 Qabul qilish va yozish'}
            </button>
          ` : `
            <button onclick='openGuestChat("${u.id}", ${isMatched})' class="w-full py-3 rounded-2xl bg-teal-600 text-white font-bold text-sm shadow-sm active:scale-95 transition">
              ${isRu ? '💬 Написать сообщение' : '💬 Xabar yozish'}
            </button>
          `}
          <button onclick="openReportBlockModal('${u.id}', '${u.first_name}')" class="w-full py-2.5 rounded-2xl bg-rose-50 text-rose-600 text-xs font-semibold border border-rose-100">
            🚩 ${t('reportBlock')}
          </button>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
