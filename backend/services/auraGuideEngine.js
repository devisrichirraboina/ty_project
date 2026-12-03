/**
 * AlphaCare Aura Virtual Guide Engine
 * Provides accurate, multilingual (English, Hindi, Marathi) guidance for every
 * screen, role, and feature in AlphaCare, plus an LLM system prompt without
 * AlphaBuddy persona collisions.
 */

const detectGuideLanguage = (userText = '', uiLang = 'en') => {
  const txt = String(userText || '').trim();
  const hasDevanagari = /[\u0900-\u097F]/.test(txt);

  if (hasDevanagari) {
    // Check explicit Marathi Devanagari markers before Hindi
    if (/[\u0933]|आहे|आहेत|नाही|मला|तुला|माझ|तुझ|काय|कसे|कसा|कशी|आवड|छान|खूप|झाल|सांग|सांगा|समजाव|समजून|बद्दल|करायचे|वापरायचे|येथे|कुठे|बरं/i.test(txt)) {
      return 'mr';
    }
    if (/है|हैं|हूँ|मैं|मुझे|मेरा|मेरी|कैसे|बताओ|बताइए|समझाओ|समझाइए|बारे|में|करें|सकते|क्या|कहाँ/i.test(txt)) {
      return 'hi';
    }
    if (uiLang === 'mr') return 'mr';
    return 'hi';
  }

  // Romanized Marathi (Minglish) detection
  if (/\b(mala|tula|tuza|tujha|maza|majha|majhi|aahe|ahe|aahet|ahet|aavar|aavad|avadt|aavadt|kasa|kashi|kase|kashe|kay|kaay|zhala|jhala|bagh|sangu|sang|sanga|tumhi|aapan|nakki|chhan|mast|lagli|lagla|barobar|shale|karto|karte|vatta|vatte|samjaav|samjav|samjva|samjhaav|samjhaun|baddal|karaycha|karayche|karaychi|vapraycha|vaprayche|kuthe|ethe|ithe|mhanje|madat|tumcha|tumchi|tumche)\b/i.test(txt)) {
    return 'mr';
  }

  // Romanized Hindi (Hinglish) detection
  if (/\b(mujhe|mera|meri|bhuk|bhook|khana|khaya|kya|kaise|kaisa|kaisi|nahi|nhi|haan|han|accha|achha|bahut|kyu|kyon|yaar|dost|padhai|neend|laga|lagi|raha|rahi|rhi|hoon|hun|paani|samajh|samjhao|samjha|samjhana|samjhaiye|samjhaao|batao|bataiye|batana|batado|baare|bare|mein|hai|hain|karna|kare|karen|karein|karenge|karu|karun|karoon|chahiye|chahie|milega|kahan|kaha|kahaan|iska|iske|iski|yeh|woh|aur|bata|sakte|sakta|sakti|kaam|chalta|chalti|khul|kholo|madad|bhi|toh|kuch|sab|chiz|cheez|farak|antar|bol)\b/i.test(txt)) {
    return 'hi';
  }

  return uiLang === 'hi' || uiLang === 'mr' ? uiLang : 'en';
};

const SCREEN_NAMES_READABLE = {
  RoleSelection: { en: 'Role Selection screen', hi: 'रोल सिलेक्शन स्क्रीन', mr: 'रोल सिलेक्शन स्क्रीन' },
  ChildLogin: { en: 'Child Login screen', hi: 'चाइल्ड लॉगिन स्क्रीन', mr: 'चाइल्ड लॉगिन स्क्रीन' },
  Login: { en: 'Login screen', hi: 'लॉगिन स्क्रीन', mr: 'लॉगिन स्क्रीन' },
  ParentAuth: { en: 'Parent Login & Registration screen', hi: 'पैरेंट लॉगिन स्क्रीन', mr: 'पैरेंट लॉगिन स्क्रीन' },
  CounselorAuth: { en: 'Counselor Login & Application screen', hi: 'काउंसलर लॉगिन स्क्रीन', mr: 'काउंसलर लॉगिन स्क्रीन' },
  StaffLogin: { en: 'Admin Staff Login screen', hi: 'एडमिन लॉगिन स्क्रीन', mr: 'अ‍ॅडमिन लॉगिन स्क्रीन' },
  OTP: { en: 'OTP Verification screen', hi: 'ओटीपी वेरिफिकेशन स्क्रीन', mr: 'ओटीपी पडताळणी स्क्रीन' },
  ChildRegistration: { en: 'Child Registration screen', hi: 'चाइल्ड रजिस्ट्रेशन स्क्रीन', mr: 'चाइल्ड रजिस्ट्रेशन स्क्रीन' },
  ChildDashboard: { en: 'Child Dashboard', hi: 'चाइल्ड डैशबोर्ड', mr: 'चाइल्ड डॅशबोर्ड' },
  CounselorChat: { en: 'Counselor Chat screen', hi: 'काउंसलर चैट स्क्रीन', mr: 'काउंसलर चॅट स्क्रीन' },
  Questionnaire: { en: 'Wellness Check-in Questionnaire', hi: 'वेलनेस चेक-इन प्रश्नावली', mr: 'वेलनेस चेक-इन प्रश्नावली' },
  FacialEmotion: { en: 'Face Emotion Scan screen', hi: 'फेस इमोशन स्कैन स्क्रीन', mr: 'फेस इमोशन स्कॅन स्क्रीन' },
  StressBusters: { en: 'Stress Busters Arcade & Meditation hub', hi: 'स्ट्रेस बस्टर्स हब', mr: 'स्ट्रेस बस्टर्स हब' },
  BreatheWithMe: { en: 'Breathe With Me exercise', hi: 'ब्रीद विद मी अभ्यास', mr: 'ब्रीद विथ मी सराव' },
  BubbleBreak: { en: 'Bubble Break 3D game', hi: 'बबल ब्रेक 3D गेम', mr: 'बबल ब्रेक 3D गेम' },
  CalmMemory: { en: 'Calm Memory Match 3D game', hi: 'काम मेमोरी मैच 3D गेम', mr: 'काम मेमरी मॅच 3D गेम' },
  ColorCalm: { en: 'Color Calm Studio', hi: 'कलर काम स्टूडियो', mr: 'कलर काम स्टुडिओ' },
  ZenGarden: { en: 'Zen Pebble Garden', hi: 'जेन पेबल गार्डन', mr: 'झेन पेबल गार्डन' },
  Chatbot: { en: 'AI Assistant (AlphaBuddy) screen', hi: 'एआई असिस्टेंट (अल्फाबडी) स्क्रीन', mr: 'एआय असिस्टंट (अल्फाबडी) स्क्रीन' },
  Journal: { en: 'My Journal & Memory Wall', hi: 'माई जर्नल और मेमोरी वॉल', mr: 'माय जर्नल आणि मेमरी वॉल' },
  ParentDashboard: { en: 'Parent Dashboard', hi: 'पैरेंट डैशबोर्ड', mr: 'पैरेंट डॅशबोर्ड' },
  CounselorDashboard: { en: 'Counselor Dashboard', hi: 'काउंसलर डैशबोर्ड', mr: 'काउंसलर डॅशबोर्ड' },
  AdminDashboard: { en: 'Admin Dashboard', hi: 'एडमिन डैशबोर्ड', mr: 'अ‍ॅडमिन डॅशबोर्ड' },
};

const TOPIC_GUIDES = {
  counselor_vs_ai: {
    summary: {
      en: 'Counselor Chat connects a student privately with a real Admin-approved human counselor and supports scheduled video meetings, whereas AI Assistant (AlphaBuddy) is an instant 24/7 AI companion for coping tips, stress support, and friendly chats.',
      hi: 'काउंसलर चैट में बच्चा एडमिन द्वारा वेरिफाइड असली ह्यूमन काउंसलर से गोपनीय बात और वीडियो मीटिंग कर सकता है, जबकि एआई असिस्टेंट (अल्फाबडी) एक 24/7 एआई दोस्त है जो तुरंत स्ट्रेस टिप्स और बातचीत में मदद करता है।',
      mr: 'काउंसलर चॅटमध्ये विद्यार्थी अ‍ॅडमिनने मंजूर केलेल्या खऱ्या मानवी समुपदेशकाशी गोपनीय गप्पा आणि व्हिडिओ मीटिंग करू शकतात, तर एआय असिस्टंट (अल्फाबडी) हा 24/7 उपलब्ध एआय मित्र आहे जो लगेच तणाव कमी करण्याचे उपाय सांगतो.',
    },
    steps: {
      en: 'Use AI Assistant anytime for instant coping tips or journaling support, and open Counselor Chat when you want guidance from a verified human counselor.',
      hi: 'तुरंत मदद या स्ट्रेस टिप्स के लिए एआई असिस्टेंट खोलें, और जब असली काउंसलर से सलाह या वीडियो सेशन चाहिए हो तो काउंसलर चैट का उपयोग करें।',
      mr: 'तात्काळ मदतीसाठी एआय असिस्टंट वापरा, आणि खऱ्या समुपदेशकाचा सल्ला किंवा व्हिडिओ सेशन हवा असल्यास काउंसलर चॅट उघडा.',
    },
  },

  counselor_chat_meeting: {
    summary: {
      en: 'Inside Counselor Chat, an approved counselor can tap Arrange Meeting in the top header, choose a date, time, and topic, and send a secure Jitsi video session link directly into the chat for the student to join.',
      hi: 'काउंसलर चैट में काउंसलर ऊपर अरेंज मीटिंग बटन पर टैप करके तारीख, समय और विषय चुन सकते हैं, जिससे चैट में एक सुरक्षित वीडियो मीटिंग लिंक अपने आप जुड़ जाता है।',
      mr: 'काउंसलर चॅटमध्ये समुपदेशक वरच्या अरेंज मीटिंग बटणावर टॅप करून तारीख, वेळ आणि विषय निवडू शकतात आणि थेट चॅटमध्ये सुरक्षित व्हिडिओ मीटिंग लिंक पाठवू शकतात.',
    },
    steps: {
      en: 'If you are a student, ask your counselor in Counselor Chat to schedule a video session, and when the meeting card appears in chat, tap it to join. Parents can also book appointments from the Parent Dashboard Appointments tab.',
      hi: 'अगर आप छात्र हैं तो काउंसलर चैट में मीटिंग के लिए कहें और चैट में लिंक आने पर उस पर टैप करके जुड़ें। पैरेंट्स भी पैरेंट डैशबोर्ड के अपॉइंटमेंट्स टैब से सेशन बुक कर सकते हैं।',
      mr: 'विद्यार्थ्यांनी चॅटमध्ये समुपदेशकांना मीटिंगसाठी सांगावे आणि लिंक आल्यावर टॅप करून जॉईन व्हावे. पालक देखील पॅरेंट डॅशबोर्डमधील अपॉइंटमेंट्स टॅबवरून वेळ बुक करू शकतात.',
    },
  },

  counselor_chat: {
    summary: {
      en: 'Counselor Chat is a safe, confidential 1-on-1 chat between a student and an Admin-approved child counselor. Open Counselor Chat from the sidebar or dashboard, select a verified counselor from the directory, and tap Link and Start Chat to message freely.',
      hi: 'काउंसलर चैट बच्चों के लिए एडमिन द्वारा वेरिफाइड काउंसलर से सुरक्षित और गोपनीय वन-ऑन-वन बात करने की सुविधा है। साइडबार या डैशबोर्ड से काउंसलर चैट खोलें, लिस्ट से काउंसलर चुनकर लिंक एंड स्टार्ट चैट पर टैप करें, और आप बेझिझक बात कर सकते हैं।',
      mr: 'काउंसलर चॅट ही विद्यार्थ्यांसाठी अ‍ॅडमिनने मंजूर केलेल्या बाल समुपदेशकाशी सुरक्षित आणि गोपनीय वन-ऑन-वन बोलण्याची सुविधा आहे. साइडबार किंवा डॅशबोर्डवरून काउंसलर चॅट उघडा, यादीतून समुपदेशक निवडून लिंक अँड स्टार्ट चॅटवर टॅप करा आणि मोकळेपणाने बोला.',
    },
    steps: {
      en: 'Step 1: Open Counselor Chat from the Child Dashboard sidebar. Step 2: If no counselor is linked, browse Approved Counselors to see their qualification and specialization and tap Link and Start Chat. Step 3: Type and send messages anytime, tap Change or Counselors in the header to switch, or tap Report Concern if you need urgent safety help.',
      hi: 'कदम 1: चाइल्ड डैशबोर्ड के साइडबार से काउंसलर चैट खोलें। कदम 2: अगर कोई काउंसलर जुड़ा नहीं है, तो एप्रूव्ड काउंसलर की योग्यता देखकर लिंक एंड स्टार्ट चैट दबाएं। कदम 3: नीचे बॉक्स से मैसेज भेजें; आप ऊपर चेंज बटन से काउंसलर बदल सकते हैं या रिपोर्ट कंसर्न से सुरक्षा शिकायत भी दर्ज कर सकते हैं।',
      mr: 'पायरी 1: चाइल्ड डॅशबोर्डच्या साइडबारमधून काउंसलर चॅट उघडा. पायरी 2: कोणताही समुपदेशक जोडलेला नसल्यास मंजूर समुपदेशकांची पात्रता पाहून लिंक अँड स्टार्ट चॅटवर टॅप करा. पायरी 3: खालील बॉक्समधून संदेश पाठवा; वरच्या चेंज बटणाने समुपदेशक बदलता येतो किंवा रिपोर्ट कन्सर्न वापरता येतो.',
    },
  },

  mood_checkin: {
    summary: {
      en: 'On the Child Dashboard home screen, Mood Check-in lets you tap how you feel right now from six emotions: Happy, Calm, Neutral, Sad, Anxious, or Angry. AlphaCare saves your mood pulse, updates your 7-day My Week chart, and gives a tailored guidance banner.',
      hi: 'चाइल्ड डैशबोर्ड की होम स्क्रीन पर मूड चेक-इन में आप खुश, शांत, सामान्य, उदास, चिंतित या गुस्सा में से अपना मूड चुन सकते हैं। इससे आपका 7 दिन का माई वीक चार्ट अपडेट होता है और आपको सही गतिविधि का सुझाव मिलता है।',
      mr: 'चाइल्ड डॅशबोर्डच्या होम स्क्रीनवर मूड चेक-इनमध्ये तुम्ही आनंदी, शांत, सामान्य, उदास, चिंताग्रस्त किंवा रागावलेला यापैकी तुमचा मूड निवडू शकता. यामुळे तुमचा 7 दिवसांचा माय वीक चार्ट अपडेट होतो आणि योग्य मार्गदर्शन मिळते.',
    },
    steps: {
      en: 'Open Child Dashboard Home, tap one of the six mood circles under How are you feeling right now, and read the guidance card or Today’s Affirmation right below it.',
      hi: 'चाइल्ड डैशबोर्ड खोलें, अभी आप कैसा महसूस कर रहे हैं के नीचे छह मूड विकल्पों में से एक चुनें, और नीचे आए सुझाव कार्ड या आज के सकारात्मक विचार को पढ़ें।',
      mr: 'चाइल्ड डॅशबोर्ड उघडा, आत्ता तुम्हाला कसे वाटत आहे खालील सहा मूडपैकी एक निवडा आणि खाली आलेले मार्गदर्शन कार्ड किंवा आजचा सकारात्मक विचार वाचा.',
    },
  },

  questionnaire: {
    summary: {
      en: 'Wellness Check-in is a 2-stage adaptive questionnaire. Stage 1 asks 20 questions across school stress, emotions, sleep, family, and coping, then Stage 2 adapts with 10 focused follow-up questions to build your Clinical Stress Report.',
      hi: 'वेलनेस चेक-इन दो चरणों की स्मार्ट प्रश्नावली है। पहले चरण में पढ़ाई, भावनाओं, नींद, परिवार और तनाव से जुड़े 20 सवाल होते हैं, फिर दूसरे चरण में आपके जवाब के अनुसार 10 खास सवाल पूछकर आपकी क्लिनिकल स्ट्रेस रिपोर्ट बनती है।',
      mr: 'वेलनेस चेक-इन ही दोन टप्प्यांची स्मार्ट प्रश्नावली आहे. पहिल्या टप्प्यात अभ्यास, भावना, झोप, कुटुंब आणि तणावावर 20 प्रश्न असतात, नंतर दुसऱ्या टप्प्यात तुमच्या उत्तरांनुसार 10 विशेष प्रश्न विचारून क्लिनिकल स्ट्रेस रिपोर्ट तयार होतो.',
    },
    steps: {
      en: 'Open Wellness Check-in from the sidebar, tap Never, Sometimes, Often, or Almost Always for each question, review your category pie chart on the result page, and optionally share the report with your Parent or Counselor.',
      hi: 'साइडबार से वेलनेस चेक-इन खोलें, हर सवाल के लिए Never, Sometimes, Often या Almost Always चुनें, और अंत में अपनी रिपोर्ट देखकर चाहें तो पैरेंट या काउंसलर के साथ साझा करें।',
      mr: 'साइडबारमधून वेलनेस चेक-इन उघडा, प्रत्येक प्रश्नासाठी Never, Sometimes, Often किंवा Almost Always निवडा आणि शेवटी रिपोर्ट पाहून हवे असल्यास पालक किंवा समुपदेशकांसोबत शेअर करा.',
    },
  },

  face_scan: {
    summary: {
      en: 'Face Emotion Scan uses your device camera after you grant permission to detect expressions like Happy, Calm, Neutral, Anxious, Sad, or Tense. It estimates your stress level, saves a check-in, and suggests a helpful next activity or Counselor Chat.',
      hi: 'फेस इमोशन स्कैन आपकी अनुमति के बाद कैमरे से चेहरे के भाव पहचानकर खुशी, शांति, उदासी या तनाव का अंदाजा लगाता है। यह आपका चेक-इन सेव करता है और मूड के अनुसार ब्रीदिंग, जर्नल या काउंसलर चैट का सुझाव देता है।',
      mr: 'फेस इमोशन स्कॅन तुमच्या परवानगीनंतर कॅमेऱ्याद्वारे चेहऱ्यावरील भाव ओळखून आनंद, शांतता, उदासी किंवा तणाव तपासतो. तो तुमचा चेक-इन सेव्ह करतो आणि योग्य अ‍ॅक्टिव्हिटी किंवा काउंसलर चॅट सुचवतो.',
    },
    steps: {
      en: 'Open Face Emotion Scan from the sidebar, grant camera consent, look gently at the camera to scan, and follow the suggested activity or save your check-in.',
      hi: 'साइडबार से फेस इमोशन स्कैन खोलें, कैमरा सहमति दें, स्कैन बटन दबाएं, और दिखाए गए सुझाव के अनुसार अगला कदम चुनें।',
      mr: 'साइडबारमधून फेस इमोशन स्कॅन उघडा, कॅमेरा परवानगी द्या, स्कॅन करा आणि सुचवलेल्या अ‍ॅक्टिव्हिटीवर टॅप करा.',
    },
  },

  stress_busters_games: {
    summary: {
      en: 'Stress Busters has six calming activities plus Sound Oasis: Breathe With Me for 4-4-4 box breathing, Bubble Break 3D, Color Calm Studio, Zen Pebble Garden, Power Affirmation Wheel, Calm Memory Match 3D, and ambient healing sounds like rain, ocean, birds, campfire, and 432Hz tones.',
      hi: 'स्ट्रेस बस्टर्स में छह शांत करने वाली गतिविधियाँ और साउंड ओएसिस हैं: ब्रीद विद मी (4-4-4 सांस अभ्यास), बबल ब्रेक 3D, कलर काम स्टूडियो, जेन पेबल गार्डन, पावर अफर्मेशन व्हील, काम मेमोरी मैच 3D, और बारिश, समुद्र या 432Hz की सुकून देने वाली ध्वनियाँ।',
      mr: 'स्ट्रेस बस्टर्समध्ये सहा शांत करणाऱ्या अ‍ॅक्टिव्हिटी आणि साउंड ओएसिस आहेत: ब्रीद विथ मी (4-4-4 श्वसन), बबल ब्रेक 3D, कलर काम स्टुडिओ, झेन पेबल गार्डन, पॉवर अफर्मेशन व्हील, काम मेमरी मॅच 3D आणि पाऊस, समुद्र किंवा 432Hz चे शांत आवाज.',
    },
    steps: {
      en: 'Open Stress Busters from the sidebar, switch between Arcade and Meditation tabs or filter by category, and tap any game card to play and earn calm minutes toward your streak.',
      hi: 'साइडबार से स्ट्रेस बस्टर्स खोलें, आर्केड या मेडिटेशन टैब चुनें, और किसी भी गेम कार्ड पर टैप करके खेलें—इससे आपके काम मिनट्स और स्ट्रीक भी बढ़ते हैं।',
      mr: 'साइडबारमधून स्ट्रेस बस्टर्स उघडा, आर्केड किंवा मेडिटेशन टॅब निवडा आणि कोणताही गेम उघडून खेळा; यामुळे तुमचे शांत मिनिटे आणि स्ट्रीक वाढतात.',
    },
  },

  stress_busters: {
    summary: {
      en: 'Stress Busters is AlphaCare’s calming arcade and meditation space designed to lower stress quickly. It offers Breathe With Me, Bubble Break 3D, Color Calm Studio, Zen Pebble Garden, Power Affirmation Wheel, Calm Memory Match 3D, and a Meditation Sound Oasis while tracking your calm minutes and streak.',
      hi: 'स्ट्रेस बस्टर्स अल्फाकेयर का तनाव कम करने वाला गेम और मेडिटेशन सेक्शन है। इसमें ब्रीद विद मी, बबल ब्रेक 3D, कलर काम स्टूडियो, जेन पेबल गार्डन, अफर्मेशन व्हील, काम मेमोरी मैच 3D और साउंड ओएसिस शामिल हैं, जो आपके शांत मिनट और स्ट्रीक भी रिकॉर्ड करते हैं।',
      mr: 'स्ट्रेस बस्टर्स हा अल्फाकेयरचा तणाव कमी करणारा गेम आणि ध्यान विभाग आहे. यामध्ये ब्रीद विथ मी, बबल ब्रेक 3D, कलर काम स्टुडिओ, झेन पेबल गार्डन, अफर्मेशन व्हील, काम मेमरी मॅच 3D आणि साउंड ओएसिस असून तुमचे शांत मिनिटे व स्ट्रीक मोजले जातात.',
    },
    steps: {
      en: 'Go to Stress Busters in the Child Dashboard sidebar, pick the Arcade tab for interactive games or the Meditation tab for soothing soundscapes, and tap any card to start.',
      hi: 'चाइल्ड डैशबोर्ड के साइडबार से स्ट्रेस बस्टर्स में जाएं, गेम्स के लिए आर्केड टैब या सुकून भरे संगीत के लिए मेडिटेशन टैब चुनें और किसी भी कार्ड पर टैप करें।',
      mr: 'चाइल्ड डॅशबोर्डच्या साइडबारमधून स्ट्रेस बस्टर्स उघडा, गेम्ससाठी आर्केड टॅब किंवा शांत संगीतासाठी मेडिटेशन टॅब निवडा आणि कोणत्याही कार्डवर टॅप करा.',
    },
  },

  ai_buddy: {
    summary: {
      en: 'AI Assistant, also called AlphaBuddy, is your friendly 24/7 AI chat companion for students aged 10 to 18. You can talk or type in English, Hindi, or Marathi about school, exams, friends, sleep, or emotions and get gentle coping tips and support.',
      hi: 'एआई असिस्टेंट यानी अल्फाबडी 10 से 18 साल के छात्रों के लिए 24/7 उपलब्ध दोस्ताना चैट साथी है। इसमें आप इंग्लिश, हिंदी या मराठी में पढ़ाई, परीक्षा, दोस्तों, नींद या मन की बात लिखकर या बोलकर साझा कर सकते हैं और शांत रहने के आसान उपाय पा सकते हैं।',
      mr: 'एआय असिस्टंट म्हणजेच अल्फाबडी हा 10 ते 18 वयोगटातील विद्यार्थ्यांसाठी 24/7 उपलब्ध मैत्रीपूर्ण एआय साथीदार आहे. तुम्ही अभ्यास, परीक्षा, मित्र, झोप किंवा भावनांबद्दल इंग्लिश, हिंदी किंवा मराठीत बोलून किंवा लिहून आधार व उपाय मिळवू शकता.',
    },
    steps: {
      en: 'Tap AI Assistant in the sidebar, type your message or use the voice mic button, and AlphaBuddy will reply with empathetic guidance and read-aloud audio.',
      hi: 'साइडबार से एआई असिस्टेंट खोलें, अपना संदेश लिखें या माइक से बोलें, और अल्फाबडी तुरंत सहानुभूति के साथ जवाब देगा।',
      mr: 'साइडबारमधून एआय असिस्टंट उघडा, तुमचा संदेश टाइप करा किंवा माइक वापरा, आणि अल्फाबडी लगेच समजून घेऊन उत्तर देईल.',
    },
  },

  journal: {
    summary: {
      en: 'My Journal has two private tabs: Journal and Memory Wall. In Journal you can write or dictate personal thoughts and get gentle AI emotion insights, while Memory Wall lets you save colorful cards for gratitude, achievements, and happy moments.',
      hi: 'माई जर्नल में दो निजी हिस्से हैं: जर्नल और मेमोरी वॉल। जर्नल में आप अपने विचार लिख या बोलकर सेव कर सकते हैं और एआई से भावनाओं की समझ पा सकते हैं, जबकि मेमोरी वॉल में आप आभार, उपलब्धियां और खुशियों के रंगीन कार्ड सहेज सकते हैं।',
      mr: 'माय जर्नलमध्ये दोन खासगी विभाग आहेत: जर्नल आणि मेमरी वॉल. जर्नलमध्ये तुम्ही मनातील विचार लिहू किंवा बोलून सेव्ह करू शकता आणि भावनांचे विश्लेषण पाहू शकता, तर मेमरी वॉलवर आभार, यश आणि आनंदी क्षणांची कार्ड्स जतन करू शकता.',
    },
    steps: {
      en: 'Open My Journal from the sidebar, switch between Journal and Memory Wall at the top, type or use voice input, and save your entry privately.',
      hi: 'साइडबार से माई जर्नल खोलें, ऊपर जर्नल या मेमोरी वॉल चुनें, लिखें या माइक का उपयोग करें और सेव करें। यह केवल आपकी निजी जगह है।',
      mr: 'साइडबारमधून माय जर्नल उघडा, वर जर्नल किंवा मेमरी वॉल निवडा, विचार लिहा किंवा माइक वापरा आणि सेव्ह करा.',
    },
  },

  safety_report: {
    summary: {
      en: 'The Confidential Safety and Bullying Report lets students or parents report bullying, cyberbullying, harassment, or safety worries with the date, location, and details. Reports go straight to the School Counselor and Wellbeing Safety Team, and you can track updates in My History.',
      hi: 'कॉन्फिडेंशियल सेफ्टी और बुलिंग रिपोर्ट से छात्र या पैरेंट्स बुलिंग, साइबर बुलिंग या किसी भी सुरक्षा समस्या की तारीख, जगह और विवरण के साथ गोपनीय शिकायत दर्ज कर सकते हैं। यह सीधे स्कूल काउंसलर और सेफ्टी टीम तक जाती है और आप माई हिस्ट्री में इसका स्टेटस देख सकते हैं।',
      mr: 'कॉन्फिडेंशियल सेफ्टी आणि बुलिंग रिपोर्टद्वारे विद्यार्थी किंवा पालक रॅगिंग, सायबर बुलिंग किंवा सुरक्षिततेची तक्रार तारीख, ठिकाण आणि तपशीलांसह गोपनीयपणे नोंदवू शकतात. ही तक्रार थेट स्कूल काउंसलर आणि सेफ्टी टीमकडे जाते व तिची स्थिती माय हिस्ट्रीमध्ये पाहता येते.',
    },
    steps: {
      en: 'Tap Report Concern in Counselor Chat or open the Safety Report card on the Child or Parent Dashboard, choose the category, describe what happened, and submit.',
      hi: 'काउंसलर चैट में रिपोर्ट कंसर्न दबाएं या चाइल्ड/पैरेंट डैशबोर्ड पर सेफ्टी रिपोर्ट कार्ड खोलें, श्रेणी चुनें, घटना लिखें और सबमिट करें।',
      mr: 'काउंसलर चॅटमध्ये रिपोर्ट कन्सर्नवर टॅप करा किंवा चाइल्ड/पॅरेंट डॅशबोर्डवर सेफ्टी रिपोर्ट उघडून प्रकार व माहिती भरून सबमिट करा.',
    },
  },

  reports_progress: {
    summary: {
      en: 'Wellness Progress tracks your recovery milestones, calm minutes, and streaks, while Wellness Reports displays weekly or monthly mood trends and questionnaire summaries. Parents can also export a Wellness PDF Report from the Parent Dashboard.',
      hi: 'वेलनेस प्रोग्रेस आपके सुधार के पड़ाव, शांत मिनट और स्ट्रीक दिखाता है, जबकि वेलनेस रिपोर्ट्स में साप्ताहिक या मासिक मूड और प्रश्नावली का सारांश दिखता है। पैरेंट्स अपने डैशबोर्ड से इसकी पीडीएफ रिपोर्ट भी डाउनलोड कर सकते हैं।',
      mr: 'वेलनेस प्रोग्रेस तुमचे टप्पे, शांत मिनिटे आणि स्ट्रीक दाखवते, तर वेलनेस रिपोर्ट्समध्ये साप्ताहिक किंवा मासिक मूड आणि प्रश्नावलीचा सारांश दिसतो. पालक त्यांच्या डॅशबोर्डवरून पीडीएफ रिपोर्टही डाउनलोड करू शकतात.',
    },
    steps: {
      en: 'Open Wellness Progress or Wellness Reports from the Child Dashboard sidebar, or check Mood Trends and Export PDF from the Parent Dashboard.',
      hi: 'चाइल्ड डैशबोर्ड के साइडबार से वेलनेस प्रोग्रेस या वेलनेस रिपोर्ट्स खोलें, या पैरेंट डैशबोर्ड से मूड ट्रेंड्स और पीडीएफ रिपोर्ट देखें।',
      mr: 'चाइल्ड डॅशबोर्डच्या साइडबारमधून वेलनेस प्रोग्रेस किंवा वेलनेस रिपोर्ट्स उघडा, किंवा पॅरेंट डॅशबोर्डवरून मूड ट्रेंड्स आणि पीडीएफ रिपोर्ट पहा.',
    },
  },

  parent_portal: {
    summary: {
      en: 'The Parent Portal lets parents monitor linked children’s mood trends, wellness reports, and counselor recommendations without exposing private journal text. It has tabs for Overview, My Children, Mood Trends, Safety Reports, Appointments, Recommendations, and Subscription, plus Guardian Consent and PDF reports.',
      hi: 'पैरेंट पोर्टल में माता-पिता अपने बच्चे के मूड ट्रेंड, वेलनेस रिपोर्ट और काउंसलर की सलाह देख सकते हैं, जबकि बच्चे की निजी डायरी गोपनीय रहती है। इसमें ओवरव्यू, माई चिल्ड्रन, मूड ट्रेंड्स, सेफ्टी रिपोर्ट्स, अपॉइंटमेंट्स, रेकमेंडेशन और सब्सक्रिप्शन टैब के साथ कंसेंट और पीडीएफ रिपोर्ट की सुविधा है।',
      mr: 'पॅरेंट पोर्टलमध्ये पालक आपल्या मुलांचे मूड ट्रेंड, वेलनेस रिपोर्ट आणि समुपदेशकांच्या सूचना पाहू शकतात, पण मुलांची खासगी डायरी गोपनीय राहते. यामध्ये ओव्हरव्ह्यू, माय चिल्ड्रन, मूड ट्रेंड्स, सेफ्टी रिपोर्ट्स, अपॉइंटमेंट्स, शिफारसी, सबस्क्रिप्शन, संमती आणि पीडीएफ रिपोर्टची सोय आहे.',
    },
    steps: {
      en: 'Log in as Parent, use My Children to add or link a child or reset their password without email, check Mood Trends and Appointments, or tap Consent and Notifications in the top bar.',
      hi: 'पैरेंट के रूप में लॉगिन करें, माई चिल्ड्रन से बच्चे को जोड़ें या पासवर्ड रीसेट करें, मूड ट्रेंड्स व अपॉइंटमेंट्स देखें, और ऊपर कंसेंट व नोटिफिकेशन चेक करें।',
      mr: 'पालक म्हणून लॉगिन करा, माय चिल्ड्रनमधून मुलाला जोडा किंवा पासवर्ड रीसेट करा, मूड ट्रेंड्स व अपॉइंटमेंट्स पहा आणि वर संमती व सूचना तपासा.',
    },
  },

  counselor_portal: {
    summary: {
      en: 'The Counselor Portal gives Admin-approved counselors tabs for Overview, Assigned Students, Risk Cases, Sessions, Appointments, Recommendations, and Reports & Referrals. Counselors can filter risk tiers, log session notes, assign wellness routines, chat 1-on-1, and schedule video sessions.',
      hi: 'काउंसलर पोर्टल में वेरिफाइड काउंसलर को ओवरव्यू, असाइंड स्टूडेंट्स, रिस्क केस, सेशंस, अपॉइंटमेंट्स, रेकमेंडेशंस और रिपोर्ट्स व रेफरल टैब मिलते हैं। यहाँ से काउंसलर छात्रों का रिस्क लेवल देख सकते हैं, सेशन नोट्स लिख सकते हैं, चैट और वीडियो मीटिंग कर सकते हैं।',
      mr: 'काउंसलर पोर्टलमध्ये मंजूर समुपदेशकांना ओव्हरव्ह्यू, असाइंड स्टुडंट्स, रिस्क केसेस, सेशन्स, अपॉइंटमेंट्स, शिफारसी आणि रिपोर्ट्स व रेफरल टॅब मिळतात. येथून समुपदेशक जोखीम पातळी तपासू शकतात, सेशन नोट्स लिहू शकतात, चॅट आणि व्हिडिओ मीटिंग घेऊ शकतात.',
    },
    steps: {
      en: 'Register via Counselor Auth and wait for Admin approval. Once logged into Counselor Dashboard, pick any student to view history, open Counselor Chat, arrange a Jitsi meeting, or log a clinical session note.',
      hi: 'काउंसलर ऑथ से रजिस्टर करें और एडमिन अप्रूवल के बाद लॉगिन करें। डैशबोर्ड में किसी भी छात्र को चुनकर केस हिस्ट्री देखें, चैट खोलें, मीटिंग शेड्यूल करें या सेशन नोट्स सेव करें।',
      mr: 'काउंसलर ऑथमधून नोंदणी करा आणि अ‍ॅडमिनच्या मंजुरीनंतर लॉगिन करा. डॅशबोर्डवर कोणताही विद्यार्थी निवडून केस हिस्ट्री पहा, चॅट उघडा, मीटिंग ठरवा किंवा सेशन नोट्स सेव्ह करा.',
    },
  },

  admin_portal: {
    summary: {
      en: 'The Admin Portal is accessed from Admin Login at the bottom of the Role Selection screen using an admin account. It includes Executive Overview, Counselor Applications to approve or reject counselors, Clinical Telemetry, Safety Alerts, and System Health.',
      hi: 'एडमिन पोर्टल रोल सिलेक्शन स्क्रीन के नीचे दिए गए एडमिन लॉगिन से खुलता है। इसमें एडमिन काउंसलर के आवेदन अप्रूव या रिजेक्ट कर सकते हैं, ताकि केवल वेरिफाइड काउंसलर ही काउंसलर चैट में दिखें, और पूरे सिस्टम की टेलीमेट्री व सेफ्टी अलर्ट देख सकते हैं।',
      mr: 'अ‍ॅडमिन पोर्टल रोल सिलेक्शन स्क्रीनच्या तळाशी असलेल्या अ‍ॅडमिन लॉगिनमधून उघडते. येथे अ‍ॅडमिन समुपदेशकांचे अर्ज मंजूर किंवा नामंजूर करू शकतात ज्यामुळे फक्त पडताळलेले समुपदेशक काउंसलर चॅटमध्ये दिसतात, तसेच सिस्टम हेल्थ व सेफ्टी अलर्ट पाहू शकतात.',
    },
    steps: {
      en: 'Tap Admin Login on Role Selection, sign in with admin credentials, and open the Counselor Applications tab to review and approve registered counselors.',
      hi: 'रोल सिलेक्शन पर एडमिन लॉगिन पर टैप करें, एडमिन अकाउंट से साइन इन करें, और काउंसलर एप्लीकेशंस टैब से नए काउंसलर को अप्रूव करें।',
      mr: 'रोल सिलेक्शनवर अ‍ॅडमिन लॉगिन निवडा, अ‍ॅडमिन खात्याने साइन इन करा आणि समुपदेशकांचे अर्ज तपासण्यासाठी काउंसलर अ‍ॅप्लिकेशन्स टॅब उघडा.',
    },
  },

  auth_roles: {
    summary: {
      en: 'On the Choose Your Role screen, select Child, Parent, Counselor, or Admin Login at the bottom. AlphaCare supports email and password login, Google Sign-In, phone or Gmail OTP verification, and parent-managed child accounts.',
      hi: 'चूज योर रोल स्क्रीन पर आप चाइल्ड, पैरेंट, काउंसलर या नीचे एडमिन लॉगिन चुन सकते हैं। अल्फाकेयर में ईमेल-पासवर्ड, गूगल साइन-इन, फोन या जीमेल ओटीपी वेरिफिकेशन और पैरेंट द्वारा बनाए गए चाइल्ड लॉगिन की सुविधा है।',
      mr: 'चूज युवर रोल स्क्रीनवर तुम्ही चाइल्ड, पॅरेंट, काउंसलर किंवा तळाशी अ‍ॅडमिन लॉगिन निवडू शकता. अल्फाकेयरमध्ये ईमेल-पासवर्ड, गुगल साइन-इन, फोन किंवा जीमेल ओटीपी पडताळणी आणि पालकांनी तयार केलेले चाइल्ड लॉगिन उपलब्ध आहेत.',
    },
    steps: {
      en: 'Tap your role card to open its login or registration form. Parents can also create and manage child login credentials directly inside the Parent Dashboard.',
      hi: 'अपना रोल कार्ड चुनें और लॉगिन या साइन-अप पूरा करें। पैरेंट्स अपने डैशबोर्ड से भी बच्चे का अकाउंट और पासवर्ड बना सकते हैं।',
      mr: 'तुमचे रोल कार्ड निवडा आणि लॉगिन किंवा नोंदणी पूर्ण करा. पालक त्यांच्या डॅशबोर्डवरूनही मुलाचे खाते आणि पासवर्ड तयार करू शकतात.',
    },
  },

  privacy_language: {
    summary: {
      en: 'You can switch between English, Hindi, and Marathi anytime using the language button at the top of the screen or inside my Voice Guide header. Guardian consent, privacy settings, and account deletion are available under Profile & Privacy or Consent & Privacy.',
      hi: 'आप स्क्रीन के ऊपर या मेरे वॉइस गाइड हेडर में दिए गए भाषा बटन से कभी भी इंग्लिश, हिंदी या मराठी चुन सकते हैं। प्रोफाइल एंड प्राइवेसी या कंसेंट एंड प्राइवेसी से आप अभिभावक सहमति, डेटा सुरक्षा और अकाउंट सेटिंग्स मैनेज कर सकते हैं।',
      mr: 'स्क्रीनच्या वरच्या किंवा माझ्या व्हॉइस गाईड हेडरमधील भाषा बटणावरून तुम्ही कधीही इंग्लिश, हिंदी किंवा मराठी निवडू शकता. प्रोफाइल अँड प्रायव्हसी किंवा कन्सेंट अँड प्रायव्हसीमधून पालक संमती आणि गोपनीयता सेटिंग्ज व्यवस्थापित करता येतात.',
    },
    steps: {
      en: 'Tap the language pill at the top right to change language, or open Profile & Privacy in the Child Dashboard sidebar to manage consent and privacy options.',
      hi: 'भाषा बदलने के लिए ऊपर दाईं ओर भाषा बटन दबाएं, और प्राइवेसी सेटिंग्स के लिए चाइल्ड डैशबोर्ड में प्रोफाइल एंड प्राइवेसी खोलें।',
      mr: 'भाषा बदलण्यासाठी वरच्या उजव्या कोपऱ्यातील भाषा बटणावर टॅप करा आणि गोपनीयतेसाठी चाइल्ड डॅशबोर्डमध्ये प्रोफाइल अँड प्रायव्हसी उघडा.',
    },
  },

  aura_overview: {
    summary: {
      en: 'I am Aura, your AlphaCare Voice Guide! I can explain every feature in the app—including Counselor Chat, Mood Check-in, Wellness Questionnaire, Face Emotion Scan, Stress Busters games, AI Assistant, My Journal, Safety Reports, and the Parent, Counselor, or Admin portals.',
      hi: 'मैं ऑरा हूँ, आपकी अल्फाकेयर वॉइस गाइड! मैं आपको ऐप की हर एक चीज़ समझा सकती हूँ—जैसे काउंसलर चैट, मूड चेक-इन, वेलनेस प्रश्नावली, फेस इमोशन स्कैन, स्ट्रेस बस्टर्स गेम्स, एआई असिस्टेंट, माई जर्नल, सेफ्टी रिपोर्ट, और पैरेंट, काउंसलर व एडमिन पोर्टल।',
      mr: 'मी ऑरा आहे, तुमची अल्फाकेयर व्हॉइस गाईड! मी तुम्हाला अ‍ॅपमधील प्रत्येक गोष्ट समजावून सांगू शकते—जसे की काउंसलर चॅट, मूड चेक-इन, वेलनेस प्रश्नावली, फेस इमोशन स्कॅन, स्ट्रेस बस्टर्स गेम्स, एआय असिस्टंट, माय जर्नल, सेफ्टी रिपोर्ट आणि पॅरेंट, काउंसलर व अ‍ॅडमिन पोर्टल.',
    },
    steps: {
      en: 'Just ask me the name of any screen or feature—for example, say "Explain Counselor Chat", "What is in Stress Busters?", or "How does the Parent Portal work?"',
      hi: 'आप बस किसी भी फीचर का नाम बोलकर या लिखकर पूछें—जैसे "काउंसलर चैट समझाओ", "स्ट्रेस बस्टर्स में क्या है?", या "पैरेंट पोर्टल कैसे काम करता है?"',
      mr: 'तुम्ही फक्त कोणत्याही फीचरचे नाव विचारा—जसे की "काउंसलर चॅट समजावून सांग", "स्ट्रेस बस्टर्समध्ये काय आहे?", किंवा "पॅरेंट पोर्टल कसे चालते?"',
    },
  },
};

const CURRENT_SCREEN_GUIDE = {
  RoleSelection: {
    en: 'You are on the Choose Your Role screen. Pick Child, Parent, or Counselor to sign in or register, or scroll down and tap Admin Login if you are an administrator.',
    hi: 'आप अभी चूज योर रोल स्क्रीन पर हैं। लॉगिन या रजिस्ट्रेशन के लिए चाइल्ड, पैरेंट या काउंसलर चुनें, या नीचे स्क्रॉल करके एडमिन लॉगिन पर टैप करें।',
    mr: 'तुम्ही सध्या चूज युवर रोल स्क्रीनवर आहात. लॉगिन किंवा नोंदणीसाठी चाइल्ड, पॅरेंट किंवा काउंसलर निवडा, किंवा खाली स्क्रोल करून अ‍ॅडमिन लॉगिनवर टॅप करा.',
  },
  ChildDashboard: {
    en: 'You are on the Child Dashboard. Tap how you feel right now for your Mood Check-in, view My Week and Today’s Affirmation, or use the sidebar to open Counselor Chat, Wellness Check-in, Face Scan, Stress Busters, Journal, AI Assistant, or Safety Report.',
    hi: 'आप चाइल्ड डैशबोर्ड पर हैं। यहाँ आप अपना मूड चेक-इन दर्ज कर सकते हैं, माई वीक देख सकते हैं, या साइडबार से काउंसलर चैट, वेलनेस चेक-इन, फेस स्कैन, स्ट्रेस बस्टर्स, जर्नल, एआई असिस्टेंट और सेफ्टी रिपोर्ट खोल सकते हैं।',
    mr: 'तुम्ही चाइल्ड डॅशबोर्डवर आहात. येथे तुम्ही तुमचा मूड चेक-इन नोंदवू शकता, माय वीक पाहू शकता किंवा साइडबारमधून काउंसलर चॅट, वेलनेस चेक-इन, फेस स्कॅन, स्ट्रेस बस्टर्स, जर्नल, एआय असिस्टंट आणि सेफ्टी रिपोर्ट उघडू शकता.',
  },
  CounselorChat: {
    en: 'You are on Counselor Chat. If you have not linked a counselor yet, pick an Admin-approved counselor from the directory and tap Link and Start Chat; otherwise send messages, switch counselors from the header, or tap Report Concern.',
    hi: 'आप काउंसलर चैट स्क्रीन पर हैं। अगर कोई काउंसलर जुड़ा नहीं है तो लिस्ट से एप्रूव्ड काउंसलर चुनकर लिंक एंड स्टार्ट चैट पर टैप करें, वरना आप सीधे मैसेज भेज सकते हैं, ऊपर से काउंसलर बदल सकते हैं या रिपोर्ट कंसर्न दबा सकते हैं।',
    mr: 'तुम्ही काउंसलर चॅट स्क्रीनवर आहात. समुपदेशक जोडलेला नसल्यास यादीतून मंजूर समुपदेशक निवडून लिंक अँड स्टार्ट चॅटवर टॅप करा, किंवा थेट संदेश पाठवा, समुपदेशक बदला किंवा रिपोर्ट कन्सर्न वापरा.',
  },
  Questionnaire: {
    en: 'You are on the Wellness Check-in Questionnaire. Answer the 20 baseline questions and 10 adaptive follow-up questions using Never to Almost Always to get your Clinical Stress Report.',
    hi: 'आप वेलनेस चेक-इन प्रश्नावली पर हैं। अपनी क्लिनिकल स्ट्रेस रिपोर्ट पाने के लिए 20 शुरुआती और 10 अगले सवालों के जवाब Never से Almost Always के बीच चुनें।',
    mr: 'तुम्ही वेलनेस चेक-इन प्रश्नावलीवर आहात. तुमचा क्लिनिकल स्ट्रेस रिपोर्ट मिळवण्यासाठी 20 प्राथमिक आणि 10 पुढील प्रश्नांची उत्तरे Never ते Almost Always मधून निवडा.',
  },
  FacialEmotion: {
    en: 'You are on Face Emotion Scan. Grant camera consent first, then scan your expression to check your mood, stress level, and personalized activity suggestions.',
    hi: 'आप फेस इमोशन स्कैन स्क्रीन पर हैं। पहले कैमरा सहमति दें, फिर स्कैन करके अपना मूड, तनाव स्तर और सही गतिविधि का सुझाव देखें।',
    mr: 'तुम्ही फेस इमोशन स्कॅन स्क्रीनवर आहात. आधी कॅमेरा परवानगी द्या, नंतर स्कॅन करून तुमचा मूड, तणाव पातळी आणि सुचवलेल्या अ‍ॅक्टिव्हिटी पहा.',
  },
  StressBusters: {
    en: 'You are in Stress Busters! Choose Arcade for relaxing 3D games like Breathe With Me, Bubble Break, Color Calm, Zen Garden, Memory Match, or Affirmation Wheel, or open Meditation for soothing ambient sounds.',
    hi: 'आप स्ट्रेस बस्टर्स में हैं! आर्केड में ब्रीद विद मी, बबल ब्रेक, कलर काम, जेन गार्डन, मेमोरी मैच और अफर्मेशन व्हील खेलें, या मेडिटेशन में सुकून भरी ध्वनियाँ सुनें।',
    mr: 'तुम्ही स्ट्रेस बस्टर्समध्ये आहात! आर्केडमध्ये ब्रीद विथ मी, बबल ब्रेक, कलर काम, झेन गार्डन, मेमरी मॅच किंवा अफर्मेशन व्हील खेळा, किंवा मेडिटेशनमध्ये शांत आवाज ऐका.',
  },
  Chatbot: {
    en: 'You are in AI Assistant (AlphaBuddy). Type or speak to chat with your 24/7 AI friend about school, stress, feelings, or anything on your mind.',
    hi: 'आप एआई असिस्टेंट (अल्फाबडी) स्क्रीन पर हैं। पढ़ाई, तनाव या मन की कोई भी बात लिखकर या बोलकर अपने एआई दोस्त से साझा करें।',
    mr: 'तुम्ही एआय असिस्टंट (अल्फाबडी) स्क्रीनवर आहात. अभ्यास, तणाव किंवा मनातील कोणतीही गोष्ट लिहून किंवा बोलून तुमच्या एआय मित्राशी शेअर करा.',
  },
  Journal: {
    en: 'You are on My Journal. Use the Journal tab to write or dictate private reflections, or switch to Memory Wall to save gratitude and happy moments.',
    hi: 'आप माई जर्नल पर हैं। जर्नल टैब में अपने निजी विचार लिखें या बोलकर सेव करें, या मेमोरी वॉल पर आभार और खुशियों के पल जोड़ें।',
    mr: 'तुम्ही माय जर्नलवर आहात. जर्नल टॅबमध्ये तुमचे खासगी विचार लिहा किंवा बोलून सेव्ह करा, किंवा मेमरी वॉलवर आभार आणि आनंदी क्षण जतन करा.',
  },
  ParentDashboard: {
    en: 'You are on the Parent Dashboard. Switch tabs to manage My Children, view Mood Trends, submit Safety Reports, book Appointments, manage Guardian Consent, or export PDF reports.',
    hi: 'आप पैरेंट डैशबोर्ड पर हैं। ऊपर के टैब से माई चिल्ड्रन, मूड ट्रेंड्स, सेफ्टी रिपोर्ट्स, अपॉइंटमेंट्स, कंसेंट या पीडीएफ रिपोर्ट देख सकते हैं।',
    mr: 'तुम्ही पॅरेंट डॅशबोर्डवर आहात. वरच्या टॅबमधून माय चिल्ड्रन, मूड ट्रेंड्स, सेफ्टी रिपोर्ट्स, अपॉइंटमेंट्स, संमती किंवा पीडीएफ रिपोर्ट पाहू शकता.',
  },
  CounselorDashboard: {
    en: 'You are on the Counselor Dashboard. Review Assigned Students and Risk Cases, open 1-on-1 Counselor Chat, log Session notes, manage Appointments, or create Clinical Referrals.',
    hi: 'आप काउंसलर डैशबोर्ड पर हैं। यहाँ आप असाइंड छात्र और रिस्क केस देख सकते हैं, चैट खोल सकते हैं, सेशन नोट्स लिख सकते हैं और अपॉइंटमेंट व रेफरल संभाल सकते हैं।',
    mr: 'तुम्ही काउंसलर डॅशबोर्डवर आहात. येथे तुम्ही विद्यार्थी व रिस्क केसेस पाहू शकता, चॅट उघडू शकता, सेशन नोट्स लिहू शकता आणि अपॉइंटमेंट व रेफरल व्यवस्थापित करू शकता.',
  },
  AdminDashboard: {
    en: 'You are on the Admin Dashboard. Use the Counselor Applications tab to approve or reject counselors, and check Clinical Telemetry, Safety Alerts, and System Health.',
    hi: 'आप एडमिन डैशबोर्ड पर हैं। काउंसलर एप्लीकेशंस टैब से काउंसलर्स को अप्रूव या रिजेक्ट करें, और टेलीमेट्री, सेफ्टी अलर्ट्स व सिस्टम हेल्थ देखें।',
    mr: 'तुम्ही अ‍ॅडमिन डॅशबोर्डवर आहात. समुपदेशकांना मंजूर किंवा नामंजूर करण्यासाठी काउंसलर अ‍ॅप्लिकेशन्स टॅब वापरा आणि टेलीमेट्री, सेफ्टी अलर्ट्स व सिस्टम हेल्थ पहा.',
  },
};

const ALPHACARE_MANUAL_FOR_LLM = `
AlphaCare App Complete Reference (use ONLY accurate details from here):
1. Role Selection (RoleSelection): Choose Child, Parent, Counselor, or Admin Login (at bottom). Top-right has Language switcher (English, Hindi, Marathi).
2. Auth & Registration (ChildLogin, Login, ParentAuth, CounselorAuth, StaffLogin, OTP, ChildRegistration): Supports Email/Password, Google Sign-In, Phone/Gmail OTP verification, and Parent-created child accounts. Counselors register and require Admin approval before appearing in Counselor Chat.
3. Child Dashboard (ChildDashboard):
   - Mood Check-in ("How are you feeling right now?"): 6 moods (Happy, Calm, Neutral, Sad, Anxious, Angry) -> saves mood pulse, shows tailored guidance banner, updates 7-day "My Week" strip, and displays "Today's Affirmation" & "Recommended For You".
   - Sidebar navigation: Home, Wellness Check-in, Face Emotion Scan, Counselor Chat, My Journal, Stress Busters, AI Assistant, Wellness Progress, Wellness Reports, Profile & Privacy, Notifications, Log Out.
   - Confidential Safety & Bullying Report (M15): Report bullying/cyberbullying/harassment/safety concern with date, location, and details -> routed to School Counselor & Wellbeing Safety Team; track status in "My History".
4. Counselor Chat (CounselorChat):
   - Confidential 1-on-1 chat between student and Admin-approved counselor.
   - If no counselor is linked, student opens the Approved Counselors directory, views qualification/specialization/experience, and taps "Link & Start Chat". Can switch counselors anytime ("Change" / "Counselors") or tap "Report Concern".
   - Counselors can tap "Arrange Meeting" in the header to schedule a Jitsi video consultation link directly in chat.
5. Wellness Check-in (Questionnaire): 2-stage adaptive assessment: Stage 1 (20 Baseline questions across academic stress, emotions, sleep, family/friends, school, coping, self-esteem with Never/Sometimes/Often/Almost Always) -> Stage 2 (10 adaptive targeted questions) -> Clinical Stress Report with category chart and optional sharing to Parent or Counselor.
6. Face Emotion Scan (FacialEmotion): Requires camera consent -> detects emotion (Happy, Calm, Neutral, Anxious, Sad, Tense), estimates stress level, saves check-in, recommends activity or Counselor Chat.
7. Stress Busters (StressBusters): Arcade & Meditation tabs. 6 activities: Breathe With Me (4-4-4 box breathing), Bubble Break 3D, Color Calm Studio, Zen Pebble Garden, Power Affirmation Wheel, Calm Memory Match 3D, plus Meditation Sound Oasis (rain, ocean, birds, campfire, 432Hz tones). Tracks calm minutes and streaks.
8. AI Assistant / AlphaBuddy (Chatbot): 24/7 supportive AI companion for students (aged 10-18) with voice input and read-aloud in English, Hindi, Marathi. (Different from Aura, who is the 3D Voice App Guide.)
9. My Journal & Memory Wall (Journal): Private Journal (write/dictate, search, edit, AI emotion insights) + Memory Wall (gratitude, achievement, happy moment cards).
10. Parent Portal (ParentDashboard): Tabs: Overview, My Children (add/link child, reset child password without email, deactivate), Mood Trends (does NOT expose private journal text), Safety Reports, Appointments, Recommendations, Subscription. Also Consent & Privacy, Notifications, PDF Wellness Report export.
11. Counselor Portal (CounselorDashboard): Tabs: Overview, Assigned Students, Risk Cases (filter Low/Medium/High/Critical), Sessions (clinical notes), Appointments, Recommendations, Reports & Referrals.
12. Admin Portal (AdminDashboard): Tabs: Executive Overview, Counselor Applications (approve/reject counselors), Clinical Telemetry, Safety Alerts, System Health.
`.trim();

function detectTopicFromText(text = '', currentScreen = 'Home') {
  const lower = String(text || '').toLowerCase().trim();
  if (!lower) return null;

  // 1. Comparison between Counselor Chat and AI Buddy
  if (
    /(counc?el+or|counsell?or|councillor|काउंसलर|समुपदेशक).*(ai assistant|alpha\s*buddy|chatbot|एआई|अल्फाबडी)/i.test(lower) ||
    /(ai assistant|alpha\s*buddy|chatbot|एआई|अल्फाबडी).*(counc?el+or|counsell?or|councillor|काउंसलर|समुपदेशक)/i.test(lower)
  ) {
    return 'counselor_vs_ai';
  }

  // 2. Counselor Chat video meeting / Jitsi call
  if (
    (/(counc?el+or|counsell?or|councillor|काउंसलर|समुपदेशक)/i.test(lower) || currentScreen === 'CounselorChat') &&
    /(video|meet|meeting|jitsi|call|arrange|schedule|वीडियो|मीटिंग|कॉल|व्हिडिओ)/i.test(lower)
  ) {
    return 'counselor_chat_meeting';
  }

  // 3. Counselor Dashboard / Portal (check before generic counselor chat when portal/dashboard/caseload/risk/session notes mentioned)
  if (
    /(counc?el+or|counsell?or|councillor|काउंसलर|समुपदेशक)\s*(dashboard|portal|caseload|panel|डैशबोर्ड|पोर्टल|डॅशबोर्ड)/i.test(lower) ||
    /\b(caseload|risk cases?|session notes?|clinical referrals?)\b/i.test(lower)
  ) {
    return 'counselor_portal';
  }

  // 4. Counselor Chat (match broadly including speech-recognition variants like "councelor", "counsellor", "counselor check/chart")
  if (
    /\b(counc?el+or|counsell?or|councillor|counsilor)\b/i.test(lower) ||
    /(counc?el+or|counsell?or)\s*(chat|check|chart|talk|message|connect|link|directory|चैट|बात)/i.test(lower) ||
    /काउंसलर|समुपदेशक|समुपदेशन/i.test(lower)
  ) {
    return 'counselor_chat';
  }

  // 5. Face Emotion Scan
  if (
    /\b(face\s*(?:emotion)?\s*scan|facial\s*(?:emotion)?|camera\s*scan|emotion\s*scan)\b/i.test(lower) ||
    /फेस\s*स्कैन|फेस\s*इमोशन|इमोशन\s*स्कैन|चेहर|चेहऱ्या/i.test(lower)
  ) {
    return 'face_scan';
  }

  // 6. Wellness Check-in / Questionnaire
  if (
    /\b(questionn?aire|wellness\s*check(?:[\s-]*in)?|assessment|survey|20\s*questions|baseline|adaptive\s*test)\b/i.test(lower) ||
    /प्रश्नावली|वेलनेस\s*चेक|चाचणी/i.test(lower)
  ) {
    return 'questionnaire';
  }

  // 7. Specific Stress Busters games / meditation / Sound Oasis
  if (
    /\b(breathe\s*with\s*me|bubble\s*break|color\s*calm|zen\s*(?:pebble\s*)?garden|affirmation\s*wheel|calm\s*memory|memory\s*match|sound\s*oasis|432\s*hz|box\s*breathing)\b/i.test(lower) ||
    /ब्रीद\s*विद\s*मी|बबल\s*ब्रेक|कलर\s*काम|जेन\s*गार्डन|झेन\s*गार्डन|साउंड\s*ओएसिस/i.test(lower)
  ) {
    return 'stress_busters_games';
  }

  // 8. Stress Busters hub
  if (
    /\b(stress\s*busters?|stressbusters?|calming\s*games?|arcade|meditation|relax(?:ing)?\s*games?)\b/i.test(lower) ||
    /स्ट्रेस\s*बस्टर्स|मेडिटेशन|तनाव\s*(?:कम|गेम)|खेळ|खेल/i.test(lower)
  ) {
    return 'stress_busters';
  }

  // 9. AI Assistant / AlphaBuddy
  if (
    /\b(ai\s*assistant|alpha\s*buddy|chatbot|ai\s*buddy|ai\s*friend|bot)\b/i.test(lower) ||
    /अल्फाबडी|एआई\s*असिस्टेंट|एआय\s*असिस्टंट|चैटबॉट/i.test(lower)
  ) {
    return 'ai_buddy';
  }

  // 10. My Journal & Memory Wall
  if (
    /\b(journal|diary|memory\s*wall|gratitude\s*board)\b/i.test(lower) ||
    /जर्नल|डायरी|मेमोरी\s*वॉल|नोंदवही/i.test(lower)
  ) {
    return 'journal';
  }

  // 11. Confidential Safety / Bullying Report
  if (
    /\b(safety\s*report|bully(?:ing)?|cyberbully(?:ing)?|harass(?:ment)?|report\s*concern|incident\s*report)\b/i.test(lower) ||
    /बुलिंग|सेफ्टी\s*रिपोर्ट|सुरक्षा\s*रिपोर्ट|शिकायत|तक्रार|रिपोर्ट\s*कंसर्न/i.test(lower)
  ) {
    return 'safety_report';
  }

  // 12. Wellness Progress & Reports
  if (
    /\b(wellness\s*progress|wellness\s*reports?|progress\s*report|pdf\s*report|weekly\s*report|monthly\s*report|recovery\s*progress|my\s*streak)\b/i.test(lower) ||
    /वेलनेस\s*प्रोग्रेस|वेलनेस\s*रिपोर्ट|प्रगति|पीडीएफ/i.test(lower)
  ) {
    return 'reports_progress';
  }

  // 13. Daily Mood Check-in & My Week
  if (
    /\b(mood\s*check(?:[\s-]*in)?|mood\s*pulse|my\s*week|today'?s?\s*affirmation|how\s*are\s*you\s*feeling)\b/i.test(lower) ||
    /मूड\s*चेक|माई\s*वीक|माय\s*वीक/i.test(lower)
  ) {
    return 'mood_checkin';
  }

  // 14. Parent Portal
  if (
    /\b(parent\s*(?:portal|dashboard|account|login)?|my\s*children|link\s*child|reset\s*child\s*password|guardian)\b/i.test(lower) ||
    /पैरेंट|पॅरेंट|माता[\s-]*पिता|अभिभावक|पालक/i.test(lower)
  ) {
    return 'parent_portal';
  }

  // 15. Admin Portal
  if (
    /\b(admin\s*(?:portal|dashboard|login)?|staff\s*login|approve\s*counselor|counselor\s*approval|telemetry)\b/i.test(lower) ||
    /एडमिन|अ‍ॅडमिन|अप्रूवल|मंजूर/i.test(lower)
  ) {
    return 'admin_portal';
  }

  // 16. Language, Profile & Privacy, Consent
  if (
    /\b(language|hindi|marathi|english|privacy|consent|delete\s*account|settings|profile)\b/i.test(lower) ||
    /भाषा|हिंदी|मराठी|प्राइवेसी|प्रायव्हसी|कंसेंट|संमती|सेटिंग/i.test(lower)
  ) {
    return 'privacy_language';
  }

  // 17. Login, Registration, OTP, Roles
  if (
    /\b(login|sign\s*in|register|sign\s*up|signup|otp|google\s*sign|choose\s*your\s*role|roles?)\b/i.test(lower) ||
    /लॉगिन|रजिस्टर|ओटीपी|रोल/i.test(lower)
  ) {
    return 'auth_roles';
  }

  // 18. "This screen / what do I do here?"
  if (
    /\b(this\s*screen|this\s*page|what\s*(?:is|do\s*i\s*do)\s*here|where\s*am\s*i|kya\s*karu|yahan\s*kya)\b/i.test(lower) ||
    /ये\s*स्क्रीन|इस\s*पेज|यहाँ\s*क्या|इथे\s*काय|ही\s*स्क्रीन/i.test(lower)
  ) {
    return 'current_screen';
  }

  // 19. Aura overview / "explain everything" / "what can you do"
  if (
    /\b(who\s*are\s*you|what\s*is\s*aura|what\s*can\s*you\s*do|explain\s*(?:everything|alphacare|all)|all\s*features|about\s*alphacare|how\s*does\s*alphacare\s*work|guide\s*me|help\s*me)\b/i.test(lower) ||
    /(?:हर\s*एक|सारी|सभी|सब)\s*(?:चीज|चीज़|फीचर)|अल्फाकेयर\s*क्या|तुम\s*कौन|आप\s*कौन|क्या\s*कर\s*सकती|प्रत्येक\s*गोष्ट|सर्व\s*काही|तू\s*कोण/i.test(lower) ||
    /\b(har\s*ek\s*chiz|har\s*ek\s*cheez|sab\s*kuch|sab\s*batao|all\s*about)\b/i.test(lower)
  ) {
    return 'aura_overview';
  }

  return null;
}

function isDetailOrStepFollowUp(text = '') {
  const lower = String(text || '').toLowerCase();
  return /\b(how\s*to|steps?|step[\s-]*by[\s-]*step|detail|more\s*info|tell\s*me\s*more|explain\s*more|use\s*it|start\s*it|kaise\s*(?:use|kare|karu|chalu|khol)|aur\s*batao|detail\s*mein|kase\s*vapra|pudhe\s*sang)\b/i.test(lower) ||
    /कैसे\s*(?:करें|करूं|चलाएं|खोलें|इस्तेमाल|उपयोग)|और\s*बताओ|विस्तार|कसे\s*वापरावे|पुढे\s*सांग/i.test(text);
}

function findPreviousTopicFromHistory(history = [], currentScreen = 'Home') {
  if (!Array.isArray(history) || history.length === 0) return null;
  for (let i = history.length - 1; i >= 0; i--) {
    const msg = history[i];
    if (msg?.role === 'user') {
      const detected = detectTopicFromText(msg.text || msg.content || '', currentScreen);
      if (detected && detected !== 'current_screen') {
        return detected;
      }
    }
  }
  return null;
}

function buildAuraSystemPrompt({ userName = 'Friend', currentScreen = 'Home', langInstruction = '' }) {
  const hasRealName = userName && !['friend', 'user', 'student', 'counselor', 'alphacare counselor'].includes(String(userName).trim().toLowerCase());
  const nameLine = hasRealName
    ? `You are speaking with ${userName}. Always address ${userName} warmly by their name (${userName}) in your response.`
    : `You are speaking with a user.`;
  return [
    `You are Aura, AlphaCare's friendly, accurate 3D Animated Virtual Guide Girl.`,
    `${nameLine} The user is currently on screen: "${currentScreen}".`,
    langInstruction,
    `Your job is to guide users clearly and accurately on every feature, screen, and role in AlphaCare.`,
    `Never claim to be AlphaBuddy, a doctor, or a therapist. Never invent screens or buttons that do not exist.`,
    `Keep replies warm, direct, accurate, and spoken-friendly (2 to 4 short sentences). Do NOT use markdown like ** or #. Do NOT use emojis that break voice synthesis.`,
    ALPHACARE_MANUAL_FOR_LLM,
  ].join('\n\n');
}

function isGenericGuideName(name = '') {
  const clean = String(name || '').trim().toLowerCase();
  return !clean || ['friend', 'user', 'student', 'counselor', 'alphacare counselor'].includes(clean);
}

function personalizeGuideReply(text = '', effectiveName = 'Friend', effectiveLang = 'en') {
  const cleanText = String(text || '').trim();
  const cleanName = String(effectiveName || '').trim();
  if (!cleanText || isGenericGuideName(cleanName)) return cleanText;
  if (cleanText.toLowerCase().includes(cleanName.toLowerCase())) return cleanText;
  if (effectiveLang === 'hi') return `नमस्ते ${cleanName}! ${cleanText}`;
  if (effectiveLang === 'mr') return `नमस्कार ${cleanName}! ${cleanText}`;
  return `Hi ${cleanName}! ${cleanText}`;
}

function getSmartAuraFallback({ effectiveName = 'Friend', effectiveLang = 'en', currentScreen = 'Home' }) {
  const screenMeta = CURRENT_SCREEN_GUIDE[currentScreen];
  const screenName = SCREEN_NAMES_READABLE[currentScreen]?.[effectiveLang] || currentScreen;

  if (effectiveLang === 'hi') {
    if (screenMeta?.hi) {
      return `मैं ऑरा हूँ, ${effectiveName}! ${screenMeta.hi} आप चाहें तो मुझसे काउंसलर चैट, वेलनेस चेक-इन, फेस स्कैन, स्ट्रेस बस्टर्स, जर्नल या पैरेंट पोर्टल के बारे में भी पूछ सकते हैं।`;
    }
    return `मैं ऑरा हूँ, ${effectiveName}! आप अभी ${screenName} पर हैं। आप मुझसे अल्फाकेयर के किसी भी फीचर—जैसे काउंसलर चैट, वेलनेस चेक-इन, फेस स्कैन, स्ट्रेस बस्टर्स, जर्नल या पैरेंट व काउंसलर पोर्टल—के बारे में पूछ सकते हैं।`;
  }

  if (effectiveLang === 'mr') {
    if (screenMeta?.mr) {
      return `मी ऑरा आहे, ${effectiveName}! ${screenMeta.mr} तुम्हाला हवे असल्यास काउंसलर चॅट, वेलनेस चेक-इन, फेस स्कॅन, स्ट्रेस बस्टर्स, जर्नल किंवा पॅरेंट पोर्टलबद्दलही विचारू शकता.`;
    }
    return `मी ऑरा आहे, ${effectiveName}! तुम्ही सध्या ${screenName} वर आहात. तुम्ही मला अल्फाकेयरमधील कोणत्याही फीचरबद्दल—जसे की काउंसलर चॅट, वेलनेस चेक-इन, फेस स्कॅन, स्ट्रेस बस्टर्स किंवा पॅरेंट पोर्टल—विचारू शकता.`;
  }

  if (screenMeta?.en) {
    return `I am Aura, ${effectiveName}! ${screenMeta.en} Feel free to ask me about any feature like Counselor Chat, Wellness Check-in, Face Emotion Scan, Stress Busters, My Journal, or the Parent, Counselor, and Admin portals.`;
  }
  return `I am Aura, ${effectiveName}! You are currently on ${screenName}. Ask me to explain any AlphaCare feature—like Counselor Chat, Wellness Check-in, Face Emotion Scan, Stress Busters, My Journal, Safety Reports, or the Parent and Counselor portals.`;
}

function matchAuraGuideResponse({ message, history = [], userName = 'Friend', language = 'en', currentScreen = 'Home' }) {
  const effectiveLang = detectGuideLanguage(message, language);
  const effectiveName = userName || 'Friend';

  let topic = detectTopicFromText(message, currentScreen);
  const wantsSteps = isDetailOrStepFollowUp(message);

  // If user asked a follow-up ("how do I use it?", "aur detail mein batao"), inherit previous topic
  if (!topic && wantsSteps) {
    topic = findPreviousTopicFromHistory(history, currentScreen);
  }

  if (topic === 'current_screen') {
    const rawScreenText = CURRENT_SCREEN_GUIDE[currentScreen]?.[effectiveLang] || getSmartAuraFallback({ effectiveName, effectiveLang, currentScreen });
    return {
      matched: true,
      response: personalizeGuideReply(rawScreenText, effectiveName, effectiveLang),
      detectedLanguage: effectiveLang,
      topic: 'current_screen',
    };
  }

  if (topic && TOPIC_GUIDES[topic]) {
    const guide = TOPIC_GUIDES[topic];
    const summary = guide.summary[effectiveLang] || guide.summary.en;
    const steps = guide.steps[effectiveLang] || guide.steps.en;
    // Provide concise summary, and append step-by-step details when user asks how/steps/explain
    const asksHow = wantsSteps || /\b(explain|samjhao|samjha|samjhana|samjhaiye|samjaav|samjav|batao|bataiye|sang|sanga|guide|how|use|work)\b/i.test(message) ||
      /समझाओ|समझाइए|बताओ|बताइए|कैसे|सांग|सांगा|समजाव/i.test(message);

    const rawResponse = wantsSteps && !detectTopicFromText(message, currentScreen)
      ? steps
      : (asksHow && steps ? `${summary} ${steps}` : summary);

    return {
      matched: true,
      response: personalizeGuideReply(rawResponse, effectiveName, effectiveLang),
      detectedLanguage: effectiveLang,
      topic,
    };
  }

  return {
    matched: false,
    detectedLanguage: effectiveLang,
  };
}

module.exports = {
  detectGuideLanguage,
  buildAuraSystemPrompt,
  matchAuraGuideResponse,
  getSmartAuraFallback,
  ALPHACARE_MANUAL_FOR_LLM,
};
