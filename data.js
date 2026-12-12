const SUPABASE_URL = 'https://dfgpirgiwijonduvvsqe.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_sRADZEOQiFT2addRCqtXCg_nBHrLmvc';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const APP_STATE = {
  lang: localStorage.getItem('flirt_lang') || '',
  tgUser: null,
  profile: null,
  settings: {
    premium_price_uzs: 45000,
    free_daily_swipes: 10,
    free_daily_superlikes: 1,
    premium_daily_superlikes: 3,
    premium_monthly_edits: 5,
    is_everything_free: false,
    admin_telegram: '@admin',
    admin_phone: '+998900000000',
  },
  activeTab: 'discover',
  discoverList: [],
  discoverIndex: 0,
  photoIndex: 0,
  activeCategory: '',
  selectedGoals: [],
  uploadedPhotos: [],
  uploadedVideo: '',
  isEditingProfile: false,
  todaySwipes: 0,
  todaySuperlikes: 0,
  lightboxPhotos: [],
  lightboxIndex: 0,
  activeChatPartner: null,
  lastMatchUser: null,
};

const UZ_REGIONS = {
  "Toshkent shahri": ["Bektemir", "Chilonzor", "Mirzo Ulug'bek", "Mirobod", "Olmazor", "Sergeli", "Shayxontohur", "Uchtepa", "Yakkasaroy", "Yashnobod", "Yunusobod", "Yangihayot"],
  "Toshkent viloyati": ["Angren", "Bekobod", "Bo'ka", "Bo'stonliq", "Chinoz", "Chirchiq", "Nurafshon", "Olmaliq", "Ohangaron", "Parkent", "Piskent", "Qibray", "Yangiyo'l", "Zangiota"],
  "Samarqand viloyati": ["Samarqand shahri", "Bulung'ur", "Ishtixon", "Jomboy", "Kattaqo'rg'on", "Narpay", "Nurobod", "Oqdaryo", "Pastdarg'om", "Paxtachi", "Payariq", "Tayloq", "Urgut"],
  "Farg'ona viloyati": ["Farg'ona shahri", "Beshariq", "Bog'dod", "Buvayda", "Dang'ara", "Furqat", "Marg'ilon", "Oltiariq", "Qo'qon", "Quva", "Rishton", "Toshloq", "Uchko'prik", "Yozyovon"],
  "Andijon viloyati": ["Andijon shahri", "Asaka", "Baliqchi", "Bo'ston", "Buloqboshi", "Izboskan", "Jalaquduq", "Marxamat", "Oltinko'l", "Paxtaobod", "Shahrixon", "Xo'jaobod", "Xonobod"],
  "Namangan viloyati": ["Namangan shahri", "Chortoq", "Chust", "Kosonsoy", "Mingbuloq", "Norin", "Pop", "To'raqo'rg'on", "Uchqo'rg'on", "Uychi", "Yangiqo'rg'on"],
  "Buxoro viloyati": ["Buxoro shahri", "G'ijduvon", "Jondor", "Kogon", "Olot", "Peshku", "Qorako'l", "Qorovulbozor", "Romitan", "Shofirkon", "Vobkent"],
  "Qashqadaryo viloyati": ["Qarshi shahri", "Chiroqchi", "Dehqonobod", "G'uzor", "Kasbi", "Kitob", "Koson", "Mirishkor", "Muborak", "Nishon", "Qamashi", "Shahrisabz", "Yakkabog'"],
  "Surxondaryo viloyati": ["Termiz shahri", "Angor", "Bandixon", "Boysun", "Denov", "Jarqo'rg'on", "Muzrabot", "Oltinsoy", "Qiziriq", "Qumqo'rg'on", "Sariosiyo", "Sherobod", "Sho'rchi", "Uzun"],
  "Xorazm viloyati": ["Urganch shahri", "Bog'ot", "Gurlan", "Hazorasp", "Xiva", "Xonqa", "Qo'shko'pir", "Shovot", "Tuproqqal'a", "Yangiariq", "Yangibozor"],
  "Navoiy viloyati": ["Navoiy shahri", "Karmana", "Konimex", "Navbahor", "Nurota", "Qiziltepa", "Tomdi", "Uchquduq", "Xatirchi", "Zarafshon"],
  "Jizzax viloyati": ["Jizzax shahri", "Arnasoy", "Baxmal", "Do'stlik", "Forish", "G'allaorol", "Mirzacho'l", "Paxtakor", "Sharof Rashidov", "Yangiobod", "Zafarobod", "Zarbdor", "Zomin"],
  "Sirdaryo viloyati": ["Guliston shahri", "Boyovut", "Mirzaobod", "Oqoltin", "Sardoba", "Sayxunobod", "Shirin", "Sirdaryo tumani", "Xovos", "Yangiyer"],
  "Qoraqalpog'iston": ["Nukus shahri", "Amudaryo", "Beruniy", "Bo'zatov", "Chimboy", "Ellikqal'a", "Kegeyli", "Mo'ynoq", "Qanliko'l", "Qo'ng'irot", "Qorao'zak", "Shumanay", "Taxiatosh", "Taxtako'pir", "To'rtko'l", "Xo'jayli"]
};

const I18N = {
  uz: {
    loading: "Yuklanmoqda...",
    blockedTitle: "Akkauntingiz bloklangan",
    blockedSub: "Administrator bilan bog'laning.",
    discoverBanner: "O'zbekiston bo'ylab barcha anketalar (Premium tepada)",
    allRegions: "Barcha viloyat / shahar",
    allCities: "Barcha shahar / tuman",
    allGenders: "Jinsi: Barchasi",
    male: "Erkak",
    female: "Ayol",
    goal_marriage: "Oila qurish",
    goal_love: "Sevgisini topish",
    goal_friends: "Do'st topish",
    goal_language: "Til muloqot",
    nav_discover: "Tanishuv",
    nav_likes: "Layk",
    nav_chat: "Chat",
    nav_profile: "Profil",
    nav_premium: "Obuna",
    likesTitle: "Sizga layk bosganlar",
    chatTitle: "Chatlar",
    blockBtn: "Bloklash",
    sendPhoto: "Rasm",
    sendVideo: "10s Video",
    sendVoice: "Ovoz",
    online: "Onlayn",
    lastSeen: "Oxirgi kirish",
    compatibility: "O'zaro moslik",
    skip: "O'tkazish",
    superlike: "Super layk",
    message: "Xabar",
    like: "Layk",
    reportBlock: "Shikoyat / Blok",
    noMoreCards: "Bu filtr bo'yicha boshqa anketalar topilmadi.",
    limitReached: "24 soatlik bepul svayp limiti tugadi! Premium oling.",
    superLimitReached: "24 soatlik super layk limiti tugadi!",
    closedProfileNote: "Yopiq anketa — avval layk yuboring.",
    single: "Bo'ydoq",
    married: "Oilali",
    yes: "Ha",
    no: "Yo'q",
  },
  ru: {
    loading: "Загрузка...",
    blockedTitle: "Ваш аккаунт заблокирован",
    blockedSub: "Свяжитесь с администратором.",
    discoverBanner: "Анкеты по всему Узбекистану (Premium сверху)",
    allRegions: "Все области / города",
    allCities: "Все города / районы",
    allGenders: "Пол: Все",
    male: "Мужчина",
    female: "Женщина",
    goal_marriage: "Создание семьи",
    goal_love: "Найти любовь",
    goal_friends: "Найти друзей",
    goal_language: "Языковое общение",
    nav_discover: "Знакомства",
    nav_likes: "Лайк",
    nav_chat: "Чаты",
    nav_profile: "Профиль",
    nav_premium: "Подписка",
    likesTitle: "Кому вы понравились",
    chatTitle: "Чаты",
    blockBtn: "Заблокировать",
    sendPhoto: "Фото",
    sendVideo: "Видео 10с",
    sendVoice: "Голос",
    online: "Онлайн",
    lastSeen: "Был(а)",
    compatibility: "Совместимость",
    skip: "Пропустить",
    superlike: "Суперлайк",
    message: "Написать",
    like: "Лайк",
    reportBlock: "Жалоба / Блок",
    noMoreCards: "По этому фильтру анкет больше нет.",
    limitReached: "Бесплатный лимит свайпов (24ч) исчерпан! Купите Premium.",
    superLimitReached: "Лимит суперлайков на 24ч исчерпан!",
    closedProfileNote: "Закрытый профиль — сначала отправьте лайк.",
    single: "Холост / Не замужем",
    married: "В браке",
    yes: "Да",
    no: "Нет",
  }
};

function t(key) {
  const l = APP_STATE.lang || 'uz';
  return (I18N[l] && I18N[l][key]) || I18N.uz[key] || key;
}

function isUserPremium(p) {
  if (APP_STATE.settings?.is_everything_free) return true;
  if (!p || !p.is_premium) return false;
  if (!p.premium_until) return true;
  return new Date(p.premium_until) > new Date();
}

function calcCompatibility(me, other) {
  if (!me || !other) return 75;
  let score = 60;
  const myGoals = me.goals || [];
  const otherGoals = other.goals || [];
  const commonGoals = myGoals.filter(g => otherGoals.includes(g));
  score += commonGoals.length * 15;
  const myInt = (me.interests || []).map(x => x.toLowerCase().trim());
  const otherInt = (other.interests || []).map(x => x.toLowerCase().trim());
  const commonInt = myInt.filter(i => i && otherInt.includes(i));
  score += Math.min(commonInt.length * 5, 10);
  if (me.birth_region === other.birth_region) score += 4;
  return Math.min(score, 99);
}

function formatTimeAgo(iso) {
  if (!iso) return '';
  const diffMin = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (diffMin < 5) return t('online');
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
