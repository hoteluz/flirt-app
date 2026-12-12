// ==========================================
// FLIRT APP - ADMIN PANEL (admin.js)
// ==========================================

const ADMIN_TELEGRAM_IDS = ['8495733514'];

let ADMIN_CACHE = {
  users: [],
  feedbacks: [],
  reports: [],
  filter: 'all',
  query: '',
  section: 'users',
  previewObuna: false
};

function isCurrentUserAdmin(profile) {
  const p = profile || (typeof APP_STATE !== 'undefined' ? APP_STATE.profile : null);
  const tgId = window.Telegram?.WebApp?.initDataUnsafe?.user?.id;
  if (p?.is_admin === true) return true;
  if (p?.telegram_id && ADMIN_TELEGRAM_IDS.includes(String(p.telegram_id))) return true;
  if (tgId && ADMIN_TELEGRAM_IDS.includes(String(tgId))) return true;
  return false;
}

function ensureAdminState() {
  if (!isCurrentUserAdmin()) return false;
  if (typeof APP_STATE !== 'undefined' && APP_STATE.profile && !APP_STATE.profile.is_admin) {
    APP_STATE.profile.is_admin = true;
  }
  syncAdminNavTab();
  return true;
}

function syncAdminNavTab() {
  if (!isCurrentUserAdmin()) return;
  const btn =
    document.querySelector('nav button[onclick*="premium"]') ||
    document.querySelector('nav button:last-child');
  if (!btn) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const labelText = isRu ? 'Админ' : 'Admin';
  if (btn.dataset.adminSynced === '1' && btn.dataset.adminLang === (isRu ? 'ru' : 'uz')) return;

  btn.dataset.adminSynced = '1';
  btn.dataset.adminLang = isRu ? 'ru' : 'uz';
  btn.innerHTML = `
    <span class="text-lg leading-none">🛡️</span>
    <span class="text-[10px] font-bold mt-0.5">${labelText}</span>
  `;
}

// Non-admin foydalanuvchilar uchun asl Obuna oynasini saqlab qolamiz
const _originalRenderPremiumTab =
  typeof window.renderPremiumTab === 'function' ? window.renderPremiumTab : null;

window.renderPremiumTab = function () {
  if (!ensureAdminState() || ADMIN_CACHE.previewObuna) {
    if (_originalRenderPremiumTab) {
      return _originalRenderPremiumTab();
    }
  }
  renderAdminDashboardPage();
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

function toggleAdminObunaPreview() {
  ADMIN_CACHE.previewObuna = !ADMIN_CACHE.previewObuna;
  window.renderPremiumTab();
}

async function renderAdminDashboardPage() {
  const container = document.getElementById('view-premium');
  if (!container) return;

  if (!isCurrentUserAdmin()) {
    if (_originalRenderPremiumTab) return _originalRenderPremiumTab();
    return;
  }

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';

  container.innerHTML = `
    <div class="p-4 space-y-4 pb-24">
      <div class="bg-gradient-to-r from-teal-700 to-emerald-600 text-white rounded-3xl p-4 shadow-sm flex items-center justify-between gap-2">
        <div>
          <div class="text-base font-extrabold">🛡️ ${isRu ? 'Админ-панель' : 'Admin Panel'}</div>
          <div class="text-[11px] text-teal-100">${isRu ? 'Управление приложением Flirt' : 'Flirt ilovasini boshqarish'}</div>
        </div>
        <div class="flex items-center gap-1.5">
          <button onclick="toggleAdminObunaPreview()" class="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold">
            👑 ${isRu ? 'Тарифы' : 'Obuna'}
          </button>
          <button onclick="loadAdminDashboardData(true)" class="px-2.5 py-1.5 rounded-xl bg-white text-teal-800 text-xs font-extrabold">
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

async function loadAdminDashboardData(forceToast) {
  const body = document.getElementById('admin-dashboard-body');
  if (!body || typeof sb === 'undefined') return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';

  try {
    const [usersRes, fbRes, repRes] = await Promise.allSettled([
      sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(250),
      sb.from('feedbacks').select('*').order('created_at', { ascending: false }).limit(50),
      sb.from('reports').select('*').order('created_at', { ascending: false }).limit(50)
    ]);

    ADMIN_CACHE.users =
      usersRes.status === 'fulfilled' && Array.isArray(usersRes.value.data)
        ? usersRes.value.data
        : [];
    ADMIN_CACHE.feedbacks =
      fbRes.status === 'fulfilled' && Array.isArray(fbRes.value.data)
        ? fbRes.value.data
        : [];
    ADMIN_CACHE.reports =
      repRes.status === 'fulfilled' && Array.isArray(repRes.value.data)
        ? repRes.value.data
        : [];

    renderAdminDashboardBody();
    if (forceToast && typeof showToast === 'function') {
      showToast(isRu ? 'Данные обновлены' : "Ma'lumotlar yangilandi");
    }
  } catch (err) {
    console.error('Admin load error:', err);
    body.innerHTML = `
      <div class="bg-rose-50 border border-rose-200 text-rose-700 rounded-3xl p-4 text-sm">
        ${isRu ? 'Ошибка загрузки:' : 'Yuklashda xatolik:'} ${err?.message || err}
      </div>
    `;
  }
}

function isAdminUserOnline(u) {
  if (!u?.last_seen_at) return false;
  return Date.now() - new Date(u.last_seen_at).getTime() < 5 * 60 * 1000;
}

function isAdminUserPremium(u) {
  if (typeof isUserPremium === 'function') return isUserPremium(u);
  if (!u) return false;
  if (u.is_premium && (!u.premium_until || new Date(u.premium_until) > new Date())) return true;
  return false;
}

function renderAdminDashboardBody() {
  const body = document.getElementById('admin-dashboard-body');
  if (!body) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const users = ADMIN_CACHE.users;
  const totalUsers = users.length;
  const onlineCount = users.filter(isAdminUserOnline).length;
  const premCount = users.filter(isAdminUserPremium).length;
  const maleCount = users.filter(u => u.gender === 'male' || u.gender === 'erkak').length;
  const femaleCount = users.filter(u => u.gender === 'female' || u.gender === 'ayol').length;
  const currentPrice = Number(APP_STATE?.settings?.premium_price_uzs || 45000);

  body.innerHTML = `
    <div class="grid grid-cols-2 gap-2.5">
      <div class="bg-white rounded-2xl p-3.5 border border-[#dbece4] shadow-sm">
        <div class="text-[11px] text-slate-500 font-semibold">${isRu ? 'Всего анкет' : 'Jami anketalar'}</div>
        <div class="text-xl font-extrabold text-slate-900 mt-0.5">${totalUsers}</div>
        <div class="text-[10px] text-slate-400 mt-0.5">👨 ${maleCount} · 👩 ${femaleCount}</div>
      </div>
      <div class="bg-white rounded-2xl p-3.5 border border-[#dbece4] shadow-sm">
        <div class="text-[11px] text-slate-500 font-semibold">${isRu ? 'Онлайн (5 мин)' : 'Onlayn (5 daq)'}</div>
        <div class="text-xl font-extrabold text-emerald-600 mt-0.5">● ${onlineCount}</div>
        <div class="text-[10px] text-slate-400 mt-0.5">👑 Premium: ${premCount}</div>
      </div>
    </div>

    <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-2.5">
      <div class="text-xs font-extrabold text-slate-800">⚙️ ${isRu ? 'Цена Premium (сум / мес)' : "Premium narxi (so'm / oy)"}</div>
      <div class="flex gap-2">
        <input id="admin-prem-price-input" type="number" value="${currentPrice}"
          class="flex-1 bg-[#effaf5] border border-[#dbece4] rounded-xl px-3 py-2 text-sm font-bold outline-none" />
        <button onclick="saveAdminPremiumPrice()" class="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-extrabold">
          ${isRu ? 'Сохранить' : 'Saqlash'}
        </button>
      </div>
    </div>

    <div class="flex gap-1.5 bg-white p-1.5 rounded-2xl border border-[#dbece4]">
      <button onclick="setAdminSection('users')" class="flex-1 py-2 rounded-xl text-xs font-extrabold ${ADMIN_CACHE.section === 'users' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        👥 ${isRu ? 'Люди' : 'Anketalar'} (${totalUsers})
      </button>
      <button onclick="setAdminSection('feedbacks')" class="flex-1 py-2 rounded-xl text-xs font-extrabold ${ADMIN_CACHE.section === 'feedbacks' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        💬 ${isRu ? 'Отзывы' : 'Fikrlar'} (${ADMIN_CACHE.feedbacks.length})
      </button>
      <button onclick="setAdminSection('reports')" class="flex-1 py-2 rounded-xl text-xs font-extrabold ${ADMIN_CACHE.section === 'reports' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        🚨 ${isRu ? 'Жалобы' : 'Shikoyat'} (${ADMIN_CACHE.reports.length})
      </button>
    </div>

    <div id="admin-section-content"></div>
  `;

  renderAdminSectionContent();
}

function setAdminSection(sec) {
  ADMIN_CACHE.section = sec;
  renderAdminDashboardBody();
}

function setAdminUserFilter(f) {
  ADMIN_CACHE.filter = f;
  renderAdminSectionContent();
}

function filterAdminUsers(val) {
  ADMIN_CACHE.query = (val || '').trim().toLowerCase();
  renderAdminUsersList();
}

function renderAdminSectionContent() {
  const box = document.getElementById('admin-section-content');
  if (!box) return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';

  if (ADMIN_CACHE.section === 'users') {
    const f = ADMIN_CACHE.filter;
    box.innerHTML = `
      <div class="space-y-3">
        <input id="admin-user-search" type="text" value="${ADMIN_CACHE.query.replace(/"/g, '&quot;')}"
          oninput="filterAdminUsers(this.value)"
          placeholder="${isRu ? '🔍 Поиск по имени, региону или ID...' : "🔍 Ism, viloyat yoki ID bo'yicha qidirish..."}"
          class="w-full bg-white border border-[#dbece4] rounded-2xl px-3.5 py-2.5 text-sm outline-none shadow-sm" />

        <div class="flex gap-1.5 overflow-x-auto pb-1">
          <button onclick="setAdminUserFilter('all')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'all' ? 'bg-teal-600 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">${isRu ? 'Все' : 'Barchasi'}</button>
          <button onclick="setAdminUserFilter('online')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'online' ? 'bg-emerald-600 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">● ${isRu ? 'Онлайн' : 'Onlayn'}</button>
          <button onclick="setAdminUserFilter('premium')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'premium' ? 'bg-amber-500 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">👑 Premium</button>
          <button onclick="setAdminUserFilter('blocked')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'blocked' ? 'bg-rose-600 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">🚫 ${isRu ? 'Бан' : 'Bloklangan'}</button>
        </div>

        <div id="admin-users-list" class="space-y-2.5"></div>
      </div>
    `;
    renderAdminUsersList();
    return;
  }

  if (ADMIN_CACHE.section === 'feedbacks') {
    if (!ADMIN_CACHE.feedbacks.length) {
      box.innerHTML = `<div class="bg-white rounded-3xl p-6 border border-[#dbece4] text-center text-sm text-slate-400">${isRu ? 'Отзывов пока нет.' : "Hozircha fikrlar yo'q."}</div>`;
      return;
    }
    box.innerHTML = `
      <div class="space-y-2.5">
        ${ADMIN_CACHE.feedbacks.map(fb => {
          const author = ADMIN_CACHE.users.find(u => u.id === fb.user_id);
          const dateStr = fb.created_at ? new Date(fb.created_at).toLocaleString() : '';
          return `
            <div class="bg-white rounded-2xl p-3.5 border border-[#dbece4] space-y-1.5">
              <div class="flex items-center justify-between text-xs">
                <span class="font-extrabold text-teal-800">${author ? `${author.first_name}, ${author.age}` : (fb.user_id || 'User')}</span>
                <span class="text-[10px] text-slate-400">${dateStr}</span>
              </div>
              <p class="text-sm text-slate-700 whitespace-pre-wrap">${fb.message || fb.text || ''}</p>
              ${author ? `<button onclick="openChatWithId('${author.id}')" class="px-3 py-1 rounded-xl bg-teal-50 text-teal-700 text-xs font-bold">💬 ${isRu ? 'Ответить' : 'Javob yozish'}</button>` : ''}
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
          const target = ADMIN_CACHE.users.find(u => u.id === rep.reported_id);
          const reporter = ADMIN_CACHE.users.find(u => u.id === rep.reporter_id);
          return `
            <div class="bg-white rounded-2xl p-3.5 border border-rose-200 space-y-2">
              <div class="text-xs font-bold text-rose-700">
                🚨 ${target ? `${target.first_name}, ${target.age}` : (rep.reported_id || 'User')}
              </div>
              <div class="text-[11px] text-slate-500">
                ${isRu ? 'От:' : 'Kimdan:'} ${reporter ? reporter.first_name : (rep.reporter_id || '-')}
              </div>
              <p class="text-sm text-slate-800">${rep.reason || rep.message || ''}</p>
              ${target ? `
                <div class="flex gap-2">
                  <button onclick="openUserProfileModal('${target.id}')" class="px-3 py-1 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">👁️ ${isRu ? 'Анкета' : 'Anketa'}</button>
                  <button onclick="adminToggleBlock('${target.id}', ${!!target.is_blocked})" class="px-3 py-1 rounded-xl bg-rose-600 text-white text-xs font-bold">🚫 ${target.is_blocked ? (isRu ? 'Разбан' : 'Blokdan yechish') : (isRu ? 'Забанить' : 'Bloklash')}</button>
                </div>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }
}

function renderAdminUsersList() {
  const listEl = document.getElementById('admin-users-list');
  if (!listEl) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const q = ADMIN_CACHE.query;
  const f = ADMIN_CACHE.filter;

  const filtered = ADMIN_CACHE.users.filter(u => {
    if (f === 'online' && !isAdminUserOnline(u)) return false;
    if (f === 'premium' && !isAdminUserPremium(u)) return false;
    if (f === 'blocked' && !u.is_blocked) return false;
    if (q) {
      const hay = `${u.first_name || ''} ${u.birth_region || ''} ${u.telegram_id || ''} ${u.id || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    listEl.innerHTML = `<div class="bg-white rounded-2xl p-6 border border-[#dbece4] text-center text-sm text-slate-400">${isRu ? 'Ничего не найдено.' : 'Hech narsa topilmadi.'}</div>`;
    return;
  }

  listEl.innerHTML = filtered.map(u => {
    const photo = u.photos?.[0] || 'https://placehold.co/100';
    const prem = isAdminUserPremium(u);
    const online = isAdminUserOnline(u);
    const blocked = !!u.is_blocked;

    return `
      <div class="bg-white rounded-2xl p-3 border ${blocked ? 'border-rose-300 bg-rose-50/40' : 'border-[#dbece4]'} shadow-sm space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0 cursor-pointer" onclick="openUserProfileModal('${u.id}')">
            <div class="relative shrink-0">
              <img src="${photo}" class="w-12 h-12 rounded-2xl object-cover border border-[#dbece4]" />
              ${online ? `<span class="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white"></span>` : ''}
            </div>
            <div class="min-w-0">
              <div class="font-extrabold text-sm text-slate-900 truncate">
                ${u.first_name || 'User'}, ${u.age || ''} ${prem ? '👑' : ''} ${blocked ? '🚫' : ''}
              </div>
              <div class="text-[11px] text-slate-500 truncate">📍 ${u.birth_region || '-'}</div>
              <div class="text-[10px] text-slate-400">TG: ${u.telegram_id || '-'}</div>
            </div>
          </div>

          <div class="flex items-center gap-1 shrink-0">
            <button onclick="openChatWithId('${u.id}')" title="Chat" class="w-8 h-8 rounded-xl bg-teal-50 text-teal-700 text-sm font-bold flex items-center justify-center">💬</button>
            <button onclick="adminTogglePremium('${u.id}', ${prem})" title="Premium" class="w-8 h-8 rounded-xl ${prem ? 'bg-amber-400 text-slate-950' : 'bg-amber-50 text-amber-700'} text-sm font-bold flex items-center justify-center">👑</button>
            <button onclick="adminToggleBlock('${u.id}', ${blocked})" title="Block" class="w-8 h-8 rounded-xl ${blocked ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-600'} text-sm font-bold flex items-center justify-center">🚫</button>
            <button onclick="adminDeleteUser('${u.id}')" title="Delete" class="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 text-sm font-bold flex items-center justify-center">🗑</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

async function saveAdminPremiumPrice() {
  const input = document.getElementById('admin-prem-price-input');
  if (!input || typeof sb === 'undefined') return;
  const val = Number(input.value);
  if (!val || val < 1000) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  try {
    if (typeof APP_STATE !== 'undefined' && APP_STATE.settings) {
      APP_STATE.settings.premium_price_uzs = val;
    }
    const { error } = await sb
      .from('app_settings')
      .update({ premium_price_uzs: val })
      .eq('id', 1);
    if (error) {
      await sb.from('settings').update({ premium_price_uzs: val }).eq('id', 1);
    }
    if (typeof showToast === 'function') {
      showToast(isRu ? 'Цена обновлена' : 'Narx yangilandi');
    }
  } catch (e) {
    console.error(e);
  }
}

async function adminTogglePremium(userId, currentlyPrem) {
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
    renderAdminDashboardBody();
  }
}

async function adminToggleBlock(userId, currentlyBlocked) {
  if (typeof sb === 'undefined') return;
  const nextVal = !currentlyBlocked;
  const { error } = await sb
    .from('profiles')
    .update({ is_blocked: nextVal })
    .eq('id', userId);

  if (!error) {
    const target = ADMIN_CACHE.users.find(u => u.id === userId);
    if (target) target.is_blocked = nextVal;
    renderAdminDashboardBody();
  }
}

async function adminDeleteUser(userId) {
  if (typeof sb === 'undefined') return;
  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  if (!confirm(isRu ? 'Удалить эту анкету навсегда?' : "Ushbu anketani butunlay o'chirmoqchimisiz?")) return;

  const { error } = await sb.from('profiles').delete().eq('id', userId);
  if (!error) {
    ADMIN_CACHE.users = ADMIN_CACHE.users.filter(u => u.id !== userId);
    renderAdminDashboardBody();
  }
}

// Profil yuklanishini kutib, Admin tugmasini avtomatik yoqish
let _adminBootTries = 0;
const _adminBootWatcher = setInterval(() => {
  _adminBootTries++;
  if (ensureAdminState()) {
    if (typeof renderProfileTab === 'function' && document.getElementById('profile-summary-card')) {
      renderProfileTab();
    }
    if (typeof APP_STATE !== 'undefined' && APP_STATE.profile) {
      clearInterval(_adminBootWatcher);
    }
  }
  if (_adminBootTries > 60) {
    clearInterval(_adminBootWatcher);
  }
}, 300);
