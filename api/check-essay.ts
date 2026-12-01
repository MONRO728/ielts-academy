export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return res.status(500).json({
      error: "GOOGLE_API_KEY server muhitida (.env / Vercel Environment Variables) topilmadi.",
    });
  }

  try {
    const { essay, prompt, taskType } = req.body || {};

    if (!essay || typeof essay !== 'string' || essay.trim().length < 20) {
      return res.status(400).json({
        error: "Iltimos, tekshirish uchun kamida 20 ta belgidan iborat insho (essay) yozing.",
      });
    }

    const systemInstruction = `You are a certified IELTS Writing Examiner.
Evaluate the student's ${taskType || 'IELTS Writing'} essay strictly according to official IELTS Writing Band Descriptors.
Respond ONLY with valid JSON matching this exact schema (no markdown fences, no extra text). Write all explanations, summary, strengths, improvements, and reasons in clear Uzbek language (O'zbek tilida):
{
  "overallBand": 6.5,
  "taskResponse": 6.5,
  "coherenceCohesion": 6.5,
  "lexicalResource": 6.0,
  "grammaticalRange": 6.5,
  "summary": "Umumiy baho va qisqacha xulosa (O'zbek tilida)",
  "strengths": ["Kuchli tomon 1", "Kuchli tomon 2"],
  "improvements": ["Tavsiya 1", "Tavsiya 2", "Tavsiya 3"],
  "correctedSentences": [
    {
      "original": "Original sentence with mistake",
      "corrected": "Corrected sentence",
      "reason": "Xato sababi (O'zbek tilida)"
    }
  ]
}`;

    const userContent = `Task Type: ${taskType || 'IELTS Writing'}
Prompt: ${prompt || 'General IELTS Writing Task'}

Student Essay:
${essay}`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: `${systemInstruction}\n\n${userContent}` }],
          },
        ],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiRes.ok) {
      const errBody = await geminiRes.text();
      return res.status(geminiRes.status).json({
        error: `Gemini API xatoligi (${geminiRes.status}): ${errBody.slice(0, 200)}`,
      });
    }

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!rawText) {
      return res.status(500).json({ error: "Gemini AI dan javob olinmadi." });
    }

    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const feedback = JSON.parse(cleaned);

    return res.status(200).json({ feedback });
  } catch (err: any) {
    return res.status(500).json({
      error: err?.message || "Inshoni tekshirishda kutilmagan xatolik yuz berdi.",
    });
  }
}
