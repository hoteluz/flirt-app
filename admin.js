let adminUsersCache = [];

function syncAdminNavTab() {
  if (!APP_STATE.profile?.is_admin) return;
  const btn = document.querySelector('nav button[onclick*="premium"]');
  if (!btn || btn.dataset.adminSynced) return;
  const spans = btn.querySelectorAll('span');
  if (spans.length >= 2) {
    spans[0].textContent = '🛡️';
    spans[1].textContent = APP_STATE.lang === 'ru' ? 'Админ' : 'Admin';
  } else {
    btn.innerHTML = `<span class="text-xl leading-none">🛡️</span><span class="text-[11px] font-bold">${APP_STATE.lang === 'ru' ? 'Админ' : 'Admin'}</span>`;
  }
  btn.dataset.adminSynced = '1';
}

setInterval(syncAdminNavTab, 1500);

// --- 1. PROFIL BO'LIMI (TZ 5, 6-bandlar) ---
function renderProfileTab() {
  syncAdminNavTab();
  const isRu = APP_STATE.lang === 'ru';
  const p = APP_STATE.profile;
  if (!p) return;
  const prem = isUserPremium(p);
  const photo = p.photos?.[0] || 'https://placehold.co/150';
  const box = document.getElementById('profile-summary-card');

  box.innerHTML = `
    <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-4">
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-center gap-3">
          <img src="${photo}" onclick="openLightbox(${JSON.stringify(p.photos || []).replace(/"/g, '&quot;')}, 0)"
            class="w-16 h-16 rounded-2xl object-cover border border-[#dbece4] cursor-pointer" />
          <div>
            <div class="font-extrabold text-base text-slate-900">${p.first_name}, ${p.age}</div>
            <div class="text-xs text-slate-500">📍 ${p.birth_region}</div>
            <div class="mt-1">
              ${p.is_admin
                ? `<span class="px-2 py-0.5 rounded-lg bg-teal-600 text-white text-[10px] font-extrabold">🛡️ ADMIN</span>`
                : (prem
                  ? `<span class="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-extrabold">👑 PREMIUM</span>`
                  : `<span class="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold">${isRu ? 'Бесплатный тариф' : 'Bepul tarif'}</span>`)}
            </div>
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <button onclick="openEditProfileForm(true)" class="px-3 py-1.5 rounded-xl bg-teal-50 text-teal-800 border border-teal-200 text-xs font-bold">${isRu ? '✏️ Редактировать' : '✏️ Tahrirlash'}</button>
          <button onclick="deleteMyAccount()" class="px-3 py-1.5 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold">${isRu ? '🗑 Удалить' : "🗑 O'chirish"}</button>
        </div>
      </div>

      ${!p.is_admin ? `
        <div onclick="switchTab('premium')" class="p-3 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 flex items-center justify-between cursor-pointer">
          <div>
            <div class="text-xs font-extrabold text-amber-900">${isRu ? '👑 Premium подписка' : '👑 Premium obunasi'}</div>
            <div class="text-[11px] text-amber-700">${prem
              ? (isRu ? 'Подписка активна · Безлимит' : 'Obuna faol · Cheksiz svayp')
              : `${Number(APP_STATE.settings.premium_price_uzs).toLocaleString()} ${isRu ? 'сум / мес' : "so'm / oy"}`}</div>
          </div>
          <span class="text-xs font-bold text-amber-800">${isRu ? 'Открыть →' : 'Ochish →'}</span>
        </div>
      ` : ''}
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
        <span class="text-sm font-semibold">${isRu ? '📞 Связаться с админом' : "📞 Admin bilan bog'lanish"}</span><span class="text-slate-400">›</span>
      </button>
      ${p.is_admin ? `
        <button onclick="openAdminPanel()" class="w-full p-3.5 flex items-center justify-between text-left bg-teal-50/70 text-teal-900">
          <span class="text-sm font-extrabold">${isRu ? '🛡️ Админ-панель' : '🛡️ Admin Panel'}</span><span class="text-teal-700 font-bold">›</span>
        </button>
      ` : ''}
    </div>
  `;
}

async function deleteMyAccount() {
  const isRu = APP_STATE.lang === 'ru';
  const msg = isRu
    ? 'Вы действительно хотите удалить анкету навсегда? Это действие нельзя отменить.'
    : "Anketangizni butunlay o'chirmoqchimisiz? Bu amalni ortga qaytarib bo'lmaydi.";
  if (!confirm(msg)) return;
  await sb.from('profiles').delete().eq('id', APP_STATE.profile.id);
  localStorage.clear();
  location.reload();
}

async function openProfileGuestsModal() {
  const isRu = APP_STATE.lang === 'ru';
  const prem = isUserPremium(APP_STATE.profile);
  const { data: views } = await sb
    .from('profile_views')
    .select('viewer_id, viewed_at')
    .eq('viewed_id', APP_STATE.profile.id)
    .order('viewed_at', { ascending: false })
    .limit(30);

  const uniqueIds = Array.from(new Set((views || []).map(v => v.viewer_id)));
  if (!uniqueIds.length) {
    openGenericModal(isRu ? '👀 Гости' : '👀 Mehmonlar', `<p class="text-center text-slate-500 py-6">${isRu ? 'Пока гостей нет.' : 'Hozircha mehmonlar yo‘q.'}</p>`);
    return;
  }

  const { data: users } = await sb.from('profiles').select('*').in('id', uniqueIds);
  const html = (users || []).map(u => {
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
          <div><div class="font-bold text-xs">${u.first_name}, ${u.age}</div><div class="text-[11px] text-slate-500">${u.birth_region}</div></div>
        </div>
        <button onclick='closeGenericModal(); openChatWithId("${u.id}")' class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold">${isRu ? 'Написать' : 'Xabar'}</button>
      </div>
    `;
  }).join('');

  openGenericModal(isRu ? '👀 Кто смотрел анкету' : '👀 Anketangizni ko‘rganlar', html);
}

async function openBlockedListModal() {
  const isRu = APP_STATE.lang === 'ru';
  const title = isRu ? '🚫 Заблокированные' : '🚫 Bloklanganlar';
  const { data: blocks } = await sb.from('blocks').select('blocked_id').eq('blocker_id', APP_STATE.profile.id);
  const ids = (blocks || []).map(b => b.blocked_id);
  if (!ids.length) {
    openGenericModal(title, `<p class="text-center text-slate-500 py-6">${isRu ? 'Заблокированных пользователей нет.' : 'Bloklangan foydalanuvchilar yo‘q.'}</p>`);
    return;
  }
  const { data: users } = await sb.from('profiles').select('*').in('id', ids);
  const html = (users || []).map(u => `
    <div class="p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] flex items-center justify-between">
      <div class="font-bold text-sm">${u.first_name}, ${u.age}</div>
      <button onclick="unblockUser('${u.id}')" class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold">${isRu ? 'Разблокировать' : 'Blokdan chiqarish'}</button>
    </div>
  `).join('');
  openGenericModal(title, html);
}

async function unblockUser(targetId) {
  await sb.from('blocks').delete().eq('blocker_id', APP_STATE.profile.id).eq('blocked_id', targetId);
  openBlockedListModal();
}

function openFeedbackModal() {
  const isRu = APP_STATE.lang === 'ru';
  openGenericModal(isRu ? '💬 Отзывы и предложения' : '💬 Fikr va takliflar', `
    <div class="space-y-3">
      <textarea id="feedback-text" rows="4" placeholder="${isRu ? 'Напишите предложение или проблему...' : 'Taklif yoki muammoni yozing...'}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-2xl p-3 text-sm outline-none"></textarea>
      <button onclick="submitFeedback()" class="w-full py-3 rounded-2xl bg-teal-600 text-white font-bold text-sm">${isRu ? 'Отправить' : 'Yuborish'}</button>
    </div>
  `);
}

async function submitFeedback() {
  const isRu = APP_STATE.lang === 'ru';
  const msg = document.getElementById('feedback-text').value.trim();
  if (!msg) return alert(isRu ? 'Напишите текст!' : 'Matn yozing!');
  await sb.from('feedback').insert({ user_id: APP_STATE.profile.id, message: msg });
  closeGenericModal();
  alert(isRu ? 'Спасибо! Ваш отзыв отправлен администратору.' : 'Rahmat! Fikringiz adminga yuborildi.');
}

function openAdminContactModal() {
  const isRu = APP_STATE.lang === 'ru';
  const s = APP_STATE.settings;
  openGenericModal(isRu ? '📞 Связаться с админом' : "📞 Admin bilan bog'lanish", `
    <div class="space-y-2.5 text-sm">
      <div class="p-3.5 rounded-2xl bg-[#effaf5] border border-[#dbece4]">
        <div class="text-xs text-slate-500">Telegram</div>
        <div class="font-bold text-teal-800">${s.admin_telegram || '@admin'}</div>
      </div>
      <div class="p-3.5 rounded-2xl bg-[#effaf5] border border-[#dbece4]">
        <div class="text-xs text-slate-500">${isRu ? 'Телефон' : 'Telefon'}</div>
        <div class="font-bold text-teal-800">${s.admin_phone || '+998900000000'}</div>
      </div>
    </div>
  `);
}

// --- 2. OBUNA / PREMIUM VA ADMIN TAB (TZ 4, 14, 22-bandlar) ---
function renderPremiumTab() {
  syncAdminNavTab();
  if (APP_STATE.profile?.is_admin) {
    renderAdminDashboardPage();
    return;
  }

  const isRu = APP_STATE.lang === 'ru';
  const s = APP_STATE.settings;
  const prem = isUserPremium(APP_STATE.profile);
  const priceText = s.is_everything_free
    ? (isRu ? '0 сум (Бесплатно)' : "0 so'm (Bepul)")
    : `${Number(s.premium_price_uzs).toLocaleString()} ${isRu ? 'сум / мес' : "so'm / oy"}`;
  const box = document.getElementById('view-premium');

  box.innerHTML = `
    <div class="bg-white rounded-3xl p-4 border border-[#dbece4] space-y-3.5 shadow-sm">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-extrabold">${isRu ? '🆓 Бесплатный тариф' : '🆓 Bepul tarif'}</h2>
        <span class="px-3 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-800 border border-teal-200">${isRu ? 'Лимит на 24 часа' : '24 soatlik limit'}</span>
      </div>

      <div class="p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] space-y-1.5 text-xs">
        <div>• ${isRu ? 'Свайпы:' : 'Svayp qilish:'} <b>${s.free_daily_swipes} ${isRu ? 'шт.' : 'ta'}</b></div>
        <div>• ${isRu ? 'Супер лайк:' : 'Super layk:'} <b>${s.free_daily_superlikes} ${isRu ? 'шт.' : 'ta'}</b></div>
        <div>• ${isRu ? 'Лайки и гости:' : 'Layk bosganlar va mehmonlar:'} <b>${isRu ? 'Скрыто (размыто)' : 'Xira (yopiq)'}</b></div>
      </div>

      <div class="flex items-center justify-between pt-1">
        <h2 class="text-lg font-extrabold">${isRu ? '👑 Премиум подписка' : '👑 Premium obuna'}</h2>
        <span class="px-3 py-1 rounded-full text-xs font-bold ${prem ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
          ${prem ? (isRu ? 'АКТИВНА' : 'FAOL') : priceText}
        </span>
      </div>

      <div class="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-1.5 text-xs">
        <div>✓ ${isRu ? 'Безлимитные свайпы' : 'Cheksiz svayp qilish'}</div>
        <div>✓ ${isRu ? 'Просмотр лайков и гостей + сообщения' : "Kim layk bosgani va mehmonlarni ko'rish + yozish"}</div>
        <div>✓ ${isRu ? 'Приоритетный показ анкеты вверху поиска' : 'Qidiruvda anketangiz tepada ketma-ket turishi'}</div>
        <div>✓ ${isRu ? `<b>${s.premium_daily_superlikes}</b> Супер лайка за 24 часа` : `24 soatda <b>${s.premium_daily_superlikes} ta</b> Super layk`}</div>
        <div>✓ ${isRu ? 'Загрузка видео до 30с и просмотр видео других' : "30s video yuklash va boshqalar videosini ko'rish"}</div>
        <div>✓ ${isRu ? `До <b>${s.premium_monthly_edits}</b> редактирований в месяц + значок Premium` : `Oyiga <b>${s.premium_monthly_edits} ta</b> tahrirlash limiti + Premium znachok`}</div>
      </div>

      ${!prem && !s.is_everything_free ? `
        <button onclick="startPaymeCheckout()" class="w-full py-3.5 rounded-2xl bg-teal-600 text-white font-bold text-sm shadow-sm active:scale-95 transition">
          ${isRu
            ? `💳 Купить Premium через Payme (${Number(s.premium_price_uzs).toLocaleString()} сум)`
            : `💳 Payme orqali Premium sotib olish (${Number(s.premium_price_uzs).toLocaleString()} so'm)`}
        </button>
      ` : ''}
    </div>
  `;
}

async function startPaymeCheckout() {
  const isRu = APP_STATE.lang === 'ru';
  const amount = APP_STATE.settings.premium_price_uzs || 45000;
  const { data: payRow } = await sb.from('payments').insert({
    user_id: APP_STATE.profile.id,
    amount_uzs: amount,
    provider: 'payme',
    status: 'pending',
  }).select().single();

  openGenericModal(isRu ? '💳 Оплата через Payme' : '💳 Payme orqali to‘lov', `
    <div class="space-y-3 text-center">
      <div class="p-4 rounded-2xl bg-[#effaf5] border border-[#dbece4]">
        <div class="text-xs text-slate-500">${isRu ? 'Сумма оплаты (1 месяц Premium)' : "To'lov summasi (1 oy Premium)"}</div>
        <div class="text-2xl font-extrabold text-teal-700 mt-1">${Number(amount).toLocaleString()} ${isRu ? 'сум' : "so'm"}</div>
      </div>
      <p class="text-xs text-slate-500">${isRu ? 'После подключения Payme Merchant ID эта кнопка перенаправит на чек Payme.' : "Payme Merchant ID ulangandan so'ng bu tugma to'g'ridan-to'g'ri Payme chekiga o'tadi."}</p>
      <button onclick="confirmTestPayment('${payRow.id}')" class="w-full py-3 rounded-2xl bg-teal-600 text-white font-bold text-sm">
        ${isRu ? '✅ Подтвердить оплату (Тест)' : "✅ To'lovni tasdiqlash (Test rejim)"}
      </button>
    </div>
  `);
}

async function confirmTestPayment(paymentId) {
  const isRu = APP_STATE.lang === 'ru';
  const until = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  await sb.from('payments').update({ status: 'paid', transaction_id: 'TEST_' + Date.now() }).eq('id', paymentId);
  const { data } = await sb
    .from('profiles')
    .update({ is_premium: true, premium_until: until })
    .eq('id', APP_STATE.profile.id)
    .select()
    .single();
  APP_STATE.profile = data;
  closeGenericModal();
  renderPremiumTab();
  refreshDailyCounts();
  alert(isRu ? 'Поздравляем! Ваша Premium подписка активирована.' : 'Tabriklaymiz! Premium obunangiz faollashtirildi.');
}

// --- 3. ADMIN PANEL (TZ 13, 22-bandlar) ---
function openAdminPanel() {
  if (!APP_STATE.profile?.is_admin) return;
  switchTab('premium');
}

function renderAdminUsersRows(list) {
  const isRu = APP_STATE.lang === 'ru';
  const el = document.getElementById('admin-users-list');
  if (!el) return;
  if (!list.length) {
    el.innerHTML = `<div class="text-center text-xs text-slate-400 py-4">${isRu ? 'Ничего не найдено' : 'Hech kim topilmadi'}</div>`;
    return;
  }
  el.innerHTML = list.map(u => `
    <div class="p-2.5 rounded-2xl bg-white border border-[#dbece4] flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 min-w-0 cursor-pointer" onclick='openUserProfileModal("${u.id}")'>
        <img src="${u.photos?.[0] || 'https://placehold.co/100'}" class="w-10 h-10 rounded-full object-cover shrink-0 border border-[#dbece4]" />
        <div class="min-w-0">
          <div class="font-bold text-xs truncate">${u.first_name}, ${u.age} ${u.is_premium ? '👑' : ''} ${u.is_blocked ? '🚫' : ''}</div>
          <div class="text-[10px] text-slate-500 truncate">${u.birth_region || '-'}</div>
        </div>
      </div>
      <div class="flex gap-1 shrink-0">
        <button onclick='openChatWithId("${u.id}")' class="px-2 py-1 rounded-lg bg-teal-50 text-teal-700 text-[11px] font-bold">💬</button>
        <button onclick="adminTogglePremium('${u.id}', ${!u.is_premium})" class="px-2 py-1 rounded-lg bg-amber-100 text-[11px] font-bold">👑</button>
        <button onclick="adminToggleBlock('${u.id}', ${!u.is_blocked})" class="px-2 py-1 rounded-lg bg-rose-100 text-[11px] font-bold">${u.is_blocked ? '🔓' : '🚫'}</button>
        <button onclick="adminDeleteUser('${u.id}')" class="px-2 py-1 rounded-lg bg-slate-100 text-[11px] font-bold">🗑</button>
      </div>
    </div>
  `).join('');
}

function filterAdminUsers(q) {
  const s = (q || '').trim().toLowerCase();
  if (!s) return renderAdminUsersRows(adminUsersCache);
  const filtered = adminUsersCache.filter(u =>
    (u.first_name || '').toLowerCase().includes(s) ||
    (u.birth_region || '').toLowerCase().includes(s)
  );
  renderAdminUsersRows(filtered);
}

async function renderAdminDashboardPage() {
  const isRu = APP_STATE.lang === 'ru';
  if (!APP_STATE.profile?.is_admin) return;
  const box = document.getElementById('view-premium');
  box.innerHTML = `<div class="bg-white rounded-3xl p-6 text-center text-slate-400 border border-[#dbece4]">${isRu ? 'Загрузка...' : 'Yuklanmoqda...'}</div>`;

  const fiveMinAgo = new Date(Date.now() - 5 * 60000).toISOString();
  const [{ data: users }, { data: payments }, { data: feedbacks }, { data: reports }] = await Promise.all([
    sb.from('profiles').select('*').order('created_at', { ascending: false }),
    sb.from('payments').select('*').eq('status', 'paid'),
    sb.from('feedback').select('*').order('created_at', { ascending: false }).limit(20),
    sb.from('reports').select('*').order('created_at', { ascending: false }).limit(20),
  ]);

  adminUsersCache = users || [];
  const onlineCount = adminUsersCache.filter(u => u.last_seen_at >= fiveMinAgo).length;
  const premCount = adminUsersCache.filter(u => isUserPremium(u)).length;
  const totalRevenue = (payments || []).reduce((sum, p) => sum + (p.amount_uzs || 0), 0);
  const s = APP_STATE.settings;

  box.innerHTML = `
    <div class="space-y-3.5 pb-6">
      <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-base font-extrabold text-teal-900">${isRu ? '🛡️ Админ-панель' : '🛡️ Admin Panel'}</h2>
          <button onclick="renderAdminDashboardPage()" class="px-3 py-1 rounded-xl bg-[#effaf5] border border-[#dbece4] text-xs font-bold text-teal-800">🔄 ${isRu ? 'Обновить' : 'Yangilash'}</button>
        </div>

        <div class="grid grid-cols-2 gap-2 text-center">
          <div class="p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4]"><div class="text-lg font-extrabold">${adminUsersCache.length}</div><div class="text-[11px] text-slate-500">${isRu ? 'Всего пользователей' : "Jami a'zolar"}</div></div>
          <div class="p-3 rounded-2xl bg-emerald-50 border border-emerald-200"><div class="text-lg font-extrabold text-emerald-700">${onlineCount}</div><div class="text-[11px] text-emerald-700">${isRu ? 'Сейчас онлайн' : 'Hozir onlayn'}</div></div>
          <div class="p-3 rounded-2xl bg-amber-50 border border-amber-200"><div class="text-lg font-extrabold text-amber-700">${premCount}</div><div class="text-[11px] text-amber-700">${isRu ? 'Премиум' : 'Premiumlar'}</div></div>
          <div class="p-3 rounded-2xl bg-teal-50 border border-teal-200"><div class="text-lg font-extrabold text-teal-800">${Number(totalRevenue).toLocaleString()}</div><div class="text-[11px] text-teal-700">${isRu ? 'Доход (сум)' : "Tushum (so'm)"}</div></div>
        </div>
      </div>

      <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-2">
        <div class="font-bold text-xs text-teal-900">${isRu ? '⚙️ Цены, лимиты и контакты админа' : '⚙️ Narx, limitlar va Admin kontaktlari'}</div>
        <div class="grid grid-cols-2 gap-2 text-xs">
          <div><label class="text-[10px] text-slate-500">${isRu ? 'Цена Premium (сум)' : "Premium narx (so'm)"}</label><input id="adm-price" type="number" value="${s.premium_price_uzs}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-xl px-2.5 py-1.5" /></div>
          <div><label class="text-[10px] text-slate-500">${isRu ? 'Бесплатные свайпы (24ч)' : 'Bepul svayp (24s)'}</label><input id="adm-swipes" type="number" value="${s.free_daily_swipes}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-xl px-2.5 py-1.5" /></div>
          <div><label class="text-[10px] text-slate-500">${isRu ? 'Бесплатный суперлайк' : 'Bepul superlayk'}</label><input id="adm-free-sup" type="number" value="${s.free_daily_superlikes}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-xl px-2.5 py-1.5" /></div>
          <div><label class="text-[10px] text-slate-500">${isRu ? 'Premium суперлайк' : 'Premium superlayk'}</label><input id="adm-prem-sup" type="number" value="${s.premium_daily_superlikes}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-xl px-2.5 py-1.5" /></div>
          <div><label class="text-[10px] text-slate-500">${isRu ? 'Telegram админа' : 'Admin Telegram'}</label><input id="adm-tg" type="text" value="${s.admin_telegram || ''}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-xl px-2.5 py-1.5" /></div>
          <div><label class="text-[10px] text-slate-500">${isRu ? 'Телефон админа' : 'Admin Telefon'}</label><input id="adm-phone" type="text" value="${s.admin_phone || ''}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-xl px-2.5 py-1.5" /></div>
        </div>
        <label class="flex items-center gap-2 text-xs font-semibold pt-1">
          <input id="adm-free-all" type="checkbox" ${s.is_everything_free ? 'checked' : ''} class="w-4 h-4 accent-teal-600" />
          ${isRu ? 'Сделать всё бесплатным (Акция)' : 'Hammasini bepul qilish (Aksiya)'}
        </label>
        <button onclick="saveAdminSettings()" class="w-full py-2.5 rounded-xl bg-teal-600 text-white font-bold text-xs">${isRu ? 'Сохранить настройки' : 'Sozlamalarni saqlash'}</button>
      </div>

      <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-2.5">
        <div class="flex items-center justify-between">
          <div class="font-bold text-xs">${isRu ? '👥 Пользователи' : '👥 Foydalanuvchilar'} (${adminUsersCache.length})</div>
        </div>
        <input type="text" oninput="filterAdminUsers(this.value)" placeholder="${isRu ? '🔍 Поиск по имени или региону...' : '🔍 Ism yoki viloyat bo‘yicha qidirish...'}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-xl px-3 py-2 text-xs outline-none" />
        <div id="admin-users-list" class="space-y-2"></div>
      </div>

      <div class="bg-white rounded-3xl p-4 border border-[#dbece4] shadow-sm space-y-2">
        <div class="font-bold text-xs">${isRu ? '💬 Отзывы' : '💬 Fikrlar'} (${(feedbacks || []).length}) & ${isRu ? '🚩 Жалобы' : '🚩 Shikoyatlar'} (${(reports || []).length})</div>
        ${(feedbacks || []).map(f => `<div class="p-2.5 rounded-xl bg-[#effaf5] text-xs border border-[#dbece4]">💬 ${escapeHtml(f.message)}</div>`).join('')}
        ${(reports || []).map(r => `<div class="p-2.5 rounded-xl bg-rose-50 text-xs border border-rose-200">🚩 ${escapeHtml(r.reason)}</div>`).join('')}
      </div>
    </div>
  `;

  renderAdminUsersRows(adminUsersCache);
}

async function saveAdminSettings() {
  const isRu = APP_STATE.lang === 'ru';
  const payload = {
    premium_price_uzs: parseInt(document.getElementById('adm-price').value, 10) || 45000,
    free_daily_swipes: parseInt(document.getElementById('adm-swipes').value, 10) || 10,
    free_daily_superlikes: parseInt(document.getElementById('adm-free-sup').value, 10) || 1,
    premium_daily_superlikes: parseInt(document.getElementById('adm-prem-sup').value, 10) || 3,
    admin_telegram: document.getElementById('adm-tg').value.trim(),
    admin_phone: document.getElementById('adm-phone').value.trim(),
    is_everything_free: document.getElementById('adm-free-all').checked,
  };
  const { data } = await sb.from('app_settings').update(payload).eq('id', 1).select().single();
  if (data) APP_STATE.settings = data;
  alert(isRu ? 'Настройки обновлены!' : 'Sozlamalar yangilandi!');
}

async function adminTogglePremium(userId, state) {
  const until = state ? new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString() : null;
  await sb.from('profiles').update({ is_premium: state, premium_until: until }).eq('id', userId);
  renderAdminDashboardPage();
}

async function adminToggleBlock(userId, state) {
  await sb.from('profiles').update({ is_blocked: state }).eq('id', userId);
  renderAdminDashboardPage();
}

async function adminDeleteUser(userId) {
  const isRu = APP_STATE.lang === 'ru';
  if (!confirm(isRu ? 'Удалить этого пользователя?' : "Bu foydalanuvchini o'chirasizmi?")) return;
  await sb.from('profiles').delete().eq('id', userId);
  renderAdminDashboardPage();
}
