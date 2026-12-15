// ==========================================
// FLIRT APP - PROFIL, OBUNA VA ADMIN (admin.js)
// ==========================================

const ADMIN_TELEGRAM_IDS = ['8495733514'];
const ADMIN_REPLY_PREFIX = '__ADMIN_REPLY__:';
const ADMIN_INBOX_SEEN_KEY = 'flirt_admin_inbox_seen_ts';
const USER_ADMIN_REPLY_SEEN_KEY = 'flirt_user_admin_reply_seen_ts';
const ADMIN_PAGE_SIZE = 20;

let _adminSearchTimer = null;
let _userAdminReplyTimer = null;
let _lastUserUnreadAdminCount = 0;

let ADMIN_CACHE = {
  users: [],
  userMap: {},
  totalFilteredUsers: 0,
  page: 1,
  counts: { all: 0, online: 0, premium: 0, blocked: 0 },
  payments: [],
  feedbacks: [],
  adminMessages: [],
  reports: [],
  userBlocks: [],
  filter: 'all',
  query: '',
  section: 'users',
  previewObuna: false,
  userUnreadAdminReplies: 0
};

function adminToast(msg, isError, onClickFn) {
  if (!onClickFn && typeof window.showToast === 'function') {
    window.showToast(msg);
    return;
  }
  const old = document.getElementById('flirt-admin-toast');
  if (old) old.remove();
  const el = document.createElement('div');
  el.id = 'flirt-admin-toast';
  el.className = `fixed top-4 left-1/2 -translate-x-1/2 z-[99999] px-4 py-2.5 rounded-2xl text-xs font-extrabold text-white shadow-lg ${
    isError ? 'bg-rose-600' : 'bg-teal-700'
  } ${onClickFn ? 'cursor-pointer active:scale-95' : ''}`;
  el.textContent = msg;
  if (onClickFn) {
    el.onclick = () => {
      el.remove();
      onClickFn();
    };
  }
  document.body.appendChild(el);
  setTimeout(() => el.remove(), onClickFn ? 4500 : 2600);
}

function escapeAdminHtml(str) {
  return String(str || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatShortDate(val) {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function getPremiumDateRange(u) {
  if (!u) return null;
  const endTs = u.premium_until ? new Date(u.premium_until).getTime() : NaN;
  const startRaw = u.premium_started_at || u.premium_start || null;
  let startTs = startRaw ? new Date(startRaw).getTime() : NaN;

  if (isNaN(startTs) && !isNaN(endTs)) {
    startTs = endTs - 30 * 24 * 60 * 60 * 1000;
  }

  return {
    start: !isNaN(startTs) ? formatShortDate(startTs) : '',
    end: !isNaN(endTs) ? formatShortDate(endTs) : ''
  };
}

function getSettingKey(regex, fallback, excludeRegex) {
  const s = (typeof APP_STATE !== 'undefined' && APP_STATE.settings) || {};
  return (
    Object.keys(s).find(k => regex.test(k) && (!excludeRegex || !excludeRegex.test(k))) ||
    fallback
  );
}

function getAllInboxItems() {
  return [
    ...ADMIN_CACHE.adminMessages.map(m => ({ ...m, _src: 'admin_messages' })),
    ...ADMIN_CACHE.feedbacks.map(f => ({ ...f, _src: 'feedbacks' }))
  ];
}

function getUnreadInboxCount() {
  const seenTs = Number(localStorage.getItem(ADMIN_INBOX_SEEN_KEY) || 0);
  return getAllInboxItems().filter(item => {
    const raw = String(item.message || item.text || item.content || '');
    if (raw.startsWith(ADMIN_REPLY_PREFIX)) return false;
    const itemTs = item.created_at ? new Date(item.created_at).getTime() : 0;
    return itemTs > seenTs;
  }).length;
}

function markInboxAsSeen() {
  let maxTs = Date.now();
  getAllInboxItems().forEach(item => {
    const t = item.created_at ? new Date(item.created_at).getTime() : 0;
    if (t > maxTs) maxTs = t;
  });
  localStorage.setItem(ADMIN_INBOX_SEEN_KEY, String(maxTs));
  syncAdminNavTab();
}

function getCurrentUserLookupIds() {
  const p = typeof APP_STATE !== 'undefined' ? APP_STATE.profile : null;
  if (!p) return [];
  const arr = [];
  if (p.id) arr.push(String(p.id));
  if (p.telegram_id) arr.push(String(p.telegram_id));
  return Array.from(new Set(arr));
}

function syncUserProfileReplyBadge() {
  const cnt = ADMIN_CACHE.userUnreadAdminReplies || 0;
  const profBtn =
    document.querySelector('button[onclick*="switchTab(\'profile\')"]') ||
    document.querySelector('button[onclick*="switchTab(\\"profile\\")"]');

  if (profBtn) {
    profBtn.classList.add('relative');
    let badge = profBtn.querySelector('.flirt-user-admin-reply-badge');
    if (cnt > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className =
          'flirt-user-admin-reply-badge absolute -top-0.5 right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm border-2 border-white';
        profBtn.appendChild(badge);
      }
      badge.textContent = cnt;
    } else if (badge) {
      badge.remove();
    }
  }

  const rowBadge = document.getElementById('profile-admin-reply-badge');
  if (rowBadge) {
    rowBadge.textContent = cnt;
    rowBadge.classList.toggle('hidden', cnt === 0);
  }
}

async function checkUserUnreadAdminReplies() {
  if (typeof sb === 'undefined' || isCurrentUserAdmin()) return;
  const ids = getCurrentUserLookupIds();
  if (!ids.length) return;

  const { data: rows, error } = await sb
    .from('admin_messages')
    .select('id, message, created_at')
    .in('user_id', ids)
    .like('message', `${ADMIN_REPLY_PREFIX}%`)
    .order('created_at', { ascending: false })
    .limit(20);

  if (error || !Array.isArray(rows)) return;

  const seenKey = `${USER_ADMIN_REPLY_SEEN_KEY}_${APP_STATE.profile.id}`;
  const seenTs = Number(localStorage.getItem(seenKey) || 0);
  const unreadCount = rows.filter(r => {
    const t = r.created_at ? new Date(r.created_at).getTime() : 0;
    return t > seenTs;
  }).length;

  ADMIN_CACHE.userUnreadAdminReplies = unreadCount;
  syncUserProfileReplyBadge();

  if (unreadCount > _lastUserUnreadAdminCount) {
    const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
    if (typeof playNotifSound === 'function') {
      playNotifSound('Flirt', isRu ? '🛡️ Новый ответ от админа!' : '🛡️ Admindan yangi javob!');
    }
    adminToast(
      isRu ? '🛡️ Новый ответ от админа! Нажмите, чтобы открыть' : "🛡️ Admindan javob keldi! Ko'rish uchun bosing",
      false,
      () => openAdminContactModal()
    );
  }
  _lastUserUnreadAdminCount = unreadCount;
}

function cacheUsersIntoMap(list) {
  (list || []).forEach(u => {
    if (u && u.id) ADMIN_CACHE.userMap[u.id] = u;
  });
}

async function ensureUsersInMap(ids) {
  const missing = Array.from(new Set((ids || []).filter(id => id && !ADMIN_CACHE.userMap[id])));
  if (!missing.length || typeof sb === 'undefined') return;
  const { data } = await sb.from('profiles').select('*').in('id', missing.slice(0, 100));
  cacheUsersIntoMap(data);
}

// Tanishuv bo'limi tepasidagi "O'zbekiston bo'ylab barcha anketalar / 10/10" qatorini yashirish
function hideTanishuvTopLimitBar() {
  const divs = document.querySelectorAll('div');
  for (let i = 0; i < divs.length; i++) {
    const el = divs[i];
    if (el.style.display === 'none') continue;
    const txt = el.textContent || '';
    if (
      (/o['‘’`]?zbekiston\s+bo['‘’`]?ylab|по\s+всему\s+узбекистану/i.test(txt)) &&
      !/barcha\s+viloyat|все\s+области|tanishuv/i.test(txt) &&
      txt.length < 120
    ) {
      el.style.display = 'none';
    }
  }
}

// ==========================================
// 1. PROFIL BO'LIMI (Barcha foydalanuvchilar uchun)
// ==========================================

window.renderProfileTab = function () {
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const p = typeof APP_STATE !== 'undefined' ? APP_STATE.profile : null;
  if (!p) return;

  const prem = typeof isUserPremium === 'function' ? isUserPremium(p) : false;
  const premDates = prem ? getPremiumDateRange(p) : null;
  const isAdm = isCurrentUserAdmin(p);
  const photo = p.photos?.[0] || 'https://placehold.co/150';
  const box = document.getElementById('profile-summary-card');
  if (!box) return;

  const s = (typeof APP_STATE !== 'undefined' && APP_STATE.settings) || {};
  const price = Number(s.premium_price_uzs || 45000);
  const swipeKey = getSettingKey(/swipe/i, 'free_daily_swipes');
  const superKey = getSettingKey(/super/i, 'free_daily_super_likes');
  const maxLikes = Number(s[swipeKey] ?? 10);
  const maxSuper = prem ? 3 : Number(s[superKey] ?? 1);

  const usedLikes = Number(APP_STATE?.dailySwipesUsed ?? p.daily_swipes_used ?? 0);
  const usedSuper = Number(APP_STATE?.dailySuperUsed ?? p.daily_super_used ?? 0);
  const leftLikes = Math.max(0, maxLikes - usedLikes);
  const leftSuper = Math.max(0, maxSuper - usedSuper);
  const replyCnt = ADMIN_CACHE.userUnreadAdminReplies || 0;

  box.innerHTML = `
    <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-4">
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-center gap-3">
          <img src="${photo}" onclick="openLightbox(${JSON.stringify(p.photos || []).replace(/"/g, '&quot;')}, 0)"
            class="w-16 h-16 rounded-2xl object-cover border border-[#dbece4] cursor-pointer" />
          <div>
            <div class="font-extrabold text-base text-slate-900">${p.first_name}, ${p.age}</div>
            <div class="text-xs text-slate-500">📍 ${p.birth_region || '-'}</div>
            <div class="mt-1">
              ${
                prem
                  ? `<span class="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-extrabold">👑 PREMIUM</span>`
                  : `<span class="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold">${isRu ? 'Бесплатный тариф' : 'Bepul tarif'}</span>`
              }
            </div>
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <button onclick="openEditProfileForm(true)" class="px-3 py-1.5 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 text-xs font-bold">${isRu ? '✏️ Редактировать' : '✏️ Tahrirlash'}</button>
          <button onclick="deleteMyAccount()" class="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold">${isRu ? '🗑 Удалить' : "🗑 O'chirish"}</button>
        </div>
      </div>

      <div class="p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] flex items-center justify-between gap-2 text-xs">
        <div class="font-bold text-slate-700">
          ⏱️ ${isRu ? 'Лимит за 24ч:' : '24 soatlik limit:'}
        </div>
        <div class="flex items-center gap-2 font-extrabold">
          <span class="px-2 py-1 rounded-lg bg-white border border-[#dbece4] text-rose-600">
            ❤️ ${prem ? '∞' : `${leftLikes}/${maxLikes}`}
          </span>
          <span class="px-2 py-1 rounded-lg bg-white border border-[#dbece4] text-amber-600">
            ⭐ ${leftSuper}/${maxSuper}
          </span>
        </div>
      </div>

      <div onclick="switchTab('premium')" class="p-3 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 flex items-center justify-between cursor-pointer">
        <div>
          <div class="text-xs font-extrabold text-amber-900">${isRu ? '👑 Premium подписка' : '👑 Premium obunasi'}</div>
          <div class="text-[11px] text-amber-700">${
            prem
              ? isRu ? 'Подписка активна · Безлимит лайков' : 'Obuna faol · Cheksiz layk'
              : `${price.toLocaleString()} ${isRu ? 'сум / мес' : "so'm / oy"}`
          }</div>
          ${
            premDates && (premDates.start || premDates.end)
              ? `<div class="text-[11px] font-bold text-amber-900 mt-0.5">📅 ${
                  premDates.start && premDates.end
                    ? (isRu ? `с ${premDates.start} по ${premDates.end}` : `${premDates.start} — ${premDates.end}`)
                    : (premDates.end ? (isRu ? `до ${premDates.end}` : `${premDates.end} gacha`) : '')
                }</div>`
              : ''
          }
        </div>
        <span class="text-xs font-bold text-amber-800">${isRu ? 'Открыть →' : 'Ochish →'}</span>
      </div>
    </div>

    <div class="bg-white rounded-3xl border border-[#dbece4] divide-y divide-[#dbece4] overflow-hidden shadow-sm">
      <button onclick="switchTab('likes')" class="w-full p-3.5 flex items-center justify-between text-left hover:bg-[#effaf5]">
        <span class="text-sm font-semibold">${isRu ? '❤️ Кто поставил лайк' : '❤️ Kim layk bosgani'}</span><span class="text-slate-400">›</span>
      </button>
      <button onclick="openProfileGuestsModal()" class="w-full p-3.5 flex items-center justify-between text-left hover:bg-[#effaf5]">
        <span class="text-sm font-semibold">${isRu ? '👀 Кто смотрел анкету (Гости)' : "👀 Kim anketani ko'rgani (Mehmonlar)"}</span><span class="text-slate-400">›</span>
      </button>
      <button onclick="openBlockedListModal()" class="w-full p-3.5 flex items-center justify-between text-left hover:bg-[#effaf5]">
        <span class="text-sm font-semibold">${isRu ? '🚫 Заблокированные' : '🚫 Bloklanganlar'}</span><span class="text-slate-400">›</span>
      </button>
      <button onclick="openFeedbackModal()" class="w-full p-3.5 flex items-center justify-between text-left hover:bg-[#effaf5]">
        <span class="text-sm font-semibold">${isRu ? '💬 Отзывы и предложения' : '💬 Fikr va takliflar'}</span><span class="text-slate-400">›</span>
      </button>
      <button onclick="openAdminContactModal()" class="w-full p-3.5 flex items-center justify-between text-left hover:bg-[#effaf5]">
        <span class="text-sm font-semibold">${isRu ? '📞 Связаться с админом' : "📞 Admin bilan bog'lanish"}</span>
        <span class="flex items-center gap-2">
          <span id="profile-admin-reply-badge" class="${replyCnt > 0 ? '' : 'hidden '}min-w-[20px] h-5 px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold flex items-center justify-center">${replyCnt}</span>
          <span class="text-slate-400">›</span>
        </span>
      </button>
      ${
        isAdm
          ? `<button onclick="openAdminPanel()" class="w-full p-3.5 flex items-center justify-between text-left bg-teal-50/70 text-teal-900">
              <span class="text-sm font-extrabold">${isRu ? '🛡️ Админ-панель' : '🛡️ Admin Panel'}</span><span class="text-teal-700 font-bold">›</span>
            </button>`
          : ''
      }
    </div>
  `;

  syncUserProfileReplyBadge();
};

window.deleteMyAccount = async function () {
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const msg = isRu
    ? 'Вы действительно хотите удалить анкету навсегда? Это действие нельзя отменить.'
    : "Anketangizni butunlay o'chirmoqchimisiz? Bu amalni ortga qaytarib bo'lmaydi.";
  if (!confirm(msg)) return;
  await sb.from('profiles').delete().eq('id', APP_STATE.profile.id);
  localStorage.clear();
  location.reload();
};

window.openProfileGuestsModal = async function () {
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const prem = typeof isUserPremium === 'function' ? isUserPremium(APP_STATE.profile) : false;
  const { data: views } = await sb
    .from('profile_views')
    .select('viewer_id, viewed_at')
    .eq('viewed_id', APP_STATE.profile.id)
    .order('viewed_at', { ascending: false })
    .limit(30);

  const uniqueIds = Array.from(new Set((views || []).map(v => v.viewer_id)));
  if (!uniqueIds.length) {
    openGenericModal(
      isRu ? '👀 Гости' : '👀 Mehmonlar',
      `<p class="text-center text-slate-500 py-6">${isRu ? 'Пока гостей нет.' : 'Hozircha mehmonlar yo‘q.'}</p>`
    );
    return;
  }

  const { data: users } = await sb.from('profiles').select('*').in('id', uniqueIds);
  const html = (users || [])
    .map(u => {
      if (!prem) {
        return `
          <div class="p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <img src="${u.photos?.[0] || ''}" class="w-11 h-11 rounded-full object-cover blur-lock" />
              <div><div class="font-bold text-xs">****, ${u.age}</div><div class="text-[11px] text-slate-500">${isRu ? 'Откроется с Premium' : 'Premium bilan ochiladi'}</div></div>
            </div>
            <button onclick="closeGenericModal(); switchTab('premium')" class="px-3 py-1.5 rounded-xl bg-amber-400 text-xs font-bold">Premium</button>
          </div>
        `;
      }
      return `
        <div class="p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 cursor-pointer" onclick='closeGenericModal(); openUserProfileModal("${u.id}")'>
            <img src="${u.photos?.[0] || ''}" class="w-11 h-11 rounded-full object-cover" />
            <div><div class="font-bold text-xs">${u.first_name}, ${u.age}</div><div class="text-[11px] text-slate-500">${u.birth_region || ''}</div></div>
          </div>
          <button onclick='closeGenericModal(); openChatWithId("${u.id}")' class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold">${isRu ? 'Написать' : 'Xabar'}</button>
        </div>
      `;
    })
    .join('');

  openGenericModal(isRu ? '👀 Кто смотрел анкету' : '👀 Anketangizni ko‘rganlar', html);
};

window.openBlockedListModal = async function () {
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const title = isRu ? '🚫 Заблокированные' : '🚫 Bloklanganlar';
  const { data: blocks } = await sb.from('blocks').select('blocked_id').eq('blocker_id', APP_STATE.profile.id);
  const ids = (blocks || []).map(b => b.blocked_id);
  if (!ids.length) {
    openGenericModal(
      title,
      `<p class="text-center text-slate-500 py-6">${isRu ? 'Заблокированных пользователей нет.' : 'Bloklangan foydalanuvchilar yo‘q.'}</p>`
    );
    return;
  }
  const { data: users } = await sb.from('profiles').select('*').in('id', ids);
  const html = (users || [])
    .map(
      u => `
    <div class="p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] flex items-center justify-between">
      <div class="font-bold text-sm">${u.first_name}, ${u.age}</div>
      <button onclick="unblockUser('${u.id}')" class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold">${isRu ? 'Разблокировать' : 'Blokdan chiqarish'}</button>
    </div>
  `
    )
    .join('');
  openGenericModal(title, html);
};

window.unblockUser = async function (targetId) {
  await sb.from('blocks').delete().eq('blocker_id', APP_STATE.profile.id).eq('blocked_id', targetId);
  openBlockedListModal();
};

window.openFeedbackModal = function () {
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  openGenericModal(
    isRu ? '💬 Отзывы и предложения' : '💬 Fikr va takliflar',
    `
    <div class="space-y-3">
      <textarea id="feedback-text" rows="4" placeholder="${isRu ? 'Напишите предложение или проблему...' : 'Taklif yoki muammoni yozing...'}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-2xl p-3 text-sm outline-none"></textarea>
      <button onclick="submitFeedback()" class="w-full py-3 rounded-2xl bg-teal-600 text-white font-bold text-sm">${isRu ? 'Отправить' : 'Yuborish'}</button>
    </div>
  `
  );
};

window.submitFeedback = async function () {
  const txt = (document.getElementById('feedback-text')?.value || '').trim();
  if (!txt) return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const { error } = await sb.from('feedbacks').insert({
    user_id: APP_STATE.profile.id,
    message: txt
  });
  if (!error) {
    closeGenericModal();
    adminToast(isRu ? 'Спасибо за отзыв!' : 'Fikringiz uchun rahmat!');
  } else {
    adminToast(error.message, true);
  }
};

window.openAdminContactModal = async function () {
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const s = (typeof APP_STATE !== 'undefined' && APP_STATE.settings) || {};
  const phoneKey = getSettingKey(/phone|telefon|raqam/i, 'admin_phone', /telegram/i);
  const tgKey = getSettingKey(/telegram|tg/i, 'admin_telegram');
  const phone = s[phoneKey] || '';
  const tg = s[tgKey] || '';
  const tgLink = tg ? `https://t.me/${tg.replace(/^@/, '')}` : '';

  let historyHtml = '';
  const ids = getCurrentUserLookupIds();
  if (ids.length && typeof sb !== 'undefined') {
    const { data: rows } = await sb
      .from('admin_messages')
      .select('*')
      .in('user_id', ids)
      .order('created_at', { ascending: true })
      .limit(50);

    if (rows && rows.length) {
      let maxTs = Date.now();
      rows.forEach(r => {
        const t = r.created_at ? new Date(r.created_at).getTime() : 0;
        if (t > maxTs) maxTs = t;
      });
      localStorage.setItem(`${USER_ADMIN_REPLY_SEEN_KEY}_${APP_STATE.profile.id}`, String(maxTs));
      ADMIN_CACHE.userUnreadAdminReplies = 0;
      _lastUserUnreadAdminCount = 0;
      syncUserProfileReplyBadge();

      historyHtml = `
        <div id="admin-contact-history" class="max-h-52 overflow-y-auto space-y-2 p-2.5 rounded-2xl bg-[#effaf5] border border-[#dbece4]">
          ${rows
            .map(r => {
              const raw = String(r.message || '');
              const isAdminReply = raw.startsWith(ADMIN_REPLY_PREFIX);
              const cleanTxt = isAdminReply ? raw.slice(ADMIN_REPLY_PREFIX.length) : raw;
              const timeStr = r.created_at ? new Date(r.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
              return `
                <div class="flex ${isAdminReply ? 'justify-start' : 'justify-end'}">
                  <div class="max-w-[85%] rounded-2xl px-3 py-2 text-xs ${
                    isAdminReply ? 'bg-white border border-teal-200 text-slate-800 shadow-xs' : 'bg-teal-600 text-white'
                  }">
                    <div class="text-[10px] font-extrabold opacity-75 mb-0.5">${isAdminReply ? '🛡️ Admin' : (isRu ? 'Вы' : 'Siz')}</div>
                    <div class="whitespace-pre-wrap">${escapeAdminHtml(cleanTxt)}</div>
                    <div class="text-[9px] opacity-60 mt-0.5 text-right">${timeStr}</div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    }
  }

  openGenericModal(
    isRu ? '📞 Связаться с админом' : "📞 Admin bilan bog'lanish",
    `
    <div class="space-y-3">
      ${
        phone
          ? `<a href="tel:${phone}" class="block p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] text-sm font-bold text-teal-800">📱 ${phone}</a>`
          : ''
      }
      ${
        tg
          ? `<a href="${tgLink}" target="_blank" class="block p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] text-sm font-bold text-sky-700">✈️ Telegram: ${tg}</a>`
          : ''
      }
      ${historyHtml}
      <div class="pt-1 space-y-2">
        <div class="text-xs font-bold text-slate-600">${isRu ? 'Написать сообщение админу:' : 'Adminga xabar yozish:'}</div>
        <textarea id="admin-contact-msg" rows="3" placeholder="${isRu ? 'Опишите ваш вопрос...' : 'Savolingizni yozing...'}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-2xl p-3 text-sm outline-none"></textarea>
        <button onclick="sendAdminContactMessage()" class="w-full py-3 rounded-2xl bg-teal-600 text-white font-bold text-sm">${isRu ? 'Отправить админу' : 'Adminga yuborish'}</button>
      </div>
    </div>
  `
  );

  setTimeout(() => {
    const hBox = document.getElementById('admin-contact-history');
    if (hBox) hBox.scrollTop = hBox.scrollHeight;
  }, 60);
};

window.sendAdminContactMessage = async function () {
  const txt = (document.getElementById('admin-contact-msg')?.value || '').trim();
  if (!txt) return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  let { error } = await sb.from('admin_messages').insert({
    user_id: APP_STATE.profile.id,
    message: txt
  });
  if (error) {
    const res2 = await sb.from('feedbacks').insert({
      user_id: APP_STATE.profile.id,
      message: '[Admin] ' + txt
    });
    error = res2.error;
  }
  if (!error) {
    closeGenericModal();
    adminToast(isRu ? 'Сообщение отправлено админу!' : 'Xabar adminga yuborildi!');
  } else {
    adminToast(error.message, true);
  }
};

// ==========================================
// 2. OBUNA BO'LIMI (Oddiy foydalanuvchilar uchun)
// ==========================================

function renderNormalPremiumPage(showBackToAdmin) {
  const container = document.getElementById('view-premium');
  if (!container) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const p = typeof APP_STATE !== 'undefined' ? APP_STATE.profile : null;
  const prem = typeof isUserPremium === 'function' ? isUserPremium(p) : false;
  const premDates = prem ? getPremiumDateRange(p) : null;
  const s = (typeof APP_STATE !== 'undefined' && APP_STATE.settings) || {};
  const price = Number(s.premium_price_uzs || 45000);
  const swipeKey = getSettingKey(/swipe/i, 'free_daily_swipes');
  const superKey = getSettingKey(/super/i, 'free_daily_super_likes');
  const freeLikes = Number(s[swipeKey] ?? 10);
  const freeSuper = Number(s[superKey] ?? 1);

  container.innerHTML = `
    <div class="p-4 space-y-4 pb-24">
      ${
        showBackToAdmin
          ? `<button onclick="toggleAdminObunaPreview()" class="w-full py-2.5 rounded-2xl bg-teal-700 text-white text-xs font-extrabold shadow-sm">
              ← 🛡️ ${isRu ? 'Вернуться в Админ-панель' : 'Admin panelga qaytish'}
            </button>`
          : ''
      }

      <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-3">
        <div class="flex items-center justify-between">
          <div class="font-extrabold text-base text-slate-900">🆓 ${isRu ? 'Бесплатный тариф' : 'Bepul tarif'}</div>
          <span class="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-bold">${isRu ? 'Лимит 24ч' : '24 soatlik limit'}</span>
        </div>
        <ul class="space-y-1.5 text-xs text-slate-600">
          <li>• ${isRu ? 'Лайки:' : 'Layk bosish:'} <b>${freeLikes} ${isRu ? 'шт' : 'ta'}</b></li>
          <li>• ${isRu ? 'Супер лайки:' : 'Super layk:'} <b>${freeSuper} ${isRu ? 'шт' : 'ta'}</b></li>
          <li>• ${isRu ? 'Лайки и гости:' : 'Layk bosganlar va mehmonlar:'} ${isRu ? 'Скрыто (размыто)' : 'Xira (yopiq)'}</li>
        </ul>
      </div>

      <div class="bg-gradient-to-br from-amber-50 to-orange-50 rounded-3xl p-4 border border-amber-300 shadow-sm space-y-3">
        <div class="flex items-center justify-between gap-2">
          <div class="font-extrabold text-base text-amber-950">👑 ${isRu ? 'Premium подписка' : 'Premium obuna'}</div>
          <span class="px-2.5 py-1 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold">${price.toLocaleString()} ${isRu ? 'сум / мес' : "so'm / oy"}</span>
        </div>
        <ul class="space-y-1.5 text-xs text-amber-900 font-medium">
          <li>✓ ${isRu ? 'Безлимитные лайки' : 'Cheksiz layk bosish'}</li>
          <li>✓ ${isRu ? 'Просмотр всех лайков и гостей + чат' : "Kim layk bosgani va mehmonlarni ko'rish + yozish"}</li>
          <li>✓ ${isRu ? 'Анкета выше в поиске' : 'Qidiruvda anketangiz tepada ketma-ket turishi'}</li>
          <li>✓ ${isRu ? '3 Супер лайка каждые 24 часа' : '24 soatda 3 ta Super layk'}</li>
          <li>✓ ${isRu ? 'Загрузка и просмотр видео до 20с' : "20s video yuklash va boshqalar videosini ko'rish"}</li>
          <li>✓ ${isRu ? '5 редактирований в месяц + Premium значок' : 'Oyiga 5 ta tahrirlash limiti + Premium znachok'}</li>
        </ul>

        ${
          prem
            ? `<div class="w-full py-3 rounded-2xl bg-emerald-600 text-white text-center text-sm font-extrabold">
                <div>✓ ${isRu ? 'Premium активен' : 'Premium obuna faol'}</div>
                ${
                  premDates && (premDates.start || premDates.end)
                    ? `<div class="text-[11px] font-semibold text-emerald-100 mt-0.5">📅 ${
                        premDates.start && premDates.end
                          ? (isRu ? `с ${premDates.start} по ${premDates.end}` : `${premDates.start} — ${premDates.end}`)
                          : (premDates.end ? (isRu ? `до ${premDates.end}` : `${premDates.end} gacha`) : '')
                      }</div>`
                    : ''
                }
              </div>`
            : `<button onclick="buyPremiumSubscription(${price})" class="w-full py-3.5 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 text-white text-sm font-extrabold shadow-md active:scale-95">
                💳 ${isRu ? `Купить Premium (${price.toLocaleString()} сум)` : `Payme orqali Premium sotib olish (${price.toLocaleString()} so'm)`}
              </button>`
        }
      </div>
    </div>
  `;
}

window.buyPremiumSubscription = async function (price) {
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  if (typeof window.startPaymePayment === 'function') {
    return window.startPaymePayment(price);
  }
  if (APP_STATE?.profile?.id) {
    await sb.from('payments').insert({
      user_id: APP_STATE.profile.id,
      amount: price,
      provider: 'Payme',
      status: 'pending'
    });
  }
  openAdminContactModal();
  adminToast(
    isRu
      ? 'Заявка создана. Свяжитесь с админом для активации.'
      : "So'rov yaratildi. Faollashtirish uchun admin bilan bog'laning."
  );
};

// ==========================================
// 3. ADMIN PANEL (100k+ server-side qidiruv va 20 tadan sahifalash)
// ==========================================

function isCurrentUserAdmin(profile) {
  const p = profile || (typeof APP_STATE !== 'undefined' ? APP_STATE.profile : null);
  const tgId = window.Telegram?.WebApp?.initDataUnsafe?.user?.id;
  if (p?.is_admin === true) return true;
  if (p?.telegram_id && ADMIN_TELEGRAM_IDS.includes(String(p.telegram_id))) return true;
  if (tgId && ADMIN_TELEGRAM_IDS.includes(String(tgId))) return true;
  return false;
}

function getAdminNavButton() {
  const navBtn =
    document.querySelector('button[onclick*="switchTab(\'premium\')"]') ||
    document.querySelector('button[onclick*="switchTab(\\"premium\\")"]');
  if (navBtn) return navBtn;
  const fixedBars = Array.from(document.querySelectorAll('nav, .fixed'));
  for (const bar of fixedBars) {
    const found = Array.from(bar.querySelectorAll('button')).find(b =>
      /obuna|подписк|admin|админ/i.test(b.textContent || '')
    );
    if (found) return found;
  }
  return null;
}

function syncAdminNavTab() {
  if (!isCurrentUserAdmin()) return;
  const btn = getAdminNavButton();
  if (!btn) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const labelText = isRu ? 'Админ' : 'Admin';
  const unreadInbox = getUnreadInboxCount();

  if (
    btn.dataset.adminLabel === labelText &&
    btn.textContent.includes(labelText) &&
    btn.dataset.adminUnread === String(unreadInbox)
  ) {
    return;
  }

  btn.dataset.adminLabel = labelText;
  btn.dataset.adminUnread = String(unreadInbox);
  btn.classList.add('relative');
  btn.innerHTML = `
    <span class="text-lg leading-none">🛡️</span>
    <span class="text-[10px] font-bold mt-0.5">${labelText}</span>
    ${
      unreadInbox > 0
        ? `<span class="absolute -top-0.5 right-1 min-w-[20px] h-[20px] px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold flex items-center justify-center shadow-md border-2 border-white">${unreadInbox}</span>`
        : ''
    }
  `;
}

function ensureAdminState() {
  if (!isCurrentUserAdmin()) return false;
  if (typeof APP_STATE !== 'undefined' && APP_STATE.profile && !APP_STATE.profile.is_admin) {
    APP_STATE.profile.is_admin = true;
  }
  syncAdminNavTab();
  return true;
}

window.renderPremiumTab = function () {
  if (!ensureAdminState()) {
    return renderNormalPremiumPage(false);
  }
  if (ADMIN_CACHE.previewObuna) {
    return renderNormalPremiumPage(true);
  }
  return renderAdminDashboardPage();
};

window.openAdminPanel = function () {
  ADMIN_CACHE.previewObuna = false;
  ensureAdminState();
  if (typeof switchTab === 'function') {
    switchTab('premium');
  } else {
    renderAdminDashboardPage();
  }
};

window.toggleAdminObunaPreview = function () {
  ADMIN_CACHE.previewObuna = !ADMIN_CACHE.previewObuna;
  window.renderPremiumTab();
};

async function renderAdminDashboardPage() {
  const container = document.getElementById('view-premium');
  if (!container || !isCurrentUserAdmin()) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';

  container.innerHTML = `
    <div class="p-4 space-y-4 pb-24">
      <div class="bg-gradient-to-r from-teal-700 to-emerald-600 text-white rounded-3xl p-4 shadow-sm flex items-center justify-between gap-2">
        <div>
          <div class="text-base font-extrabold">🛡️ ${isRu ? 'Админ-панель' : 'Admin Panel'}</div>
          <div class="text-[11px] text-teal-100">${isRu ? 'Управление приложением Flirt' : 'Flirt ilovasini boshqarish'}</div>
        </div>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" onclick="toggleAdminObunaPreview()" class="px-2.5 py-1.5 rounded-xl bg-white/20 active:scale-95 text-xs font-bold">
            👑 ${isRu ? 'Тарифы' : 'Obuna'}
          </button>
          <button id="admin-refresh-btn" type="button" onclick="loadAdminDashboardData(true)" class="px-2.5 py-1.5 rounded-xl bg-white text-teal-800 active:scale-95 text-xs font-extrabold">
            ↻ ${isRu ? 'Обновить' : 'Yangilash'}
          </button>
        </div>
      </div>

      <div id="admin-dashboard-body" class="space-y-4">
        <div class="bg-white rounded-3xl p-6 border border-[#dbece4] text-center text-sm text-slate-500">
          ${isRu ? 'Загрузка данных...' : "Ma'lumotlar yuklanmoqda..."}
        </div>
      </div>
    </div>
  `;

  await loadAdminDashboardData(false);
}

async function fetchAdminUserCounts() {
  if (typeof sb === 'undefined') return;
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const [allRes, onRes, premRes, blkRes] = await Promise.allSettled([
    sb.from('profiles').select('id', { count: 'exact', head: true }),
    sb.from('profiles').select('id', { count: 'exact', head: true }).gte('last_seen_at', fiveMinAgo),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('is_premium', true),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('is_blocked', true)
  ]);

  ADMIN_CACHE.counts = {
    all: allRes.status === 'fulfilled' && allRes.value.count != null ? allRes.value.count : 0,
    online: onRes.status === 'fulfilled' && onRes.value.count != null ? onRes.value.count : 0,
    premium: premRes.status === 'fulfilled' && premRes.value.count != null ? premRes.value.count : 0,
    blocked: blkRes.status === 'fulfilled' && blkRes.value.count != null ? blkRes.value.count : 0
  };
}

async function fetchAdminUsersPage(pageNum) {
  if (typeof sb === 'undefined') return;
  const page = Math.max(1, Number(pageNum) || 1);
  ADMIN_CACHE.page = page;

  const from = (page - 1) * ADMIN_PAGE_SIZE;
  const to = from + ADMIN_PAGE_SIZE - 1;
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const q = ADMIN_CACHE.query.trim();
  const f = ADMIN_CACHE.filter;

  let req = sb.from('profiles').select('*', { count: 'exact' });

  if (f === 'online') req = req.gte('last_seen_at', fiveMinAgo);
  else if (f === 'blocked') req = req.eq('is_blocked', true);

  if (q) {
    const safeQ = q.replace(/[,()]/g, ' ').trim();
    if (/^\d+$/.test(safeQ)) {
      req = req.or(`telegram_id.eq.${safeQ},first_name.ilike.%${safeQ}%,birth_region.ilike.%${safeQ}%`);
    } else if (safeQ) {
      req = req.or(`first_name.ilike.%${safeQ}%,birth_region.ilike.%${safeQ}%`);
    }
  }

  const { data, count, error } = await req
    .order('created_at', { ascending: false })
    .range(from, to);

  if (!error) {
    ADMIN_CACHE.users = Array.isArray(data) ? data : [];
    ADMIN_CACHE.totalFilteredUsers = count != null ? count : ADMIN_CACHE.users.length;
    cacheUsersIntoMap(ADMIN_CACHE.users);
  }
}

window.loadAdminDashboardData = async function (forceToast) {
  const body = document.getElementById('admin-dashboard-body');
  const refBtn = document.getElementById('admin-refresh-btn');
  if (typeof sb === 'undefined') return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';

  if (refBtn) {
    refBtn.disabled = true;
    refBtn.textContent = '⏳ ...';
  }

  try {
    const [, , payRes, fbRes, adminMsgRes, repRes, blocksRes, settingsRes] = await Promise.allSettled([
      fetchAdminUserCounts(),
      fetchAdminUsersPage(ADMIN_CACHE.page),
      sb.from('payments').select('*').order('created_at', { ascending: false }).limit(500),
      sb.from('feedbacks').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('admin_messages').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('reports').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('blocks').select('*').limit(200),
      sb.from('app_settings').select('*').limit(1).maybeSingle()
    ]);

    ADMIN_CACHE.payments =
      payRes.status === 'fulfilled' && Array.isArray(payRes.value.data) ? payRes.value.data : [];
    ADMIN_CACHE.feedbacks =
      fbRes.status === 'fulfilled' && Array.isArray(fbRes.value.data) ? fbRes.value.data : [];
    ADMIN_CACHE.adminMessages =
      adminMsgRes.status === 'fulfilled' && Array.isArray(adminMsgRes.value.data) ? adminMsgRes.value.data : [];
    ADMIN_CACHE.reports =
      repRes.status === 'fulfilled' && Array.isArray(repRes.value.data) ? repRes.value.data : [];
    ADMIN_CACHE.userBlocks =
      blocksRes.status === 'fulfilled' && Array.isArray(blocksRes.value.data) ? blocksRes.value.data : [];

    if (settingsRes.status === 'fulfilled' && settingsRes.value.data && typeof APP_STATE !== 'undefined') {
      APP_STATE.settings = { ...(APP_STATE.settings || {}), ...settingsRes.value.data };
    }

    const neededIds = [
      ...ADMIN_CACHE.feedbacks.map(x => x.user_id),
      ...ADMIN_CACHE.adminMessages.map(x => x.user_id),
      ...ADMIN_CACHE.reports.flatMap(x => [x.reporter_id, x.reported_id]),
      ...ADMIN_CACHE.userBlocks.flatMap(x => [x.blocker_id, x.blocked_id])
    ];
    await ensureUsersInMap(neededIds);

    if (ADMIN_CACHE.section === 'inbox') {
      markInboxAsSeen();
    } else {
      syncAdminNavTab();
    }
    if (body) renderAdminDashboardBody();
    if (forceToast) {
      adminToast(isRu ? 'Данные обновлены ✓' : "Ma'lumotlar yangilandi ✓");
    }
  } catch (err) {
    console.error('Admin load error:', err);
    if (body) adminToast((isRu ? 'Ошибка: ' : 'Xatolik: ') + (err?.message || err), true);
  } finally {
    if (refBtn) {
      refBtn.disabled = false;
      refBtn.innerHTML = `↻ ${isRu ? 'Обновить' : 'Yangilash'}`;
    }
  }
};

function isAdminUserOnline(u) {
  if (!u?.last_seen_at) return false;
  return Date.now() - new Date(u.last_seen_at).getTime() < 5 * 60 * 1000;
}

function isAdminUserPremium(u) {
  if (typeof isUserPremium === 'function') return isUserPremium(u);
  if (!u) return false;
  return !!(u.is_premium && (!u.premium_until || new Date(u.premium_until) > new Date()));
}

function getPaymentTotals() {
  const now = new Date();
  const todayY = now.getFullYear();
  const todayM = now.getMonth();
  const todayD = now.getDate();

  let total = 0;
  let yearly = 0;
  let monthly = 0;
  let daily = 0;

  ADMIN_CACHE.payments.forEach(p => {
    const status = String(p.status || '').toLowerCase();
    const isRejected = /cancel|fail|reject|error/.test(status);
    if (isRejected) return;
    const isPaid = !status || /paid|success|completed|active|approved|done/.test(status);
    if (!isPaid) return;

    const amt = Number(p.amount ?? p.amount_uzs ?? p.sum ?? 0);
    if (!amt || isNaN(amt)) return;

    total += amt;
    if (p.created_at) {
      const d = new Date(p.created_at);
      if (d.getFullYear() === todayY) {
        yearly += amt;
        if (d.getMonth() === todayM) {
          monthly += amt;
          if (d.getDate() === todayD) {
            daily += amt;
          }
        }
      }
    }
  });

  return { total, yearly, monthly, daily };
}

function renderAdminDashboardBody() {
  const body = document.getElementById('admin-dashboard-body');
  if (!body) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const totalUsers = ADMIN_CACHE.counts.all;
  const onlineCount = ADMIN_CACHE.counts.online;
  const premCount = ADMIN_CACHE.counts.premium;
  const unreadInbox = getUnreadInboxCount();
  const payTotals = getPaymentTotals();

  const s = (typeof APP_STATE !== 'undefined' && APP_STATE.settings) || {};
  const currentPrice = Number(s.premium_price_uzs || 45000);
  const swipeKey = getSettingKey(/swipe/i, 'free_daily_swipes');
  const superKey = getSettingKey(/super/i, 'free_daily_super_likes');
  const phoneKey = getSettingKey(/phone|telefon|raqam/i, 'admin_phone', /telegram/i);
  const tgKey = getSettingKey(/telegram|tg/i, 'admin_telegram');

  const freeLikes = Number(s[swipeKey] ?? 10);
  const freeSuper = Number(s[superKey] ?? 1);
  const adminPhone = s[phoneKey] || '';
  const adminTg = s[tgKey] || '';

  body.innerHTML = `
    <div class="grid grid-cols-2 gap-2.5">
      <div onclick="setAdminSection('users')" class="bg-white rounded-2xl p-3.5 border border-[#dbece4] shadow-sm cursor-pointer">
        <div class="text-[11px] text-slate-500 font-semibold">${isRu ? 'Всего пользователей' : 'Umumiy foydalanuvchilar'}</div>
        <div class="text-xl font-extrabold text-slate-900 mt-0.5">${totalUsers.toLocaleString()}</div>
        <div class="text-[11px] font-bold text-emerald-600 mt-0.5">● ${isRu ? 'Онлайн:' : 'Onlayn:'} ${onlineCount.toLocaleString()}</div>
      </div>
      <div onclick="setAdminSection('payments')" class="bg-white rounded-2xl p-3.5 border border-[#dbece4] shadow-sm cursor-pointer">
        <div class="text-[11px] text-slate-500 font-semibold">${isRu ? 'Premium и оплаты' : "Premium va to'lovlar"}</div>
        <div class="text-xl font-extrabold text-amber-600 mt-0.5">👑 ${premCount.toLocaleString()}</div>
        <div class="text-[11px] font-bold text-teal-700 mt-0.5">💳 ${payTotals.total.toLocaleString()} ${isRu ? 'сум' : "so'm"}</div>
      </div>
    </div>

    <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-2.5">
      <div class="text-xs font-extrabold text-slate-800">⚙️ ${isRu ? 'Цена Premium (сум / мес)' : "Premium narxi (so'm / oy)"}</div>
      <input id="admin-prem-price-input" type="number" value="${currentPrice}"
        class="w-full bg-[#effaf5] border border-[#dbece4] rounded-xl px-3 py-2.5 text-sm font-bold outline-none" />
      <button type="button" onclick="saveAdminPremiumPrice()" class="w-full py-2.5 rounded-xl bg-teal-600 text-white text-xs font-extrabold active:scale-95">
        ${isRu ? 'Сохранить' : 'Saqlash'}
      </button>
    </div>

    <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-2.5">
      <div class="text-xs font-extrabold text-slate-800">🆓 ${isRu ? 'Лимиты бесплатного тарифа (24ч)' : 'Bepul tarif limitlari (24 soat)'}</div>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="text-[10px] font-bold text-slate-500">${isRu ? 'Лайки' : 'Layklar'}</label>
          <input id="admin-free-swipes-input" type="number" value="${freeLikes}"
            class="w-full mt-1 bg-[#effaf5] border border-[#dbece4] rounded-xl px-3 py-2 text-sm font-bold outline-none" />
        </div>
        <div>
          <label class="text-[10px] font-bold text-slate-500">${isRu ? 'Супер лайки' : 'Super layklar'}</label>
          <input id="admin-free-super-input" type="number" value="${freeSuper}"
            class="w-full mt-1 bg-[#effaf5] border border-[#dbece4] rounded-xl px-3 py-2 text-sm font-bold outline-none" />
        </div>
      </div>
      <button type="button" onclick="saveAdminFreeLimits()" class="w-full py-2.5 rounded-xl bg-teal-600 text-white text-xs font-extrabold active:scale-95">
        ${isRu ? 'Сохранить' : 'Saqlash'}
      </button>
    </div>

    <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-2.5">
      <div class="text-xs font-extrabold text-slate-800">📞 ${isRu ? 'Контакты админа' : 'Admin kontaktlari'}</div>
      <div class="space-y-2">
        <div>
          <label class="text-[10px] font-bold text-slate-500">${isRu ? 'Номер телефона' : 'Telefon raqam'}</label>
          <input id="admin-phone-input" type="text" value="${String(adminPhone).replace(/"/g, '&quot;')}" placeholder="+998 90 123 45 67"
            class="w-full mt-1 bg-[#effaf5] border border-[#dbece4] rounded-xl px-3 py-2 text-sm font-semibold outline-none" />
        </div>
        <div>
          <label class="text-[10px] font-bold text-slate-500">Telegram (@username)</label>
          <input id="admin-tg-input" type="text" value="${String(adminTg).replace(/"/g, '&quot;')}" placeholder="@username"
            class="w-full mt-1 bg-[#effaf5] border border-[#dbece4] rounded-xl px-3 py-2 text-sm font-semibold outline-none" />
        </div>
      </div>
      <button type="button" onclick="saveAdminContacts()" class="w-full py-2.5 rounded-xl bg-teal-600 text-white text-xs font-extrabold active:scale-95">
        ${isRu ? 'Сохранить' : 'Saqlash'}
      </button>
    </div>

    <div class="grid grid-cols-4 gap-1 bg-white p-1.5 rounded-2xl border border-[#dbece4]">
      <button onclick="setAdminSection('users')" class="py-2 px-1 rounded-xl text-[11px] font-extrabold ${ADMIN_CACHE.section === 'users' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        👥 ${isRu ? 'Люди' : 'Odamlar'} (${totalUsers})
      </button>
      <button onclick="setAdminSection('payments')" class="py-2 px-1 rounded-xl text-[11px] font-extrabold ${ADMIN_CACHE.section === 'payments' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        💳 ${isRu ? 'Оплаты' : "To'lov"} (${ADMIN_CACHE.payments.length})
      </button>
      <button onclick="setAdminSection('inbox')" class="py-2 px-1 rounded-xl text-[11px] font-extrabold flex items-center justify-center gap-1 ${ADMIN_CACHE.section === 'inbox' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        📩 ${isRu ? 'Письма' : 'Xabar'}
        ${unreadInbox > 0 ? `<span class="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">${unreadInbox}</span>` : ''}
      </button>
      <button onclick="setAdminSection('reports')" class="py-2 px-1 rounded-xl text-[11px] font-extrabold ${ADMIN_CACHE.section === 'reports' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        🚨 ${isRu ? 'Жалобы' : 'Shikoyat'} (${ADMIN_CACHE.reports.length})
      </button>
    </div>

    <div id="admin-section-content"></div>
  `;

  renderAdminSectionContent();
}

window.setAdminSection = function (sec) {
  ADMIN_CACHE.section = sec;
  if (sec === 'inbox') {
    markInboxAsSeen();
  }
  renderAdminDashboardBody();
};

window.setAdminUserFilter = async function (f) {
  ADMIN_CACHE.filter = f;
  ADMIN_CACHE.page = 1;
  await fetchAdminUsersPage(1);
  renderAdminSectionContent();
};

window.filterAdminUsers = function (val) {
  ADMIN_CACHE.query = val || '';
  clearTimeout(_adminSearchTimer);
  _adminSearchTimer = setTimeout(async () => {
    ADMIN_CACHE.page = 1;
    await fetchAdminUsersPage(1);
    renderAdminUsersList();
  }, 350);
};

window.goToAdminUsersPage = async function (pageNum) {
  const totalPages = Math.max(1, Math.ceil(ADMIN_CACHE.totalFilteredUsers / ADMIN_PAGE_SIZE));
  const target = Math.min(Math.max(1, Number(pageNum) || 1), totalPages);
  await fetchAdminUsersPage(target);
  renderAdminUsersList();
  document.getElementById('admin-user-search')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};

window.jumpToAdminUsersPage = function () {
  const val = document.getElementById('admin-page-jump-input')?.value;
  if (val) goToAdminUsersPage(Number(val));
};

function buildPaginationHtml(currentPage, totalPages) {
  if (totalPages <= 1) return '';
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const pages = new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1]);
  const sorted = Array.from(pages).filter(p => p >= 1 && p <= totalPages).sort((a, b) => a - b);

  let btns = `
    <button onclick="goToAdminUsersPage(${currentPage - 1})" ${currentPage <= 1 ? 'disabled' : ''}
      class="px-2.5 py-1.5 rounded-xl border border-[#dbece4] bg-white text-xs font-extrabold ${currentPage <= 1 ? 'opacity-40' : 'active:scale-95'}">‹</button>
  `;

  let prev = 0;
  sorted.forEach(p => {
    if (prev && p - prev > 1) {
      btns += `<span class="px-1 text-xs text-slate-400 font-bold">…</span>`;
    }
    btns += `
      <button onclick="goToAdminUsersPage(${p})"
        class="min-w-[32px] py-1.5 px-2 rounded-xl text-xs font-extrabold ${
          p === currentPage ? 'bg-teal-600 text-white shadow-sm' : 'bg-white border border-[#dbece4] text-slate-700'
        }">${p.toLocaleString()}</button>
    `;
    prev = p;
  });

  btns += `
    <button onclick="goToAdminUsersPage(${currentPage + 1})" ${currentPage >= totalPages ? 'disabled' : ''}
      class="px-2.5 py-1.5 rounded-xl border border-[#dbece4] bg-white text-xs font-extrabold ${currentPage >= totalPages ? 'opacity-40' : 'active:scale-95'}">›</button>
  `;

  return `
    <div class="bg-white rounded-2xl p-3 border border-[#dbece4] space-y-2.5 shadow-sm">
      <div class="flex flex-wrap items-center justify-center gap-1">${btns}</div>
      ${
        totalPages > 5
          ? `<div class="flex items-center justify-center gap-2 pt-1 border-t border-slate-100">
              <span class="text-[11px] text-slate-500 font-bold">${isRu ? 'Стр.' : 'Sahifa:'}</span>
              <input id="admin-page-jump-input" type="number" min="1" max="${totalPages}" placeholder="1..${totalPages}"
                class="w-24 bg-[#effaf5] border border-[#dbece4] rounded-xl px-2.5 py-1 text-xs font-bold outline-none text-center" />
              <button onclick="jumpToAdminUsersPage()" class="px-3 py-1 rounded-xl bg-teal-600 text-white text-xs font-bold">
                ${isRu ? 'Перейти' : "O'tish"}
              </button>
            </div>`
          : ''
      }
    </div>
  `;
}

function renderAdminSectionContent() {
  const box = document.getElementById('admin-section-content');
  if (!box) return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';

  if (ADMIN_CACHE.section === 'users') {
    const f = ADMIN_CACHE.filter;
    const c = ADMIN_CACHE.counts;
    const blockedCount = c.blocked + ADMIN_CACHE.userBlocks.length;

    box.innerHTML = `
      <div class="space-y-3">
        <input id="admin-user-search" type="text" value="${ADMIN_CACHE.query.replace(/"/g, '&quot;')}"
          oninput="filterAdminUsers(this.value)"
          placeholder="${isRu ? '🔍 Поиск по базе: имя, регион или TG ID...' : "🔍 Bazadan qidirish: ism, viloyat yoki TG ID..."}"
          class="w-full bg-white border border-[#dbece4] rounded-2xl px-3.5 py-2.5 text-sm outline-none shadow-sm" />

        <div class="flex gap-1.5 overflow-x-auto pb-1">
          <button onclick="setAdminUserFilter('all')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'all' ? 'bg-teal-600 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">
            🆕 ${isRu ? 'Новые / Все' : 'Yangi / Barchasi'} (${c.all})
          </button>
          <button onclick="setAdminUserFilter('online')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'online' ? 'bg-emerald-600 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">
            ● ${isRu ? 'Онлайн' : 'Onlayn'} (${c.online})
          </button>
          <button onclick="setAdminUserFilter('blocked')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'blocked' ? 'bg-rose-600 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">
            🚫 ${isRu ? 'Заблокированные' : 'Bloklanganlar'} (${blockedCount})
          </button>
        </div>

        <div id="admin-users-list" class="space-y-2.5"></div>
      </div>
    `;
    renderAdminUsersList();
    return;
  }

  if (ADMIN_CACHE.section === 'payments') {
    const totals = getPaymentTotals();
    const cur = isRu ? 'сум' : "so'm";
    const premUsersCount = ADMIN_CACHE.counts.premium;

    box.innerHTML = `
      <div class="space-y-3">
        <div class="bg-gradient-to-r from-amber-50 to-orange-50 rounded-2xl p-4 border border-amber-300 shadow-sm flex items-center justify-between">
          <div>
            <div class="text-xs font-extrabold text-amber-950">👑 ${isRu ? 'Количество Premium подписчиков' : "Premium obuna bo'lganlar soni"}</div>
            <div class="text-[11px] text-amber-700 mt-0.5">💳 ${isRu ? 'Всего платежей:' : "Jami to'lovlar:"} ${ADMIN_CACHE.payments.length} ${isRu ? 'шт' : 'ta'}</div>
          </div>
          <div class="text-2xl font-extrabold text-amber-600">${premUsersCount.toLocaleString()}</div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div class="bg-white rounded-2xl p-3 border border-[#dbece4] shadow-sm text-center">
            <div class="text-[11px] text-slate-500 font-bold">📅 ${isRu ? 'За сегодня' : 'Kunlik tushum'}</div>
            <div class="text-sm font-extrabold text-amber-600 mt-1">${totals.daily.toLocaleString()} ${cur}</div>
          </div>
          <div class="bg-white rounded-2xl p-3 border border-[#dbece4] shadow-sm text-center">
            <div class="text-[11px] text-slate-500 font-bold">🗓️ ${isRu ? 'За месяц' : 'Oylik tushum'}</div>
            <div class="text-sm font-extrabold text-emerald-700 mt-1">${totals.monthly.toLocaleString()} ${cur}</div>
          </div>
          <div class="bg-white rounded-2xl p-3 border border-[#dbece4] shadow-sm text-center">
            <div class="text-[11px] text-slate-500 font-bold">📆 ${isRu ? 'За год' : 'Yillik tushum'}</div>
            <div class="text-sm font-extrabold text-sky-700 mt-1">${totals.yearly.toLocaleString()} ${cur}</div>
          </div>
          <div class="bg-white rounded-2xl p-3 border border-[#dbece4] shadow-sm text-center">
            <div class="text-[11px] text-slate-500 font-bold">💰 ${isRu ? 'Всего' : 'Umumiy tushum'}</div>
            <div class="text-sm font-extrabold text-teal-700 mt-1">${totals.total.toLocaleString()} ${cur}</div>
          </div>
        </div>
      </div>
    `;
    return;
  }

  if (ADMIN_CACHE.section === 'inbox') {
    const combined = getAllInboxItems().sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    if (!combined.length) {
      box.innerHTML = `<div class="bg-white rounded-3xl p-6 border border-[#dbece4] text-center text-sm text-slate-400">${isRu ? 'Сообщений пока нет.' : "Adminga yozilgan xabarlar yo'q."}</div>`;
      return;
    }

    box.innerHTML = `
      <div class="space-y-2.5">
        <button onclick="adminClearAllInbox()" class="w-full py-2 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-extrabold">
          🗑 ${isRu ? 'Очистить все сообщения' : 'Barcha xabarlarni tozalash'}
        </button>
        ${combined.map(item => {
          const uid = item.user_id || item.sender_id;
          const author = ADMIN_CACHE.userMap[uid] || ADMIN_CACHE.users.find(u => u.id === uid);
          const photo = author?.photos?.[0] || 'https://placehold.co/100';
          const dateStr = item.created_at ? new Date(item.created_at).toLocaleString() : '';
          const rawText = String(item.message || item.text || item.content || '');
          const isAdminReply = rawText.startsWith(ADMIN_REPLY_PREFIX);
          const text = isAdminReply ? rawText.slice(ADMIN_REPLY_PREFIX.length) : rawText;

          return `
            <div class="bg-white rounded-2xl p-3.5 border ${isAdminReply ? 'border-teal-300 bg-teal-50/30' : 'border-[#dbece4]'} shadow-sm space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 cursor-pointer" onclick="${author ? `openUserProfileModal('${author.id}')` : ''}">
                  <img src="${photo}" onerror="this.src='https://placehold.co/100'" class="w-10 h-10 rounded-full object-cover border border-[#dbece4]" />
                  <div>
                    <div class="font-extrabold text-xs text-slate-900">
                      ${isAdminReply ? `🛡️ Admin → ${author ? author.first_name : uid}` : (author ? `${author.first_name}, ${author.age}` : (uid || 'User'))}
                    </div>
                    <div class="text-[10px] text-slate-400">${dateStr}</div>
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded-lg ${isAdminReply ? 'bg-emerald-100 text-emerald-800' : 'bg-teal-50 text-teal-700'} text-[10px] font-bold">
                  ${isAdminReply ? (isRu ? 'Ваш ответ' : 'Javobingiz') : (item._src === 'admin_messages' ? (isRu ? 'Админу' : 'Adminga') : (isRu ? 'Отзыв' : 'Fikr'))}
                </span>
              </div>

              <p class="text-sm text-slate-800 bg-[#effaf5] rounded-xl p-2.5 whitespace-pre-wrap">${escapeAdminHtml(text)}</p>

              <div class="flex gap-2">
                ${
                  author && !isAdminReply
                    ? `<button onclick="openAdminDirectReplyModal('${author.id}')" class="flex-1 py-2 rounded-xl bg-teal-600 text-white text-xs font-extrabold">
                        💬 ${isRu ? 'Ответить' : 'Javob berish'}
                      </button>
                      <button onclick="openUserProfileModal('${author.id}')" class="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
                        👁️ ${isRu ? 'Профиль' : 'Profil'}
                      </button>`
                    : '<div class="flex-1"></div>'
                }
                <button onclick="adminDeleteInboxItem('${item._src}', '${item.id}')" class="px-3 py-2 rounded-xl bg-rose-100 text-rose-700 text-xs font-bold">
                  🗑
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    return;
  }

  if (ADMIN_CACHE.section === 'reports') {
    if (!ADMIN_CACHE.reports.length) {
      box.innerHTML = `<div class="bg-white rounded-3xl p-6 border border-[#dbece4] text-center text-sm text-slate-400">${isRu ? 'Жалоб пока нет.' : "Hozircha shikoyatlar yo'q."}</div>`;
      return;
    }
    box.innerHTML = `
      <div class="space-y-2.5">
        ${ADMIN_CACHE.reports.map(rep => {
          const target = ADMIN_CACHE.userMap[rep.reported_id] || ADMIN_CACHE.users.find(u => u.id === rep.reported_id);
          const reporter = ADMIN_CACHE.userMap[rep.reporter_id] || ADMIN_CACHE.users.find(u => u.id === rep.reporter_id);
          const photo = target?.photos?.[0] || 'https://placehold.co/100';
          const dateStr = rep.created_at ? new Date(rep.created_at).toLocaleString() : '';

          return `
            <div class="bg-white rounded-2xl p-3.5 border border-rose-200 space-y-2.5 shadow-sm">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5">
                  <img src="${photo}" onerror="this.src='https://placehold.co/100'" class="w-11 h-11 rounded-full object-cover border border-rose-200" />
                  <div>
                    <div class="text-xs font-extrabold text-rose-700">🚨 ${target ? `${target.first_name}, ${target.age}` : (rep.reported_id || 'User')}</div>
                    <div class="text-[11px] text-slate-500">${isRu ? 'От:' : 'Kimdan:'} ${reporter ? reporter.first_name : (rep.reporter_id || '-')}</div>
                    <div class="text-[10px] text-slate-400">${dateStr}</div>
                  </div>
                </div>
              </div>

              <p class="text-sm text-slate-800 bg-rose-50/60 rounded-xl p-2.5">${escapeAdminHtml(rep.reason || rep.message || '')}</p>

              <div class="grid grid-cols-2 gap-2">
                ${
                  rep.reporter_id && rep.reported_id
                    ? `<button onclick="openAdminReportChat('${rep.reporter_id}', '${rep.reported_id}')" class="col-span-2 py-2 rounded-xl bg-teal-600 text-white text-xs font-extrabold">
                        💬 ${isRu ? 'Посмотреть переписку' : "Chat tarixini ko'rish"}
                      </button>`
                    : ''
                }
                ${
                  target
                    ? `<button onclick="openUserProfileModal('${target.id}')" class="py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">👁️ ${isRu ? 'Анкета' : 'Anketa'}</button>
                       <button onclick="adminToggleBlock('${target.id}', ${!!target.is_blocked})" class="py-2 rounded-xl ${target.is_blocked ? 'bg-emerald-600' : 'bg-rose-600'} text-white text-xs font-bold">
                         ${target.is_blocked ? (isRu ? '✅ Разблокировать' : '✅ Blokdan chiqarish') : (isRu ? '🚫 Заблокировать' : '🚫 Bloklash')}
                       </button>`
                    : ''
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
}

window.adminDeleteInboxItem = async function (table, id) {
  if (typeof sb === 'undefined') return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const { error } = await sb.from(table).delete().eq('id', id);
  if (!error) {
    if (table === 'admin_messages') {
      ADMIN_CACHE.adminMessages = ADMIN_CACHE.adminMessages.filter(m => String(m.id) !== String(id));
    } else {
      ADMIN_CACHE.feedbacks = ADMIN_CACHE.feedbacks.filter(f => String(f.id) !== String(id));
    }
    syncAdminNavTab();
    renderAdminDashboardBody();
    adminToast(isRu ? 'Удалено ✓' : "O'chirildi ✓");
  } else {
    adminToast(error.message, true);
  }
};

window.adminClearAllInbox = async function () {
  if (typeof sb === 'undefined') return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  if (!confirm(isRu ? 'Удалить все сообщения и отзывы?' : "Barcha xabarlar va fikrlarni o'chirmoqchimisiz?")) return;

  await Promise.allSettled([
    sb.from('admin_messages').delete().neq('id', '00000000-0000-0000-0000-000000000000'),
    sb.from('feedbacks').delete().neq('id', '00000000-0000-0000-0000-000000000000')
  ]);
  ADMIN_CACHE.adminMessages = [];
  ADMIN_CACHE.feedbacks = [];
  markInboxAsSeen();
  renderAdminDashboardBody();
  adminToast(isRu ? 'Очищено ✓' : 'Tozalandi ✓');
};

function renderAdminUsersList() {
  const listEl = document.getElementById('admin-users-list');
  if (!listEl) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const f = ADMIN_CACHE.filter;
  const pageUsers = ADMIN_CACHE.users;
  const totalPages = Math.max(1, Math.ceil(ADMIN_CACHE.totalFilteredUsers / ADMIN_PAGE_SIZE));

  let html = '';

  if (pageUsers.length) {
    html += `<div class="text-[11px] font-bold text-slate-500 px-1">
      ${isRu ? 'Найдено:' : 'Topildi:'} <b>${ADMIN_CACHE.totalFilteredUsers.toLocaleString()}</b> · ${isRu ? 'Стр.' : 'Sahifa'} ${ADMIN_CACHE.page}/${totalPages}
    </div>`;

    html += pageUsers.map(u => {
      const photo = u.photos?.[0] || 'https://placehold.co/100';
      const prem = isAdminUserPremium(u);
      const premDates = prem ? getPremiumDateRange(u) : null;
      const online = isAdminUserOnline(u);
      const blocked = !!u.is_blocked;
      const regDate = u.created_at ? formatShortDate(u.created_at) : '';

      return `
        <div class="bg-white rounded-2xl p-3 border ${blocked ? 'border-rose-300 bg-rose-50/40' : 'border-[#dbece4]'} shadow-sm space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0 cursor-pointer" onclick="openUserProfileModal('${u.id}')">
              <div class="relative shrink-0">
                <img src="${photo}" onerror="this.src='https://placehold.co/100'" class="w-14 h-14 rounded-2xl object-cover border border-[#dbece4]" />
                ${online ? `<span class="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white"></span>` : ''}
              </div>
              <div class="min-w-0">
                <div class="font-extrabold text-sm text-slate-900 truncate">
                  ${u.first_name || 'User'}, ${u.age || ''} ${prem ? '👑' : ''} ${blocked ? '🚫' : ''}
                </div>
                <div class="text-[11px] text-slate-500 truncate">📍 ${u.birth_region || '-'}</div>
                <div class="text-[10px] text-slate-400">TG: ${u.telegram_id || '-'} ${regDate ? `· ${regDate}` : ''}</div>
                ${
                  prem && premDates && (premDates.start || premDates.end)
                    ? `<div class="text-[10px] font-bold text-amber-700 mt-0.5">👑 ${
                        premDates.start && premDates.end
                          ? (isRu ? `с ${premDates.start} по ${premDates.end}` : `${premDates.start} — ${premDates.end}`)
                          : (premDates.end ? (isRu ? `до ${premDates.end}` : `${premDates.end} gacha`) : '')
                      }</div>`
                    : ''
                }
              </div>
            </div>
          </div>

          ${blocked ? `
            <button onclick="adminToggleBlock('${u.id}', true)" class="w-full py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">
              ✅ ${isRu ? 'Разблокировать' : 'Blokdan chiqarish'}
            </button>
          ` : ''}

          <div class="grid grid-cols-5 gap-1.5 pt-1 border-t border-slate-100">
            <button onclick="openUserProfileModal('${u.id}')" class="py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">👁️ ${isRu ? 'Проф.' : 'Profil'}</button>
            <button onclick="openAdminDirectReplyModal('${u.id}')" class="py-1.5 rounded-xl bg-teal-50 text-teal-700 text-xs font-bold">💬 ${isRu ? 'Чат' : 'Xabar'}</button>
            <button onclick="adminTogglePremium('${u.id}', ${prem})" class="py-1.5 rounded-xl ${prem ? 'bg-amber-400 text-slate-950' : 'bg-amber-50 text-amber-700'} text-xs font-bold">👑</button>
            <button onclick="adminToggleBlock('${u.id}', ${blocked})" class="py-1.5 rounded-xl ${blocked ? 'bg-emerald-600 text-white' : 'bg-rose-50 text-rose-600'} text-xs font-bold">
              ${blocked ? '✅' : '🚫'}
            </button>
            <button onclick="adminDeleteUser('${u.id}')" class="py-1.5 rounded-xl bg-rose-100 text-rose-700 text-xs font-bold">🗑</button>
          </div>
        </div>
      `;
    }).join('');

    html += buildPaginationHtml(ADMIN_CACHE.page, totalPages);
  }

  if (f === 'blocked' && ADMIN_CACHE.userBlocks.length) {
    html += `
      <div class="pt-2 space-y-2">
        <div class="text-xs font-extrabold text-slate-600 px-1">
          🔒 ${isRu ? 'Взаимные блокировки пользователей' : "Foydalanuvchilar o'rtasidagi bloklar"}
        </div>
        ${ADMIN_CACHE.userBlocks.map(b => {
          const blocker = ADMIN_CACHE.userMap[b.blocker_id];
          const blockedU = ADMIN_CACHE.userMap[b.blocked_id];
          return `
            <div class="bg-white rounded-2xl p-3 border border-rose-200 flex items-center justify-between gap-2">
              <div class="text-xs min-w-0">
                <div class="font-bold text-slate-800 truncate">${blocker ? blocker.first_name : b.blocker_id} → ${blockedU ? blockedU.first_name : b.blocked_id}</div>
              </div>
              <button onclick="adminRemoveUserBlock('${b.blocker_id}', '${b.blocked_id}')" class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold shrink-0">
                ✅ ${isRu ? 'Разблокировать' : 'Blokdan chiqarish'}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  if (!html) {
    html = `<div class="bg-white rounded-2xl p-6 border border-[#dbece4] text-center text-sm text-slate-400">${isRu ? 'Ничего не найдено.' : 'Hech narsa topilmadi.'}</div>`;
  }

  listEl.innerHTML = html;
}

window.openAdminDirectReplyModal = function (userId) {
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const u = ADMIN_CACHE.userMap[userId] || ADMIN_CACHE.users.find(x => x.id === userId);

  const old = document.getElementById('flirt-admin-reply-modal');
  if (old) old.remove();

  const modal = document.createElement('div');
  modal.id = 'flirt-admin-reply-modal';
  modal.className = 'fixed inset-0 z-[99999] bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4';
  modal.innerHTML = `
    <div class="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3 shadow-2xl">
      <div class="flex items-center justify-between">
        <div class="font-extrabold text-sm text-teal-800">
          🛡️ ${isRu ? 'Ответ пользователю:' : 'Foydalanuvchiga javob:'} ${u ? `${u.first_name}, ${u.age}` : userId}
        </div>
        <button onclick="document.getElementById('flirt-admin-reply-modal')?.remove()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-700 font-bold">✕</button>
      </div>
      <textarea id="admin-direct-reply-text" rows="4" placeholder="${isRu ? 'Напишите ответ от имени админа...' : 'Admin nomidan javob yozing...'}"
        class="w-full bg-[#effaf5] border border-[#dbece4] rounded-2xl p-3 text-sm outline-none"></textarea>
      <button onclick="sendAdminDirectReply('${userId}')" class="w-full py-3 rounded-2xl bg-teal-600 text-white font-extrabold text-sm active:scale-95">
        ➤ ${isRu ? 'Отправить ответ' : 'Javobni yuborish'}
      </button>
    </div>
  `;
  document.body.appendChild(modal);
};

window.sendAdminDirectReply = async function (userId) {
  const txt = (document.getElementById('admin-direct-reply-text')?.value || '').trim();
  if (!txt || typeof sb === 'undefined') return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';

  const { error } = await sb.from('admin_messages').insert({
    user_id: String(userId),
    message: ADMIN_REPLY_PREFIX + txt
  });

  if (!error) {
    document.getElementById('flirt-admin-reply-modal')?.remove();
    adminToast(isRu ? 'Ответ отправлен ✓' : 'Javob yuborildi ✓');
    loadAdminDashboardData(false);
  } else {
    adminToast(error.message, true);
  }
};

window.openAdminReportChat = async function (user1Id, user2Id) {
  if (typeof sb === 'undefined') return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const u1 = ADMIN_CACHE.userMap[user1Id] || ADMIN_CACHE.users.find(u => u.id === user1Id);
  const u2 = ADMIN_CACHE.userMap[user2Id] || ADMIN_CACHE.users.find(u => u.id === user2Id);

  const old = document.getElementById('flirt-admin-chat-modal');
  if (old) old.remove();

  const modal = document.createElement('div');
  modal.id = 'flirt-admin-chat-modal';
  modal.className = 'fixed inset-0 z-[99999] bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4';
  modal.innerHTML = `
    <div class="bg-[#effaf5] w-full max-w-md h-[85vh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl">
      <div class="bg-white px-4 py-3 border-b border-[#dbece4] flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-xs font-extrabold text-teal-800 truncate">
            💬 ${u1 ? u1.first_name : 'User 1'} ↔ ${u2 ? u2.first_name : 'User 2'}
          </div>
          <div class="text-[10px] text-slate-400">${isRu ? 'История переписки (жалоба)' : 'Shikoyat bo‘yicha chat tarixi'}</div>
        </div>
        <button onclick="document.getElementById('flirt-admin-chat-modal')?.remove()" class="w-8 h-8 rounded-full bg-slate-100 text-slate-700 font-bold">✕</button>
      </div>
      <div id="admin-report-chat-body" class="flex-1 overflow-y-auto p-3 space-y-2">
        <div class="text-center text-xs text-slate-500 py-8">${isRu ? 'Загрузка сообщений...' : 'Xabarlar yuklanmoqda...'}</div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const bodyEl = document.getElementById('admin-report-chat-body');
  const { data: msgs, error } = await sb
    .from('messages')
    .select('*')
    .or(`and(sender_id.eq.${user1Id},receiver_id.eq.${user2Id}),and(sender_id.eq.${user2Id},receiver_id.eq.${user1Id})`)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) {
    bodyEl.innerHTML = `<div class="text-center text-xs text-rose-600 py-8">${error.message}</div>`;
    return;
  }

  if (!msgs || !msgs.length) {
    bodyEl.innerHTML = `<div class="text-center text-xs text-slate-500 py-8">${isRu ? 'Сообщений не найдено.' : 'Xabarlar topilmadi.'}</div>`;
    return;
  }

  bodyEl.innerHTML = msgs
    .map(m => {
      const isTarget = m.sender_id === user2Id;
      const senderName = isTarget ? (u2?.first_name || 'Reported') : (u1?.first_name || 'Reporter');
      const txt = m.text || m.content || m.message || '';
      const media = m.media_url || m.image_url || m.video_url || m.audio_url || '';
      const timeStr = m.created_at ? new Date(m.created_at).toLocaleString() : '';

      return `
        <div class="flex flex-col ${isTarget ? 'items-start' : 'items-end'}">
          <div class="max-w-[82%] rounded-2xl p-2.5 text-xs shadow-sm ${
            isTarget ? 'bg-white border border-rose-200 text-slate-800' : 'bg-teal-600 text-white'
          }">
            <div class="text-[10px] font-extrabold opacity-75 mb-1">${senderName} ${isTarget ? '🚨' : ''}</div>
            ${media ? `<a href="${media}" target="_blank" class="underline block mb-1 break-all">📎 Media fayl</a>` : ''}
            ${txt ? `<div class="whitespace-pre-wrap">${escapeAdminHtml(txt)}</div>` : ''}
            <div class="text-[9px] opacity-60 mt-1 text-right">${timeStr}</div>
          </div>
        </div>
      `;
    })
    .join('');
};

window.adminRemoveUserBlock = async function (blockerId, blockedId) {
  if (typeof sb === 'undefined') return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const { error } = await sb.from('blocks').delete().eq('blocker_id', blockerId).eq('blocked_id', blockedId);
  if (!error) {
    ADMIN_CACHE.userBlocks = ADMIN_CACHE.userBlocks.filter(
      b => !(b.blocker_id === blockerId && b.blocked_id === blockedId)
    );
    renderAdminDashboardBody();
    adminToast(isRu ? 'Разблокировано ✓' : 'Blokdan chiqarildi ✓');
  }
};

async function updateAppSettingsRow(payload) {
  if (typeof sb === 'undefined') return false;
  if (typeof APP_STATE !== 'undefined') {
    APP_STATE.settings = { ...(APP_STATE.settings || {}), ...payload };
  }
  const settingId = APP_STATE?.settings?.id || 1;
  let { error } = await sb.from('app_settings').update(payload).eq('id', settingId);
  if (error) {
    const res2 = await sb.from('settings').update(payload).eq('id', settingId);
    error = res2.error;
  }
  return !error;
}

window.saveAdminPremiumPrice = async function () {
  const input = document.getElementById('admin-prem-price-input');
  if (!input) return;
  const val = Number(input.value);
  if (!val || val < 1000) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const ok = await updateAppSettingsRow({ premium_price_uzs: val });
  adminToast(
    ok ? (isRu ? 'Цена обновлена ✓' : 'Narx yangilandi ✓') : (isRu ? 'Ошибка сохранения' : 'Saqlashda xatolik'),
    !ok
  );
};

window.saveAdminFreeLimits = async function () {
  const swipes = Number(document.getElementById('admin-free-swipes-input')?.value || 10);
  const superL = Number(document.getElementById('admin-free-super-input')?.value || 1);
  const swipeKey = getSettingKey(/swipe/i, 'free_daily_swipes');
  const superKey = getSettingKey(/super/i, 'free_daily_super_likes');

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const ok = await updateAppSettingsRow({ [swipeKey]: swipes, [superKey]: superL });
  adminToast(
    ok ? (isRu ? 'Лимиты обновлены ✓' : 'Limitlar yangilandi ✓') : (isRu ? 'Ошибка сохранения' : 'Saqlashda xatolik'),
    !ok
  );
};

window.saveAdminContacts = async function () {
  const phone = (document.getElementById('admin-phone-input')?.value || '').trim();
  const tg = (document.getElementById('admin-tg-input')?.value || '').trim();
  const phoneKey = getSettingKey(/phone|telefon|raqam/i, 'admin_phone', /telegram/i);
  const tgKey = getSettingKey(/telegram|tg/i, 'admin_telegram');

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const ok = await updateAppSettingsRow({ [phoneKey]: phone, [tgKey]: tg });
  adminToast(
    ok ? (isRu ? 'Контакты сохранены ✓' : 'Kontaktlar saqlandi ✓') : (isRu ? 'Ошибка сохранения' : 'Saqlashda xatolik'),
    !ok
  );
};

window.adminTogglePremium = async function (userId, currentlyPrem) {
  if (typeof sb === 'undefined') return;
  const nextVal = !currentlyPrem;
  const until = nextVal ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() : null;

  const { error } = await sb
    .from('profiles')
    .update({ is_premium: nextVal, premium_until: until })
    .eq('id', userId);

  if (!error) {
    const target = ADMIN_CACHE.users.find(u => u.id === userId);
    if (target) {
      target.is_premium = nextVal;
      target.premium_until = until;
    }
    if (ADMIN_CACHE.userMap[userId]) {
      ADMIN_CACHE.userMap[userId].is_premium = nextVal;
      ADMIN_CACHE.userMap[userId].premium_until = until;
    }
    if (typeof APP_STATE !== 'undefined' && APP_STATE.profile && APP_STATE.profile.id === userId) {
      APP_STATE.profile.is_premium = nextVal;
      APP_STATE.profile.premium_until = until;
    }
    await fetchAdminUserCounts();
    renderAdminDashboardBody();
  }
};

window.adminToggleBlock = async function (userId, currentlyBlocked) {
  if (typeof sb === 'undefined') return;
  const nextVal = !currentlyBlocked;
  const { error } = await sb.from('profiles').update({ is_blocked: nextVal }).eq('id', userId);

  if (!error) {
    const target = ADMIN_CACHE.users.find(u => u.id === userId);
    if (target) target.is_blocked = nextVal;
    await fetchAdminUserCounts();
    renderAdminDashboardBody();
  }
};

window.adminDeleteUser = async function (userId) {
  if (typeof sb === 'undefined') return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  if (!confirm(isRu ? 'Удалить эту анкету навсегда?' : "Ushbu anketani butunlay o'chirmoqchimisiz?")) return;

  const { error } = await sb.from('profiles').delete().eq('id', userId);
  if (!error) {
    ADMIN_CACHE.users = ADMIN_CACHE.users.filter(u => u.id !== userId);
    delete ADMIN_CACHE.userMap[userId];
    await fetchAdminUserCounts();
    renderAdminDashboardBody();
  }
};

document.addEventListener('DOMContentLoaded', () => {
  hideTanishuvTopLimitBar();
  if (ensureAdminState()) {
    loadAdminDashboardData(false);
  } else {
    checkUserUnreadAdminReplies();
  }
});
window.addEventListener('load', () => {
  hideTanishuvTopLimitBar();
  if (!ensureAdminState()) {
    checkUserUnreadAdminReplies();
  }
});

if (!_userAdminReplyTimer) {
  _userAdminReplyTimer = setInterval(() => {
    if (!isCurrentUserAdmin()) {
      checkUserUnreadAdminReplies();
    }
  }, 8000);
}

let _adminBootTries = 0;
const _adminBootWatcher = setInterval(() => {
  _adminBootTries++;
  hideTanishuvTopLimitBar();
  if (ensureAdminState()) {
    if (typeof renderProfileTab === 'function' && document.getElementById('profile-summary-card')) {
      renderProfileTab();
    }
  } else {
    checkUserUnreadAdminReplies();
  }
  if (_adminBootTries > 40) {
    clearInterval(_adminBootWatcher);
  }
}, 500);
