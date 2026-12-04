/**
 * Smart Real-Time Multi-Device Cloud Engine for Sola Barbershop:
 * - Mode A (Node.js Backend): Uses real Express server API when running on Node/Render/VPS.
 * - Mode B (GitHub Pages Static Hosting): Uses a LIVE SHARED CLOUD DATABASE + REAL-TIME PUSH STREAM
 *   across ALL phones & computers worldwide!
 *   -> Permanent Unlimited Cloud JSON Store (api.telegra.ph zero-preflight CORS `*`, up to 64KB UTF-8 JSON, no 50-req/day cap)
 *   -> Live Sub-Second Push Stream & Event Log (ntfy.sh SSE + 12h poll, CORS `*`)
 *   -> When Customer #1 books 15:00 on Phone 1, Customer #2 on Phone 2 IMMEDIATELY sees 15:00 marked
 *      as "محجوز / Réservé", cannot double-book 15:00, sees the live "زبون حجزوا قبلك" counter increment,
 *      and the Admin Dashboard sees all bookings, cancellations, orders, products & settings across all devices!
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'sola_static_db_v5';

  // Permanent Shared Cloud JSON Store (Zero-preflight CORS `*`, permanent storage, high rate-limit)
  const CLOUD_STORE_TOKEN = '4928d7514e76748325ee18c877e42d321025509e229cb46aea3ece49940d';
  const CLOUD_STORE_PATH = 'sola-tanger-cloud-store-prod-v1-12-02';
  const CLOUD_GET_URL = `https://api.telegra.ph/getPage/${CLOUD_STORE_PATH}?return_content=true`;
  const CLOUD_SAVE_URL = `https://api.telegra.ph/editPage/${CLOUD_STORE_PATH}`;

  // Live Sub-Second Push Stream & Event Log (Zero-preflight CORS `*`)
  const NTFY_TOPIC = 'sola_barbershop_tanger_live_sync_948275_v5';
  const NTFY_BASE_URL = `https://ntfy.sh/${NTFY_TOPIC}`;

  const origFetch = window.fetch.bind(window);
  let backendMode = null; // null = unknown, 'server' = Node active, 'static' = GitHub Pages Cloud Sync mode
  let lastCloudSyncAt = 0;
  let syncInFlight = null;
  let realtimeListenerStarted = false;

  function getMoroccoDate() {
    const now = new Date();
    const utc = now.getTime() + now.getTimezoneOffset() * 60000;
    return new Date(utc + 3600000);
  }

  function getTodayStr() {
    const ma = getMoroccoDate();
    return `${ma.getFullYear()}-${String(ma.getMonth() + 1).padStart(2, '0')}-${String(ma.getDate()).padStart(2, '0')}`;
  }

  function getDefaultStaticDB() {
    return {
      adminUser: 'admin',
      adminPass: 'sola2026',
      token: 'static_admin_session_token',
      updatedAt: 0,
      catalogUpdatedAt: 0,
      deletedBookingIds: [],
      deletedOrderIds: [],
      settings: {
        salonName: 'SOLA BARBERSHOP',
        phoneDisplay: '+212 715-962484',
        whatsappNumber: '212715962484',
        instagramUrl: 'https://www.instagram.com/barbershopsola',
        instagramHandle: '@barbershopsola',
        mapCoords: '35.758891,-5.848048',
        baseHistoricalClients: 0,
        bookingEnabled: true,
        telegramEnabled: true,
        telegramBotToken: '',
        telegramChatId: '',
        blockedDates: [],
        heroBadgeAr: 'طنجة • الفخامة في أدق التفاصيل',
        heroTitleStartAr: 'أسلوبك يبدأ من',
        heroSubtitleAr: 'تجربة حلاقة وعناية رجالية استثنائية تجمع بين الحرفية العالية، الأجواء الراقية، والحجز الفوري بالوقت الحقيقي.',
        storeTitleAr: 'متجر منتوجات Sola Barbershop',
        storeSubtitleAr: 'منتوجات أصلية مختارة بعناية للحفاظ على أناقة شعرك، لحيتك، وبشرتك كل يوم في المنزل.',
        heroImage: 'hero-salon.jpg',
        vibeCards: [
          { image: 'hero-salon.jpg', titleAr: 'تصميم ملكي فاخر', descAr: 'ديكور عصري بلمسات ذهبية وكراسي حلاقة مريحة تمنحك الاسترخاء التام.' },
          { image: 'vibe-1.jpg', titleAr: 'دقة واحترافية عالية', descAr: 'أحدث معدات الحلاقة والتدريج مع تعقيم كامل للأدوات قبل كل زبون.' },
          { image: 'vibe-2.jpg', titleAr: 'طقوس الفوطة الساخنة', descAr: 'عناية كلاسيكية باللحية بالبخار والزيوت المغربية الطبيعية المهدئة.' },
          { image: 'vibe-3.jpg', titleAr: 'تنظيف وعناية بالبشرة', descAr: 'أجهزة بخار وأقنعة نقية لتجديد نضارة الوجه وإزالة الإرهاق.' }
        ],
        faqItems: [
          { qAr: 'كيف أؤكد موعدي عند الوصول إلى الصالون؟', aAr: 'بمجرد تسجيل حجزك في الموقع تنبثق لك بطاقة تذكرة الحجز وبها رقم الموعد. فقط التقط لها لقطة شاشة (Screenshot) وأظهرها للحلاق عند وصولك.' },
          { qAr: 'هل يمكنني اختيار أكثر من خدمة في حجز واحد؟', aAr: 'نعم بالتأكيد! يمكنك جمع حلاقة الرأس، حلاقة اللحية، تنظيف البشرة، التعديل، أو بروتين الشعر في نفس الحجز وسيحسب الموقع السعر تلقائياً.' },
          { qAr: 'ماذا أفعل إذا أردت إلغاء الحجز أو تغيير وقتي؟', aAr: 'توجه إلى قسم "إلغاء الحجز" في الموقع، أدخل رقم هاتفك أو كود الحجز (SOLA-XXXX) واضغط إلغاء مجاناً، ثم يمكنك اختيار موعد جديد يناسبك.' },
          { qAr: 'هل الدفع يتم عبر الإنترنت أم في الصالون؟', aAr: 'الحجز عبر الموقع مجاني تماماً بدون بطاقة بنكية، والدفع يتم مباشرة في الصالون بعد انتهاء خدمتك ورضاك التام.' },
          { qAr: 'كيف أستلم منتوجات متجر الصالون؟', aAr: 'يمكنك طلب المنتوجات من المتجر واستلامها مباشرة عند زيارتك للصالون في طنجة أو التنسيق عبر واتساب للتوصيل.' }
        ],
        workingHours: [
          { key: 'mon', dayAr: 'الإثنين', dayFr: 'Lundi', dayMa: 'Tnin', hoursAr: '11:00 صباحاً — 10:00 ليلاً', hoursFr: '11h00 — 22h00', hoursMa: '11:00 Sba7 — 22:00 Lil', isOpen: true },
          { key: 'tue', dayAr: 'الثلاثاء', dayFr: 'Mardi', dayMa: 'Tlat', hoursAr: '11:00 صباحاً — 10:00 ليلاً', hoursFr: '11h00 — 22h00', hoursMa: '11:00 Sba7 — 22:00 Lil', isOpen: true },
          { key: 'wed', dayAr: 'الأربعاء', dayFr: 'Mercredi', dayMa: 'Larb3', hoursAr: '11:00 صباحاً — 10:00 ليلاً', hoursFr: '11h00 — 22h00', hoursMa: '11:00 Sba7 — 22:00 Lil', isOpen: true },
          { key: 'thu', dayAr: 'الخميس', dayFr: 'Jeudi', dayMa: 'Lkhmis', hoursAr: '11:00 صباحاً — 10:00 ليلاً', hoursFr: '11h00 — 22h00', hoursMa: '11:00 Sba7 — 22:00 Lil', isOpen: true },
          { key: 'fri', dayAr: 'الجمعة', dayFr: 'Vendredi', dayMa: 'Jem3a', hoursAr: '11:00 صباحاً — 10:00 ليلاً', hoursFr: '11h00 — 22h00', hoursMa: '11:00 Sba7 — 22:00 Lil', isOpen: true },
          { key: 'sat', dayAr: 'السبت', dayFr: 'Samedi', dayMa: 'Sebt', hoursAr: '11:00 صباحاً — 10:00 ليلاً', hoursFr: '11h00 — 22h00', hoursMa: '11:00 Sba7 — 22:00 Lil', isOpen: true },
          { key: 'sun', dayAr: 'الأحد', dayFr: 'Dimanche', dayMa: 'L7ed', hoursAr: '11:00 صباحاً — 10:00 ليلاً', hoursFr: '11h00 — 22h00', hoursMa: '11:00 Sba7 — 22:00 Lil', isOpen: true }
        ]
      },
      services: [
        { id: 'haircut', icon: '✂️', price: 70, durationMin: 35, active: true, nameAr: 'حلاقة رأس', nameFr: 'Coupe de Cheveux', nameMa: '7sana d Ras', descAr: 'قص وتدريج احترافي يناسب ملامح وجهك مع غسيل وتصفيف عصري', descFr: 'Coupe sur mesure, dégradé de précision, shampoing relaxant et coiffage', descMa: 'Dégradé wla coupe 3la 7sab wejhek m3a ghsil d cha3r w brushing pro' },
        { id: 'beard', icon: '🪒', price: 45, durationMin: 30, active: true, nameAr: 'حلاقة لحية', nameFr: 'Taille de Barbe', nameMa: '7sana d L7ya', descAr: 'تحديد وتنعيم اللحية بالبخار الدافئ والفوطة الساخنة وزيوت طبيعية', descFr: 'Traçage précis au rasoir, serviette chaude à la vapeur et huile nourrissante', descMa: 'T7did w traçage m9ad b lmos, fouta skhouna b lbokhar w zit tabi3i' },
        { id: 'facial', icon: '✨', price: 90, durationMin: 40, active: true, nameAr: 'تنظيف بشرة', nameFr: 'Soin du Visage', nameMa: 'Tandif Lbachra', descAr: 'تنظيف عميق بالبخار، إزالة الرؤوس السوداء، قناع الفحم وترطيب منعش', descFr: 'Nettoyage profond vapeur, extraction points noirs, masque charbon & hydratation', descMa: 'Nettoyage 3ami9 b lbokhar, t7yad les points noirs, masque k7el w tartib' },
        { id: 'trim', icon: '📐', price: 40, durationMin: 30, active: true, nameAr: 'تعديل وتحديد', nameFr: 'Contours & Finition', nameMa: 'Ta3dil & Traçage', descAr: 'تعديل دقيق لأطراف الشعر واللحية وترتيب المظهر السريع بأعلى إتقان', descFr: 'Retouche rapide et nette des contours cheveux et barbe pour un look impeccable', descMa: 'Ta3dil khfif w m9ad l jnab cha3r w l7ya bach tb9a dayman n9i w frais' },
        { id: 'protein', icon: '💎', price: 250, durationMin: 45, active: true, nameAr: 'بروتين الشعر', nameFr: 'Protéine Capillaire', nameMa: 'Protéine d Cha3r', descAr: 'جلسة معالجة وتنعيم وتغذية الشعر بالبروتين الأصلي للمعان وانسيابية تدوم', descFr: 'Soin lissant et réparateur intense à la protéine pour des cheveux souples et brillants', descMa: 'Soin d protéine asli kayrطب cha3r w kay3tih lam3an w rtoubiya katdoum' }
      ],
      products: [
        { id: 'p_pomade', price: 120, stock: 25, active: true, image: './images/prod-pomade.jpg', tagAr: 'الأكثر مبيعاً', tagFr: 'Best-Seller', tagMa: 'Top Mabi3at', nameAr: 'واكس وبوماد Sola المطفي (Matte Clay)', nameFr: 'Cire Coiffante Matte Clay Sola', nameMa: 'Cire & Pomade Matte Clay Sola', descAr: 'ثبات قوي ومظهر طبيعي غير لامع يدوم طوال اليوم برائحة رجالية فاخرة.', descFr: 'Fixation forte et fini mat naturel longue durée au parfum masculin raffiné.', descMa: 'Katched cha3r mzyan بلا لمعان زايد وبريحة رجالية واعرة كتبقى النهار كامل.' },
        { id: 'p_beardoil', price: 140, stock: 18, active: true, image: './images/prod-beardoil.jpg', tagAr: 'طبيعي 100%', tagFr: '100% Argan Pur', tagMa: '100% Tabi3i', nameAr: 'زيت الأركان المغربي الملكي للحية', nameFr: 'Huile à Barbe Royale à l’Argan', nameMa: 'Zit Argan Malaki l L7ya', descAr: 'ينعم اللحية، يمنع الحكة والتقصف، ويمنحها لمعاناً صحياً وعطراً خشبياً دافئاً.', descFr: 'Adoucit, nourrit en profondeur et parfume délicatement votre barbe.', descMa: 'Kayrteb l7ya, kay7iyed l7ekka w kay3tiha ri7a w mander n9i بزاف.' },
        { id: 'p_protein', price: 190, stock: 12, active: true, image: './images/prod-protein.jpg', tagAr: 'عناية احترافية', tagFr: 'Soin Pro', tagMa: '3inaya Pro', nameAr: 'سيروم البروتين والكيراتين المغذي للشعر', nameFr: 'Sérum Capillaire Protéine & Kératine', nameMa: 'Sérum Protéine & Kératine d Cha3r', descAr: 'يحافظ على نتائج جلسة البروتين ويحمي الشعر من الجفاف والحرارة.', descFr: 'Prolonge l’effet du soin protéine, protège et fait briller les cheveux.', descMa: 'Kay7afed 3la cha3rek men ba3d lprotéine w kay7mih men chmch w nchoufiya.' },
        { id: 'p_scrub', price: 110, stock: 20, active: true, image: './images/prod-facescrub.jpg', tagAr: 'نضارة الوجه', tagFr: 'Purifiant', tagMa: 'Safa2 Lwejh', nameAr: 'غسول ومقشر الفحم النشط للبشرة', nameFr: 'Nettoyant & Gommage Visage au Charbon', nameMa: 'Ghasoul w Gommage d Lfa7m l Lbachra', descAr: 'ينظف المسام بعمق ويزيل الدهون الزائدة والرؤوس السوداء لبشرة صافية.', descFr: 'Désincruste les pores, élimine l’excès de sébum et ravive le teint.', descMa: 'Kayn9i lmasam men l3om9 w kay7iyed les points noirs w dhouniyat.' },
        { id: 'p_pack', price: 480, stock: 10, active: true, image: './images/products-collection.jpg', tagAr: 'توفير خاص VIP', tagFr: 'Pack VIP', tagMa: 'Pack VIP', nameAr: 'المجموعة الكاملة للعناية الرجالية (4 منتوجات)', nameFr: 'Coffret Complet Sola Grooming (4 Produits)', nameMa: 'Pack Kamel Sola Grooming (4 Mantoujat)', descAr: 'احصل على البوماد + زيت اللحية + سيروم البروتين + غسول الفحم بسعر تفضيلي.', descFr: 'Cire Matte + Huile Barbe + Sérum Protéine + Soin Charbon à tarif avantageux.', descMa: 'Khod Cire + Zit L7ya + Sérum Protéine + Ghasoul Lfa7m b taman mna9ess!' }
      ],
      bookings: [],
      orders: []
    };
  }

  function loadLocalDB() {
    const defaults = getDefaultStaticDB();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...defaults,
          ...parsed,
          settings: { ...defaults.settings, ...(parsed.settings || {}) },
          deletedBookingIds: Array.isArray(parsed.deletedBookingIds) ? parsed.deletedBookingIds : [],
          deletedOrderIds: Array.isArray(parsed.deletedOrderIds) ? parsed.deletedOrderIds : [],
          bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
          orders: Array.isArray(parsed.orders) ? parsed.orders : []
        };
      }
    } catch (_) {}
    saveLocalDB(defaults);
    return defaults;
  }

  function saveLocalDB(db) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (_) {}
  }

  // Merge bookings/orders from two sources without losing any client's booking or cancellation
  function mergeRecordsById(localArr, remoteArr, deletedSet) {
    const map = new Map();
    const statusPriority = { cancelled: 3, completed: 2, delivered: 2, confirmed: 1, pending: 1 };

    [...(remoteArr || []), ...(localArr || [])].forEach(item => {
      if (!item || !item.id || deletedSet.has(item.id)) return;
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, { ...item });
      } else {
        const exUpdated = Number(existing.updatedAtMs) || 0;
        const itUpdated = Number(item.updatedAtMs) || 0;
        const maxNotified = Math.max(Number(existing.notifiedAtMs) || 0, Number(item.notifiedAtMs) || 0);
        let merged = existing;
        if (itUpdated > exUpdated) {
          merged = { ...existing, ...item };
        } else if (itUpdated === exUpdated) {
          const exPrio = statusPriority[existing.status] || 0;
          const itPrio = statusPriority[item.status] || 0;
          merged = itPrio >= exPrio ? { ...existing, ...item } : { ...item, ...existing };
        } else {
          merged = { ...item, ...existing };
        }
        if (maxNotified > 0) merged.notifiedAtMs = maxNotified;
        map.set(item.id, merged);
      }
    });

    return Array.from(map.values()).sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );
  }

  function applyRealtimeEvent(db, ev) {
    if (!ev || typeof ev !== 'object') return false;
    let changed = false;

    if (ev.op === 'BOOKING_UPSERT' && ev.booking && ev.booking.id) {
      if (!(db.deletedBookingIds || []).includes(ev.booking.id)) {
        const idx = db.bookings.findIndex(b => b.id === ev.booking.id);
        const prevNotified = idx !== -1 ? Number(db.bookings[idx].notifiedAtMs) || 0 : 0;
        const incomingNotified = Number(ev.booking.notifiedAtMs || ev.booking.callAlertNow) || 0;
        if (idx === -1) {
          db.bookings.push(ev.booking);
          changed = true;
        } else {
          const curTs = Number(db.bookings[idx].updatedAtMs) || 0;
          const incomingTs = Number(ev.booking.updatedAtMs) || Date.now();
          if (incomingTs >= curTs || ev.booking.status !== db.bookings[idx].status || incomingNotified > prevNotified) {
            const mergedBk = { ...db.bookings[idx], ...ev.booking };
            if (Math.max(prevNotified, incomingNotified) > 0) {
              mergedBk.notifiedAtMs = Math.max(prevNotified, incomingNotified);
            }
            db.bookings[idx] = mergedBk;
            changed = true;
          }
        }
        // Only dispatch instant live call alert if this notification happened within the last 5 minutes!
        if ((ev.op === 'CLIENT_CALL_ALERT' || ev.booking.callAlertNow) && Date.now() - incomingNotified < 5 * 60 * 1000) {
          try {
            window.dispatchEvent(new CustomEvent('sola:client-call-alert', { detail: ev.booking }));
          } catch (_) {}
        }
      }
    } else if (ev.op === 'BOOKING_DELETE' && ev.id) {
      if (!db.deletedBookingIds.includes(ev.id)) db.deletedBookingIds.push(ev.id);
      const before = db.bookings.length;
      db.bookings = db.bookings.filter(b => b.id !== ev.id);
      if (db.bookings.length !== before) changed = true;
    } else if (ev.op === 'ORDER_UPSERT' && ev.order && ev.order.id) {
      if (!(db.deletedOrderIds || []).includes(ev.order.id)) {
        const idx = db.orders.findIndex(o => o.id === ev.order.id);
        if (idx === -1) {
          db.orders.push(ev.order);
          changed = true;
        } else {
          db.orders[idx] = { ...db.orders[idx], ...ev.order };
          changed = true;
        }
      }
    } else if (ev.op === 'ORDER_DELETE' && ev.id) {
      if (!db.deletedOrderIds.includes(ev.id)) db.deletedOrderIds.push(ev.id);
      db.orders = db.orders.filter(o => o.id !== ev.id);
      changed = true;
    } else if (ev.op === 'CATALOG_SYNC') {
      if (ev.settings) {
        db.settings = { ...db.settings, ...ev.settings };
        changed = true;
      }
      if (Array.isArray(ev.services) && ev.services.length > 0) {
        db.services = ev.services;
        changed = true;
      }
      if (Array.isArray(ev.products)) {
        db.products = ev.products;
        changed = true;
      }
    }

    return changed;
  }

  // Pull shared cloud state from BOTH Permanent Cloud Store AND ntfy event log in parallel
  async function pullSharedCloudState(force = false) {
    const now = Date.now();
    if (!force && now - lastCloudSyncAt < 2000) {
      return loadLocalDB();
    }
    if (syncInFlight) return syncInFlight;

    syncInFlight = (async () => {
      const db = loadLocalDB();
      let modified = false;

      const [cloudRes, ntfyRes] = await Promise.allSettled([
        origFetch(`${CLOUD_GET_URL}&_t=${now}`, { method: 'GET', cache: 'no-store' }),
        origFetch(`${NTFY_BASE_URL}/json?poll=1&since=12h&_t=${now}`, { method: 'GET', cache: 'no-store' })
      ]);

      // 1. Merge permanent Cloud JSON Store
      if (cloudRes.status === 'fulfilled' && cloudRes.value.ok) {
        try {
          const pageJson = await cloudRes.value.json();
          const rawStr =
            pageJson &&
            pageJson.ok &&
            pageJson.result &&
            Array.isArray(pageJson.result.content) &&
            pageJson.result.content[0] &&
            Array.isArray(pageJson.result.content[0].children)
              ? pageJson.result.content[0].children[0]
              : null;

          if (rawStr) {
            const remote = JSON.parse(rawStr);
            const delBk = new Set([...(db.deletedBookingIds || []), ...(remote.deletedBookingIds || [])]);
            const delOrd = new Set([...(db.deletedOrderIds || []), ...(remote.deletedOrderIds || [])]);
            db.deletedBookingIds = Array.from(delBk);
            db.deletedOrderIds = Array.from(delOrd);

            if (Array.isArray(remote.bookings)) {
              db.bookings = mergeRecordsById(db.bookings, remote.bookings, delBk);
              modified = true;
            }
            if (Array.isArray(remote.orders)) {
              db.orders = mergeRecordsById(db.orders, remote.orders, delOrd);
              modified = true;
            }

            const remoteCatalogTs = Number(remote.catalogUpdatedAt) || 0;
            const localCatalogTs = Number(db.catalogUpdatedAt) || 0;
            if (remoteCatalogTs > localCatalogTs) {
              if (remote.settings) db.settings = { ...db.settings, ...remote.settings };
              if (Array.isArray(remote.services)) db.services = remote.services;
              if (Array.isArray(remote.products)) db.products = remote.products;
              if (remote.adminUser) db.adminUser = remote.adminUser;
              if (remote.adminPass) db.adminPass = remote.adminPass;
              db.catalogUpdatedAt = remoteCatalogTs;
              modified = true;
            }
          }
        } catch (_) {}
      }

      // 2. Replay real-time ntfy event log so simultaneous sub-second actions across phones never collide
      if (ntfyRes.status === 'fulfilled' && ntfyRes.value.ok) {
        try {
          const text = await ntfyRes.value.text();
          const lines = text.split('\n').filter(Boolean);
          for (const line of lines) {
            try {
              const wrapper = JSON.parse(line);
              if (wrapper.event === 'message' && wrapper.message) {
                const ev = JSON.parse(wrapper.message);
                if (applyRealtimeEvent(db, ev)) modified = true;
              }
            } catch (_) {}
          }
        } catch (_) {}
      }

      if (modified) {
        saveLocalDB(db);
      }
      lastCloudSyncAt = Date.now();
      syncInFlight = null;
      return db;
    })();

    return syncInFlight;
  }

  // Upload an embedded data-URI image (>3KB) to its own dedicated permanent Telegraph page using FormData (multipart/form-data)
  // NOTE: FormData avoids URL-encoding `+` & `/` so 50KB base64 stays 50KB (never exceeds Nginx body limit) and NEVER triggers CORS preflight!
  async function offloadDataUriToCloudRef(imgStr, label) {
    const s = String(imgStr || '').trim();
    if (!s.startsWith('data:image/') || s.length < 3000) return s;

    // 1. Primary Cloud Image Store: api.telegra.ph/createPage via multipart FormData
    try {
      const fd = new FormData();
      fd.append('access_token', CLOUD_STORE_TOKEN);
      fd.append('title', (label || 'sola_media') + '_' + Date.now());
      fd.append('content', JSON.stringify([{ tag: 'p', children: [s] }]));
      fd.append('return_content', 'false');

      const res = await origFetch('https://api.telegra.ph/createPage', {
        method: 'POST',
        body: fd
      });
      if (res.ok) {
        const j = await res.json();
        if (j && j.ok && j.result && j.result.path) {
          try {
            localStorage.setItem('sola_img_cache_' + j.result.path, s);
          } catch (_) {}
          return 'tgimg:' + j.result.path;
        }
      }
    } catch (_) {}

    // 2. If offline or cloud unreachable, NEVER reset to default pomade — preserve the Admin's actual uploaded image!
    return s;
  }

  // Save merged DB snapshot to Permanent Cloud Store (up to 64KB UTF-8 JSON, zero CORS preflight via FormData) + broadcast live via ntfy
  async function pushCloudStateAndBroadcast(db, realtimeEvent) {
    const hasCustomCatalog = Number(db.catalogUpdatedAt) > 0;

    if (hasCustomCatalog) {
      // Automatically offload any newly uploaded base64 images (products, hero, vibe gallery) into permanent `tgimg:<path>` cloud refs!
      if (db.settings && String(db.settings.heroImage || '').startsWith('data:image/')) {
        db.settings.heroImage = await offloadDataUriToCloudRef(db.settings.heroImage, 'sola_hero_img');
      }
      if (db.settings && Array.isArray(db.settings.vibeCards)) {
        for (let i = 0; i < db.settings.vibeCards.length; i++) {
          const vc = db.settings.vibeCards[i];
          if (vc && String(vc.image || '').startsWith('data:image/')) {
            vc.image = await offloadDataUriToCloudRef(vc.image, `sola_vibe_${i}`);
          }
        }
      }
      if (Array.isArray(db.products)) {
        for (let i = 0; i < db.products.length; i++) {
          const p = db.products[i];
          if (p && String(p.image || '').startsWith('data:image/')) {
            p.image = await offloadDataUriToCloudRef(p.image, `sola_prod_${p.id}`);
          }
        }
      }
    }

    saveLocalDB(db);

    const cloudSnapshot = {
      updatedAt: Date.now(),
      catalogUpdatedAt: db.catalogUpdatedAt || 0,
      adminUser: db.adminUser,
      adminPass: db.adminPass,
      deletedBookingIds: (db.deletedBookingIds || []).slice(-200),
      deletedOrderIds: (db.deletedOrderIds || []).slice(-200),
      bookings: (db.bookings || []).slice(-250),
      orders: (db.orders || []).slice(-100)
    };

    if (hasCustomCatalog) {
      cloudSnapshot.settings = db.settings;
      cloudSnapshot.services = db.services;
      cloudSnapshot.products = db.products;
    }

    const fdSnap = new FormData();
    fdSnap.append('access_token', CLOUD_STORE_TOKEN);
    fdSnap.append('title', 'sola_tanger_cloud_store_prod_v1');
    fdSnap.append('content', JSON.stringify([{ tag: 'p', children: [JSON.stringify(cloudSnapshot)] }]));
    fdSnap.append('return_content', 'false');

    const tasks = [
      origFetch(CLOUD_SAVE_URL, {
        method: 'POST',
        body: fdSnap
      }).catch(() => null)
    ];

    if (realtimeEvent) {
      // Ensure realtimeEvent uses the compact offloaded `tgimg:...` refs from db!
      let safeEvent = { ...realtimeEvent };
      if (safeEvent.products) safeEvent.products = db.products;
      if (safeEvent.settings) safeEvent.settings = db.settings;
      tasks.push(
        origFetch(NTFY_BASE_URL, {
          method: 'POST',
          body: JSON.stringify(safeEvent)
        }).catch(() => null)
      );
    }

    await Promise.allSettled(tasks);
    lastCloudSyncAt = Date.now();
  }

  // Open a live EventSource stream (with automatic reconnect) so Customer #2's open screen updates within <1s!
  function startRealtimePushStream() {
    if (realtimeListenerStarted || typeof window.EventSource === 'undefined') return;
    realtimeListenerStarted = true;

    const connectSse = () => {
      try {
        const es = new EventSource(`${NTFY_BASE_URL}/sse`);
        es.onmessage = e => {
          try {
            const wrapper = JSON.parse(e.data);
            const msgStr = wrapper && wrapper.message ? wrapper.message : e.data;
            const ev = JSON.parse(msgStr);
            const db = loadLocalDB();
            if (applyRealtimeEvent(db, ev)) {
              saveLocalDB(db);
              window.dispatchEvent(new CustomEvent('sola:cloud-sync-updated'));
            }
          } catch (_) {}
        };
        es.onerror = () => {
          try { es.close(); } catch (_) {}
          setTimeout(connectSse, 4000);
        };
      } catch (_) {
        setTimeout(connectSse, 6000);
      }
    };
    connectSse();
  }

  function jsonRes(obj, status = 200) {
    return new Response(JSON.stringify(obj), {
      status,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  function normPhone(p) {
    return String(p || '').replace(/[\s\-().+]/g, '').slice(-9);
  }

  function formatWaLinkFromPhone(rawPhone) {
    const digits = String(rawPhone || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.startsWith('0') && digits.length >= 10) return 'https://wa.me/212' + digits.slice(1);
    if (digits.startsWith('212')) return 'https://wa.me/' + digits;
    return 'https://wa.me/' + digits;
  }

  // Send instant rich notification to Owner's Telegram Bot (works 100% directly from GitHub Pages with CORS `*`!)
  async function sendTelegramNotification(db, messageText) {
    const s = (db && db.settings) || {};
    if (s.telegramEnabled === false) return false;
    const token = String(s.telegramBotToken || '').trim();
    const chatId = String(s.telegramChatId || '').trim();
    if (!token || !chatId) return false;

    try {
      const fd = new FormData();
      fd.append('chat_id', chatId);
      fd.append('text', messageText);
      fd.append('disable_web_page_preview', 'true');

      const res = await origFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        body: fd
      });
      return res.ok;
    } catch (_) {
      return false;
    }
  }

  async function handleStaticApi(urlStr, options = {}) {
    startRealtimePushStream();

    const u = new URL(urlStr, window.location.origin);
    const path = u.pathname.replace(/^.*\/api\//, '/api/');
    const method = (options.method || 'GET').toUpperCase();
    const body = options.body ? JSON.parse(options.body) : {};

    // Always sync fresh shared cloud bookings before reading slots or creating a booking (prevents double-booking!)
    const forceFresh =
      method !== 'GET' ||
      path === '/api/state' ||
      path === '/api/bookings/lookup' ||
      path === '/api/bookings/status' ||
      path === '/api/admin/dashboard';
    const db = await pullSharedCloudState(forceFresh);

    const today = getTodayStr();
    const nowMa = getMoroccoDate();
    const nowMins = nowMa.getHours() * 60 + nowMa.getMinutes();

    if (path === '/api/public-config' && method === 'GET') {
      const publicSettings = { ...db.settings };
      delete publicSettings.telegramBotToken;
      delete publicSettings.telegramChatId;
      return jsonRes({
        settings: publicSettings,
        services: db.services.filter(s => s.active !== false),
        products: db.products.filter(p => p.active !== false)
      });
    }

    if (path === '/api/state' && method === 'GET') {
      const dt = u.searchParams.get('date') || today;
      const nonCancelled = db.bookings.filter(b => b.status !== 'cancelled');
      const isBlockedDate = (db.settings.blockedDates || []).includes(dt);
      const confirmedOnDate = db.bookings
        .filter(b => b.status === 'confirmed' && b.date === dt)
        .sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')));
      const bookedSlots = isBlockedDate
        ? ['ALL_BLOCKED']
        : confirmedOnDate.map(b => b.time);
      const baseClients = Number(db.settings.baseHistoricalClients) || 0;
      return jsonRes({
        totalClientsBooked: baseClients + nonCancelled.length,
        todayBookingsCount: nonCancelled.filter(b => b.date === today).length,
        bookingEnabled: db.settings.bookingEnabled !== false,
        isBlockedDate,
        bookedSlots,
        confirmedTimesOnDate: confirmedOnDate.map(b => b.time)
      });
    }

    if (path === '/api/bookings' && method === 'POST') {
      const exists = db.bookings.find(
        b => b.status === 'confirmed' && b.date === body.date && b.time === body.time
      );
      if (exists) {
        return jsonRes({ error: 'SLOT_ALREADY_BOOKED' }, 409);
      }

      const [th, tm] = String(body.time || '').split(':').map(Number);
      const targetMins = (th || 0) * 60 + (tm || 0);
      const peopleAhead = db.bookings.filter(b => {
        if (b.status !== 'confirmed' || b.date !== body.date) return false;
        const [bh, bm] = String(b.time || '').split(':').map(Number);
        const bMins = (bh || 0) * 60 + (bm || 0);
        if (body.date === today && bMins + 35 < nowMins) return false;
        return bMins < targetMins;
      }).length;

      const nowMs = Date.now();
      const bk = {
        id: 'bk_' + nowMs + '_' + Math.random().toString(36).slice(2, 6),
        code: 'SOLA-' + Math.floor(1000 + Math.random() * 9000),
        name: String(body.name || '').slice(0, 60),
        phone: String(body.phone || '').slice(0, 24),
        services: body.services,
        date: body.date,
        time: body.time,
        totalPrice: Number(body.totalPrice) || 0,
        totalDuration: Number(body.totalDuration) || 35,
        peopleAhead,
        status: 'confirmed',
        createdAt: new Date(nowMs).toISOString(),
        updatedAtMs: nowMs
      };
      db.bookings.push(bk);

      await pushCloudStateAndBroadcast(db, { op: 'BOOKING_UPSERT', booking: bk });

      // Fire instant Telegram alert to Salon Owner!
      const srvNames = (bk.services || [])
        .map(sid => {
          const found = (db.services || []).find(s => s.id === sid);
          return found ? `${found.icon || '💈'} ${found.nameAr}` : sid;
        })
        .join(' + ');
      const waLink = formatWaLinkFromPhone(bk.phone);
      const tgBookingMsg = [
        `💈 حجز موعد جديد — ${db.settings.salonName || 'SOLA BARBERSHOP'}`,
        `━━━━━━━━━━━━━━━━━━`,
        `🔖 كود الحجز: ${bk.code}`,
        `👤 الزبون: ${bk.name}`,
        `📞 الهاتف: ${bk.phone}`,
        `✂️ الخدمات: ${srvNames}`,
        `📅 التاريخ: ${bk.date}`,
        `⏰ الساعة: ${bk.time}`,
        `👥 قبله في الموعد: ${peopleAhead}`,
        `💰 المجموع: ${bk.totalPrice} DH`,
        waLink ? `💬 واتساب الزبون: ${waLink}` : ''
      ].filter(Boolean).join('\n');
      sendTelegramNotification(db, tgBookingMsg);

      const baseClients = Number(db.settings.baseHistoricalClients) || 0;
      return jsonRes({
        booking: bk,
        peopleAhead,
        totalClientsBooked: baseClients + db.bookings.filter(b => b.status !== 'cancelled').length
      }, 201);
    }

    if (path === '/api/bookings/lookup' && method === 'GET') {
      const q = (u.searchParams.get('q') || '').trim();
      const up = q.toUpperCase();
      const np = normPhone(q);
      const matches = db.bookings.filter(b =>
        b.status === 'confirmed' && (b.code.toUpperCase() === up || (np.length >= 8 && normPhone(b.phone) === np))
      );
      return jsonRes({ bookings: matches });
    }

    if (path === '/api/bookings/status' && method === 'GET') {
      const id = (u.searchParams.get('id') || '').trim();
      const code = (u.searchParams.get('code') || '').trim().toUpperCase();
      const bk = db.bookings.find(b => b.id === id || (code && b.code.toUpperCase() === code));
      if (!bk) return jsonRes({ error: 'NOT_FOUND' }, 404);
      return jsonRes({ booking: bk });
    }

    if (path === '/api/bookings/cancel' && method === 'POST') {
      const target = db.bookings.find(b =>
        b.status === 'confirmed' && (b.id === body.id || (body.code && b.code.toUpperCase() === String(body.code).toUpperCase()))
      );
      if (!target) return jsonRes({ error: 'NOT_FOUND' }, 404);
      target.status = 'cancelled';
      target.updatedAtMs = Date.now();

      await pushCloudStateAndBroadcast(db, { op: 'BOOKING_UPSERT', booking: target });

      const tgCancelMsg = [
        `❌ إلغاء حجز موعد — ${db.settings.salonName || 'SOLA BARBERSHOP'}`,
        `━━━━━━━━━━━━━━━━━━`,
        `🔖 كود الحجز الملغى: ${target.code}`,
        `👤 الزبون: ${target.name}`,
        `📞 الهاتف: ${target.phone}`,
        `📅 التاريخ: ${target.date}  •  ⏰ الساعة: ${target.time}`,
        `✅ تم تحرير الساعة وأصبحت متاحة لزبناء آخرين.`
      ].join('\n');
      sendTelegramNotification(db, tgCancelMsg);

      return jsonRes({ success: true, cancelledBooking: target });
    }

    if (path === '/api/orders' && method === 'POST') {
      const nowMs = Date.now();
      const ord = {
        id: 'ord_' + nowMs + '_' + Math.random().toString(36).slice(2, 5),
        orderCode: 'ORD-' + Math.floor(1000 + Math.random() * 9000),
        customerName: String(body.customerName || 'زبون المتجر').slice(0, 60),
        customerPhone: String(body.customerPhone || '').slice(0, 24),
        items: body.items || [],
        totalAmount: Number(body.totalAmount) || 0,
        status: 'pending',
        createdAt: new Date(nowMs).toISOString(),
        updatedAtMs: nowMs
      };
      db.orders.push(ord);

      await pushCloudStateAndBroadcast(db, { op: 'ORDER_UPSERT', order: ord });

      const itemsLines = (ord.items || [])
        .map(it => `  • ${it.name} (×${it.qty}) = ${(Number(it.price) || 0) * (Number(it.qty) || 1)} DH`)
        .join('\n');
      const waOrdLink = formatWaLinkFromPhone(ord.customerPhone);
      const tgOrderMsg = [
        `🛍️ طلب مبيعات جديد من المتجر — ${db.settings.salonName || 'SOLA BARBERSHOP'}`,
        `━━━━━━━━━━━━━━━━━━`,
        `📦 رقم الطلب: ${ord.orderCode}`,
        `👤 الزبون: ${ord.customerName}`,
        `📞 الهاتف: ${ord.customerPhone}`,
        `🧴 المنتوجات المطلوبة:`,
        itemsLines,
        `💰 المجموع الكلي: ${ord.totalAmount} DH`,
        waOrdLink ? `💬 واتساب الزبون: ${waOrdLink}` : ''
      ].filter(Boolean).join('\n');
      sendTelegramNotification(db, tgOrderMsg);

      return jsonRes({ success: true, order: ord }, 201);
    }

    if (path === '/api/admin/login' && method === 'POST') {
      if (String(body.username || '').toLowerCase() === db.adminUser.toLowerCase() && body.password === db.adminPass) {
        return jsonRes({ success: true, token: db.token, username: db.adminUser });
      }
      return jsonRes({ error: 'INVALID_CREDENTIALS' }, 401);
    }

    // Check auth for other admin endpoints
    if (path.startsWith('/api/admin/')) {
      const auth = (options.headers && (options.headers.Authorization || options.headers.authorization)) || '';
      if (!auth.includes(db.token)) return jsonRes({ error: 'UNAUTHORIZED' }, 401);

      if (path === '/api/admin/logout') return jsonRes({ success: true });

      if (path === '/api/admin/dashboard' && method === 'GET') {
        const conf = db.bookings.filter(b => b.status === 'confirmed');
        const comp = db.bookings.filter(b => b.status === 'completed');
        const canc = db.bookings.filter(b => b.status === 'cancelled');
        const baseClients = Number(db.settings.baseHistoricalClients) || 0;
        return jsonRes({
          adminUsername: db.adminUser,
          todayDate: today,
          stats: {
            totalBookingsAll: db.bookings.length,
            confirmedCount: conf.length,
            completedCount: comp.length,
            cancelledCount: canc.length,
            todayCount: db.bookings.filter(b => b.date === today && b.status !== 'cancelled').length,
            bookingsRevenue: [...conf, ...comp].reduce((s, b) => s + (Number(b.totalPrice) || 0), 0),
            ordersCount: db.orders.length,
            pendingOrdersCount: db.orders.filter(o => o.status === 'pending').length,
            storeRevenue: db.orders.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0),
            publicCounterValue: baseClients + conf.length + comp.length
          },
          settings: db.settings,
          services: db.services,
          products: db.products,
          bookings: [...db.bookings].reverse(),
          orders: [...db.orders].reverse()
        });
      }

      if (path === '/api/admin/products' && method === 'POST') {
        const p = {
          id: 'prod_' + Date.now(),
          ...body,
          image: body.imageBase64 || body.image || './images/prod-pomade.jpg'
        };
        delete p.imageBase64;
        db.products.unshift(p);
        db.catalogUpdatedAt = Date.now();
        await pushCloudStateAndBroadcast(db, { op: 'CATALOG_SYNC', products: db.products });
        return jsonRes({ success: true, product: p }, 201);
      }

      if (path.startsWith('/api/admin/products/')) {
        const id = path.split('/').pop();
        if (method === 'DELETE') {
          db.products = db.products.filter(x => x.id !== id);
          db.catalogUpdatedAt = Date.now();
          await pushCloudStateAndBroadcast(db, { op: 'CATALOG_SYNC', products: db.products });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const p = db.products.find(x => x.id === id);
          if (p) {
            Object.assign(p, body);
            if (body.imageBase64) p.image = body.imageBase64;
            delete p.imageBase64;
            db.catalogUpdatedAt = Date.now();
            await pushCloudStateAndBroadcast(db, { op: 'CATALOG_SYNC', products: db.products });
          }
          return jsonRes({ success: true, product: p });
        }
      }

      if (path === '/api/admin/services' && method === 'POST') {
        const s = { id: 'srv_' + Date.now(), ...body };
        db.services.push(s);
        db.catalogUpdatedAt = Date.now();
        await pushCloudStateAndBroadcast(db, { op: 'CATALOG_SYNC', services: db.services });
        return jsonRes({ success: true, service: s }, 201);
      }

      if (path.startsWith('/api/admin/services/')) {
        const id = path.split('/').pop();
        if (method === 'DELETE') {
          db.services = db.services.filter(x => x.id !== id);
          db.catalogUpdatedAt = Date.now();
          await pushCloudStateAndBroadcast(db, { op: 'CATALOG_SYNC', services: db.services });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const s = db.services.find(x => x.id === id);
          if (s) {
            Object.assign(s, body);
            db.catalogUpdatedAt = Date.now();
            await pushCloudStateAndBroadcast(db, { op: 'CATALOG_SYNC', services: db.services });
          }
          return jsonRes({ success: true, service: s });
        }
      }

      if (path === '/api/admin/bookings' && method === 'POST') {
        const nowMs = Date.now();
        const bk = {
          id: 'bk_' + nowMs + '_' + Math.random().toString(36).slice(2, 5),
          code: 'SOLA-' + Math.floor(1000 + Math.random() * 9000),
          createdAt: new Date(nowMs).toISOString(),
          updatedAtMs: nowMs,
          ...body
        };
        db.bookings.push(bk);
        await pushCloudStateAndBroadcast(db, { op: 'BOOKING_UPSERT', booking: bk });
        return jsonRes({ success: true, booking: bk }, 201);
      }

      if (path.startsWith('/api/admin/bookings/')) {
        const parts = path.split('/');
        const lastSeg = parts[parts.length - 1];

        if (lastSeg === 'notify' && method === 'POST') {
          const id = parts[parts.length - 2];
          const bk = db.bookings.find(x => x.id === id);
          if (!bk) return jsonRes({ error: 'NOT_FOUND' }, 404);
          const nowTs = Date.now();
          bk.notifiedAtMs = nowTs;
          bk.updatedAtMs = nowTs;
          await pushCloudStateAndBroadcast(db, {
            op: 'BOOKING_UPSERT',
            booking: { ...bk, callAlertNow: nowTs }
          });
          return jsonRes({ success: true, booking: bk });
        }

        const id = lastSeg;
        if (method === 'DELETE') {
          if (!db.deletedBookingIds.includes(id)) db.deletedBookingIds.push(id);
          db.bookings = db.bookings.filter(x => x.id !== id);
          await pushCloudStateAndBroadcast(db, { op: 'BOOKING_DELETE', id });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const bk = db.bookings.find(x => x.id === id);
          if (bk) {
            Object.assign(bk, body, { updatedAtMs: Date.now() });
            await pushCloudStateAndBroadcast(db, { op: 'BOOKING_UPSERT', booking: bk });
          }
          return jsonRes({ success: true, booking: bk });
        }
      }

      if (path.startsWith('/api/admin/orders/')) {
        const id = path.split('/').pop();
        if (method === 'DELETE') {
          if (!db.deletedOrderIds.includes(id)) db.deletedOrderIds.push(id);
          db.orders = db.orders.filter(x => x.id !== id);
          await pushCloudStateAndBroadcast(db, { op: 'ORDER_DELETE', id });
          return jsonRes({ success: true });
        }
        if (method === 'PUT') {
          const ord = db.orders.find(x => x.id === id);
          if (ord) {
            Object.assign(ord, body, { updatedAtMs: Date.now() });
            await pushCloudStateAndBroadcast(db, { op: 'ORDER_UPSERT', order: ord });
          }
          return jsonRes({ success: true, order: ord });
        }
      }

      if (path === '/api/admin/settings' && method === 'PUT') {
        Object.assign(db.settings, body);
        db.catalogUpdatedAt = Date.now();
        const safeSettingsBroadcast = { ...db.settings };
        delete safeSettingsBroadcast.telegramBotToken;
        delete safeSettingsBroadcast.telegramChatId;
        await pushCloudStateAndBroadcast(db, { op: 'CATALOG_SYNC', settings: safeSettingsBroadcast });
        return jsonRes({ success: true, settings: db.settings });
      }

      if (path === '/api/admin/telegram/detect-chat' && method === 'POST') {
        const token = String(body.botToken || db.settings.telegramBotToken || '').trim();
        if (!token) return jsonRes({ error: 'MISSING_TOKEN' }, 400);
        try {
          const r = await origFetch(`https://api.telegram.org/bot${token}/getUpdates?limit=25&_t=${Date.now()}`, { cache: 'no-store' });
          const j = await r.json();
          if (!j || !j.ok) {
            return jsonRes({ error: 'INVALID_TOKEN', description: (j && j.description) || '' }, 400);
          }
          const results = Array.isArray(j.result) ? j.result : [];
          for (let i = results.length - 1; i >= 0; i--) {
            const uItem = results[i];
            const msg = uItem.message || uItem.edited_message || uItem.channel_post || (uItem.my_chat_member && uItem.my_chat_member.chat ? { chat: uItem.my_chat_member.chat } : null);
            if (msg && msg.chat && msg.chat.id) {
              return jsonRes({
                success: true,
                chatId: String(msg.chat.id),
                chatTitle: msg.chat.title || [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(' ') || msg.chat.username || 'Telegram User'
              });
            }
          }
          return jsonRes({ error: 'NO_MESSAGES_YET' }, 404);
        } catch (e) {
          return jsonRes({ error: 'NETWORK_ERROR' }, 500);
        }
      }

      if (path === '/api/admin/telegram/test' && method === 'POST') {
        const token = String(body.botToken || db.settings.telegramBotToken || '').trim();
        const chatId = String(body.chatId || db.settings.telegramChatId || '').trim();
        if (!token || !chatId) return jsonRes({ error: 'MISSING_CONFIG' }, 400);
        const testDb = {
          settings: {
            ...db.settings,
            telegramEnabled: true,
            telegramBotToken: token,
            telegramChatId: chatId
          }
        };
        const ok = await sendTelegramNotification(
          testDb,
          `✅ تم ربط بوت الإشعارات بنجاح!\n💈 ${db.settings.salonName || 'SOLA BARBERSHOP'}\nستصلك هنا فوراً جميع إشعارات حجوزات الصالون وطلبات مبيعات المتجر وإلغاء المواعيد لحظة بلحظة.`
        );
        if (!ok) return jsonRes({ error: 'SEND_FAILED' }, 400);
        return jsonRes({ success: true });
      }

      if (path === '/api/admin/credentials' && method === 'PUT') {
        if (body.currentPassword !== db.adminPass) return jsonRes({ error: 'WRONG_CURRENT_PASSWORD' }, 400);
        if (body.newUsername) db.adminUser = body.newUsername;
        if (body.newPassword) db.adminPass = body.newPassword;
        db.catalogUpdatedAt = Date.now();
        await pushCloudStateAndBroadcast(db, null);
        return jsonRes({ success: true, username: db.adminUser });
      }
    }

    return jsonRes({ error: 'NOT_FOUND' }, 404);
  }

  // Detect GitHub Pages immediately on *.github.io to skip 404 roundtrips!
  if (/\.github\.io$/i.test(window.location.hostname)) {
    backendMode = 'static';
  }

  // Global helper to resolve both bundled images AND Admin-uploaded cloud images (`tgimg:<path>`) on any phone!
  const tgImgMemCache = {};
  window.resolveSolaCloudImg = async function (rawRef) {
    if (!rawRef) return '';
    const s = String(rawRef).trim();
    if (!s.startsWith('tgimg:')) return s;
    const path = s.slice(6);
    if (tgImgMemCache[path]) return tgImgMemCache[path];
    try {
      const localCached = localStorage.getItem('sola_img_cache_' + path);
      if (localCached) {
        tgImgMemCache[path] = localCached;
        return localCached;
      }
      const r = await origFetch(`https://api.telegra.ph/getPage/${path}?return_content=true`);
      if (r.ok) {
        const j = await r.json();
        const dataUri =
          j && j.ok && j.result && j.result.content && j.result.content[0] && j.result.content[0].children
            ? j.result.content[0].children[0]
            : '';
        if (dataUri) {
          tgImgMemCache[path] = dataUri;
          try {
            localStorage.setItem('sola_img_cache_' + path, dataUri);
          } catch (_) {}
          return dataUri;
        }
      }
    } catch (_) {}
    return '';
  };

  window.fetch = async function (input, init) {
    const urlStr = typeof input === 'string' ? input : input.url;
    if (!urlStr.includes('/api/')) {
      return origFetch(input, init);
    }

    if (backendMode === 'static') {
      return handleStaticApi(urlStr, init);
    }

    try {
      const res = await origFetch(input, init);
      const ct = res.headers.get('content-type') || '';
      if (res.status === 404 && !ct.includes('application/json')) {
        backendMode = 'static';
        return handleStaticApi(urlStr, init);
      }
      backendMode = 'server';
      return res;
    } catch (err) {
      backendMode = 'static';
      return handleStaticApi(urlStr, init);
    }
  };
})();
