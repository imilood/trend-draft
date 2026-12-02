import { lang } from './tg';

const en = {
  tabDraft: 'Draft', tabLive: 'Live', tabBoard: 'Board', tabInvite: 'Invite',
  ob1t: 'Predict what will trend', ob1d: 'CoinGecko publishes a list of the coins people are searching for the most. Every day you guess which 3 coins will be on that list tomorrow.',
  ob2t: 'Earn points, not risk', ob2d: 'Free to play. No wallet, no money. Hit a coin = points. Pick a rare coin that others missed = bonus points.',
  ob3t: 'Nobody can cheat', ob3d: 'At 00:00 UTC we lock everyone\'s picks and post a fingerprint of them on Solana. You can verify yours any time.',
  next: 'Next', start: 'Let\'s play', skip: 'Skip',
  draftTitle: 'Tomorrow\'s draft', closesIn: 'Closes in', pick3: 'Pick 3 coins you think will be on the trending list tomorrow',
  slotEmpty: 'Empty', trending: 'Trending now', movers: 'Big movers', top: 'Top coins', search: 'Search', searchPh: 'Search any coin…',
  hint: 'Tip: coins trending now often stay trending, but rare picks earn bonus points.',
  lock: 'Lock in picks', update: 'Update picks', saving: 'Saving…', saved: 'Picks saved! You can change them until the round closes.',
  cardShare: 'Share my sealed draft', pickMore: (n: number) => `Pick ${n} more`,
  rank: 'rank', notTrendingNow: 'not trending now',
  committed: 'Picks fingerprint on Solana', verify: 'Verify my picks', verifying: 'Verifying…', pending: 'Posting to Solana…', simulated: 'Local simulation (no chain)',
  verifyOk: 'Verified in your browser: your picks are inside the committed fingerprint.', verifyBad: 'Verification failed', viewTx: 'View transaction',
  yesterday: 'Latest result', points: 'points', trendedOf: (h: number, n: number) => `${h} of ${n} trended`, streak: (n: number) => `${n}-day streak`, share: 'Share result',
  rare: 'rare pick', perfect: 'Perfect draft', streakBonus: 'Streak bonus', miss: 'Miss',
  liveTitle: 'Today\'s round', locked: 'Locked', yourPicks: 'Your picks', noPicksToday: 'You did not play today\'s round. Draft tomorrow\'s!', crowd: 'Crowd favourites', scoredAt: 'Results arrive just after 00:00 UTC.',
  hitSoFar: 'trending', notYet: 'not yet',
  today: 'Latest day', season: 'Season', noScores: 'No scores yet. The first results arrive after 00:00 UTC.', you: 'you', rankLabel: 'Your season rank', seasonLabel: (n: number, a: string, b: string) => `Season ${n} · ${a} → ${b}`,
  inviteTitle: 'Invite friends', inviteD: (p: number, cap: number) => `Get +${p} season points when a friend plays their first round (up to ${cap} friends).`, invited: 'Friends joined', sendInvite: 'Send invite', copy: 'Copy link', copied: 'Copied!',
  inviteText: 'Pick 3 coins you think will trend on CoinGecko tomorrow. Free to play. Beat me on Trend Draft!',
  players: 'players', dataBy: 'Data by CoinGecko', how: 'How scoring works', howD: '+100 per coin that trends, up to +50 for high rank, up to +50% contrarian bonus for rare picks, +50 perfect draft, +10 per streak day.',
  closed: 'Round closed', err: 'Something went wrong. Try again.', coingeckoDown: 'CoinGecko search is busy, try again in a minute.', loading: 'Loading…', retry: 'Retry', openInTelegram: 'Open this game from Telegram',
};
export type Dict = typeof en;
const fa: Partial<Dict> = {
  tabDraft: 'انتخاب', tabLive: 'امروز', tabBoard: 'جدول', tabInvite: 'دعوت',
  ob1t: 'پیش‌بینی کن چی ترند می‌شه', ob1d: 'کوین‌گکو فهرستی از پرجستجوترین کوین‌ها منتشر می‌کند. هر روز حدس بزن فردا کدام ۳ کوین در این فهرست هستند.',
  ob2t: 'امتیاز بگیر، ریسک نکن', ob2d: 'رایگان است. بدون کیف پول و پول. هر کوین درست = امتیاز. انتخاب کوین کمتر دیده‌شده = امتیاز اضافه.',
  ob3t: 'تقلب ممکن نیست', ob3d: 'ساعت ۰۰:۰۰ UTC انتخاب‌ها قفل می‌شود و اثر انگشتشان روی سولانا ثبت می‌شود. هر وقت خواستی خودت بررسی کن.',
  next: 'بعدی', start: 'شروع', skip: 'رد کردن',
  draftTitle: 'انتخاب‌های فردا', closesIn: 'بسته می‌شود تا', pick3: '۳ کوینی که فکر می‌کنی فردا ترند می‌شوند را انتخاب کن',
  slotEmpty: 'خالی', trending: 'ترند الان', movers: 'بیشترین تغییر', top: 'برترین‌ها', search: 'جستجو', searchPh: 'جستجوی هر کوین…',
  hint: 'نکته: کوین‌های ترند معمولاً ترند می‌مانند، ولی انتخاب‌های نادر امتیاز اضافه دارند.',
  lock: 'قفل کردن انتخاب‌ها', update: 'ویرایش انتخاب‌ها', saving: 'در حال ذخیره…', saved: 'ذخیره شد! تا بسته‌شدن دور می‌توانی عوضش کنی.', cardShare: 'اشتراک انتخاب مهرشده', pickMore: (n: number) => `${n} انتخاب دیگر`,
  rank: 'رتبه', notTrendingNow: 'الان ترند نیست',
  committed: 'اثر انگشت انتخاب‌ها روی سولانا', verify: 'بررسی انتخاب‌های من', verifying: 'در حال بررسی…', pending: 'در حال ثبت روی سولانا…', simulated: 'شبیه‌سازی محلی',
  verifyOk: 'در مرورگر خودت تأیید شد: انتخاب‌هایت داخل اثر انگشت ثبت‌شده هستند.', verifyBad: 'بررسی ناموفق بود', viewTx: 'مشاهده تراکنش',
  yesterday: 'آخرین نتیجه', points: 'امتیاز', trendedOf: (h: number, n: number) => `${h} از ${n} ترند شد`, streak: (n: number) => `${n} روز پیاپی`, share: 'اشتراک نتیجه',
  rare: 'انتخاب نادر', perfect: 'انتخاب کامل', streakBonus: 'پاداش پیاپی', miss: 'خطا',
  liveTitle: 'دور امروز', locked: 'قفل شده', yourPicks: 'انتخاب‌های تو', noPicksToday: 'امروز بازی نکردی. برای فردا انتخاب کن!', crowd: 'محبوب‌ترین‌ها', scoredAt: 'نتایج کمی بعد از ۰۰:۰۰ UTC می‌آید.', hitSoFar: 'ترند', notYet: 'هنوز نه',
  today: 'آخرین روز', season: 'فصل', noScores: 'هنوز امتیازی نیست. اولین نتایج بعد از ۰۰:۰۰ UTC می‌آید.', you: 'تو', rankLabel: 'رتبه فصل تو',
  inviteTitle: 'دعوت از دوستان', inviteD: (p: number, cap: number) => `وقتی دوستت اولین دورش را بازی کند +${p} امتیاز فصل می‌گیری (تا ${cap} نفر).`, invited: 'دوستان پیوسته', sendInvite: 'ارسال دعوت', copy: 'کپی لینک', copied: 'کپی شد!',
  inviteText: '۳ کوینی که فکر می‌کنی فردا در کوین‌گکو ترند می‌شوند را انتخاب کن. رایگان! در Trend Draft ببرم‌ات.',
  players: 'بازیکن', how: 'امتیازدهی چطوره؟', howD: '+۱۰۰ برای هر کوین ترند، تا +۵۰ برای رتبه بالا، تا +۵۰٪ پاداش انتخاب نادر، +۵۰ انتخاب کامل، +۱۰ برای هر روز پیاپی.',
  closed: 'دور بسته شد', err: 'مشکلی پیش آمد. دوباره تلاش کن.', loading: 'در حال بارگذاری…', retry: 'تلاش دوباره',
};
const hy: Partial<Dict> = {
  tabDraft: 'Ընտրություն', tabLive: 'Այսօր', tabBoard: 'Աղյուսակ', tabInvite: 'Հրավեր',
  ob1t: 'Կանխատեսիր՝ ինչ կդառնա թրենդ', ob1d: 'CoinGecko-ն հրապարակում է ամենաշատ փնտրվող մետաղադրամների ցանկը։ Ամեն օր գուշակիր՝ որ 3 մետաղադրամը վաղը կլինի այդ ցանկում։',
  ob2t: 'Միավորներ, ոչ թե ռիսկ', ob2d: 'Անվճար է։ Ո՛չ դրամապանակ, ո՛չ փող։ Ճիշտ գուշակում՝ միավորներ։ Հազվադեպ ընտրություն՝ բոնուս։',
  ob3t: 'Խաբել հնարավոր չէ', ob3d: '00:00 UTC-ին բոլոր ընտրությունները կողպվում են, և դրանց մատնահետքը գրանցվում է Solana-ում։ Կարող ես ստուգել ցանկացած պահի։',
  next: 'Հաջորդը', start: 'Սկսել', skip: 'Բաց թողնել',
  draftTitle: 'Վաղվա ընտրությունը', closesIn: 'Փակվում է', pick3: 'Ընտրիր 3 մետաղադրամ, որոնք վաղը կլինեն թրենդային ցանկում',
  slotEmpty: 'Դատարկ', trending: 'Հիմա թրենդում', movers: 'Մեծ փոփոխություն', top: 'Թոփ', search: 'Որոնում', searchPh: 'Փնտրել մետաղադրամ…',
  lock: 'Կողպել ընտրությունը', update: 'Թարմացնել', saving: 'Պահպանվում է…', saved: 'Պահպանվեց։ Կարող ես փոխել մինչև փակվելը։', cardShare: 'Կիսվել կնքված ընտրությամբ', pickMore: (n: number) => `Ընտրիր ևս ${n}`,
  committed: 'Ընտրությունների մատնահետքը Solana-ում', verify: 'Ստուգել իմ ընտրությունը', verifying: 'Ստուգվում է…', pending: 'Գրանցվում է Solana-ում…', verifyOk: 'Ստուգված է քո բրաուզերում։', verifyBad: 'Ստուգումը ձախողվեց', viewTx: 'Տեսնել գործարքը',
  yesterday: 'Վերջին արդյունքը', points: 'միավոր', trendedOf: (h: number, n: number) => `${h}/${n} թրենդում էր`, streak: (n: number) => `${n} օր անընդմեջ`, share: 'Կիսվել արդյունքով',
  liveTitle: 'Այսօրվա փուլը', locked: 'Կողպված', yourPicks: 'Քո ընտրությունը', noPicksToday: 'Այսօր չխաղացիր։ Ընտրիր վաղվա համար։', crowd: 'Սիրված ընտրություններ',
  today: 'Վերջին օրը', season: 'Սեզոն', noScores: 'Դեռ միավորներ չկան։', you: 'դու', rankLabel: 'Քո դիրքը սեզոնում',
  inviteTitle: 'Հրավիրիր ընկերների', invited: 'Միացած ընկերներ', sendInvite: 'Ուղարկել հրավեր', copy: 'Պատճենել հղումը', copied: 'Պատճենվեց',
  inviteText: 'Ընտրիր 3 մետաղադրամ, որոնք վաղը կլինեն CoinGecko-ի թրենդում։ Անվճար է։ Հաղթի՛ր ինձ Trend Draft-ում։',
  players: 'խաղացող', closed: 'Փուլը փակ է', err: 'Սխալ առաջացավ։ Փորձիր նորից։', loading: 'Բեռնվում է…', retry: 'Կրկին',
};
const code = lang.slice(0, 2).toLowerCase();
export const dir = code === 'fa' || code === 'ar' ? 'rtl' : 'ltr';
export const t: Dict = { ...en, ...(code === 'fa' ? fa : code === 'hy' ? hy : {}) };
document.documentElement.dir = dir;
document.documentElement.lang = code;
