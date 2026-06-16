import express from "express";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CODES_FILE = path.join(__dirname, "codes.json");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

async function loadCodes() {
  const raw = await fs.readFile(CODES_FILE, "utf-8");
  return JSON.parse(raw);
}

async function saveCodes(codes) {
  await fs.writeFile(CODES_FILE, JSON.stringify(codes, null, 2));
}

function buildPrompt({ teacherName, className, situation, facts, tone, personalNote }) {
  return `Write an email from a student to their teacher.

Teacher: ${teacherName}
Class: ${className}
Situation: ${situation}
Facts to include (use these exactly, don't invent extra details): ${facts}
Tone: ${tone}
${personalNote ? `The student wants this phrase or idea included somewhere, in their own voice: "${personalNote}"` : ""}

Rules:
- Sound like a real teenager wrote it: natural, a little informal where appropriate, but respectful.
- Do NOT use generic AI-sounding phrases like "I hope this email finds you well", "I wanted to reach out", "I am writing to inform you", etc.
- Keep it short - a few sentences, not a formal letter.
- Use only the facts given. Do not make up dates, assignment names, or excuses that weren't provided.
- Include a short, natural subject line.
- Output ONLY the subject line and email body, nothing else. Format as:
Subject: <subject>

<body>`;
}

app.post("/api/generate", async (req, res) => {
  try {
    const { code, teacherName, className, situation, facts, tone, personalNote } = req.body;

    if (!teacherName || !className || !situation || !facts) {
      return res.status(400).json({ error: "Missing required fields." });
    }

    const codes = await loadCodes();
    if (!code || !codes[code] || codes[code] <= 0) {
      return res.status(402).json({ error: "Invalid or out-of-credits code. Buy more credits to keep using this." });
    }

    const prompt = buildPrompt({ teacherName, className, situation, facts, tone: tone || "polite", personalNote });

    const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.8,
      }),
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error("Groq API error:", errText);
      return res.status(502).json({ error: "AI service error. Try again in a moment." });
    }

    const data = await groqRes.json();
    const draft = data.choices?.[0]?.message?.content?.trim();

    if (!draft) {
      return res.status(502).json({ error: "No draft returned. Try again." });
    }

    // Only spend the credit after a successful generation.
    codes[code] -= 1;
    await saveCodes(codes);

    res.json({ draft, creditsLeft: codes[code] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Something went wrong." });
  }
});

// Simple admin route to issue new codes after you get paid (e.g. via Venmo).
// Protect this with your own secret - never share ADMIN_SECRET.
app.post("/api/admin/add-code", async (req, res) => {
  const { secret, code, credits } = req.body;
  if (secret !== process.env.ADMIN_SECRET) {
    return res.status(403).json({ error: "Not authorized." });
  }
  if (!code || !credits) {
    return res.status(400).json({ error: "Missing code or credits." });
  }
  const codes = await loadCodes();
  codes[code] = Number(credits);
  await saveCodes(codes);
  res.json({ ok: true, codes });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Teacher Email Helper running at http://localhost:${PORT}`);
});
