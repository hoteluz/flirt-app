document.addEventListener('DOMContentLoaded', initApp);

function injectModernStyles() {
  if (document.getElementById('flirt-modern-theme')) return;
  const style = document.createElement('style');
  style.id = 'flirt-modern-theme';
  style.textContent = `
    html { font-size: 17.5px; }
    nav:has(.nav-btn), .bottom-nav {
      height: 74px !important;
      padding: 6px 8px !important;
      background: rgba(255, 255, 255, 0.96) !important;
      backdrop-filter: blur(12px);
      box-shadow: 0 -4px 20px rgba(15, 23, 42, 0.06);
    }
    .nav-btn {
      border-radius: 16px !important;
      padding: 4px 2px !important;
      transition: all 0.2s ease !important;
    }
    .nav-btn span:first-child {
      font-size: 1.55rem !important;
      line-height: 1.1 !important;
    }
    .nav-btn span:last-child {
      font-size: 0.72rem !important;
      font-weight: 700 !important;
    }
  `;
  document.head.appendChild(style);
}

async function initApp() {
  injectModernStyles();
  const tg = window.Telegram?.WebApp;
  if (tg) {
    tg.ready();
    tg.expand();
  }
  APP_STATE.tgUser = tg?.initDataUnsafe?.user || {
    id: 100000001,
    first_name: 'Bob',
    username: 'test_user',
  };

  await loadAppSettings();
  await loadMyProfile();
  applyI18n();

  document.getElementById('screen-loading').classList.add('hidden');

  if (!APP_STATE.lang) {
    document.getElementById('screen-lang').classList.remove('hidden');
    return;
  }

  enterApp();
}

async function loadAppSettings() {
  const { data } = await sb.from('app_settings').select('*').eq('id', 1).maybeSingle();
  if (data) APP_STATE.settings = data;
}

async function loadMyProfile() {
  const { data } = await sb
    .from('profiles')
    .select('*')
    .eq('telegram_id', APP_STATE.tgUser.id)
    .maybeSingle();

  if (data) {
    APP_STATE.profile = data;
    if (!APP_STATE.lang && data.language) {
      APP_STATE.lang = data.language;
      localStorage.setItem('flirt_lang', data.language);
    }
    await sb.from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', data.id);
  }
}

async function setLanguage(lang, fromStart) {
  APP_STATE.lang = lang;
  localStorage.setItem('flirt_lang', lang);
  applyI18n();

  if (APP_STATE.profile) {
    await sb.from('profiles').update({ language: lang }).eq('id', APP_STATE.profile.id);
    APP_STATE.profile.language = lang;
  }

  if (fromStart) {
    document.getElementById('screen-lang').classList.add('hidden');
    enterApp();
  } else {
    initDiscoverFilters();
    updateBackBar(APP_STATE.activeTab);
    renderActiveTab();
  }
}

function applyI18n() {
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.getAttribute('data-i18n');
    el.textContent = t(key);
  });
  const btnUz = document.getElementById('btn-lang-uz');
  const btnRu = document.getElementById('btn-lang-ru');
  if (btnUz && btnRu) {
    btnUz.className = `px-2.5 py-1 rounded-lg text-xs font-bold transition ${APP_STATE.lang === 'uz' ? 'bg-teal-600 text-white' : 'text-slate-600'}`;
    btnRu.className = `px-2.5 py-1 rounded-lg text-xs font-bold transition ${APP_STATE.lang === 'ru' ? 'bg-teal-600 text-white' : 'text-slate-600'}`;
  }
}

async function enterApp() {
  if (APP_STATE.profile?.is_blocked) {
    document.getElementById('screen-blocked').classList.remove('hidden');
    document.getElementById('blocked-admin-contact').innerHTML =
      `Telegram: <b>${APP_STATE.settings.admin_telegram}</b><br>Tel: <b>${APP_STATE.settings.admin_phone}</b>`;
    return;
  }

  document.getElementById('app-shell').classList.remove('hidden');
  initDiscoverFilters();

  if (APP_STATE.profile) {
    await refreshDailyCounts();
    if (typeof subscribeRealtime === 'function') subscribeRealtime();
    if (typeof refreshNotificationBadges === 'function') refreshNotificationBadges();
  }
  switchTab('discover');
}

function updateBackBar(tab) {
  let backBar = document.getElementById('universal-back-bar');
  if (!backBar) {
    backBar = document.createElement('div');
    backBar.id = 'universal-back-bar';
    const mainEl = document.querySelector('main');
    mainEl.insertBefore(backBar, mainEl.firstChild);
  }
  if (!tab || tab === 'discover') {
    backBar.className = 'hidden';
    return;
  }
  const titles = {
    likes: t('nav_likes'),
    chat: t('nav_chat'),
    profile: t('nav_profile'),
    premium: t('nav_premium'),
  };
  const backLabel = APP_STATE.lang === 'ru' ? '← Назад' : '← Ortga';
  backBar.className = 'flex items-center justify-between bg-white rounded-2xl px-3.5 py-2.5 border border-[#dbece4] shadow-xs';
  backBar.innerHTML = `
    <span class="font-bold text-sm text-slate-800">${titles[tab] || ''}</span>
    <button onclick="switchTab('discover')" class="px-3 py-1.5 rounded-xl bg-[#effaf5] border border-[#dbece4] text-xs font-bold text-teal-800 active:scale-95 transition">${backLabel}</button>
  `;
}

function switchTab(tab) {
  APP_STATE.activeTab = tab;
  const userProfileView = document.getElementById('view-user-profile');
  if (userProfileView) userProfileView.classList.add('hidden');

  ['discover', 'likes', 'chat', 'profile', 'edit-profile', 'premium'].forEach(v => {
    document.getElementById(`view-${v}`).classList.add('hidden');
  });

  if (tab === 'profile' && !APP_STATE.profile) {
    openEditProfileForm(false);
  } else {
    document.getElementById(`view-${tab}`).classList.remove('hidden');
  }

  updateBackBar(tab);

  document.querySelectorAll('.nav-btn').forEach(btn => {
    const isAct = btn.dataset.tab === tab;
    btn.className = `nav-btn relative flex flex-col items-center justify-center gap-0.5 w-full h-full ${isAct ? 'text-teal-700 bg-[#e6f7f0]' : 'text-slate-400'}`;
  });

  renderActiveTab();
}

function renderActiveTab() {
  const isRu = APP_STATE.lang === 'ru';
  if (APP_STATE.activeTab === 'discover') {
    applyDiscoverFilters();
  } else if (APP_STATE.activeTab === 'likes') {
    if (!APP_STATE.profile) {
      document.getElementById('likes-list').innerHTML = `
        <div class="bg-white rounded-2xl p-6 text-center border border-[#dbece4] space-y-3">
          <p class="text-sm text-slate-600">${isRu ? 'Чтобы увидеть лайки, сначала заполните анкету.' : "Layklarni ko'rish uchun avval anketangizni to'ldiring."}</p>
          <button onclick="openEditProfileForm(false)" class="px-4 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold">${isRu ? 'Заполнить анкету' : "Anketa to'ldirish"}</button>
        </div>`;
      return;
    }
    if (typeof renderLikesTab === 'function') renderLikesTab();
  } else if (APP_STATE.activeTab === 'chat') {
    if (!APP_STATE.profile) {
      document.getElementById('chat-conversations').innerHTML = `
        <div class="bg-white rounded-2xl p-6 text-center border border-[#dbece4] space-y-3">
          <p class="text-sm text-slate-600">${isRu ? 'Чтобы пользоваться чатом, сначала заполните анкету.' : "Chatdan foydalanish uchun avval anketangizni to'ldiring."}</p>
          <button onclick="openEditProfileForm(false)" class="px-4 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold">${isRu ? 'Заполнить анкету' : "Anketa to'ldirish"}</button>
        </div>`;
      return;
    }
    if (typeof renderChatTab === 'function') renderChatTab();
  } else if (APP_STATE.activeTab === 'profile') {
    if (APP_STATE.profile && typeof renderProfileTab === 'function') renderProfileTab();
  } else if (APP_STATE.activeTab === 'premium') {
    if (typeof renderPremiumTab === 'function') renderPremiumTab();
  }
}

// --- RO'YXATDAN O'TISH VA TAHRIRLASH ---
function openEditProfileForm(isEdit) {
  const isRu = APP_STATE.lang === 'ru';
  APP_STATE.isEditingProfile = isEdit;
  const userProfileView = document.getElementById('view-user-profile');
  if (userProfileView) userProfileView.classList.add('hidden');

  ['discover', 'likes', 'chat', 'profile', 'premium'].forEach(v => {
    document.getElementById(`view-${v}`).classList.add('hidden');
  });
  document.getElementById('view-edit-profile').classList.remove('hidden');
  document.getElementById('btn-cancel-edit').classList.toggle('hidden', !isEdit);

  const regSel = document.getElementById('reg-region');
  regSel.innerHTML = Object.keys(UZ_REGIONS).map(r => `<option value="${r}">${r}</option>`).join('');

  const p = APP_STATE.profile;
  if (isEdit && p) {
    document.getElementById('reg-first-name').value = p.first_name || '';
    document.getElementById('reg-last-name').value = p.last_name || '';
    document.getElementById('reg-age').value = p.age || 22;
    document.getElementById('reg-gender').value = p.gender || 'male';
    document.getElementById('reg-marital').value = p.marital_status || 'single';
    document.getElementById('reg-prev-married').value = String(!!p.previously_married);
    document.getElementById('reg-nationality').value = p.nationality || '';
    document.getElementById('reg-education').value = p.education || '';
    document.getElementById('reg-workplace').value = p.workplace || '';
    regSel.value = p.birth_region || Object.keys(UZ_REGIONS)[0];
    onRegRegionChange(p.birth_city);
    document.getElementById('reg-current-loc').value = p.current_location || '';
    document.getElementById('reg-height').value = p.height_cm || '';
    document.getElementById('reg-weight').value = p.weight_kg || '';
    document.getElementById('reg-interests').value = (p.interests || []).join(', ');
    document.getElementById('reg-bio').value = p.bio || '';
    APP_STATE.selectedGoals = [...(p.goals || [])];
    APP_STATE.uploadedPhotos = [...(p.photos || [])];
    APP_STATE.uploadedVideo = p.video_url || '';
  } else {
    document.getElementById('reg-first-name').value = APP_STATE.tgUser?.first_name || '';
    onRegRegionChange();
    APP_STATE.selectedGoals = [];
    APP_STATE.uploadedPhotos = [];
    APP_STATE.uploadedVideo = '';
  }

  renderGoalPicks();
  renderPhotoPreviews();
  document.getElementById('reg-video-status').textContent = APP_STATE.uploadedVideo
    ? (isRu ? '✅ Видео загружено' : '✅ Video yuklangan')
    : '';
}

function cancelEditProfile() {
  switchTab('profile');
}

function onRegRegionChange(selectedCity) {
  const r = document.getElementById('reg-region').value;
  const cities = UZ_REGIONS[r] || [];
  const citySel = document.getElementById('reg-city');
  citySel.innerHTML = cities.map(c => `<option value="${c}">${c}</option>`).join('');
  if (selectedCity && cities.includes(selectedCity)) citySel.value = selectedCity;
}

function toggleGoalPick(goal) {
  const idx = APP_STATE.selectedGoals.indexOf(goal);
  if (idx > -1) {
    APP_STATE.selectedGoals.splice(idx, 1);
  } else {
    if (APP_STATE.selectedGoals.length >= 2) {
      alert(APP_STATE.lang === 'ru' ? 'Можно выбрать максимум 2 цели!' : 'Ko‘pi bilan 2 ta maqsad tanlash mumkin!');
      return;
    }
    APP_STATE.selectedGoals.push(goal);
  }
  renderGoalPicks();
}

function renderGoalPicks() {
  document.querySelectorAll('.goal-pick').forEach(btn => {
    const active = APP_STATE.selectedGoals.includes(btn.dataset.goal);
    btn.className = `goal-pick py-2 px-3 rounded-xl border text-xs font-semibold text-left transition ${
      active ? 'border-teal-600 bg-teal-50 text-teal-900' : 'border-[#dbece4] bg-white text-slate-700'
    }`;
  });
}

async function uploadMediaFile(file, folder) {
  const ext = file.name.split('.').pop() || 'bin';
  const path = `${folder}/${APP_STATE.tgUser.id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const { error } = await sb.storage.from('media').upload(path, file, { upsert: true });
  if (error) throw error;
  const { data } = sb.storage.from('media').getPublicUrl(path);
  return data.publicUrl;
}

async function handlePhotoUpload(input) {
  const isRu = APP_STATE.lang === 'ru';
  const files = Array.from(input.files || []);
  for (const file of files) {
    if (APP_STATE.uploadedPhotos.length >= 6) {
      alert(isRu ? 'Можно загрузить максимум 6 фото!' : 'Maksimum 6 ta rasm yuklash mumkin!');
      break;
    }
    try {
      const url = await uploadMediaFile(file, 'photos');
      APP_STATE.uploadedPhotos.push(url);
      renderPhotoPreviews();
    } catch (e) {
      alert((isRu ? 'Ошибка загрузки фото: ' : 'Rasm yuklashda xato: ') + e.message);
    }
  }
  input.value = '';
}

function renderPhotoPreviews() {
  const box = document.getElementById('reg-photos-preview');
  box.innerHTML = APP_STATE.uploadedPhotos.map((url, idx) => `
    <div class="relative aspect-square rounded-xl overflow-hidden border border-[#dbece4]">
      <img src="${url}" class="w-full h-full object-cover" />
      <button type="button" onclick="removeUploadedPhoto(${idx})" class="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/70 text-white text-xs font-bold">✕</button>
    </div>
  `).join('');
}

function removeUploadedPhoto(idx) {
  APP_STATE.uploadedPhotos.splice(idx, 1);
  renderPhotoPreviews();
}

async function handleProfileVideoUpload(input) {
  const isRu = APP_STATE.lang === 'ru';
  const file = input.files?.[0];
  if (!file) return;
  if (!isUserPremium(APP_STATE.profile)) {
    alert(isRu ? 'Загрузка видео доступна только для Premium!' : 'Video yuklash faqat Premium obunachilar uchun!');
    input.value = '';
    return;
  }
  const statusEl = document.getElementById('reg-video-status');
  statusEl.textContent = isRu ? 'Проверка...' : 'Tekshirilmoqda...';

  const videoEl = document.createElement('video');
  videoEl.preload = 'metadata';
  videoEl.onloadedmetadata = async () => {
    URL.revokeObjectURL(videoEl.src);
    if (videoEl.duration > 31) {
      alert(isRu ? 'Видео не должно превышать 30 секунд!' : 'Video 30 soniyadan oshmasligi kerak!');
      statusEl.textContent = '';
      input.value = '';
      return;
    }
    try {
      statusEl.textContent = isRu ? 'Загрузка...' : 'Yuklanmoqda...';
      APP_STATE.uploadedVideo = await uploadMediaFile(file, 'videos');
      statusEl.textContent = isRu ? '✅ Видео 30с готово!' : '✅ 30s video tayyor!';
    } catch (e) {
      alert((isRu ? 'Ошибка загрузки видео: ' : 'Video yuklashda xato: ') + e.message);
      statusEl.textContent = '';
    }
  };
  videoEl.src = URL.createObjectURL(file);
}

async function saveProfileForm() {
  const isRu = APP_STATE.lang === 'ru';
  const firstName = document.getElementById('reg-first-name').value.trim();
  const age = parseInt(document.getElementById('reg-age').value, 10);
  const currentLoc = document.getElementById('reg-current-loc').value.trim();

  if (!firstName || !age || age < 18 || !currentLoc) {
    alert(isRu ? 'Введите имя, возраст (18+) и текущее место проживания!' : 'Ism, yosh (18+) va hozirgi yashash joyini kiriting!');
    return;
  }
  if (APP_STATE.selectedGoals.length === 0) {
    alert(isRu ? 'Выберите хотя бы 1 цель!' : 'Kamida 1 ta maqsad tanlang!');
    return;
  }
  if (APP_STATE.uploadedPhotos.length === 0) {
    alert(isRu ? 'Загрузите хотя бы 1 фото!' : 'Kamida 1 ta rasm yuklang!');
    return;
  }

  const nowMonth = new Date().toISOString().slice(0, 7);
  let editCount = APP_STATE.profile?.edit_count_month || 0;
  if (APP_STATE.isEditingProfile && APP_STATE.profile) {
    if (APP_STATE.profile.edit_month !== nowMonth) editCount = 0;
    const maxEdits = APP_STATE.settings.premium_monthly_edits || 5;
    if (isUserPremium(APP_STATE.profile) && editCount >= maxEdits) {
      alert(isRu ? `Лимит редактирования (${maxEdits} раз в месяц) исчерпан!` : `1 oyda ${maxEdits} martagacha tahrirlash limiti tugadi!`);
      return;
    }
    editCount += 1;
  }

  const interestsRaw = document.getElementById('reg-interests').value;
  const interests = interestsRaw.split(',').map(s => s.trim()).filter(Boolean);

  const payload = {
    telegram_id: APP_STATE.tgUser.id,
    username: APP_STATE.tgUser.username || null,
    language: APP_STATE.lang || 'uz',
    first_name: firstName,
    last_name: document.getElementById('reg-last-name').value.trim(),
    age,
    gender: document.getElementById('reg-gender').value,
    marital_status: document.getElementById('reg-marital').value,
    previously_married: document.getElementById('reg-prev-married').value === 'true',
    nationality: document.getElementById('reg-nationality').value.trim(),
    education: document.getElementById('reg-education').value.trim(),
    workplace: document.getElementById('reg-workplace').value.trim(),
    birth_region: document.getElementById('reg-region').value,
    birth_city: document.getElementById('reg-city').value,
    current_location: currentLoc,
    height_cm: parseInt(document.getElementById('reg-height').value, 10) || null,
    weight_kg: parseInt(document.getElementById('reg-weight').value, 10) || null,
    goals: APP_STATE.selectedGoals,
    interests,
    bio: document.getElementById('reg-bio').value.trim(),
    is_private: false,
    photos: APP_STATE.uploadedPhotos,
    video_url: APP_STATE.uploadedVideo || null,
    edit_count_month: editCount,
    edit_month: nowMonth,
    last_seen_at: new Date().toISOString(),
  };

  const btn = document.getElementById('btn-save-profile');
  btn.disabled = true;
  btn.textContent = isRu ? 'Сохранение...' : 'Saqlanmoqda...';

  const { data, error } = await sb
    .from('profiles')
    .upsert(payload, { onConflict: 'telegram_id' })
    .select()
    .single();

  btn.disabled = false;
  btn.textContent = isRu ? 'Сохранить и продолжить' : 'Saqlash va davom etish';

  if (error) {
    alert((isRu ? 'Ошибка сохранения: ' : 'Saqlashda xato: ') + error.message);
    return;
  }

  APP_STATE.profile = data;
  await refreshDailyCounts();
  if (typeof subscribeRealtime === 'function') subscribeRealtime();
  switchTab('discover');
}

// --- DISCOVER (TANISHUV) VA SVAYP ---
function initDiscoverFilters() {
  const regSel = document.getElementById('filter-region');
  const citySel = document.getElementById('filter-city');
  const genSel = document.getElementById('filter-gender');

  regSel.innerHTML = `<option value="">${t('allRegions')}</option>` +
    Object.keys(UZ_REGIONS).map(r => `<option value="${r}">${r}</option>`).join('');
  citySel.innerHTML = `<option value="">${t('allCities')}</option>`;
  genSel.innerHTML = `
    <option value="">${t('allGenders')}</option>
    <option value="female">${t('female')}</option>
    <option value="male">${t('male')}</option>
  `;
}

function onFilterRegionChange() {
  const r = document.getElementById('filter-region').value;
  const citySel = document.getElementById('filter-city');
  const cities = UZ_REGIONS[r] || [];
  citySel.innerHTML = `<option value="">${t('allCities')}</option>` +
    cities.map(c => `<option value="${c}">${c}</option>`).join('');
  applyDiscoverFilters();
}

function toggleCategoryFilter(cat) {
  APP_STATE.activeCategory = APP_STATE.activeCategory === cat ? '' : cat;
  document.querySelectorAll('.cat-btn').forEach(btn => {
    const active = btn.dataset.cat === APP_STATE.activeCategory;
    btn.className = `cat-btn rounded-2xl p-2 flex flex-col items-center text-center gap-1 transition border ${
      active ? 'bg-teal-600 text-white border-teal-600 shadow-sm' : 'bg-white border-[#dbece4] text-slate-800'
    }`;
  });
  applyDiscoverFilters();
}

async function refreshDailyCounts() {
  if (!APP_STATE.profile) return;
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data } = await sb
    .from('swipes')
    .select('action')
    .eq('swiper_id', APP_STATE.profile.id)
    .gte('created_at', since);

  APP_STATE.todaySwipes = (data || []).length;
  APP_STATE.todaySuperlikes = (data || []).filter(x => x.action === 'superlike').length;

  const pill = document.getElementById('swipe-limit-pill');
  if (isUserPremium(APP_STATE.profile)) {
    pill.textContent = '∞ Premium';
  } else {
    const maxS = APP_STATE.settings.free_daily_swipes || 10;
    const rem = Math.max(0, maxS - APP_STATE.todaySwipes);
    pill.textContent = `${rem}/${maxS}`;
  }
}

async function applyDiscoverFilters() {
  const container = document.getElementById('discover-card-container');
  container.innerHTML = `<div class="bg-white rounded-3xl p-8 text-center text-slate-400 border border-[#dbece4]">${t('loading')}</div>`;

  let excludeIds = new Set();
  if (APP_STATE.profile) {
    const { data: swiped } = await sb.from('swipes').select('target_id').eq('swiper_id', APP_STATE.profile.id);
    const { data: blocked } = await sb.from('blocks').select('blocked_id').eq('blocker_id', APP_STATE.profile.id);
    excludeIds = new Set([APP_STATE.profile.id, ...(swiped || []).map(x => x.target_id), ...(blocked || []).map(x => x.blocked_id)]);
  }

  let query = sb
    .from('profiles')
    .select('*')
    .eq('is_blocked', false)
    .order('is_premium', { ascending: false })
    .order('last_seen_at', { ascending: false })
    .limit(60);

  const reg = document.getElementById('filter-region').value;
  const city = document.getElementById('filter-city').value;
  const gender = document.getElementById('filter-gender').value;
  const minAge = parseInt(document.getElementById('filter-age-min').value, 10) || 18;
  const maxAge = parseInt(document.getElementById('filter-age-max').value, 10) || 99;

  if (reg) query = query.eq('birth_region', reg);
  if (city) query = query.eq('birth_city', city);
  if (gender) query = query.eq('gender', gender);
  query = query.gte('age', minAge).lte('age', maxAge);

  const { data } = await query;
  let list = (data || []).filter(p => !excludeIds.has(p.id));
  if (APP_STATE.activeCategory) {
    list = list.filter(p => (p.goals || []).includes(APP_STATE.activeCategory));
  }

  APP_STATE.discoverList = list;
  APP_STATE.discoverIndex = 0;
  APP_STATE.photoIndex = 0;
  renderDiscoverCard();
}

function renderDiscoverCard() {
  const container = document.getElementById('discover-card-container');
  const user = APP_STATE.discoverList[APP_STATE.discoverIndex];
  if (!user) {
    container.innerHTML = `<div class="bg-white rounded-3xl p-8 text-center text-slate-500 border border-[#dbece4] text-sm">${t('noMoreCards')}</div>`;
    return;
  }

  const photos = user.photos?.length ? user.photos : ['https://placehold.co/400x500?text=No+Photo'];
  const pIdx = Math.min(APP_STATE.photoIndex, photos.length - 1);
  const comp = calcCompatibility(APP_STATE.profile, user);
  const statusText = formatTimeAgo(user.last_seen_at);
  const isOnline = statusText === t('online');
  const canWatchVideo = user.video_url && isUserPremium(APP_STATE.profile);

  if (APP_STATE.profile) {
    sb.from('profile_views').insert({ viewer_id: APP_STATE.profile.id, viewed_id: user.id }).then(() => {});
  }

  container.innerHTML = `
    <div id="swipe-card-el" class="bg-white rounded-3xl overflow-hidden border border-[#dbece4] shadow-sm">
      <div class="relative h-[380px] bg-slate-900">
        <img src="${photos[pIdx]}" onclick="openLightbox(${JSON.stringify(photos).replace(/"/g, '&quot;')}, ${pIdx})"
          class="w-full h-full object-cover cursor-pointer no-save"
          oncontextmenu="return false" />

        <div class="absolute top-3 left-3 bg-slate-950/75 text-white text-xs font-bold px-3 py-1 rounded-full backdrop-blur">
          ${t('compatibility')}: ${comp}%
        </div>

        <div class="absolute top-3 right-3 flex gap-1.5">
          <button onclick="stepCardPhoto(-1)" class="w-8 h-8 rounded-full bg-white/90 text-slate-900 font-bold text-xs shadow">◀</button>
          <button onclick="stepCardPhoto(1)" class="w-8 h-8 rounded-full bg-white/90 text-slate-900 font-bold text-xs shadow">▶</button>
        </div>

        <div class="absolute bottom-3 left-3 flex flex-wrap gap-1.5 items-center">
          <span class="px-2.5 py-1 rounded-full text-[11px] font-bold ${isOnline ? 'bg-emerald-500 text-white' : 'bg-slate-900/75 text-white'}">
            ● ${statusText}
          </span>
        </div>
      </div>

      <div class="p-4 space-y-2.5">
        <div class="flex items-center justify-between flex-wrap gap-1">
          <div class="flex items-center gap-1.5">
            <h3 class="text-xl font-extrabold text-slate-900">${user.first_name}, ${user.age}</h3>
            ${photos.length >= 2 ? `<span class="w-5 h-5 rounded-full bg-sky-500 text-white text-[10px] flex items-center justify-center font-bold">✓</span>` : ''}
            ${isUserPremium(user) ? `<span class="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[10px] font-extrabold">PREMIUM</span>` : ''}
          </div>
          ${canWatchVideo ? `<button onclick="openVideoModal('${user.video_url}')" class="text-xs px-2.5 py-1 rounded-xl bg-amber-100 text-amber-800 font-bold">🎥 Video</button>` : ''}
        </div>

        <div class="text-xs text-slate-500">📍 ${user.birth_region} · ${user.birth_city}</div>

        <div class="flex flex-wrap gap-1.5">
          ${(user.goals || []).map(g => `<span class="px-2.5 py-1 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-[11px] font-semibold">${t('goal_' + g)}</span>`).join('')}
        </div>

        ${user.interests?.length ? `<div class="text-xs text-slate-600">✨ ${user.interests.join(', ')}</div>` : ''}
        ${user.bio ? `<p class="text-xs text-slate-700 leading-relaxed">${user.bio}</p>` : ''}

        <div class="grid grid-cols-4 gap-2 pt-2">
          <button onclick="handleSwipe('dislike')" class="py-2.5 rounded-2xl bg-slate-100 text-slate-700 font-bold text-xs flex flex-col items-center gap-0.5 active:scale-95 transition">
            <span class="text-base">✕</span><span>${t('skip')}</span>
          </button>
          <button onclick="handleSwipe('superlike')" class="py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 font-bold text-xs flex flex-col items-center gap-0.5 active:scale-95 transition">
            <span class="text-base">⭐</span><span>${t('superlike')}</span>
          </button>
          <button onclick="openDirectMessageFromCard('${user.id}')" class="py-2.5 rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 font-bold text-xs flex flex-col items-center gap-0.5 active:scale-95 transition">
            <span class="text-base">💬</span><span>${t('message')}</span>
          </button>
          <button onclick="handleSwipe('like')" class="py-2.5 rounded-2xl bg-rose-500 text-white font-bold text-xs flex flex-col items-center gap-0.5 active:scale-95 transition shadow-sm">
            <span class="text-base">❤️</span><span>${t('like')}</span>
          </button>
        </div>

        <button onclick="openReportBlockModal('${user.id}', '${user.first_name}')" class="w-full py-2 rounded-xl bg-rose-50 text-rose-600 text-xs font-semibold border border-rose-100">
          🚩 ${t('reportBlock')}
        </button>
      </div>
    </div>
  `;

  const cardEl = document.getElementById('swipe-card-el');
  let startX = 0;
  cardEl.addEventListener('touchstart', e => { startX = e.touches[0].clientX; }, { passive: true });
  cardEl.addEventListener('touchend', e => {
    const diff = e.changedTouches[0].clientX - startX;
    if (diff > 85) handleSwipe('like');
    else if (diff < -85) handleSwipe('dislike');
  }, { passive: true });
}

function stepCardPhoto(dir) {
  const user = APP_STATE.discoverList[APP_STATE.discoverIndex];
  if (!user?.photos?.length) return;
  APP_STATE.photoIndex = (APP_STATE.photoIndex + dir + user.photos.length) % user.photos.length;
  renderDiscoverCard();
}

async function handleSwipe(action) {
  const isRu = APP_STATE.lang === 'ru';
  if (!APP_STATE.profile) {
    alert(isRu ? 'Чтобы ставить лайки, сначала заполните анкету!' : 'Layk bosish uchun avval anketangizni to‘ldiring!');
    openEditProfileForm(false);
    return;
  }
  const user = APP_STATE.discoverList[APP_STATE.discoverIndex];
  if (!user) return;
  const prem = isUserPremium(APP_STATE.profile);

  if (!prem && APP_STATE.todaySwipes >= (APP_STATE.settings.free_daily_swipes || 10)) {
    alert(t('limitReached'));
    switchTab('premium');
    return;
  }
  const maxSuper = prem ? (APP_STATE.settings.premium_daily_superlikes || 3) : (APP_STATE.settings.free_daily_superlikes || 1);
  if (action === 'superlike' && APP_STATE.todaySuperlikes >= maxSuper) {
    alert(t('superLimitReached'));
    return;
  }

  await sb.from('swipes').upsert({
    swiper_id: APP_STATE.profile.id,
    target_id: user.id,
    action,
  }, { onConflict: 'swiper_id,target_id' });

  await refreshDailyCounts();

  if (action === 'like' || action === 'superlike') {
    const { data: reciprocal } = await sb
      .from('swipes')
      .select('id')
      .eq('swiper_id', user.id)
      .eq('target_id', APP_STATE.profile.id)
      .in('action', ['like', 'superlike'])
      .maybeSingle();

    if (reciprocal) {
      await sb.from('matches').upsert({
        user1_id: APP_STATE.profile.id < user.id ? APP_STATE.profile.id : user.id,
        user2_id: APP_STATE.profile.id < user.id ? user.id : APP_STATE.profile.id,
      }, { onConflict: 'user1_id,user2_id' });

      APP_STATE.lastMatchUser = user;
      document.getElementById('match-avatar').src = user.photos?.[0] || '';
      document.getElementById('match-name').textContent = `${user.first_name}, ${user.age}`;
      document.getElementById('modal-match').classList.remove('hidden');
    }
  }

  APP_STATE.discoverIndex += 1;
  APP_STATE.photoIndex = 0;
  renderDiscoverCard();
}

function startChatFromMatch() {
  document.getElementById('modal-match').classList.add('hidden');
  if (APP_STATE.lastMatchUser && typeof openChatWithUser === 'function') {
    openChatWithUser(APP_STATE.lastMatchUser);
  }
}

async function openDirectMessageFromCard(targetId) {
  const isRu = APP_STATE.lang === 'ru';
  if (!APP_STATE.profile) {
    alert(isRu ? 'Чтобы написать сообщение, сначала заполните анкету!' : 'Xabar yozish uchun avval anketangizni to‘ldiring!');
    openEditProfileForm(false);
    return;
  }
  const user = APP_STATE.discoverList.find(u => u.id === targetId);
  if (!user) return;
  const { data: match } = await sb
    .from('matches')
    .select('id')
    .or(`and(user1_id.eq.${APP_STATE.profile.id},user2_id.eq.${user.id}),and(user1_id.eq.${user.id},user2_id.eq.${APP_STATE.profile.id})`)
    .maybeSingle();

  if (!match && !isUserPremium(APP_STATE.profile)) {
    alert(t('closedProfileNote'));
    return;
  }
  if (typeof openChatWithUser === 'function') openChatWithUser(user);
}

// --- LIGHTBOX VA MODALLAR ---
function openLightbox(photos, idx) {
  const isRu = APP_STATE.lang === 'ru';
  APP_STATE.lightboxPhotos = photos;
  APP_STATE.lightboxIndex = idx || 0;

  const modal = document.getElementById('modal-lightbox');
  modal.className = 'fixed inset-0 z-[9999] bg-black';
  modal.innerHTML = `
    <div class="relative w-full h-full flex items-center justify-center bg-black">
      <div id="lightbox-counter" class="absolute top-4 left-4 z-10 px-3 py-1 rounded-full bg-black/60 text-white text-xs font-bold"></div>
      <button onclick="closeLightbox()" class="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-black/60 text-white text-lg font-bold flex items-center justify-center">✕</button>
      <img id="lightbox-img" src="" class="w-full h-full object-contain select-none" oncontextmenu="return false" />
      <div class="absolute bottom-4 inset-x-0 text-center text-white/70 text-xs pointer-events-none">${isRu ? 'Свайпайте влево или вправо · ✕ чтобы закрыть' : "Chapga yoki o'ngga suring · Yopish uchun ✕ bosing"}</div>
    </div>
  `;

  if (!modal.dataset.swipeBound) {
    let startX = 0;
    modal.addEventListener('touchstart', e => {
      startX = e.touches[0].clientX;
    }, { passive: true });
    modal.addEventListener('touchend', e => {
      const diff = e.changedTouches[0].clientX - startX;
      if (diff > 50) lightboxStep(-1);
      else if (diff < -50) lightboxStep(1);
    }, { passive: true });
    modal.dataset.swipeBound = '1';
  }

  updateLightbox();
  modal.classList.remove('hidden');
}

function lightboxStep(dir) {
  const len = APP_STATE.lightboxPhotos.length;
  if (!len) return;
  APP_STATE.lightboxIndex = (APP_STATE.lightboxIndex + dir + len) % len;
  updateLightbox();
}

function updateLightbox() {
  const len = APP_STATE.lightboxPhotos.length;
  document.getElementById('lightbox-counter').textContent = `${APP_STATE.lightboxIndex + 1} / ${len}`;
  document.getElementById('lightbox-img').src = APP_STATE.lightboxPhotos[APP_STATE.lightboxIndex];
}

function closeLightbox() {
  document.getElementById('modal-lightbox').classList.add('hidden');
}

function openVideoFullscreen(url) {
  const modal = document.getElementById('modal-lightbox');
  modal.className = 'fixed inset-0 z-[9999] bg-black flex items-center justify-center';
  modal.innerHTML = `
    <div class="relative w-full h-full flex items-center justify-center bg-black">
      <button onclick="closeVideoFullscreen()" class="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-black/70 text-white text-lg font-bold flex items-center justify-center">✕</button>
      <video id="fullscreen-video-el" src="${url}" controls autoplay playsinline class="w-full h-full max-h-screen object-contain"></video>
    </div>
  `;
  modal.classList.remove('hidden');
  const v = document.getElementById('fullscreen-video-el');
  if (v) {
    v.muted = false;
    v.volume = 1;
    v.play().catch(() => {});
  }
}

function closeVideoFullscreen() {
  const v = document.getElementById('fullscreen-video-el');
  if (v) v.pause();
  closeLightbox();
}

function openVideoModal(url) {
  openVideoFullscreen(url);
}

function openGenericModal(title, html) {
  document.getElementById('modal-generic-title').textContent = title;
  document.getElementById('modal-generic-body').innerHTML = html;
  document.getElementById('modal-generic').classList.remove('hidden');
}

function closeGenericModal() {
  document.getElementById('modal-generic').classList.add('hidden');
}

function openReportBlockModal(userId, name) {
  const isRu = APP_STATE.lang === 'ru';
  if (!APP_STATE.profile) return alert(isRu ? 'Сначала заполните анкету!' : 'Avval anketangizni to‘ldiring!');
  openGenericModal(`🚩 ${name}`, `
    <div class="space-y-3">
      <textarea id="report-reason" rows="3" placeholder="${isRu ? 'Напишите причину жалобы...' : 'Shikoyat sababini yozing...'}" class="w-full bg-[#effaf5] border border-[#dbece4] rounded-2xl p-3 text-sm outline-none"></textarea>
      <button onclick="submitReport('${userId}')" class="w-full py-3 rounded-2xl bg-amber-500 text-white font-bold text-sm">${isRu ? 'Отправить жалобу' : 'Shikoyat yuborish'}</button>
      <button onclick="blockUser('${userId}')" class="w-full py-3 rounded-2xl bg-rose-500 text-white font-bold text-sm">${isRu ? 'Заблокировать пользователя' : 'Foydalanuvchini bloklash'}</button>
    </div>
  `);
}

async function submitReport(userId) {
  const isRu = APP_STATE.lang === 'ru';
  const reason = document.getElementById('report-reason').value.trim();
  if (!reason) return alert(isRu ? 'Напишите причину!' : 'Sababini yozing!');
  await sb.from('reports').insert({ reporter_id: APP_STATE.profile.id, reported_id: userId, reason });
  closeGenericModal();
  alert(isRu ? 'Ваша жалоба отправлена администратору.' : 'Shikoyatingiz adminga yuborildi.');
}

async function blockUser(userId) {
  await sb.from('blocks').upsert({ blocker_id: APP_STATE.profile.id, blocked_id: userId }, { onConflict: 'blocker_id,blocked_id' });
  closeGenericModal();
  applyDiscoverFilters();
}
