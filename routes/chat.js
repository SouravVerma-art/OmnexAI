const express = require("express");
const router = express.Router();
const { GoogleGenerativeAI } = require("@google/generative-ai");

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// POST /api/chat
router.post("/chat", async (req, res) => {
  const { message, history = [] } = req.body;

  if (!message || typeof message !== "string") {
    return res.status(400).json({ error: "Message is required." });
  }

  try {
    const model = genAI.getGenerativeModel({
      model: "gemini-3.1-flash-lite-preview",
      systemInstruction: "You are a professional AI assistant. Give clear, correct, and structured answers."
    });

    // Build chat history for context
    const chat = model.startChat({
      history: history.map((msg) => ({
        role: msg.role,
        parts: [{ text: msg.text }],
      })),
      generationConfig: {
        temperature: 0.9,
        maxOutputTokens: 2048,
      },
    });

    const result = await chat.sendMessage(message);
    const responseText = result.response.text();

    res.json({ reply: responseText });
  } catch (err) {
    console.error("Gemini API Error:", err.message);
    res.status(500).json({ error: err.message || "Something went wrong." });
  }
});

// POST /api/optimize
router.post("/optimize", async (req, res) => {
  const { prompt } = req.body;

  if (!prompt || typeof prompt !== "string") {
    return res.status(400).json({ error: "Prompt is required." });
  }

  if (!prompt.trim()) {
    return res.status(400).json({ error: "Prompt cannot be empty." });
  }

  try {
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const optimizeInstruction = `You are a prompt optimization expert. Your job is to rewrite the user's prompt to make it clearer, more specific, and more likely to get a great AI response.

Rules:
- Keep the original intent and meaning intact
- Make it more detailed, structured, and precise
- Add context where helpful
- Remove ambiguity
- Return ONLY the optimized prompt — no explanations, no "Here is your optimized prompt:", no quotes, no extra text. Just the improved prompt itself.

User's original prompt:
${prompt}`;

    const result = await model.generateContent(optimizeInstruction);
    const optimized = result.response.text().trim();

    res.json({ optimized });
  } catch (err) {
    console.error("Optimize API Error:", err.message);
    res.status(500).json({ error: err.message || "Something went wrong." });
  }
});

module.exports = router;
