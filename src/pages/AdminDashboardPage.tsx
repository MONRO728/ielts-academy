import React, { useState, useEffect, useCallback } from 'react';
import { modulesData } from '../data/courseData';
import { useAuth } from '../context/AuthContext';
import { certificateService } from '../services/certificateService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Certificate } from '../types';
import { 
  ShieldAlert, 
  Users, 
  BookOpen, 
  Award, 
  Save, 
  Check, 
  Lock,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Search,
  BarChart3
} from 'lucide-react';

interface StudentProgressSummary {
  id: string;
  fullName: string;
  email: string;
  role: 'student' | 'admin';
  registeredAt: string;
  completedLessonsCount: number;
  completedModules: number[];
  unlockedModules: number[];
  currentModuleId: number;
  coursePercentage: number;
  moduleScores: Record<number, number>;
  certificateStatus?: 'pending' | 'approved' | 'rejected';
}

interface AdminDashboardPageProps {
  onNavigate: (page: string, params?: any) => void;
}

export const AdminDashboardPage: React.FC<AdminDashboardPageProps> = ({ onNavigate }) => {
  const { currentUser, sendPasswordResetEmail } = useAuth();
  const [activeTab, setActiveTab] = useState<'students' | 'certificates' | 'overview' | 'content'>('students');
  const [resetSentEmail, setResetSentEmail] = useState<string | null>(null);
  const [selectedModuleId, setSelectedModuleId] = useState<number>(1);
  const [saveNotice, setSaveNotice] = useState(false);

  const [certRequests, setCertRequests] = useState<Certificate[]>([]);
  const [loadingCerts, setLoadingCerts] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const [students, setStudents] = useState<StudentProgressSummary[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  const loadCertRequests = useCallback(async () => {
    setLoadingCerts(true);
    const data = await certificateService.getAllCertificatesForAdmin();
    setCertRequests(data);
    setLoadingCerts(false);
  }, []);

  const loadStudentsProgress = useCallback(async () => {
    setLoadingStudents(true);
    try {
      if (isSupabaseConfigured) {
        const [profilesRes, lessonsRes, modulesRes, attemptsRes, certsRes] = await Promise.all([
          supabase.from('profiles').select('id, full_name, email, role, created_at').order('created_at', { ascending: false }),
          supabase.from('lesson_progress').select('user_id, lesson_id'),
          supabase.from('module_progress').select('user_id, module_id, is_unlocked, is_completed'),
          supabase.from('test_attempts').select('user_id, module_id, percentage, passed'),
          supabase.from('certificates').select('user_id, status'),
        ]);

        const profiles = profilesRes.data || [];
        const lessons = lessonsRes.data || [];
        const mods = modulesRes.data || [];
        const attempts = attemptsRes.data || [];
        const certs = certsRes.data || [];

        const summaries: StudentProgressSummary[] = profiles.map((p: any) => {
          const userLessons = new Set(
            lessons.filter((l: any) => l.user_id === p.id).map((l: any) => Number(l.lesson_id))
          );
          const completedSet = new Set<number>();
          const unlockedSet = new Set<number>([1]);
          const moduleScores: Record<number, number> = {};

          for (const m of mods.filter((x: any) => x.user_id === p.id)) {
            const mid = Number(m.module_id);
            if (m.is_unlocked) unlockedSet.add(mid);
            if (m.is_completed) {
              completedSet.add(mid);
              unlockedSet.add(mid);
              if (mid + 1 <= 7) unlockedSet.add(mid + 1);
            }
          }

          for (const a of attempts.filter((x: any) => x.user_id === p.id)) {
            const mid = Number(a.module_id);
            moduleScores[mid] = Math.max(moduleScores[mid] || 0, Number(a.percentage || 0));
            if (a.passed) {
              completedSet.add(mid);
              unlockedSet.add(mid);
              if (mid + 1 <= 7) unlockedSet.add(mid + 1);
            }
          }

          const completedModules = Array.from(completedSet).sort((a, b) => a - b);
          const unlockedModules = Array.from(unlockedSet).sort((a, b) => a - b);

          let currentModuleId = 1;
          for (const md of modulesData) {
            if (unlockedModules.includes(md.id) && !completedModules.includes(md.id)) {
              currentModuleId = md.id;
              break;
            }
            if (completedModules.length >= 7) {
              currentModuleId = 7;
            }
          }

          const coursePercentage = Math.min(
            100,
            Math.round((userLessons.size / 21) * 60 + (completedModules.length / 7) * 40)
          );

          const certRow = certs.find((c: any) => c.user_id === p.id);

          return {
            id: p.id,
            fullName: p.full_name || p.email?.split('@')[0] || 'Talaba',
            email: p.email || '',
            role: p.role || 'student',
            registeredAt: p.created_at
              ? new Date(p.created_at).toLocaleDateString('uz-UZ')
              : '',
            completedLessonsCount: userLessons.size,
            completedModules,
            unlockedModules,
            currentModuleId,
            coursePercentage,
            moduleScores,
            certificateStatus: certRow?.status,
          };
        });

        setStudents(summaries);
      } else {
        const localUsers = JSON.parse(localStorage.getItem('ielts_platform_users') || '[]');
        const summaries: StudentProgressSummary[] = localUsers.map((u: any) => {
          const prog = JSON.parse(localStorage.getItem(`ielts_progress_${u.id}`) || '{}');
          const completedModules: number[] = prog.completedModules || [];
          const unlockedModules: number[] = prog.unlockedModules || [1];
          const completedLessonsCount = (prog.completedLessons || []).length;
          const moduleScores: Record<number, number> = {};
          Object.entries(prog.testScores || {}).forEach(([k, v]: any) => {
            moduleScores[Number(k)] = v.percentage || 0;
          });
          const currentModuleId =
            modulesData.find(m => unlockedModules.includes(m.id) && !completedModules.includes(m.id))?.id || 7;
          const coursePercentage = Math.min(
            100,
            Math.round((completedLessonsCount / 21) * 60 + (completedModules.length / 7) * 40)
          );

          return {
            id: u.id,
            fullName: u.fullName || u.email,
            email: u.email,
            role: u.role || 'student',
            registeredAt: u.registeredAt ? new Date(u.registeredAt).toLocaleDateString('uz-UZ') : '',
            completedLessonsCount,
            completedModules,
            unlockedModules,
            currentModuleId,
            coursePercentage,
            moduleScores,
            certificateStatus: prog.certificateStatus,
          };
        });
        setStudents(summaries);
      }
    } catch (err) {
      console.error('Failed to load students progress:', err);
    } finally {
      setLoadingStudents(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      loadCertRequests();
      loadStudentsProgress();
    }
  }, [currentUser?.role, loadCertRequests, loadStudentsProgress]);

  const filteredStudents = students.filter(s => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return s.fullName.toLowerCase().includes(q) || s.email.toLowerCase().includes(q);
  });

  const handleApprove = async (certificateId: string) => {
    if (!currentUser) return;
    setActionLoadingId(certificateId);
    await certificateService.approveCertificate(certificateId, currentUser.id);
    await loadCertRequests();
    setActionLoadingId(null);
  };

  const handleReject = async (certificateId: string) => {
    const note = prompt("Rad etish sababini kiriting (ixtiyoriy):") || "Ma'lumotlar yetarli emas";
    setActionLoadingId(certificateId);
    await certificateService.rejectCertificate(certificateId, note);
    await loadCertRequests();
    setActionLoadingId(null);
  };

  const pendingCount = certRequests.filter(c => c.status === 'pending').length;

  // Selected module editable state
  const selectedModule = modulesData.find(m => m.id === selectedModuleId) || modulesData[0];
  const [editingTitle, setEditingTitle] = useState(selectedModule.title);
  const [editingDescription, setEditingDescription] = useState(selectedModule.description);

  if (currentUser?.role !== 'admin') {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-extrabold text-slate-900">Ruxsat Cheklangan (403)</h2>
        <p className="text-slate-600 text-sm">
          Ushbu sahifa faqat IELTS Academy administratorlari uchun mo'ljallangan. 
          Administrator huquqiga ega bo'lish uchun profilingiz rolining 'admin' ekanligini tekshiring.
        </p>
        <button
          onClick={() => onNavigate('dashboard')}
          className="px-6 py-2.5 bg-primary-600 text-white font-semibold rounded-xl text-xs"
        >
          Boshqaruv Paneliga Qaytish
        </button>
      </div>
    );
  }

  const handleSaveContent = () => {
    setSaveNotice(true);
    setTimeout(() => setSaveNotice(false), 3000);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Admin Header */}
      <div className="bg-slate-900 text-white rounded-3xl p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 shadow-xl">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/20 text-rose-300 text-xs font-bold uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            Administrator Boshqaruvi
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            IELTS Academy Markaziy Boshqaruv Tizimi
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Darslar, video havolalar, 70+ test savollari va bitiruvchilar statistikasini nazorat qilish
          </p>
        </div>

        <button
          onClick={() => onNavigate('dashboard')}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" /> Talaba rejimiga o'tish
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 gap-4">
        <button
          onClick={() => setActiveTab('students')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
            activeTab === 'students'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          Barcha Foydalanuvchilar
          <span className="px-2 py-0.5 text-[11px] rounded-full bg-slate-100 text-slate-700 font-bold">
            {students.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('certificates')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
            activeTab === 'certificates'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Award className="w-4 h-4" />
          Sertifikat Arizalari
          {pendingCount > 0 && (
            <span className="px-2 py-0.5 text-[11px] rounded-full bg-amber-500 text-white font-bold">
              {pendingCount}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('overview')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
            activeTab === 'overview'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BarChart3 className="w-4 h-4" /> Kurs Statistikasi
        </button>
        <button
          onClick={() => setActiveTab('content')}
          className={`pb-3 text-sm font-bold flex items-center gap-2 border-b-2 transition-all ${
            activeTab === 'content'
              ? 'border-primary-600 text-primary-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <BookOpen className="w-4 h-4" /> Darslar va Savollarni Tahrirlash
        </button>
      </div>

      {activeTab === 'students' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-bold text-slate-900 text-lg">Ro'yxatdan O'tgan Barcha Foydalanuvchilar</h3>
              <p className="text-xs text-slate-500">
                Har bir foydalanuvchining qaysi modulda to'xtagani, tugatgan darslari va test natijalari.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Ism yoki email..."
                  className="pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                />
              </div>
              <button
                onClick={loadStudentsProgress}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Yangilash
              </button>
            </div>
          </div>

          {loadingStudents ? (
            <div className="py-10 text-center text-xs text-slate-500">Foydalanuvchilar yuklanmoqda...</div>
          ) : filteredStudents.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              Foydalanuvchilar topilmadi.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredStudents.map((st) => {
                const currentModObj = modulesData.find(m => m.id === st.currentModuleId);
                const finishedAll = st.completedModules.length >= 7;

                return (
                  <div
                    key={st.id}
                    className="p-5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-3"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">{st.fullName}</span>
                          <span className="text-xs text-slate-500">{st.email}</span>
                          {st.role === 'admin' && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 uppercase">
                              Admin
                            </span>
                          )}
                          {st.certificateStatus === 'approved' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                              <Award className="w-3 h-3" /> Sertifikat berilgan
                            </span>
                          )}
                          {st.certificateStatus === 'pending' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              <Clock className="w-3 h-3" /> Sertifikat kutilmoqda
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                          <span>Ro'yxatdan o'tgan: <strong>{st.registeredAt || '-'}</strong></span>
                          <span>Darslar: <strong>{st.completedLessonsCount} / 21</strong></span>
                          <span>Modullar: <strong>{st.completedModules.length} / 7</strong></span>
                          <span>
                            To'xtagan joyi:{' '}
                            <strong className={finishedAll ? 'text-emerald-700' : 'text-primary-700'}>
                              {finishedAll
                                ? "Barcha 7 modul tugatilgan"
                                : `Modul ${st.currentModuleId} (${currentModObj?.title.split('—')[1]?.trim() || ''})`}
                            </strong>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                        <div className="w-full md:w-40">
                          <div className="flex justify-between text-[11px] font-bold text-slate-700 mb-1">
                            <span>Umumiy progress</span>
                            <span>{st.coursePercentage}%</span>
                          </div>
                          <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${finishedAll ? 'bg-emerald-500' : 'bg-primary-600'}`}
                              style={{ width: `${st.coursePercentage}%` }}
                            />
                          </div>
                        </div>

                        {st.email && (
                          <button
                            onClick={async () => {
                              const res = await sendPasswordResetEmail(st.email);
                              if (res.success) {
                                setResetSentEmail(st.email);
                                setTimeout(() => setResetSentEmail(null), 3500);
                              }
                            }}
                            className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-semibold shrink-0 transition-colors"
                            title="Foydalanuvchi emailiga parolni tiklash havolasini yuborish"
                          >
                            {resetSentEmail === st.email ? "Havola yuborildi ✓" : "Parolni tiklash"}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 7 Modules Breakdown Pills */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2 border-t border-slate-200/70">
                      {modulesData.map((m) => {
                        const isDone = st.completedModules.includes(m.id);
                        const isOpen = st.unlockedModules.includes(m.id);
                        const score = st.moduleScores[m.id];

                        return (
                          <div
                            key={m.id}
                            className={`px-2.5 py-1.5 rounded-xl border text-[11px] flex items-center justify-between ${
                              isDone
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-bold'
                                : isOpen
                                  ? 'bg-primary-50 border-primary-200 text-primary-800 font-semibold'
                                  : 'bg-white border-slate-200 text-slate-400'
                            }`}
                          >
                            <span>M{m.id}</span>
                            <span>
                              {isDone
                                ? score
                                  ? `${score}%`
                                  : '✓'
                                : isOpen
                                  ? 'Ochiq'
                                  : '🔒'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'certificates' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-900 text-lg">Sertifikat Olish Arizalari</h3>
              <p className="text-xs text-slate-500">
                Kursni tugatgan talabalarni tekshirib, sertifikatni tasdiqlang yoki rad eting.
              </p>
            </div>
            <button
              onClick={loadCertRequests}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Yangilash
            </button>
          </div>

          {loadingCerts ? (
            <div className="py-10 text-center text-xs text-slate-500">Yuklanmoqda...</div>
          ) : certRequests.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              Hozircha sertifikat uchun arizalar mavjud emas.
            </div>
          ) : (
            <div className="space-y-3">
              {certRequests.map((cert) => (
                <div
                  key={cert.certificateId}
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{cert.studentName}</span>
                      {cert.studentEmail && (
                        <span className="text-xs text-slate-500">({cert.studentEmail})</span>
                      )}
                      {cert.status === 'approved' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" /> Tasdiqlangan
                        </span>
                      )}
                      {cert.status === 'pending' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                          <Clock className="w-3 h-3" /> Kutilmoqda
                        </span>
                      )}
                      {cert.status === 'rejected' && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                          <XCircle className="w-3 h-3" /> Rad etilgan
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                      <span>ID: <strong className="font-mono">{cert.certificateId}</strong></span>
                      <span>Modullar: <strong>{cert.completedModulesCount ?? 7}/7</strong></span>
                      <span>Darslar: <strong>{cert.completedLessonsCount ?? 21}/21</strong></span>
                      {typeof cert.averageScore === 'number' && cert.averageScore > 0 && (
                        <span>O'rtacha test: <strong>{cert.averageScore}%</strong></span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {cert.status !== 'approved' && (
                      <button
                        onClick={() => handleApprove(cert.certificateId)}
                        disabled={actionLoadingId === cert.certificateId}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Tasdiqlash
                      </button>
                    )}
                    {cert.status !== 'rejected' && (
                      <button
                        onClick={() => handleReject(cert.certificateId)}
                        disabled={actionLoadingId === cert.certificateId}
                        className="px-4 py-2 bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold rounded-xl text-xs flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Rad etish
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <span className="text-xs font-bold text-slate-500 uppercase">Jami Modullar</span>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">7 ta</div>
              <p className="text-xs text-slate-400 mt-1">Har birida 3 tadan video dars</p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <span className="text-xs font-bold text-slate-500 uppercase">Jami Video Darsliklar</span>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">21 ta</div>
              <p className="text-xs text-slate-400 mt-1">YouTube integratsiyasi bilan</p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <span className="text-xs font-bold text-slate-500 uppercase">Test Savollari Banki</span>
              <div className="text-3xl font-extrabold text-emerald-600 mt-2">70 ta</div>
              <p className="text-xs text-slate-400 mt-1">60% o'tish talabi bilan</p>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="font-bold text-slate-900 text-base">7 Modulning Qisqacha Ko'rinishi</h3>
            <div className="space-y-3">
              {modulesData.map(m => (
                <div key={m.id} className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-slate-800">{m.title}</h4>
                    <p className="text-xs text-slate-500">{m.tagline}</p>
                  </div>
                  <div className="text-right text-xs">
                    <span className="font-bold text-slate-700">3 Dars • 10 Test</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'content' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Module Selector */}
          <div className="lg:col-span-4 space-y-2">
            <span className="text-xs font-bold text-slate-500 uppercase">Modulni tanlang</span>
            {modulesData.map(m => (
              <button
                key={m.id}
                onClick={() => {
                  setSelectedModuleId(m.id);
                  setEditingTitle(m.title);
                  setEditingDescription(m.description);
                }}
                className={`w-full text-left p-3.5 rounded-xl border text-xs font-bold transition-all ${
                  selectedModuleId === m.id
                    ? 'bg-primary-50 border-primary-400 text-primary-950'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {m.title}
              </button>
            ))}
          </div>

          {/* Module Edit Box */}
          <div className="lg:col-span-8 bg-white p-6 sm:p-8 rounded-2xl border border-slate-200 shadow-sm space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Modul {selectedModule.id} Tahrirlash</h3>
                <p className="text-xs text-slate-400">Sarlavha va leksiya tavsifini o'zgartirish</p>
              </div>
              <button
                onClick={handleSaveContent}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-sm"
              >
                <Save className="w-4 h-4" /> Saqlash
              </button>
            </div>

            {saveNotice && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <Check className="w-4 h-4" /> Modul muvaffaqiyatli saqlandi!
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Modul Sarlavhasi</label>
                <input
                  type="text"
                  value={editingTitle}
                  onChange={(e) => setEditingTitle(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Modul Tavsifi</label>
                <textarea
                  rows={3}
                  value={editingDescription}
                  onChange={(e) => setEditingDescription(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                ></textarea>
              </div>

              {/* Lessons Table in this Module */}
              <div className="pt-4 border-t border-slate-100 space-y-3">
                <h4 className="text-xs font-bold text-slate-800 uppercase">3 Ta Video Darslik Havolalari</h4>
                {selectedModule.lessons.map(l => (
                  <div key={l.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                      <span>{l.title}</span>
                      <span className="text-slate-400">{l.duration}</span>
                    </div>
                    <div className="text-xs font-mono text-primary-700 truncate bg-white p-2 rounded border border-slate-200">
                      {l.youtubeUrl}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
