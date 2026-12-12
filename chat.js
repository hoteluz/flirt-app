let mediaRecorder = null;
let voiceChunks = [];
let isRecordingVoice = false;

// --- 1. LAYK BO'LIMI (TZ 10-band) ---
async function renderLikesTab() {
  const isRu = APP_STATE.lang === 'ru';
  const listEl = document.getElementById('likes-list');
  const countEl = document.getElementById('likes-count-pill');
  listEl.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center text-slate-400 border border-[#dbece4]">${t('loading')}</div>`;

  const { data: incoming } = await sb
    .from('swipes')
    .select('swiper_id, action, created_at')
    .eq('target_id', APP_STATE.profile.id)
    .in('action', ['like', 'superlike'])
    .order('created_at', { ascending: false });

  const items = incoming || [];
  countEl.textContent = items.length;

  if (!items.length) {
    listEl.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center text-slate-500 border border-[#dbece4] text-sm">${isRu ? 'Пока никто не поставил вам лайк.' : 'Hozircha sizga hech kim layk bosmadi.'}</div>`;
    return;
  }

  const ids = items.map(x => x.swiper_id);
  const { data: users } = await sb.from('profiles').select('*').in('id', ids);
  const userMap = new Map((users || []).map(u => [u.id, u]));
  const prem = isUserPremium(APP_STATE.profile);

  listEl.innerHTML = items.map(item => {
    const u = userMap.get(item.swiper_id);
    if (!u) return '';
    const photo = u.photos?.[0] || 'https://placehold.co/200x200';
    const badge = item.action === 'superlike'
      ? (isRu ? '⭐ СУПЕР ЛАЙК' : '⭐ SUPER LAYK')
      : (isRu ? '❤️ ЛАЙК' : '❤️ LAYK');

    if (!prem) {
      return `
        <div class="bg-white rounded-2xl p-3 border border-[#dbece4] flex items-center gap-3">
          <div class="w-16 h-16 rounded-2xl overflow-hidden bg-slate-200 shrink-0">
            <img src="${photo}" class="w-full h-full object-cover blur-lock" />
          </div>
          <div class="flex-1 min-w-0">
            <div class="font-bold text-sm text-slate-800">****, ${u.age} · <span class="text-rose-500 text-xs">${badge}</span></div>
            <p class="text-[11px] text-slate-500 mt-0.5">${isRu ? 'Оформите Premium, чтобы увидеть и написать' : "Kim ekanligini ko'rish va yozish uchun Premium oling"}</p>
            <button onclick="switchTab('premium')" class="mt-2 px-3 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs">${isRu ? '👑 Открыть с Premium' : '👑 Premium bilan ochish'}</button>
          </div>
        </div>
      `;
    }

    return `
      <div class="bg-white rounded-2xl p-3 border border-[#dbece4] flex items-center gap-3">
        <img src="${photo}" onclick="openUserProfileModal('${u.id}')" class="w-16 h-16 rounded-2xl object-cover border border-[#dbece4] shrink-0 cursor-pointer" />
        <div class="flex-1 min-w-0">
          <div class="font-bold text-sm text-slate-900 truncate">${u.first_name}, ${u.age}</div>
          <div class="text-[11px] text-rose-500 font-bold">${badge}</div>
          <div class="flex gap-2 mt-2">
            <button onclick="openUserProfileModal('${u.id}')" class="px-3 py-1.5 rounded-xl bg-[#effaf5] border border-[#dbece4] text-xs font-bold text-slate-700">${isRu ? '👤 Профиль' : '👤 Profil'}</button>
            <button onclick='openChatWithId("${u.id}")' class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold">${isRu ? '💬 Написать' : '💬 Xabar'}</button>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// --- 2. CHAT BO'LIMI (TZ 11-band) ---
async function renderChatTab() {
  const isRu = APP_STATE.lang === 'ru';
  if (APP_STATE.activeChatPartner) {
    document.getElementById('chat-list-view').classList.add('hidden');
    document.getElementById('chat-room-view').classList.remove('hidden');
    return;
  }
  document.getElementById('chat-room-view').classList.add('hidden');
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
    listEl.innerHTML = `<div class="bg-white rounded-2xl p-6 text-center text-slate-500 border border-[#dbece4] text-sm">${isRu ? 'Пока нет чатов. Ставьте лайки анкетам!' : "Hozircha suhbatlar yo'q. Anketalarga layk bosing!"}</div>`;
    return;
  }

  const { data: partners } = await sb.from('profiles').select('*').in('id', Array.from(partnerIds));
  let totalUnread = 0;

  listEl.innerHTML = (partners || []).map(p => {
    const pMsgs = (msgs || []).filter(m =>
      (m.sender_id === p.id && m.receiver_id === myId && !m.deleted_by_receiver) ||
      (m.sender_id === myId && m.receiver_id === p.id && !m.deleted_by_sender)
    );
    const lastMsg = pMsgs[0];
    const unread = pMsgs.filter(m => m.sender_id === p.id && !m.is_read).length;
    totalUnread += unread;
    const preview = !lastMsg ? (isRu ? 'Начните общение' : 'Suhbatni boshlang') :
      lastMsg.media_type === 'image' ? (isRu ? '🖼️ Фото' : '🖼️ Rasm') :
      lastMsg.media_type === 'video' ? (isRu ? '🎥 Видео' : '🎥 Video') :
      lastMsg.media_type === 'voice' ? (isRu ? '🎙️ Голосовое' : '🎙️ Ovozli xabar') : (lastMsg.text || '');

    return `
      <div onclick='openChatWithId("${p.id}")' class="bg-white rounded-2xl p-3 border border-[#dbece4] flex items-center gap-3 cursor-pointer active:scale-[0.99] transition">
        <img src="${p.photos?.[0] || 'https://placehold.co/100'}" class="w-12 h-12 rounded-full object-cover border border-[#dbece4] shrink-0" />
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between">
            <span class="font-bold text-sm text-slate-900 truncate">${p.first_name}, ${p.age}</span>
            <span class="text-[11px] text-slate-400">${lastMsg ? formatTimeAgo(lastMsg.created_at) : ''}</span>
          </div>
          <div class="flex items-center justify-between mt-0.5">
            <span class="text-xs text-slate-500 truncate">${preview}</span>
            ${unread > 0 ? `<span class="min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-bold flex items-center justify-center">${unread}</span>` : ''}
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

async function openChatWithUser(user) {
  APP_STATE.activeChatPartner = user;
  if (APP_STATE.activeTab !== 'chat') switchTab('chat');
  else renderChatTab();

  document.getElementById('chat-partner-avatar').src = user.photos?.[0] || '';
  document.getElementById('chat-partner-name').textContent = `${user.first_name}, ${user.age}`;
  document.getElementById('chat-partner-status').textContent = formatTimeAgo(user.last_seen_at);

  await sb.from('messages')
    .update({ is_read: true })
    .eq('sender_id', user.id)
    .eq('receiver_id', APP_STATE.profile.id)
    .eq('is_read', false);

  await loadChatMessages();
  refreshNotificationBadges();
}

function closeChatRoom() {
  APP_STATE.activeChatPartner = null;
  renderChatTab();
}

function openChatPartnerProfile() {
  if (APP_STATE.activeChatPartner) openUserProfileModal(APP_STATE.activeChatPartner.id);
}

async function loadChatMessages() {
  const isRu = APP_STATE.lang === 'ru';
  const partner = APP_STATE.activeChatPartner;
  if (!partner) return;
  const myId = APP_STATE.profile.id;
  const box = document.getElementById('chat-messages');

  const { data } = await sb
    .from('messages')
    .select('*')
    .or(`and(sender_id.eq.${myId},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${myId})`)
    .order('created_at', { ascending: true });

  const msgs = (data || []).filter(m =>
    (m.sender_id === myId && !m.deleted_by_sender) ||
    (m.sender_id === partner.id && !m.deleted_by_receiver)
  );

  if (!msgs.length) {
    box.innerHTML = `<div class="text-center text-xs text-slate-400 py-10">${isRu ? 'Начните общение первым.' : "Suhbatni birinchi bo'lib boshlang."}</div>`;
    return;
  }

  box.innerHTML = msgs.map(m => {
    const mine = m.sender_id === myId;
    let content = '';
    if (m.media_type === 'image') {
      content = `<img src="${m.media_url}" onclick="openLightbox(['${m.media_url}'], 0)" class="max-w-[210px] rounded-xl cursor-pointer" />`;
    } else if (m.media_type === 'video') {
      content = `<video src="${m.media_url}" controls class="max-w-[220px] rounded-xl"></video>`;
    } else if (m.media_type === 'voice') {
      content = `<audio src="${m.media_url}" controls class="w-52 h-9"></audio>`;
    } else {
      content = `<p class="text-sm break-words">${escapeHtml(m.text || '')}</p>`;
    }

    const time = new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return `
      <div class="flex flex-col ${mine ? 'items-end' : 'items-start'}">
        <div class="max-w-[80%] rounded-2xl px-3.5 py-2 ${mine ? 'bg-teal-600 text-white' : 'bg-white border border-[#dbece4] text-slate-900'} shadow-xs">
          ${content}
        </div>
        <div class="flex items-center gap-2 mt-0.5 px-1 text-[10px] text-slate-400">
          <span>${time} ${mine ? (m.is_read ? '✓✓' : '✓') : ''}</span>
          <button onclick="deleteChatMessage('${m.id}', ${mine})" class="hover:text-rose-500">${isRu ? '🗑 Удалить' : "🗑 O'chirish"}</button>
        </div>
      </div>
    `;
  }).join('');

  box.scrollTop = box.scrollHeight;
}

async function sendTextMessage() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text || !APP_STATE.activeChatPartner) return;
  input.value = '';

  await sb.from('messages').insert({
    sender_id: APP_STATE.profile.id,
    receiver_id: APP_STATE.activeChatPartner.id,
    text,
    media_type: 'text',
  });
  loadChatMessages();
}

function toggleChatMediaMenu() {
  document.getElementById('chat-media-menu').classList.toggle('hidden');
}

function insertQuickEmoji() {
  const emojis = ['😊', '❤️', '😍', '😂', '🔥', '🌹', '👍'];
  const pick = emojis[Math.floor(Math.random() * emojis.length)];
  const inp = document.getElementById('chat-input');
  inp.value += pick;
  inp.focus();
}

async function sendChatMedia(input, type) {
  const isRu = APP_STATE.lang === 'ru';
  const file = input.files?.[0];
  if (!file || !APP_STATE.activeChatPartner) return;
  document.getElementById('chat-media-menu').classList.add('hidden');

  if (type === 'video') {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = async () => {
      URL.revokeObjectURL(v.src);
      if (v.duration > 11) {
        alert(isRu ? 'Видео в чате не должно превышать 10 секунд!' : 'Chatda video 10 soniyadan oshmasligi kerak!');
        return;
      }
      const url = await uploadMediaFile(file, 'chat_videos');
      await sb.from('messages').insert({
        sender_id: APP_STATE.profile.id,
        receiver_id: APP_STATE.activeChatPartner.id,
        media_url: url,
        media_type: 'video',
      });
      loadChatMessages();
    };
    v.src = URL.createObjectURL(file);
  } else {
    const url = await uploadMediaFile(file, 'chat_images');
    await sb.from('messages').insert({
      sender_id: APP_STATE.profile.id,
      receiver_id: APP_STATE.activeChatPartner.id,
      media_url: url,
      media_type: 'image',
    });
    loadChatMessages();
  }
  input.value = '';
}

async function toggleVoiceRecord() {
  const isRu = APP_STATE.lang === 'ru';
  const btn = document.getElementById('btn-voice-rec');
  if (!isRecordingVoice) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceChunks = [];
      mediaRecorder = new MediaRecorder(stream);
      mediaRecorder.ondataavailable = e => voiceChunks.push(e.data);
      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(voiceChunks, { type: 'audio/webm' });
        const file = new File([blob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
        const url = await uploadMediaFile(file, 'chat_voices');
        await sb.from('messages').insert({
          sender_id: APP_STATE.profile.id,
          receiver_id: APP_STATE.activeChatPartner.id,
          media_url: url,
          media_type: 'voice',
        });
        loadChatMessages();
      };
      mediaRecorder.start();
      isRecordingVoice = true;
      btn.textContent = isRu ? '⏹️ Стоп' : '⏹️ To‘xtatish';
      btn.classList.add('bg-rose-100', 'text-rose-700');
    } catch (e) {
      alert(isRu ? 'Нет доступа к микрофону.' : 'Mikrofonga ruxsat berilmadi.');
    }
  } else {
    mediaRecorder.stop();
    isRecordingVoice = false;
    btn.innerHTML = `🎙️ <span>${t('sendVoice')}</span>`;
    btn.classList.remove('bg-rose-100', 'text-rose-700');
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
  sb.channel('flirt-realtime')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${myId}` }, () => {
      if (APP_STATE.activeTab === 'chat' && APP_STATE.activeChatPartner) loadChatMessages();
      else if (APP_STATE.activeTab === 'chat') renderChatTab();
      refreshNotificationBadges();
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'swipes', filter: `target_id=eq.${myId}` }, () => {
      refreshNotificationBadges();
    })
    .subscribe();
}

async function refreshNotificationBadges() {
  if (!APP_STATE.profile) return;
  const myId = APP_STATE.profile.id;
  const { count: unreadMsgs } = await sb
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('receiver_id', myId)
    .eq('is_read', false);

  const chatBadge = document.getElementById('nav-chat-badge');
  const notifBadge = document.getElementById('notif-badge');
  const total = unreadMsgs || 0;

  chatBadge.textContent = total;
  chatBadge.classList.toggle('hidden', total === 0);
  notifBadge.textContent = total;
  notifBadge.classList.toggle('hidden', total === 0);
}

async function openNotifications() {
  const isRu = APP_STATE.lang === 'ru';
  const title = isRu ? '🔔 Уведомления' : '🔔 Bildirishnomalar';
  const myId = APP_STATE.profile.id;
  const { data: unread } = await sb
    .from('messages')
    .select('sender_id, text, created_at')
    .eq('receiver_id', myId)
    .eq('is_read', false)
    .order('created_at', { ascending: false })
    .limit(10);

  const { data: likes } = await sb
    .from('swipes')
    .select('swiper_id, action, created_at')
    .eq('target_id', myId)
    .in('action', ['like', 'superlike'])
    .order('created_at', { ascending: false })
    .limit(10);

  const ids = Array.from(new Set([...(unread || []).map(x => x.sender_id), ...(likes || []).map(x => x.swiper_id)]));
  if (!ids.length) {
    openGenericModal(title, `<p class="text-slate-500 text-center py-6">${isRu ? 'Новых уведомлений нет.' : 'Yangi bildirishnomalar yo‘q.'}</p>`);
    return;
  }

  const { data: users } = await sb.from('profiles').select('*').in('id', ids);
  const map = new Map((users || []).map(u => [u.id, u]));
  const prem = isUserPremium(APP_STATE.profile);

  let html = '';
  (unread || []).forEach(m => {
    const u = map.get(m.sender_id);
    if (!u) return;
    html += `
      <div class="p-3 rounded-2xl bg-[#effaf5] border border-[#dbece4] flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <img src="${u.photos?.[0] || ''}" class="w-10 h-10 rounded-full object-cover" />
          <div class="min-w-0"><div class="font-bold text-xs truncate">💬 ${u.first_name}</div><div class="text-[11px] text-slate-600 truncate">${escapeHtml(m.text || (isRu ? 'Медиасообщение' : 'Media xabar'))}</div></div>
        </div>
        <button onclick='closeGenericModal(); openChatWithId("${u.id}")' class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold shrink-0">${isRu ? 'Открыть' : 'Ochish'}</button>
      </div>
    `;
  });

  (likes || []).forEach(l => {
    const u = map.get(l.swiper_id);
    if (!u) return;
    html += `
      <div class="p-3 rounded-2xl bg-rose-50/60 border border-rose-200 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <img src="${u.photos?.[0] || ''}" class="w-10 h-10 rounded-full object-cover ${prem ? '' : 'blur-lock'}" />
          <div class="min-w-0"><div class="font-bold text-xs truncate">❤️ ${prem ? u.first_name : '****'}</div><div class="text-[11px] text-rose-600">${l.action === 'superlike' ? (isRu ? 'Поставил(а) супер лайк' : 'Super layk bosdi') : (isRu ? 'Поставил(а) лайк' : 'Layk bosdi')}</div></div>
        </div>
        <button onclick="closeGenericModal(); switchTab('likes')" class="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-600 text-xs font-bold shrink-0">${isRu ? 'Смотреть' : "Ko'rish"}</button>
      </div>
    `;
  });

  openGenericModal(title, html);
}

// --- 4. PROFIL TO'LIQ KO'RISH MODALI ---
async function openUserProfileModal(userId) {
  const isRu = APP_STATE.lang === 'ru';
  const { data: u } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (!u) return;
  const photos = u.photos || [];
  const html = `
    <div class="space-y-3">
      <div class="grid grid-cols-3 gap-2">
        ${photos.map((p, i) => `<img src="${p}" onclick="openLightbox(${JSON.stringify(photos).replace(/"/g, '&quot;')}, ${i})" class="aspect-square rounded-2xl object-cover cursor-pointer no-save" oncontextmenu="return false" />`).join('')}
      </div>
      <div>
        <div class="text-lg font-extrabold">${u.first_name} ${u.last_name || ''}, ${u.age} ${isUserPremium(u) ? '<span class="px-2 py-0.5 rounded bg-amber-400 text-[10px]">PREMIUM</span>' : ''}</div>
        <div class="text-xs text-teal-600 font-semibold">● ${formatTimeAgo(u.last_seen_at)}</div>
      </div>
      <div class="bg-[#effaf5] rounded-2xl p-3 text-xs space-y-1.5 border border-[#dbece4]">
        <div><b>${isRu ? 'Сейчас проживает:' : 'Hozir yashaydi:'}</b> ${u.current_location}</div>
        <div><b>${isRu ? 'Место рождения:' : "Tug'ilgan joyi:"}</b> ${u.birth_region}, ${u.birth_city}</div>
        <div><b>${isRu ? 'Пол:' : 'Jinsi:'}</b> ${u.gender === 'male' ? t('male') : t('female')} · <b>${isRu ? 'Статус:' : 'Holati:'}</b> ${u.marital_status === 'single' ? t('single') : t('married')}</div>
        <div><b>${isRu ? 'Был(а) в браке:' : 'Oldin oila qurganmi:'}</b> ${u.previously_married ? t('yes') : t('no')} · <b>${isRu ? 'Национальность:' : 'Millati:'}</b> ${u.nationality || '-'}</div>
        <div><b>${isRu ? 'Образование:' : "Ma'lumoti:"}</b> ${u.education || '-'} · <b>${isRu ? 'Работа:' : 'Ish joyi:'}</b> ${u.workplace || '-'}</div>
        <div><b>${isRu ? 'Рост:' : "Bo'yi:"}</b> ${u.height_cm || '-'} ${isRu ? 'см' : 'sm'} · <b>${isRu ? 'Вес:' : 'Vazni:'}</b> ${u.weight_kg || '-'} ${isRu ? 'кг' : 'kg'}</div>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${(u.goals || []).map(g => `<span class="px-2.5 py-1 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 text-xs font-semibold">${t('goal_' + g)}</span>`).join('')}
      </div>
      ${u.bio ? `<p class="text-xs text-slate-700">${u.bio}</p>` : ''}
      <button onclick='closeGenericModal(); openChatWithId("${u.id}")' class="w-full py-3 rounded-2xl bg-teal-600 text-white font-bold text-sm">${isRu ? '💬 Написать сообщение' : '💬 Xabar yozish'}</button>
    </div>
  `;
  openGenericModal(isRu ? 'Профиль пользователя' : 'Foydalanuvchi profili', html);
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
