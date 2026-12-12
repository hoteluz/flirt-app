// ==========================================
// FLIRT APP - ADMIN PANEL (admin.js)
// ==========================================

const ADMIN_TELEGRAM_IDS = ['8495733514'];

let ADMIN_CACHE = {
  users: [],
  payments: [],
  feedbacks: [],
  adminMessages: [],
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

function getAdminNavButton() {
  const byOnclick = document.querySelector('button[onclick*="premium"]');
  if (byOnclick) return byOnclick;
  const allBtns = Array.from(document.querySelectorAll('button'));
  return (
    allBtns.find(b => /obuna|подписк|premium|admin|админ/i.test(b.textContent || '') && b.closest('.fixed')) ||
    null
  );
}

function syncAdminNavTab() {
  if (!isCurrentUserAdmin()) return;
  const btn = getAdminNavButton();
  if (!btn) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const labelText = isRu ? 'Админ' : 'Admin';
  const unreadInbox = ADMIN_CACHE.adminMessages.length + ADMIN_CACHE.feedbacks.length;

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
    ${unreadInbox > 0 ? `<span class="absolute top-1 right-2 w-2 h-2 rounded-full bg-rose-500"></span>` : ''}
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

function hookAdminOverrides() {
  if (typeof window.renderPremiumTab === 'function' && !window.renderPremiumTab._isAdminHooked) {
    const orig = window.renderPremiumTab;
    const wrapped = function () {
      if (!ensureAdminState() || ADMIN_CACHE.previewObuna) {
        return orig.apply(this, arguments);
      }
      return renderAdminDashboardPage();
    };
    wrapped._isAdminHooked = true;
    window.renderPremiumTab = wrapped;
  } else if (typeof window.renderPremiumTab !== 'function') {
    const fallbackWrapped = function () {
      return renderAdminDashboardPage();
    };
    fallbackWrapped._isAdminHooked = true;
    window.renderPremiumTab = fallbackWrapped;
  }

  if (!window.openAdminPanel || !window.openAdminPanel._isAdminHooked) {
    const openFn = function () {
      ADMIN_CACHE.previewObuna = false;
      ensureAdminState();
      if (typeof switchTab === 'function') {
        switchTab('premium');
      } else {
        renderAdminDashboardPage();
      }
    };
    openFn._isAdminHooked = true;
    window.openAdminPanel = openFn;
  }
}

function toggleAdminObunaPreview() {
  ADMIN_CACHE.previewObuna = !ADMIN_CACHE.previewObuna;
  window.renderPremiumTab();
}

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
        <div class="flex items-center gap-1.5">
          <button onclick="toggleAdminObunaPreview()" class="px-2.5 py-1.5 rounded-xl bg-white/15 text-xs font-bold">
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
    const [usersRes, payRes, fbRes, adminMsgRes, repRes] = await Promise.allSettled([
      sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(300),
      sb.from('payments').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('feedbacks').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('admin_messages').select('*').order('created_at', { ascending: false }).limit(100),
      sb.from('reports').select('*').order('created_at', { ascending: false }).limit(100)
    ]);

    ADMIN_CACHE.users =
      usersRes.status === 'fulfilled' && Array.isArray(usersRes.value.data) ? usersRes.value.data : [];
    ADMIN_CACHE.payments =
      payRes.status === 'fulfilled' && Array.isArray(payRes.value.data) ? payRes.value.data : [];
    ADMIN_CACHE.feedbacks =
      fbRes.status === 'fulfilled' && Array.isArray(fbRes.value.data) ? fbRes.value.data : [];
    ADMIN_CACHE.adminMessages =
      adminMsgRes.status === 'fulfilled' && Array.isArray(adminMsgRes.value.data) ? adminMsgRes.value.data : [];
    ADMIN_CACHE.reports =
      repRes.status === 'fulfilled' && Array.isArray(repRes.value.data) ? repRes.value.data : [];

    syncAdminNavTab();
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
  return !!(u.is_premium && (!u.premium_until || new Date(u.premium_until) > new Date()));
}

function renderAdminDashboardBody() {
  const body = document.getElementById('admin-dashboard-body');
  if (!body) return;

  const isRu = typeof APP_STATE !== 'undefined' && APP_STATE.lang === 'ru';
  const users = ADMIN_CACHE.users;
  const totalUsers = users.length;
  const onlineCount = users.filter(isAdminUserOnline).length;
  const premCount = users.filter(isAdminUserPremium).length;
  const blockedCount = users.filter(u => !!u.is_blocked).length;
  const inboxCount = ADMIN_CACHE.adminMessages.length + ADMIN_CACHE.feedbacks.length;
  const currentPrice = Number(APP_STATE?.settings?.premium_price_uzs || 45000);

  body.innerHTML = `
    <div class="grid grid-cols-2 gap-2.5">
      <div class="bg-white rounded-2xl p-3.5 border border-[#dbece4] shadow-sm">
        <div class="text-[11px] text-slate-500 font-semibold">${isRu ? 'Всего пользователей' : 'Umumiy foydalanuvchilar'}</div>
        <div class="text-xl font-extrabold text-slate-900 mt-0.5">${totalUsers}</div>
        <div class="text-[11px] font-bold text-emerald-600 mt-0.5">● ${isRu ? 'Онлайн:' : 'Onlayn:'} ${onlineCount}</div>
      </div>
      <div class="bg-white rounded-2xl p-3.5 border border-[#dbece4] shadow-sm">
        <div class="text-[11px] text-slate-500 font-semibold">${isRu ? 'Подписки и бан' : 'Obuna va bloklar'}</div>
        <div class="text-xl font-extrabold text-amber-600 mt-0.5">👑 ${premCount}</div>
        <div class="text-[11px] font-bold text-rose-600 mt-0.5">🚫 ${isRu ? 'Заблокировано:' : 'Bloklangan:'} ${blockedCount}</div>
      </div>
    </div>

    <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-2">
      <div class="text-xs font-extrabold text-slate-800">⚙️ ${isRu ? 'Цена Premium (сум / мес)' : "Premium narxi (so'm / oy)"}</div>
      <div class="flex gap-2">
        <input id="admin-prem-price-input" type="number" value="${currentPrice}"
          class="flex-1 bg-[#effaf5] border border-[#dbece4] rounded-xl px-3 py-2 text-sm font-bold outline-none" />
        <button onclick="saveAdminPremiumPrice()" class="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-extrabold">
          ${isRu ? 'Сохранить' : 'Saqlash'}
        </button>
      </div>
    </div>

    <div class="grid grid-cols-4 gap-1 bg-white p-1.5 rounded-2xl border border-[#dbece4]">
      <button onclick="setAdminSection('users')" class="py-2 px-1 rounded-xl text-[11px] font-extrabold ${ADMIN_CACHE.section === 'users' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        👥 ${isRu ? 'Люди' : 'Odamlar'} (${totalUsers})
      </button>
      <button onclick="setAdminSection('payments')" class="py-2 px-1 rounded-xl text-[11px] font-extrabold ${ADMIN_CACHE.section === 'payments' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        💳 ${isRu ? 'Оплаты' : "To'lov"} (${ADMIN_CACHE.payments.length})
      </button>
      <button onclick="setAdminSection('inbox')" class="py-2 px-1 rounded-xl text-[11px] font-extrabold ${ADMIN_CACHE.section === 'inbox' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
        📩 ${isRu ? 'Письма' : 'Xabar'} (${inboxCount})
      </button>
      <button onclick="setAdminSection('reports')" class="py-2 px-1 rounded-xl text-[11px] font-extrabold ${ADMIN_CACHE.section === 'reports' ? 'bg-teal-600 text-white' : 'text-slate-600'}">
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
    const premCount = ADMIN_CACHE.users.filter(isAdminUserPremium).length;
    const blockedCount = ADMIN_CACHE.users.filter(u => !!u.is_blocked).length;
    const onlineCount = ADMIN_CACHE.users.filter(isAdminUserOnline).length;

    box.innerHTML = `
      <div class="space-y-3">
        <input id="admin-user-search" type="text" value="${ADMIN_CACHE.query.replace(/"/g, '&quot;')}"
          oninput="filterAdminUsers(this.value)"
          placeholder="${isRu ? '🔍 Поиск по имени, региону или TG ID...' : "🔍 Ism, viloyat yoki TG ID bo'yicha..."}"
          class="w-full bg-white border border-[#dbece4] rounded-2xl px-3.5 py-2.5 text-sm outline-none shadow-sm" />

        <div class="flex gap-1.5 overflow-x-auto pb-1">
          <button onclick="setAdminUserFilter('all')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'all' ? 'bg-teal-600 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">
            🆕 ${isRu ? 'Новые / Все' : 'Yangi / Barchasi'} (${ADMIN_CACHE.users.length})
          </button>
          <button onclick="setAdminUserFilter('online')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'online' ? 'bg-emerald-600 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">
            ● ${isRu ? 'Онлайн' : 'Onlayn'} (${onlineCount})
          </button>
          <button onclick="setAdminUserFilter('premium')" class="px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${f === 'premium' ? 'bg-amber-500 text-white' : 'bg-white border border-[#dbece4] text-slate-600'}">
            👑 Premium (${premCount})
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
    if (!ADMIN_CACHE.payments.length) {
      box.innerHTML = `<div class="bg-white rounded-3xl p-6 border border-[#dbece4] text-center text-sm text-slate-400">${isRu ? 'История платежей пуста.' : "To'lovlar tarixi hozircha bo'sh."}</div>`;
      return;
    }
    box.innerHTML = `
      <div class="space-y-2.5">
        ${ADMIN_CACHE.payments.map(pay => {
          const u = ADMIN_CACHE.users.find(x => x.id === pay.user_id);
          const photo = u?.photos?.[0] || 'https://placehold.co/100';
          const dateStr = pay.created_at ? new Date(pay.created_at).toLocaleString() : '';
          const amt = Number(pay.amount || pay.amount_uzs || 0).toLocaleString();
          const status = pay.status || 'pending';
          const isPaid = /paid|success|completed|active/i.test(status);

          return `
            <div class="bg-white rounded-2xl p-3.5 border border-[#dbece4] shadow-sm flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <img src="${photo}" onerror="this.src='https://placehold.co/100'" class="w-11 h-11 rounded-2xl object-cover border border-[#dbece4] shrink-0" />
                <div class="min-w-0">
                  <div class="font-extrabold text-sm text-slate-900 truncate">${u ? `${u.first_name}, ${u.age}` : (pay.user_id || 'User')}</div>
                  <div class="text-xs font-bold text-teal-700">${amt} ${isRu ? 'сум' : "so'm"} · ${pay.provider || pay.method || 'Payme'}</div>
                  <div class="text-[10px] text-slate-400">${dateStr}</div>
                </div>
              </div>
              <span class="px-2.5 py-1 rounded-xl text-[10px] font-extrabold shrink-0 ${isPaid ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
                ${status}
              </span>
            </div>
          `;
        }).join('')}
      </div>
    `;
    return;
  }

  if (ADMIN_CACHE.section === 'inbox') {
    const combined = [
      ...ADMIN_CACHE.adminMessages.map(m => ({ ...m, _src: 'admin_messages' })),
      ...ADMIN_CACHE.feedbacks.map(f => ({ ...f, _src: 'feedbacks' }))
    ].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

    if (!combined.length) {
      box.innerHTML = `<div class="bg-white rounded-3xl p-6 border border-[#dbece4] text-center text-sm text-slate-400">${isRu ? 'Сообщений пока нет.' : "Adminga yozilgan xabarlar yo'q."}</div>`;
      return;
    }

    box.innerHTML = `
      <div class="space-y-2.5">
        ${combined.map(item => {
          const uid = item.user_id || item.sender_id;
          const author = ADMIN_CACHE.users.find(u => u.id === uid);
          const photo = author?.photos?.[0] || 'https://placehold.co/100';
          const dateStr = item.created_at ? new Date(item.created_at).toLocaleString() : '';
          const text = item.message || item.text || item.content || '';

          return `
            <div class="bg-white rounded-2xl p-3.5 border border-[#dbece4] shadow-sm space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 cursor-pointer" onclick="${author ? `openUserProfileModal('${author.id}')` : ''}">
                  <img src="${photo}" onerror="this.src='https://placehold.co/100'" class="w-10 h-10 rounded-full object-cover border border-[#dbece4]" />
                  <div>
                    <div class="font-extrabold text-xs text-slate-900">${author ? `${author.first_name}, ${author.age}` : (uid || 'User')}</div>
                    <div class="text-[10px] text-slate-400">${dateStr}</div>
                  </div>
                </div>
                <span class="px-2 py-0.5 rounded-lg bg-teal-50 text-teal-700 text-[10px] font-bold">
                  ${item._src === 'admin_messages' ? (isRu ? 'Админу' : 'Adminga') : (isRu ? 'Отзыв' : 'Fikr')}
                </span>
              </div>

              <p class="text-sm text-slate-800 bg-[#effaf5] rounded-xl p-2.5 whitespace-pre-wrap">${text}</p>

              ${author ? `
                <div class="flex gap-2">
                  <button onclick="openChatWithId('${author.id}')" class="flex-1 py-2 rounded-xl bg-teal-600 text-white text-xs font-extrabold">
                    💬 ${isRu ? 'Ответить в чате' : 'Chatda javob berish'}
                  </button>
                  <button onclick="openUserProfileModal('${author.id}')" class="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">
                    👁️ ${isRu ? 'Профиль' : 'Profil'}
                  </button>
                </div>
              ` : ''}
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
          const photo = target?.photos?.[0] || 'https://placehold.co/100';
          return `
            <div class="bg-white rounded-2xl p-3.5 border border-rose-200 space-y-2">
              <div class="flex items-center gap-2.5">
                <img src="${photo}" onerror="this.src='https://placehold.co/100'" class="w-10 h-10 rounded-full object-cover border border-rose-200" />
                <div>
                  <div class="text-xs font-extrabold text-rose-700">🚨 ${target ? `${target.first_name}, ${target.age}` : (rep.reported_id || 'User')}</div>
                  <div class="text-[11px] text-slate-500">${isRu ? 'От:' : 'Kimdan:'} ${reporter ? reporter.first_name : (rep.reporter_id || '-')}</div>
                </div>
              </div>
              <p class="text-sm text-slate-800">${rep.reason || rep.message || ''}</p>
              ${target ? `
                <div class="flex gap-2">
                  <button onclick="openUserProfileModal('${target.id}')" class="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">👁️ ${isRu ? 'Анкета' : 'Anketa'}</button>
                  <button onclick="adminToggleBlock('${target.id}', ${!!target.is_blocked})" class="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold">
                    🚫 ${target.is_blocked ? (isRu ? 'Разблокировать' : 'Blokdan chiqarish') : (isRu ? 'Заблокировать' : 'Bloklash')}
                  </button>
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
    const regDate = u.created_at ? new Date(u.created_at).toLocaleDateString() : '';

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
            </div>
          </div>
        </div>

        <div class="grid grid-cols-5 gap-1.5 pt-1 border-t border-slate-100">
          <button onclick="openUserProfileModal('${u.id}')" class="py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold">👁️ ${isRu ? 'Проф.' : 'Profil'}</button>
          <button onclick="openChatWithId('${u.id}')" class="py-1.5 rounded-xl bg-teal-50 text-teal-700 text-xs font-bold">💬 ${isRu ? 'Чат' : 'Xabar'}</button>
          <button onclick="adminTogglePremium('${u.id}', ${prem})" class="py-1.5 rounded-xl ${prem ? 'bg-amber-400 text-slate-950' : 'bg-amber-50 text-amber-700'} text-xs font-bold">👑</button>
          <button onclick="adminToggleBlock('${u.id}', ${blocked})" class="py-1.5 rounded-xl ${blocked ? 'bg-emerald-600 text-white' : 'bg-rose-50 text-rose-600'} text-xs font-bold">
            ${blocked ? '✅' : '🚫'}
          </button>
          <button onclick="adminDeleteUser('${u.id}')" class="py-1.5 rounded-xl bg-rose-100 text-rose-700 text-xs font-bold">🗑</button>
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
    const { error } = await sb.from('app_settings').update({ premium_price_uzs: val }).eq('id', 1);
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
  const { error } = await sb.from('profiles').update({ is_blocked: nextVal }).eq('id', userId);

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

// Yuklanish tartibidan qat'iy nazar Admin tugmasini va panelini doimiy ushlab turish
hookAdminOverrides();
document.addEventListener('DOMContentLoaded', () => {
  hookAdminOverrides();
  ensureAdminState();
});
window.addEventListener('load', () => {
  hookAdminOverrides();
  ensureAdminState();
});

let _adminBootTries = 0;
const _adminBootWatcher = setInterval(() => {
  _adminBootTries++;
  hookAdminOverrides();
  if (ensureAdminState()) {
    if (typeof renderProfileTab === 'function' && document.getElementById('profile-summary-card')) {
      renderProfileTab();
    }
  }
  if (_adminBootTries > 40) {
    clearInterval(_adminBootWatcher);
  }
}, 500);
