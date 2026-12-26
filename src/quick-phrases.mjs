// Multilingual offline quick phrases adapted from Opensky (MIT).
// Source: https://github.com/saadkamal/opensky (app/languages.js, app/phrases.json)
// Copyright (c) 2026 Saad Kamal and Opensky contributors. See THIRD_PARTY_NOTICES.md.
//
// Only exact, whole-phrase matches are accepted. No fuzzy matching and no
// partial command matching: anything longer falls through to the model.

const SCROLL = {
  "af": {
    "up": [
      "Rollees op",
      "Blaai op"
    ],
    "down": [
      "Rollees af",
      "Blaai af"
    ],
    "browser": [
      "Maak die blaaier oop"
    ]
  },
  "am": {
    "up": [
      "ወደ ላይ ሸብልል"
    ],
    "down": [
      "ወደ ታች ሸብልል"
    ],
    "browser": [
      "አሳሹን ክፈት"
    ]
  },
  "ar": {
    "up": [
      "مرر للأعلى",
      "مرر لأعلى",
      "مرر إلى الأعلى",
      "اصعد للأعلى"
    ],
    "down": [
      "مرر للأسفل",
      "مرر لأسفل",
      "مرر إلى الأسفل",
      "انزل للأسفل"
    ],
    "browser": [
      "افتح المتصفح"
    ]
  },
  "az": {
    "up": [
      "Yuxarı sürüşdür"
    ],
    "down": [
      "Aşağı sürüşdür"
    ],
    "browser": [
      "Brauzeri aç"
    ]
  },
  "bg": {
    "up": [
      "Превърти нагоре"
    ],
    "down": [
      "Превърти надолу"
    ],
    "browser": [
      "Отвори браузъра"
    ]
  },
  "bn": {
    "up": [
      "উপরে স্ক্রল করো",
      "উপরে স্ক্রল করুন"
    ],
    "down": [
      "নিচে স্ক্রল করো",
      "নিচে স্ক্রল করুন"
    ],
    "browser": [
      "ব্রাউজার খোলো",
      "ব্রাউজার খুলুন"
    ]
  },
  "ca": {
    "up": [
      "Desplaça’t cap amunt"
    ],
    "down": [
      "Desplaça’t cap avall"
    ],
    "browser": [
      "Obre el navegador"
    ]
  },
  "cs": {
    "up": [
      "Přejdi nahoru",
      "Posuň stránku nahoru"
    ],
    "down": [
      "Přejdi dolů",
      "Posuň stránku dolů"
    ],
    "browser": [
      "Otevři prohlížeč"
    ]
  },
  "da": {
    "up": [
      "Rul op"
    ],
    "down": [
      "Rul ned"
    ],
    "browser": [
      "Åbn browseren"
    ]
  },
  "de": {
    "up": [
      "Scrolle nach oben",
      "Scroll nach oben",
      "Nach oben scrollen"
    ],
    "down": [
      "Scrolle nach unten",
      "Scroll nach unten",
      "Nach unten scrollen"
    ],
    "browser": [
      "Öffne den Browser",
      "Browser öffnen"
    ]
  },
  "el": {
    "up": [
      "Κάνε κύλιση προς τα πάνω",
      "Κύλιση προς τα πάνω"
    ],
    "down": [
      "Κάνε κύλιση προς τα κάτω",
      "Κύλιση προς τα κάτω"
    ],
    "browser": [
      "Άνοιξε το πρόγραμμα περιήγησης"
    ]
  },
  "en": {
    "up": [
      "Scroll up"
    ],
    "down": [
      "Scroll down"
    ],
    "browser": [
      "Open browser"
    ]
  },
  "es": {
    "up": [
      "Desplázate hacia arriba",
      "Desplazate hacia arriba",
      "Desplásate hacia arriba",
      "Desplázate arriba",
      "Desplaza hacia arriba",
      "Sube la página"
    ],
    "down": [
      "Desplázate hacia abajo",
      "Desplazate hacia abajo",
      "Desplásate hacia abajo",
      "Desplázate abajo",
      "Desplaza hacia abajo",
      "Baja la página"
    ],
    "browser": [
      "Abre el navegador"
    ]
  },
  "et": {
    "up": [
      "Keri üles"
    ],
    "down": [
      "Keri alla"
    ],
    "browser": [
      "Ava brauser"
    ]
  },
  "fa": {
    "up": [
      "به بالا برو",
      "به بالا پیمایش کن",
      "به بالا اسکرول کن"
    ],
    "down": [
      "به پایین برو",
      "به پایین پیمایش کن",
      "به پایین اسکرول کن"
    ],
    "browser": [
      "مرورگر را باز کن"
    ]
  },
  "fi": {
    "up": [
      "Vieritä ylös"
    ],
    "down": [
      "Vieritä alas"
    ],
    "browser": [
      "Avaa selain"
    ]
  },
  "fil": {
    "up": [
      "Mag-scroll pataas"
    ],
    "down": [
      "Mag-scroll pababa"
    ],
    "browser": [
      "Buksan ang browser"
    ]
  },
  "fr": {
    "up": [
      "Défile vers le haut",
      "Fais défiler vers le haut",
      "Faites défiler vers le haut"
    ],
    "down": [
      "Défile vers le bas",
      "Fais défiler vers le bas",
      "Faites défiler vers le bas"
    ],
    "browser": [
      "Ouvre le navigateur"
    ]
  },
  "gu": {
    "up": [
      "ઉપર સ્ક્રોલ કરો"
    ],
    "down": [
      "નીચે સ્ક્રોલ કરો"
    ],
    "browser": [
      "બ્રાઉઝર ખોલો"
    ]
  },
  "ha": {
    "up": [
      "Gungura sama"
    ],
    "down": [
      "Gungura ƙasa",
      "Gungura kasa"
    ],
    "browser": [
      "Buɗe burauza"
    ]
  },
  "he": {
    "up": [
      "גלול למעלה"
    ],
    "down": [
      "גלול למטה"
    ],
    "browser": [
      "פתח את הדפדפן"
    ]
  },
  "hi": {
    "up": [
      "ऊपर स्क्रॉल करो",
      "ऊपर स्क्रॉल करें",
      "ऊपर स्क्रोल करो"
    ],
    "down": [
      "नीचे स्क्रॉल करो",
      "नीचे स्क्रॉल करें",
      "नीचे स्क्रोल करो"
    ],
    "browser": [
      "ब्राउज़र खोलो",
      "ब्राउजर खोलो",
      "ब्राउज़र खोलें"
    ]
  },
  "hr": {
    "up": [
      "Pomakni se gore"
    ],
    "down": [
      "Pomakni se dolje"
    ],
    "browser": [
      "Otvori preglednik"
    ]
  },
  "hu": {
    "up": [
      "Görgess felfelé",
      "Görgess fel"
    ],
    "down": [
      "Görgess lefelé",
      "Görgess le"
    ],
    "browser": [
      "Nyisd meg a böngészőt"
    ]
  },
  "id": {
    "up": [
      "Gulir ke atas",
      "Gulir naik"
    ],
    "down": [
      "Gulir ke bawah",
      "Gulir turun"
    ],
    "browser": [
      "Buka peramban",
      "Buka browser"
    ]
  },
  "ig": {
    "up": [
      "Pịgharịa gaa n’elu"
    ],
    "down": [
      "Pịgharịa gaa na ala"
    ],
    "browser": [
      "Mepee ihe nchọgharị"
    ]
  },
  "it": {
    "up": [
      "Scorri in alto",
      "Scorri verso l’alto",
      "Scorri su"
    ],
    "down": [
      "Scorri in basso",
      "Scorri verso il basso",
      "Scorri giù"
    ],
    "browser": [
      "Apri il browser"
    ]
  },
  "ja": {
    "up": [
      "上にスクロール",
      "上にスクロールして",
      "上へスクロールして"
    ],
    "down": [
      "下にスクロール",
      "下にスクロールして",
      "下へスクロールして"
    ],
    "browser": [
      "ブラウザを開いて",
      "ブラウザーを開いて"
    ]
  },
  "kk": {
    "up": [
      "Жоғары айналдыр"
    ],
    "down": [
      "Төмен айналдыр"
    ],
    "browser": [
      "Браузерді аш"
    ]
  },
  "kn": {
    "up": [
      "ಮೇಲೆ ಸ್ಕ್ರಾಲ್ ಮಾಡಿ"
    ],
    "down": [
      "ಕೆಳಗೆ ಸ್ಕ್ರಾಲ್ ಮಾಡಿ"
    ],
    "browser": [
      "ಬ್ರೌಸರ್ ತೆರೆಯಿರಿ"
    ]
  },
  "ko": {
    "up": [
      "위로 스크롤",
      "위로 스크롤해 줘",
      "위로 스크롤해줘"
    ],
    "down": [
      "아래로 스크롤",
      "아래로 스크롤해 줘",
      "아래로 스크롤해줘"
    ],
    "browser": [
      "브라우저 열어 줘",
      "브라우저 열어줘"
    ]
  },
  "lt": {
    "up": [
      "Slink aukštyn"
    ],
    "down": [
      "Slink žemyn"
    ],
    "browser": [
      "Atidaryk naršyklę"
    ]
  },
  "lv": {
    "up": [
      "Ritini uz augšu"
    ],
    "down": [
      "Ritini uz leju"
    ],
    "browser": [
      "Atver pārlūku"
    ]
  },
  "mg": {
    "up": [
      "Ahodino miakatra"
    ],
    "down": [
      "Ahodino midina"
    ],
    "browser": [
      "Sokafy ny navigateur"
    ]
  },
  "ml": {
    "up": [
      "മുകളിലേക്ക് സ്ക്രോൾ ചെയ്യൂ"
    ],
    "down": [
      "താഴേക്ക് സ്ക്രോൾ ചെയ്യൂ"
    ],
    "browser": [
      "ബ്രൗസർ തുറക്കൂ"
    ]
  },
  "mr": {
    "up": [
      "वर स्क्रोल करा"
    ],
    "down": [
      "खाली स्क्रोल करा"
    ],
    "browser": [
      "ब्राउझर उघडा"
    ]
  },
  "ms": {
    "up": [
      "Tatal ke atas"
    ],
    "down": [
      "Tatal ke bawah"
    ],
    "browser": [
      "Buka pelayar"
    ]
  },
  "nb": {
    "up": [
      "Rull opp",
      "Bla opp"
    ],
    "down": [
      "Rull ned",
      "Bla ned"
    ],
    "browser": [
      "Åpne nettleseren"
    ]
  },
  "ne": {
    "up": [
      "माथि स्क्रोल गर्नुहोस्"
    ],
    "down": [
      "तल स्क्रोल गर्नुहोस्"
    ],
    "browser": [
      "ब्राउजर खोल्नुहोस्"
    ]
  },
  "nl": {
    "up": [
      "Scroll omhoog",
      "Scroll naar boven"
    ],
    "down": [
      "Scroll omlaag",
      "Scroll naar beneden"
    ],
    "browser": [
      "Open de browser"
    ]
  },
  "pa": {
    "up": [
      "ਉੱਪਰ ਸਕ੍ਰੋਲ ਕਰੋ"
    ],
    "down": [
      "ਹੇਠਾਂ ਸਕ੍ਰੋਲ ਕਰੋ"
    ],
    "browser": [
      "ਬ੍ਰਾਊਜ਼ਰ ਖੋਲ੍ਹੋ"
    ]
  },
  "pl": {
    "up": [
      "Przewiń w górę",
      "Przewiń stronę w górę"
    ],
    "down": [
      "Przewiń w dół",
      "Przewiń stronę w dół"
    ],
    "browser": [
      "Otwórz przeglądarkę"
    ]
  },
  "pt": {
    "up": [
      "Role para cima",
      "Rola para cima",
      "Desloca para cima"
    ],
    "down": [
      "Role para baixo",
      "Rola para baixo",
      "Desloca para baixo"
    ],
    "browser": [
      "Abra o navegador",
      "Abre o navegador"
    ]
  },
  "pt-BR": {
    "up": [
      "Role para cima",
      "Rola para cima"
    ],
    "down": [
      "Role para baixo",
      "Rola para baixo"
    ],
    "browser": [
      "Abra o navegador",
      "Abre o navegador"
    ]
  },
  "ro": {
    "up": [
      "Derulează în sus"
    ],
    "down": [
      "Derulează în jos"
    ],
    "browser": [
      "Deschide browserul"
    ]
  },
  "ru": {
    "up": [
      "Прокрути вверх",
      "Прокрути страницу вверх",
      "Листай вверх"
    ],
    "down": [
      "Прокрути вниз",
      "Прокрути страницу вниз",
      "Листай вниз"
    ],
    "browser": [
      "Открой браузер"
    ]
  },
  "sk": {
    "up": [
      "Posuň stránku nahor"
    ],
    "down": [
      "Posuň stránku nadol"
    ],
    "browser": [
      "Otvor prehliadač"
    ]
  },
  "sl": {
    "up": [
      "Pomakni se navzgor"
    ],
    "down": [
      "Pomakni se navzdol"
    ],
    "browser": [
      "Odpri brskalnik"
    ]
  },
  "so": {
    "up": [
      "Kor u rog"
    ],
    "down": [
      "Hoos u rog"
    ],
    "browser": [
      "Fur biraawsarka"
    ]
  },
  "sr": {
    "up": [
      "Помери се нагоре"
    ],
    "down": [
      "Помери се надоле"
    ],
    "browser": [
      "Отвори прегледач"
    ]
  },
  "sr-Latn": {
    "up": [
      "Pomeri se nagore"
    ],
    "down": [
      "Pomeri se nadole"
    ],
    "browser": [
      "Otvori pregledač"
    ]
  },
  "sv": {
    "up": [
      "Rulla uppåt",
      "Skrolla upp"
    ],
    "down": [
      "Rulla nedåt",
      "Skrolla ner"
    ],
    "browser": [
      "Öppna webbläsaren"
    ]
  },
  "sw": {
    "up": [
      "Sogeza juu",
      "Sogeza ukurasa juu"
    ],
    "down": [
      "Sogeza chini",
      "Sogeza ukurasa chini"
    ],
    "browser": [
      "Fungua kivinjari"
    ]
  },
  "ta": {
    "up": [
      "மேலே உருட்டு",
      "மேலே ஸ்க்ரோல் செய்"
    ],
    "down": [
      "கீழே உருட்டு",
      "கீழே ஸ்க்ரோல் செய்"
    ],
    "browser": [
      "உலாவியைத் திற"
    ]
  },
  "te": {
    "up": [
      "పైకి స్క్రోల్ చేయి"
    ],
    "down": [
      "కిందికి స్క్రోల్ చేయి"
    ],
    "browser": [
      "బ్రౌజర్ తెరువు"
    ]
  },
  "th": {
    "up": [
      "เลื่อนขึ้น",
      "เลื่อนหน้าขึ้น"
    ],
    "down": [
      "เลื่อนลง",
      "เลื่อนหน้าลง"
    ],
    "browser": [
      "เปิดเบราว์เซอร์"
    ]
  },
  "tr": {
    "up": [
      "Yukarı kaydır",
      "Yukarıya kaydır"
    ],
    "down": [
      "Aşağı kaydır",
      "Aşağıya kaydır"
    ],
    "browser": [
      "Tarayıcıyı aç"
    ]
  },
  "uk": {
    "up": [
      "Прокрути вгору",
      "Прокрути сторінку вгору"
    ],
    "down": [
      "Прокрути вниз",
      "Прокрути сторінку вниз"
    ],
    "browser": [
      "Відкрий браузер"
    ]
  },
  "ur": {
    "up": [
      "اوپر اسکرول کرو",
      "اوپر سکرول کریں"
    ],
    "down": [
      "نیچے اسکرول کرو",
      "نیچے سکرول کریں"
    ],
    "browser": [
      "براؤزر کھولو"
    ]
  },
  "uz": {
    "up": [
      "Yuqoriga aylantir"
    ],
    "down": [
      "Pastga aylantir"
    ],
    "browser": [
      "Brauzerni och"
    ]
  },
  "vi": {
    "up": [
      "Cuộn lên",
      "Cuộn trang lên"
    ],
    "down": [
      "Cuộn xuống",
      "Cuộn trang xuống"
    ],
    "browser": [
      "Mở trình duyệt"
    ]
  },
  "xh": {
    "up": [
      "Skrolela phezulu"
    ],
    "down": [
      "Skrolela ezantsi"
    ],
    "browser": [
      "Vula ibhrawuza"
    ]
  },
  "yo": {
    "up": [
      "Yi lọ sí òkè",
      "Yi lọ si oke"
    ],
    "down": [
      "Yi lọ sí ìsàlẹ̀",
      "Yi lọ si isalẹ"
    ],
    "browser": [
      "Ṣí aṣàwákiri"
    ]
  },
  "yue": {
    "up": [
      "向上碌",
      "碌上去"
    ],
    "down": [
      "向下碌",
      "碌落去"
    ],
    "browser": [
      "打開瀏覽器"
    ]
  },
  "zh": {
    "up": [
      "向上滚动",
      "往上滚动",
      "往上滚",
      "上滑",
      "往上滑",
      "向上滾動",
      "往上滾動"
    ],
    "down": [
      "向下滚动",
      "往下滚动",
      "往下滚",
      "下滑",
      "往下滑",
      "向下滾動",
      "往下滾動"
    ],
    "browser": [
      "打开浏览器",
      "打開瀏覽器"
    ]
  },
  "zh-Hant": {
    "up": [
      "向上捲動",
      "向上滾動",
      "往上捲動"
    ],
    "down": [
      "向下捲動",
      "向下滾動",
      "往下捲動"
    ],
    "browser": [
      "打開瀏覽器",
      "開啟瀏覽器"
    ]
  },
  "zu": {
    "up": [
      "Skrolela phezulu"
    ],
    "down": [
      "Skrolela phansi"
    ],
    "browser": [
      "Vula isiphequluli"
    ]
  }
}

function normalize(text) {
  return String(text)
    .normalize('NFC')
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/[\u064B-\u0652\u0640]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/[。.!！?？؟۔।።]+$/u, '')
    .trim()
}

const phrases = new Map()
for (const [code, row] of Object.entries(SCROLL)) {
  for (const [direction, list] of Object.entries(row)) {
    for (const text of list) {
      const key = normalize(text)
      if (!key) continue
      const prior = phrases.get(key)
      if (prior && prior.command !== direction)
        throw Error('Conflicting quick phrase: ' + text)
      if (!prior) phrases.set(key, { command: direction, languages: new Set() })
      phrases.get(key).languages.add(code === 'zh-Hant' ? 'zh' : code)
    }
  }
}

export const QUICK_PHRASE_LANGUAGES = Object.keys(SCROLL).length

export function quickPhrase(text) {
  const key = normalize(text)
  if (!key) return null
  const hit = phrases.get(key)
  if (!hit) return null
  if (hit.command === 'up' || hit.command === 'down')
    return { action: 'scroll', dy: hit.command === 'up' ? -600 : 600 }
  if (hit.command === 'browser') return { action: 'open', text: 'browser' }
  return null
}
