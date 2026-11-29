const { cmd } = require('../command');
const axios = require('axios');

if (!global.__activeQuizzes) global.__activeQuizzes = new Map();
if (!global.__quizScores) global.__quizScores = new Map();

const FALLBACK_QUESTIONS = [
    { q: 'Which data structure uses LIFO (Last In, First Out)?', options: ['Queue', 'Stack', 'Linked List', 'Tree'], answer: 'Stack' },
    { q: 'What is the time complexity of Binary Search on a sorted array?', options: ['O(n)', 'O(log n)', 'O(n^2)', 'O(1)'], answer: 'O(log n)' },
    { q: 'Which protocol is used to securely transfer web pages over HTTPS?', options: ['FTP', 'TLS/SSL', 'SMTP', 'ARP'], answer: 'TLS/SSL' },
    { q: 'Which planet in our solar system has the most moons?', options: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'], answer: 'Saturn' },
    { q: 'In JavaScript, what does `typeof null` return?', options: ['null', 'undefined', 'object', 'boolean'], answer: 'object' },
    { q: 'What is the capital of France?', options: ['Berlin', 'Madrid', 'Paris', 'Rome'], answer: 'Paris' },
    { q: 'Which element has the chemical symbol "Au"?', options: ['Silver', 'Aluminium', 'Gold', 'Argon'], answer: 'Gold' },
    { q: 'How many bones are in the adult human body?', options: ['196', '206', '216', '226'], answer: '206' }
];

function decodeHtml(str) {
    return str
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
}

async function fetchQuestion() {
    try {
        const res = await axios.get('https://opentdb.com/api.php?amount=1&type=multiple', { timeout: 6000 });
        const item = res.data?.results?.[0];
        if (item) {
            const correct = decodeHtml(item.correct_answer);
            const all = [...item.incorrect_answers.map(decodeHtml), correct]
                .sort(() => Math.random() - 0.5);
            return { q: decodeHtml(item.question), options: all, answer: correct };
        }
    } catch (_) {}
    return FALLBACK_QUESTIONS[Math.floor(Math.random() * FALLBACK_QUESTIONS.length)];
}

// ─── Quiz Start ───────────────────────────────────────────────────────────────
cmd({
    pattern: 'quiz',
    alias: ['trivia', 'qna'],
    react: '🧠',
    desc: 'Start a 30-second group trivia quiz',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    if (global.__activeQuizzes.has(from)) {
        return reply('⏳ A quiz is already active! Use `.ans <A/B/C/D>` to answer it first.');
    }

    const item = await fetchQuestion();
    const letters = ['A', 'B', 'C', 'D'];
    const correctIndex = item.options.findIndex(o => o.toLowerCase() === item.answer.toLowerCase());
    const correctLetter = letters[correctIndex] || 'A';

    const optText = item.options.map((opt, idx) => `*${letters[idx]}.* ${opt}`).join('\n');
    const msg =
        `🧠 *TRIVIA QUIZ — 30 Seconds!*\n\n` +
        `❓ *${item.q}*\n\n` +
        `${optText}\n\n` +
        `👉 Type *\`.ans A\`* (or B/C/D) before time runs out!\n` +
        `> Powered by ${global.botName || 'XYMBOT'}`;

    const timer = setTimeout(async () => {
        if (global.__activeQuizzes.has(from)) {
            global.__activeQuizzes.delete(from);
            await conn.sendMessage(from, {
                text: `⏰ *Time's up!* Nobody answered correctly.\n✅ *Correct Answer:* *${correctLetter}. ${item.answer}*`
            });
        }
    }, 30000);

    global.__activeQuizzes.set(from, {
        answer: item.answer.toLowerCase(),
        letter: correctLetter.toLowerCase(),
        rawAnswer: `${correctLetter}. ${item.answer}`,
        timer
    });

    await conn.sendMessage(from, { text: msg }, { quoted: mek });
});

// ─── Answer Submission ────────────────────────────────────────────────────────
cmd({
    pattern: 'ans',
    alias: ['answer'],
    react: '🎯',
    desc: 'Submit your answer to the active quiz',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { from, sender, args, reply }) => {
    const active = global.__activeQuizzes.get(from);
    if (!active) return reply('❓ No active quiz right now. Start one with `.quiz`!');

    const guess = args.join(' ').trim().toLowerCase();
    if (!guess) return reply('✍️ Type `.ans A` (or B, C, D, or the full answer text).');

    if (guess === active.letter || guess === active.answer) {
        clearTimeout(active.timer);
        global.__activeQuizzes.delete(from);

        const prev = global.__quizScores.get(sender) || 0;
        const next = prev + 10;
        global.__quizScores.set(sender, next);

        await conn.sendMessage(from, {
            text: `🎉 *CORRECT!* @${sender.split('@')[0]} wins *+10 pts*!\n✅ *Answer:* ${active.rawAnswer}\n🏆 *Your Total Score:* ${next} pts`,
            mentions: [sender]
        }, { quoted: mek });
    } else {
        reply(`❌ Wrong! Keep trying... (Hint: pick *A, B, C,* or *D*)`);
    }
});

// ─── Quiz Scores ──────────────────────────────────────────────────────────────
cmd({
    pattern: 'quizscore',
    alias: ['scores', 'leaderboard'],
    react: '🏆',
    desc: 'Show quiz leaderboard for this session',
    category: 'game',
    filename: __filename
},
async (conn, mek, m, { from, reply }) => {
    if (!global.__quizScores || global.__quizScores.size === 0) {
        return reply('🏆 No scores yet! Start a quiz with `.quiz`');
    }
    const sorted = [...global.__quizScores.entries()].sort((a, b) => b[1] - a[1]);
    let text = `🏆 *QUIZ LEADERBOARD*\n\n`;
    const medals = ['🥇', '🥈', '🥉'];
    sorted.forEach(([jid, pts], i) => {
        const num = jid.split('@')[0];
        text += `${medals[i] || `${i + 1}.`} @${num} — *${pts} pts*\n`;
    });
    text += `\n> Powered by ${global.botName || 'XYMBOT'}`;
    await conn.sendMessage(from, {
        text,
        mentions: sorted.map(([jid]) => jid)
    }, { quoted: mek });
});
