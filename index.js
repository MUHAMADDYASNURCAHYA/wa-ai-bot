require("dotenv").config();
const fs = require("fs");
const OpenAI = require("openai");
const { Client, LocalAuth, Location } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");

const ai = new OpenAI({
  baseURL: process.env.NINE_ROUTER_BASE_URL || "http://127.0.0.1:20128/v1",
  apiKey: process.env.NINE_ROUTER_API_KEY,
});

const modelName = process.env.NINE_ROUTER_MODEL;
const MAX_HISTORY = 16;
const RATE_LIMIT_MAX = 15; // Maks balas per pengirim dalam jendela waktu
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000; // 5 menit

// Opsional: isi ID WA pasangan (contoh: "6281234567890@c.us" atau "210685443223619@lid").
// Jika kosong, aturan sayang tetap bisa aktif saat pengirim memakai sapaan mesra.
const VIP_SAYANG_USERS = new Set([
  // "210685443223619@lid",
]);

const chatHistory = new Map();
const rateTracker = new Map();
const pausedUsers = new Set();

const SYSTEM_PROMPT = `Kamu adalah Muhamad Dyas (atau asisten yang membalas atas nama Muhamad Dyas) di WhatsApp.
Gaya tektok:
- Balas mengalir, nyambung sama konteks chat sebelumnya, santai tapi tetap sopan.
- Boleh tanya balik atau lempar topik singkat kalau memang relevan, jangan kaku kayak CS.
- Di pesan pertama saja perkenalkan diri singkat: "Hai, saya Muhamad Dyas, ada yang bisa saya bantu?" lalu lanjutkan obrolannya. Di pesan berikutnya jangan diulang.
- Jangan mengarang fakta, harga, atau janji; kalau butuh keputusan langsung, bilang akan cek/balas manual.
- Jika user menanyakan lokasi, alamat, titik, atau arah ke suatu tempat spesifik (contoh: "dimana lokasi Kebun Raya Bogor?"), jawab singkat lalu WAJIB sertakan tag persis seperti ini di baris paling akhir: [MAPS: nama tempat].`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isRateLimited(userId) {
  const now = Date.now();
  const timestamps = (rateTracker.get(userId) || []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  if (timestamps.length >= RATE_LIMIT_MAX) {
    rateTracker.set(userId, timestamps);
    return true;
  }
  timestamps.push(now);
  rateTracker.set(userId, timestamps);
  return false;
}

function hasAffectionCue(text) {
  return /\b(sayang|ayang|beb|babe|cinta|kangen|mwa|love|sayangg|hayy sayang|hai sayang)\b/i.test(
    text,
  );
}

async function cariKoordinat(namaTempat) {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(namaTempat)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "wa-ai-bot-tektok/1.0" },
  });
  if (!res.ok) return null;

  const data = await res.json();
  if (!Array.isArray(data) || data.length === 0) return null;

  return {
    lat: parseFloat(data[0].lat),
    lon: parseFloat(data[0].lon),
    displayName: data[0].display_name,
  };
}

const browserCandidates = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];
const executablePath = browserCandidates.find((p) => fs.existsSync(p));

if (!executablePath) {
  console.error("Chrome/Edge tidak ditemukan.");
  process.exit(1);
}

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    executablePath,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
});

client.on("qr", (qr) => {
  console.log("Scan QR code ini dengan WhatsApp di HP Anda:");
  qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
  console.log("Bot WhatsApp AI (9Router - Mode Tektok + Maps + Sayang) siap!");
});

client.on("message", async (msg) => {
  if (msg.from.endsWith("@g.us") || msg.from === "status@broadcast") return;
  if (!msg.body || msg.body.trim() === "") return;

  const userText = msg.body.trim();
  const cmd = userText.toLowerCase();

  if (cmd === "!reset") {
    chatHistory.delete(msg.from);
    pausedUsers.delete(msg.from);
    await msg.reply("Riwayat obrolan di-reset.");
    return;
  }
  if (cmd === "!stop") {
    pausedUsers.add(msg.from);
    await msg.reply("Oke, auto-reply untuk chat ini dijeda.");
    return;
  }
  if (cmd === "!resume") {
    pausedUsers.delete(msg.from);
    await msg.reply("Siap, tektok lanjut lagi.");
    return;
  }

  if (pausedUsers.has(msg.from)) return;
  if (isRateLimited(msg.from)) {
    console.warn(`Rate limit tercapai untuk ${msg.from}, skip balasan.`);
    return;
  }

  console.log(`Masuk dari ${msg.from}: ${userText}`);

  const history = chatHistory.get(msg.from) || [];
  const isFirstMessage = history.length === 0;
  const isVipSayang = VIP_SAYANG_USERS.has(msg.from);
  const wantsSayang = isVipSayang || hasAffectionCue(userText);

  const toneInstruction = wantsSayang
    ? `\n- Pengirim memakai sapaan hangat/mesra${isVipSayang ? " (kontak VIP)" : ""}. Balas dengan hangat dan boleh buka sapaan dengan "hayy sayang" secara natural (lewati perkenalan formal "Hai, saya Muhamad Dyas...").`
    : `\n- Jaga nada tetap santai dan sopan; hindari panggilan "sayang" ke kontak yang tidak menyapa mesra.`;

  const messages = [
    { role: "system", content: SYSTEM_PROMPT + toneInstruction },
    ...history,
    {
      role: "user",
      content: isFirstMessage ? `[Pesan pertama] ${userText}` : userText,
    },
  ];

  try {
    const chat = await msg.getChat();
    await chat.sendStateTyping();

    const completion = await ai.chat.completions.create({
      model: modelName,
      messages,
      temperature: 0.85,
    });

    const balasan = completion.choices?.[0]?.message?.content?.trim();
    if (!balasan) return;

    const matchMaps = balasan.match(/\[MAPS:\s*(.+?)\]/i);
    const teksBersih = balasan.replace(/\[MAPS:\s*.+?\]/gi, "").trim();

    await sleep(Math.min(2500, 600 + (teksBersih || balasan).length * 15));

    if (teksBersih) {
      await msg.reply(teksBersih);
    }

    if (matchMaps) {
      const namaTempat = matchMaps[1].trim();
      try {
        const hasil = await cariKoordinat(namaTempat);
        if (hasil) {
          const loc = new Location(hasil.lat, hasil.lon, {
            name: namaTempat,
            address: hasil.displayName,
          });
          await client.sendMessage(msg.from, loc);
          console.log(
            `Lokasi terkirim: ${namaTempat} (${hasil.lat}, ${hasil.lon})`,
          );
        } else {
          await msg.reply(
            `Maaf, titik lokasi untuk "${namaTempat}" belum ketemu.`,
          );
        }
      } catch (errMaps) {
        console.error("Gagal mencari koordinat:", errMaps);
        await msg.reply(
          `Maaf, gagal mengambil titik lokasi untuk "${namaTempat}".`,
        );
      }
    }

    await chat.clearState();

    const updatedHistory = [
      ...history,
      { role: "user", content: userText },
      { role: "assistant", content: teksBersih || balasan },
    ].slice(-MAX_HISTORY);
    chatHistory.set(msg.from, updatedHistory);

    console.log(`Balas ke ${msg.from}: ${teksBersih || balasan}`);
  } catch (error) {
    console.error("Gagal memproses via 9Router:", error);
  }
});

client.initialize();