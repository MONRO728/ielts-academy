import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { EssayFeedback } from '../types';
import {
  PenTool,
  Sparkles,
  Save,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  RefreshCw
} from 'lucide-react';

interface WritingEssayNoteProps {
  moduleId: number;
}

const TASK1_CHART_DATA = [
  { year: 2000, a: 45, b: 30, c: 12 },
  { year: 2005, a: 60, b: 42, c: 22 },
  { year: 2010, a: 74, b: 58, c: 38 },
  { year: 2015, a: 83, b: 71, c: 55 },
  { year: 2020, a: 90, b: 84, c: 72 },
];

const PROMPTS: Record<number, { taskType: string; minWords: number; prompt: string; aiContext?: string }> = {
  4: {
    taskType: 'IELTS Academic Writing Task 1',
    minWords: 150,
    prompt:
      "The chart below shows the percentage of households in three countries (Country A, Country B, and Country C) that owned a computer between 2000 and 2020. Summarize the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.",
    aiContext:
      "Chart Data (% of households owning a computer): 2000 (Country A: 45%, Country B: 30%, Country C: 12%); 2005 (A: 60%, B: 42%, C: 22%); 2010 (A: 74%, B: 58%, C: 38%); 2015 (A: 83%, B: 71%, C: 55%); 2020 (A: 90%, B: 84%, C: 72%).",
  },
  5: {
    taskType: 'IELTS Writing Task 2 (Essay)',
    minWords: 250,
    prompt:
      "Some people believe that online education is more effective than traditional classroom learning, while others argue that face-to-face interaction with teachers is essential. Discuss both views and give your own opinion. Write at least 250 words.",
  },
};

const Task1Chart: React.FC = () => {
  const maxVal = 100;
  const chartHeight = 200;
  const chartWidth = 560;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const groupWidth = plotW / TASK1_CHART_DATA.length;
  const barWidth = 18;
  const barGap = 5;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h4 className="text-xs sm:text-sm font-bold text-slate-800">
          Households Owning a Computer (%), 2000–2020
        </h4>
        <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-indigo-600 inline-block" /> Country A
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Country B
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-amber-500 inline-block" /> Country C
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full min-w-[460px] h-auto"
          role="img"
          aria-label="Bar chart of computer ownership percentage in Country A, Country B, and Country C from 2000 to 2020"
        >
          {/* Horizontal grid lines & Y-axis labels */}
          {[0, 20, 40, 60, 80, 100].map((tick) => {
            const y = padTop + plotH - (tick / maxVal) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="#64748b"
                  fontWeight="600"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {/* Grouped bars */}
          {TASK1_CHART_DATA.map((d, idx) => {
            const groupCenter = padLeft + idx * groupWidth + groupWidth / 2;
            const totalBarsW = barWidth * 3 + barGap * 2;
            const startX = groupCenter - totalBarsW / 2;

            const bars = [
              { val: d.a, color: '#4f46e5', label: 'A' },
              { val: d.b, color: '#10b981', label: 'B' },
              { val: d.c, color: '#f59e0b', label: 'C' },
            ];

            return (
              <g key={d.year}>
                {bars.map((b, bIdx) => {
                  const h = (b.val / maxVal) * plotH;
                  const x = startX + bIdx * (barWidth + barGap);
                  const y = padTop + plotH - h;
                  return (
                    <g key={b.label}>
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={h}
                        rx={3}
                        fill={b.color}
                      />
                      <text
                        x={x + barWidth / 2}
                        y={y - 4}
                        textAnchor="middle"
                        fontSize="9"
                        fill="#334155"
                        fontWeight="700"
                      >
                        {b.val}
                      </text>
                    </g>
                  );
                })}
                <text
                  x={groupCenter}
                  y={chartHeight - 10}
                  textAnchor="middle"
                  fontSize="11"
                  fill="#1e293b"
                  fontWeight="700"
                >
                  {d.year}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

export const WritingEssayNote: React.FC<WritingEssayNoteProps> = ({ moduleId }) => {
  const { currentUser } = useAuth();
  const config = PROMPTS[moduleId] || PROMPTS[5];
  const userId = currentUser?.id || 'guest_user';
  const localKey = `ielts_writing_note_${userId}_m${moduleId}`;

  const [essay, setEssay] = useState('');
  const [feedback, setFeedback] = useState<EssayFeedback | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wordCount = essay.trim() ? essay.trim().split(/\s+/).length : 0;

  // Load saved essay & feedback (Supabase -> fallback localStorage)
  useEffect(() => {
    let active = true;

    const loadDraft = async () => {
      try {
        const localSaved = localStorage.getItem(localKey);
        if (localSaved && active) {
          const parsed = JSON.parse(localSaved);
          setEssay(parsed.essay || '');
          setFeedback(parsed.feedback || null);
        }
      } catch {}

      if (isSupabaseConfigured && currentUser?.id) {
        const { data } = await supabase
          .from('writing_essays')
          .select('essay_text, ai_feedback')
          .eq('user_id', currentUser.id)
          .eq('module_id', moduleId)
          .maybeSingle();

        if (data && active) {
          setEssay(data.essay_text || '');
          setFeedback(data.ai_feedback || null);
        }
      }
    };

    loadDraft();
    return () => {
      active = false;
    };
  }, [localKey, currentUser?.id, moduleId]);

  const persistEssay = async (textToSave: string, fbToSave: EssayFeedback | null) => {
    const wc = textToSave.trim() ? textToSave.trim().split(/\s+/).length : 0;
    localStorage.setItem(localKey, JSON.stringify({ essay: textToSave, feedback: fbToSave }));

    if (isSupabaseConfigured && currentUser?.id) {
      await supabase.from('writing_essays').upsert(
        {
          user_id: currentUser.id,
          module_id: moduleId,
          prompt: config.prompt,
          essay_text: textToSave,
          word_count: wc,
          ai_feedback: fbToSave,
          band_score: fbToSave?.overallBand ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,module_id' }
      );
    }
  };

  const handleSaveNote = async () => {
    setSaving(true);
    await persistEssay(essay, feedback);
    setSaving(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleCheckWithAI = async () => {
    setError(null);
    if (wordCount < 20) {
      setError("AI tekshiruvi uchun kamida 20 ta so'zdan iborat insho yozing.");
      return;
    }

    setChecking(true);
    try {
      const response = await fetch('/api/check-essay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          essay,
          prompt: config.aiContext ? `${config.prompt}\n\n${config.aiContext}` : config.prompt,
          taskType: config.taskType,
        }),
      });

      const data = await response.json();
      if (!response.ok || data.error) {
        setError(data.error || "AI tekshiruvida xatolik yuz berdi.");
      } else if (data.feedback) {
        setFeedback(data.feedback);
        await persistEssay(essay, data.feedback);
      }
    } catch (err: any) {
      setError(err?.message || "Server bilan bog'lanishda xatolik yuz berdi.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="bg-white p-6 sm:p-8 rounded-2xl border border-indigo-200/80 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-indigo-600 mb-1">
            <PenTool className="w-4 h-4" />
            Amaliy Note Topshirig'i — {config.taskType}
          </div>
          <h3 className="text-lg sm:text-xl font-extrabold text-slate-900">
            Essey Yozish va Gemini AI Tekshiruvi
          </h3>
        </div>
        <div className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
          wordCount >= config.minWords
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-slate-50 text-slate-600 border-slate-200'
        }`}>
          So'zlar soni: {wordCount} / {config.minWords}+
        </div>
      </div>

      {/* Topic Prompt */}
      <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-1.5">
        <div className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
          Topshiriq Mavzusi (Prompt):
        </div>
        <p className="text-xs sm:text-sm text-indigo-950 leading-relaxed">
          {config.prompt}
        </p>
      </div>

      {/* Visual Chart for Writing Task 1 (Module 4) */}
      {moduleId === 4 && <Task1Chart />}

      {/* Essay Textarea */}
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
          Insho (Essay Note) matnini shu yerga yozing:
        </label>
        <textarea
          rows={10}
          value={essay}
          onChange={(e) => setEssay(e.target.value)}
          placeholder="Write your IELTS essay here in English..."
          className="w-full p-4 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm text-slate-800 leading-relaxed"
        />
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Inshoingiz muvaffaqiyatli saqlandi!</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={handleCheckWithAI}
          disabled={checking}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs sm:text-sm shadow-md shadow-indigo-600/20 flex items-center gap-2 transition-all disabled:opacity-50"
        >
          {checking ? (
            <>
              <RefreshCw className="w-4 h-4 animate-spin" />
              Gemini AI tekshirmoqda...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              Gemini AI orqali Tekshirish
            </>
          )}
        </button>

        <button
          onClick={handleSaveNote}
          disabled={saving}
          className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs sm:text-sm flex items-center gap-1.5 transition-all disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? "Saqlanmoqda..." : "Qoralamani Saqlash"}
        </button>
      </div>

      {/* AI Feedback Results */}
      {feedback && (
        <div className="pt-5 border-t border-slate-200 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-indigo-950 to-slate-900 text-white p-5 rounded-2xl">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-indigo-300 font-bold">
                Gemini AI IELTS Bahosi
              </span>
              <h4 className="text-lg font-extrabold mt-0.5">Taxminiy Band Score</h4>
              <p className="text-xs text-slate-300 mt-1">{feedback.summary}</p>
            </div>
            <div className="w-20 h-20 rounded-2xl bg-amber-400 text-slate-950 flex flex-col items-center justify-center shrink-0 shadow-lg">
              <span className="text-[10px] font-bold uppercase">Band</span>
              <span className="text-3xl font-extrabold">{feedback.overallBand}</span>
            </div>
          </div>

          {/* 4 Criteria */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-[11px] text-slate-500 font-semibold">Task Response</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">{feedback.taskResponse}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-[11px] text-slate-500 font-semibold">Coherence & Cohesion</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">{feedback.coherenceCohesion}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-[11px] text-slate-500 font-semibold">Lexical Resource</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">{feedback.lexicalResource}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <div className="text-[11px] text-slate-500 font-semibold">Grammar Range</div>
              <div className="text-xl font-extrabold text-slate-900 mt-1">{feedback.grammaticalRange}</div>
            </div>
          </div>

          {/* Strengths & Improvements */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <h5 className="text-xs font-bold uppercase text-emerald-900">Kuchli Tomonlar</h5>
              <ul className="space-y-1.5 text-xs text-emerald-950">
                {(feedback.strengths || []).map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
              <h5 className="text-xs font-bold uppercase text-amber-900">Yaxshilash Uchun Tavsiyalar</h5>
              <ul className="space-y-1.5 text-xs text-amber-950">
                {(feedback.improvements || []).map((imp, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                    <span>{imp}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Grammar Corrections */}
          {feedback.correctedSentences && feedback.correctedSentences.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-bold uppercase text-slate-700">Grammatik Tuzatishlar</h5>
              <div className="space-y-2">
                {feedback.correctedSentences.map((item, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                    <div className="text-rose-600 line-through">{item.original}</div>
                    <div className="text-emerald-700 font-semibold">{item.corrected}</div>
                    <div className="text-slate-500">{item.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
