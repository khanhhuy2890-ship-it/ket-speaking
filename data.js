// Dữ liệu dùng chung cho trình duyệt và server (ES module).
// Muốn thêm chủ đề / câu hỏi: chỉ cần sửa file này.

export const MAX_ANSWER_SECONDS = 45;

export const PARTNER = { name: "Alex", avatar: "👧" };

// ---------------------------------------------------------------------------
// Giọng AI tự nhiên (Kokoro, chạy trên server). Chỉ giọng nữ.
// ---------------------------------------------------------------------------
export const NEURAL_VOICES = [
  { id: "bf_emma", name: "Emma", accent: "en-GB", note: "Anh-Anh, nhẹ nhàng" },
  { id: "bf_isabella", name: "Isabella", accent: "en-GB", note: "Anh-Anh, trầm ấm" },
  { id: "bf_alice", name: "Alice", accent: "en-GB", note: "Anh-Anh" },
  { id: "bf_lily", name: "Lily", accent: "en-GB", note: "Anh-Anh, trẻ" },
  { id: "af_heart", name: "Heart", accent: "en-US", note: "Anh-Mỹ, ấm, tự nhiên nhất" },
  { id: "af_bella", name: "Bella", accent: "en-US", note: "Anh-Mỹ, tươi tắn, trẻ" },
  { id: "af_nicole", name: "Nicole", accent: "en-US", note: "Anh-Mỹ, nói nhỏ nhẹ" },
  { id: "af_sarah", name: "Sarah", accent: "en-US", note: "Anh-Mỹ" },
  { id: "af_sky", name: "Sky", accent: "en-US", note: "Anh-Mỹ, trẻ" },
  { id: "af_aoede", name: "Aoede", accent: "en-US", note: "Anh-Mỹ" },
  { id: "af_kore", name: "Kore", accent: "en-US", note: "Anh-Mỹ" },
];

/** Giọng mặc định theo vai và accent đã chọn. */
export function defaultNeuralVoice(role, accent) {
  if (role === "partner") return "af_bella";
  return accent === "en-US" ? "af_heart" : "bf_emma";
}

/** Câu giám khảo nói ở đầu Part 2 (dùng chung cho web và bản giọng thu sẵn). */
export const part2Intro = (set) =>
  `Now, in this part of the test, you are going to talk together. Here are some pictures that show ${set.show}. ${set.question} Say why or why not. All right? Now, talk together.`;

/** Câu mẫu khi nghe thử giọng trong Cài đặt. */
export const PREVIEW_TEXT = {
  examiner: "Hello. What's your name? And how old are you?",
  partner: `Hi, I'm ${PARTNER.name}. I really like going to the cinema with my friends, because it's fun.`,
};

/** Tách lời đọc thành từng câu (mỗi câu = một file âm thanh). */
export function speechChunks(text) {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  const out = [];
  let start = 0;
  words.forEach((w, i) => {
    if (/[.?!]["')]?$/.test(w) || i === words.length - 1) {
      out.push({ start, end: i, text: words.slice(start, i + 1).join(" ") });
      start = i + 1;
    }
  });
  return out;
}

// ---------------------------------------------------------------------------
// PART 1 — Interview. Mỗi chủ đề 8 câu, xếp từ DỄ đến KHÓ:
//   câu 1–3: dễ (Yes/No, thông tin đơn giản) · câu 4–5: vừa (bao lâu một lần, quá khứ…)
//   câu 6–7: khó (so sánh, nêu ý kiến + lý do) · câu 8: "Tell us about…" (nói dài 3–5 câu)
// Muốn thêm chủ đề: thêm một object theo mẫu (id KHÔNG trùng, không đổi id cũ để giữ bài mẫu).
// ---------------------------------------------------------------------------
export const PART1_TOPICS = [
  {
    id: "personal",
    icon: "🙋",
    name: "Personal information",
    vi: "Giới thiệu bản thân (Phase 1)",
    intro: "Hello. Let's start the test.",
    questions: [
      "What's your name?",
      "How old are you?",
      "Where do you live?",
      "Do you work or are you a student?",
      "Who do you live with?",
      "What do you like doing in the evening?",
      "What did you do last weekend?",
    ],
    tell: "Tell me something about where you live.",
  },
  {
    id: "books-films",
    icon: "🎬",
    name: "Books and films",
    vi: "Sách và phim",
    intro: "Now let's talk about books and films.",
    questions: [
      "Do you like reading?",
      "What is your favourite type of book?",
      "Who is your favourite actor?",
      "How often do you go to the cinema?",
      "What was the last film you saw?",
      "Do you prefer to read a book or watch a film?",
      "Are you a fan of watching films? Why or why not?",
    ],
    tell: "Tell us about your favourite film.",
  },
  {
    id: "clothes",
    icon: "👕",
    name: "Clothes and accessories",
    vi: "Quần áo và phụ kiện",
    intro: "Now let's talk about clothes and accessories.",
    questions: [
      "Do you wear a uniform at school?",
      "What is your favourite colour for clothes?",
      "What do you wear at the weekend?",
      "Who buys your clothes?",
      "What did you wear yesterday?",
      "Do you like shopping for clothes? Why or why not?",
      "Do you prefer comfortable clothes or fashionable clothes? Why?",
    ],
    tell: "Tell us about the clothes and accessories you wear every day.",
  },
  {
    id: "technology",
    icon: "📱",
    name: "Communication and technology",
    vi: "Giao tiếp và công nghệ",
    intro: "Now let's talk about communication and technology.",
    questions: [
      "Do you have a mobile phone?",
      "Which apps do you use the most?",
      "How often do you use the internet?",
      "How do you usually talk to your friends?",
      "What did you do online yesterday?",
      "Do you prefer calling or sending messages? Why?",
      "Would you like to have a new phone? Why or why not?",
    ],
    tell: "Tell us about how you use technology every day.",
  },
  {
    id: "education",
    icon: "🏫",
    name: "Education",
    vi: "Trường học",
    intro: "Now let's talk about school.",
    questions: [
      "What is your favourite subject?",
      "How do you get to school?",
      "What time do your lessons start?",
      "What do you do at break time?",
      "What did you learn at school yesterday?",
      "Which subject don't you like? Why?",
      "What do you want to study in the future? Why?",
    ],
    tell: "Tell us about your school.",
  },
  {
    id: "family",
    icon: "👨‍👩‍👧",
    name: "Family and friends",
    vi: "Gia đình và bạn bè",
    intro: "Now let's talk about family and friends.",
    questions: [
      "Have you got any brothers or sisters?",
      "How many people are there in your family?",
      "Who is your best friend?",
      "How often do you see your friends?",
      "What did you do with your family last weekend?",
      "What do you and your friends like doing together? Why?",
      "Where would you like to go with your family on holiday? Why?",
    ],
    tell: "Tell us about your best friend.",
  },
  {
    id: "food",
    icon: "🍜",
    name: "Food and drink",
    vi: "Đồ ăn và thức uống",
    intro: "Now let's talk about food and drink.",
    questions: [
      "What is your favourite food?",
      "What do you usually have for breakfast?",
      "Who cooks in your family?",
      "How often do you eat fruit and vegetables?",
      "What did you have for dinner yesterday?",
      "Do you prefer eating at home or in a restaurant? Why?",
      "Do you like fast food? Why or why not?",
    ],
    tell: "Tell us about your favourite meal.",
  },
  {
    id: "health",
    icon: "💪",
    name: "Health, medicine and exercise",
    vi: "Sức khỏe và thể dục",
    intro: "Now let's talk about health and exercise.",
    questions: [
      "Do you do any exercise?",
      "What time do you usually go to bed?",
      "Do you eat healthy food?",
      "What do you do when you feel ill?",
      "When did you last go to the doctor?",
      "Is sleep important for you? Why?",
      "Do you like doing exercise with your friends? Why or why not?",
    ],
    tell: "Tell us about what you do to keep fit.",
  },
  {
    id: "hobbies",
    icon: "🎨",
    name: "Hobbies and leisure",
    vi: "Sở thích và giải trí",
    intro: "Now let's talk about hobbies.",
    questions: [
      "Do you play a musical instrument?",
      "What do you do in your free time?",
      "What kind of music do you like?",
      "Who do you spend your free time with?",
      "What did you do last weekend?",
      "Do you prefer indoor or outdoor activities? Why?",
      "What new hobby would you like to try? Why?",
    ],
    tell: "Tell us about your favourite hobby.",
  },
  {
    id: "home",
    icon: "🏠",
    name: "House and home",
    vi: "Nhà cửa",
    intro: "Now let's talk about your home.",
    questions: [
      "Do you live in a house or a flat?",
      "How many rooms are there in your home?",
      "Do you have your own bedroom?",
      "What is in your bedroom?",
      "What did you do at home yesterday evening?",
      "What is your favourite room? Why?",
      "Would you like to live in a different home? Why or why not?",
    ],
    tell: "Tell us about your home.",
  },
  {
    id: "feelings",
    icon: "😊",
    name: "Personal feelings and experiences",
    vi: "Cảm xúc và trải nghiệm",
    intro: "Now let's talk about feelings and experiences.",
    questions: [
      "What makes you happy?",
      "What makes you laugh?",
      "How do you feel on your birthday?",
      "What do you do when you feel bored?",
      "What was the best day of your last holiday?",
      "What is the best present you've ever had? Why?",
      "Do you get nervous before tests? What do you do?",
    ],
    tell: "Tell us about a happy day you remember.",
  },
  {
    id: "places",
    icon: "🏙️",
    name: "Places, town and countryside",
    vi: "Nơi chốn, thành phố và nông thôn",
    intro: "Now let's talk about places.",
    questions: [
      "Is there a park near your home?",
      "Do you live in a town or in the countryside?",
      "Is your town quiet or busy?",
      "Where do you go with your friends in your town?",
      "Where did you go in your town last weekend?",
      "What can tourists see in your city?",
      "Would you like to live in the countryside? Why or why not?",
    ],
    tell: "Tell us about your town or city.",
  },
  {
    id: "shopping",
    icon: "🛍️",
    name: "Shopping",
    vi: "Mua sắm",
    intro: "Now let's talk about shopping.",
    questions: [
      "Do you like shopping?",
      "Who do you go shopping with?",
      "Where do you usually go shopping?",
      "How often do you go to the supermarket?",
      "What did you buy the last time you went shopping?",
      "Do you prefer shopping online or in shops? Why?",
      "What would you like to buy next? Why?",
    ],
    tell: "Tell us about your favourite shop.",
  },
  {
    id: "sport",
    icon: "⚽",
    name: "Sport",
    vi: "Thể thao",
    intro: "Now let's talk about sport.",
    questions: [
      "Can you swim?",
      "What is your favourite sport?",
      "Who is your favourite sports player?",
      "How often do you do sport at school?",
      "What sport did you do last week?",
      "Do you prefer playing sport or watching sport? Why?",
      "What sport would you like to try? Why?",
    ],
    tell: "Tell us about a sport you enjoy.",
  },
  {
    id: "nature",
    icon: "🌦️",
    name: "The natural world and weather",
    vi: "Thiên nhiên và thời tiết",
    intro: "Now let's talk about nature and the weather.",
    questions: [
      "Do you like animals?",
      "What is your favourite animal?",
      "What is the weather like today?",
      "What do you do when it's very hot?",
      "Have you ever been to a zoo?",
      "What is your favourite season? Why?",
      "Do you prefer the beach or the mountains? Why?",
    ],
    tell: "Tell us about the weather in your country.",
  },
  {
    id: "travel",
    icon: "✈️",
    name: "Travel and transport",
    vi: "Du lịch và phương tiện",
    intro: "Now let's talk about travel and transport.",
    questions: [
      "Can you ride a bike?",
      "How do you usually travel to school?",
      "Who do you go on holiday with?",
      "Have you ever been on a plane?",
      "Where did you go on your last holiday?",
      "Do you prefer holidays by the sea or in a city? Why?",
      "Where would you like to go on holiday? Why?",
    ],
    tell: "Tell us about a holiday you enjoyed.",
  },
  {
    id: "work",
    icon: "👩‍🔧",
    name: "Work and jobs",
    vi: "Công việc và nghề nghiệp",
    intro: "Now let's talk about jobs.",
    questions: [
      "What do your parents do?",
      "Do you help your family at home?",
      "What job do you think is interesting?",
      "Would you like to work in an office?",
      "What job did you want to do when you were small?",
      "Is it better to work inside or outside? Why?",
      "Would you like to be a teacher? Why or why not?",
    ],
    tell: "Tell us about a job you would like to do.",
  },
];

/** Mức độ của câu thứ i (0-based) trong một chủ đề Part 1. */
export function questionLevel(i, total = 8) {
  if (i >= total - 1) return { key: "long", vi: "Nói dài" };
  if (i <= 2) return { key: "easy", vi: "Dễ" };
  if (i <= 4) return { key: "medium", vi: "Vừa" };
  return { key: "hard", vi: "Khó" };
}

// ---------------------------------------------------------------------------
// PART 2 — Discussion with pictures. Học sinh hỏi Alex 2 câu, Alex hỏi lại 2 câu.
// ---------------------------------------------------------------------------
export const PART2_SETS = [
  {
    id: "entertainment",
    name: "Entertainment",
    vi: "Các loại hình giải trí",
    show: "different types of entertainment",
    question: "Do you like these different types of entertainment?",
    items: [
      { emoji: "🎸", label: "Going to a rock concert" },
      { emoji: "🎻", label: "Going to a classical concert" },
      { emoji: "🎬", label: "Watching a film at the cinema" },
      { emoji: "🖼️", label: "Visiting an art gallery" },
      { emoji: "🎮", label: "Playing video games with friends" },
    ],
    examples: ["Do you like going to rock concerts?", "Do you prefer the cinema or video games?", "Have you ever been to an art gallery?"],
  },
  {
    id: "holidays",
    name: "Holidays",
    vi: "Các kiểu kỳ nghỉ",
    show: "different holidays",
    question: "Do you like these different holidays?",
    items: [
      { emoji: "🏖️", label: "A beach holiday" },
      { emoji: "⛺", label: "Camping in the forest" },
      { emoji: "🏙️", label: "Visiting a big city" },
      { emoji: "⛷️", label: "A skiing holiday" },
      { emoji: "🚢", label: "A holiday on a ship" },
    ],
    examples: ["Do you like going to the beach?", "Have you ever been camping?", "Which holiday do you like best?"],
  },
  {
    id: "free-time",
    name: "Free-time activities",
    vi: "Hoạt động lúc rảnh",
    show: "different free-time activities",
    question: "Do you like these different free-time activities?",
    items: [
      { emoji: "📚", label: "Reading books" },
      { emoji: "🍳", label: "Cooking" },
      { emoji: "🎹", label: "Playing the piano" },
      { emoji: "🎨", label: "Drawing and painting" },
      { emoji: "🌻", label: "Gardening" },
    ],
    examples: ["Do you like cooking?", "Can you play the piano?", "Do you prefer reading or drawing?"],
  },
  {
    id: "sports",
    name: "Sports",
    vi: "Các môn thể thao",
    show: "different sports",
    question: "Do you like these different sports?",
    items: [
      { emoji: "⚽", label: "Football" },
      { emoji: "🏊", label: "Swimming" },
      { emoji: "🎾", label: "Tennis" },
      { emoji: "🚴", label: "Cycling" },
      { emoji: "🏀", label: "Basketball" },
    ],
    examples: ["Do you like playing football?", "Can you swim?", "Which sport do you like best?"],
  },
  {
    id: "food",
    name: "Food",
    vi: "Các loại đồ ăn",
    show: "different types of food",
    question: "Do you like these different types of food?",
    items: [
      { emoji: "🍕", label: "Pizza" },
      { emoji: "🥗", label: "Salad" },
      { emoji: "🍣", label: "Sushi" },
      { emoji: "🍔", label: "Burgers" },
      { emoji: "🍜", label: "Noodle soup" },
    ],
    examples: ["Do you like eating pizza?", "Have you ever tried sushi?", "Do you prefer burgers or noodle soup?"],
  },
  {
    id: "transport",
    name: "Ways of travelling",
    vi: "Các cách đi lại",
    show: "different ways of travelling",
    question: "Do you like these different ways of travelling?",
    items: [
      { emoji: "✈️", label: "By plane" },
      { emoji: "🚆", label: "By train" },
      { emoji: "🚌", label: "By bus" },
      { emoji: "🚲", label: "By bike" },
      { emoji: "🚗", label: "By car" },
    ],
    examples: ["Do you like travelling by plane?", "How do you go to school?", "Do you prefer the train or the bus?"],
  },
  {
    id: "weekend-places",
    name: "Places to go at the weekend",
    vi: "Nơi đi chơi cuối tuần",
    show: "different places to go at the weekend",
    question: "Do you like going to these different places at the weekend?",
    items: [
      { emoji: "🦁", label: "The zoo" },
      { emoji: "🛍️", label: "A shopping centre" },
      { emoji: "🏛️", label: "A museum" },
      { emoji: "🌳", label: "A park" },
      { emoji: "🎢", label: "A theme park" },
    ],
    examples: ["Do you like going to the zoo?", "How often do you go to the park?", "Which place do you like best?"],
  },
  {
    id: "jobs",
    name: "Jobs",
    vi: "Các nghề nghiệp",
    show: "different jobs",
    question: "Do you think these different jobs are interesting?",
    items: [
      { emoji: "👩‍⚕️", label: "A doctor" },
      { emoji: "👨‍✈️", label: "A pilot" },
      { emoji: "👨‍🍳", label: "A chef" },
      { emoji: "👩‍🏫", label: "A teacher" },
      { emoji: "👨‍🌾", label: "A farmer" },
    ],
    examples: ["Do you think a pilot's job is interesting?", "Would you like to be a doctor?", "Which job is the most difficult?"],
  },
  {
    id: "pets",
    name: "Pets",
    vi: "Thú cưng",
    show: "different pets",
    question: "Do you like these different pets?",
    items: [
      { emoji: "🐶", label: "A dog" },
      { emoji: "🐱", label: "A cat" },
      { emoji: "🐠", label: "Fish" },
      { emoji: "🐰", label: "A rabbit" },
      { emoji: "🦜", label: "A parrot" },
    ],
    examples: ["Do you like dogs?", "Have you got a pet?", "Do you prefer cats or rabbits?"],
  },
  {
    id: "birthday",
    name: "Birthday celebrations",
    vi: "Các cách tổ chức sinh nhật",
    show: "different ways to celebrate a birthday",
    question: "Do you like these different ways to celebrate a birthday?",
    items: [
      { emoji: "🎉", label: "A party at home" },
      { emoji: "🍽️", label: "Dinner at a restaurant" },
      { emoji: "🎬", label: "Going to the cinema" },
      { emoji: "🎳", label: "Going bowling" },
      { emoji: "🧺", label: "A picnic in the park" },
    ],
    examples: ["Do you like having a party at home?", "Have you ever been bowling?", "How do you usually celebrate your birthday?"],
  },
  {
    id: "learning",
    name: "Ways of learning",
    vi: "Các cách học",
    show: "different ways of learning",
    question: "Do you like these different ways of learning?",
    items: [
      { emoji: "📖", label: "Studying in a library" },
      { emoji: "💻", label: "Having lessons online" },
      { emoji: "👥", label: "Studying in a group" },
      { emoji: "📱", label: "Learning with apps" },
      { emoji: "🚌", label: "Going on a school trip" },
    ],
    examples: ["Do you like studying in a library?", "Do you prefer online lessons or lessons at school?", "Do you use apps to learn English?"],
  },
  {
    id: "music",
    name: "Music",
    vi: "Các thể loại nhạc",
    show: "different types of music",
    question: "Do you like these different types of music?",
    items: [
      { emoji: "🎤", label: "Pop music" },
      { emoji: "🎸", label: "Rock music" },
      { emoji: "🎻", label: "Classical music" },
      { emoji: "🎷", label: "Jazz" },
      { emoji: "🥁", label: "Traditional music" },
    ],
    examples: ["Do you like pop music?", "Who is your favourite singer?", "Do you prefer rock or classical music?"],
  },
];

// Khung câu gợi ý
export const ASK_FRAMES = [
  "Do you like …? Why?",
  "Which one do you like best?",
  "Do you prefer … or …?",
  "How often do you …?",
  "Have you ever …?",
  "What do you think about …?",
];

export const ANSWER_FRAMES = [
  "Yes, I do. I like … because …",
  "No, I don't. I think it's … but …",
  "My favourite … is … because …",
  "I usually … with my … on …",
  "I prefer … because it's more …",
];

// ---------------------------------------------------------------------------
// Tiêu chí chấm A2 Key Speaking (thang 0–5 mỗi tiêu chí)
// ---------------------------------------------------------------------------
export const CRITERIA = [
  {
    key: "grammar_vocabulary",
    en: "Grammar & Vocabulary",
    vi: "Ngữ pháp & Từ vựng",
    bands: {
      5: "Kiểm soát tốt các cấu trúc ngữ pháp đơn giản. Dùng vốn từ phù hợp, khá đa dạng khi nói về tình huống hằng ngày.",
      3: "Kiểm soát đủ các cấu trúc ngữ pháp đơn giản. Dùng từ vựng phù hợp để nói về tình huống hằng ngày.",
      1: "Chỉ kiểm soát được một vài cấu trúc ngữ pháp. Chủ yếu dùng từ đơn lẻ và cụm từ rời rạc.",
    },
  },
  {
    key: "pronunciation",
    en: "Pronunciation",
    vi: "Phát âm",
    bands: {
      5: "Phần lớn dễ hiểu; kiểm soát được một phần ngữ điệu câu và trọng âm từ.",
      3: "Phần lớn dễ hiểu dù khả năng kiểm soát ngữ âm còn hạn chế.",
      1: "Kiểm soát ngữ âm rất hạn chế, người nghe thường khó hiểu.",
    },
  },
  {
    key: "interactive_communication",
    en: "Interactive Communication",
    vi: "Tương tác giao tiếp",
    bands: {
      5: "Duy trì được các trao đổi đơn giản. Rất ít cần gợi ý hay hỗ trợ.",
      3: "Duy trì được trao đổi đơn giản dù còn khó khăn. Cần gợi ý và hỗ trợ.",
      1: "Rất khó duy trì trao đổi đơn giản. Cần thêm nhiều gợi ý, hỗ trợ.",
    },
  },
  {
    key: "global_achievement",
    en: "Global Achievement",
    vi: "Hoàn thành tổng thể",
    bands: {
      5: "Giao tiếp được trong tình huống hằng ngày dù còn ngập ngừng. Nói được câu dài hơn, nhưng chưa dùng được ngôn ngữ phức tạp trừ những câu đã luyện kỹ.",
      3: "Truyền đạt được ý cơ bản trong tình huống rất quen thuộc. Câu trả lời thường rất ngắn (từ hoặc cụm từ), hay ngập ngừng, ngắt quãng.",
      1: "Khó truyền đạt ý cơ bản ngay cả trong tình huống rất quen thuộc. Chỉ nói cụm ngắn hoặc từ đơn lẻ, ngập ngừng nhiều.",
    },
  },
];

export function bandText(criterion, score) {
  if (criterion.bands[score]) return criterion.bands[score];
  if (score === 4) return "Có đặc điểm của cả band 3 và band 5.";
  if (score === 2) return "Có đặc điểm của cả band 1 và band 3.";
  return "Dưới band 1.";
}

// ---------------------------------------------------------------------------
// Bài mẫu: khoá ghép câu trả lời hay với câu hỏi (dùng chung cho server và trình duyệt)
// ---------------------------------------------------------------------------
export const normText = (s) => String(s ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

/** Part 1: theo từng câu hỏi của chủ đề. Part 2: theo bộ tranh + loại (bạn hỏi Alex / bạn trả lời Alex). */
export function sampleKey(part, topicId, questionOrRole) {
  return Number(part) === 1
    ? `1|${topicId}|${normText(questionOrRole)}`
    : `2|${topicId}|${questionOrRole === "question" ? "question" : "answer"}`;
}

/** Chuẩn hoá tên học sinh: bỏ khoảng trắng thừa, viết hoa chữ đầu mỗi từ ("nguyễn  minh anh" -> "Nguyễn Minh Anh"). */
export function cleanStudentName(s) {
  return String(s ?? "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .split(" ")
    .map((w) => {
      if (!w) return w;
      const allCaps = w.length > 1 && !/\d/.test(w) && w === w.toLocaleUpperCase("vi") && w !== w.toLocaleLowerCase("vi");
      const rest = allCaps ? w.slice(1).toLocaleLowerCase("vi") : w.slice(1);
      return w[0].toLocaleUpperCase("vi") + rest;
    })
    .join(" ");
}
