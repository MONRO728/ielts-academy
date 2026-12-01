import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { UserProgress } from '../types';
import { modulesData } from '../data/courseData';
import { useAuth } from './AuthContext';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface CourseContextType {
  progress: UserProgress;
  progressLoading: boolean;
  markLessonComplete: (lessonId: number) => void;
  recordTestResult: (moduleId: number, score: number, total: number) => { passed: boolean; unlockedNext: boolean };
  isLessonCompleted: (lessonId: number) => boolean;
  isModuleCompleted: (moduleId: number) => boolean;
  isModuleUnlocked: (moduleId: number) => boolean;
  isModuleEligibleForTest: (moduleId: number) => boolean;
  canGetCertificate: boolean;
  resetProgress: () => void;
  refreshProgress: () => Promise<void>;
  getResumeModuleId: () => number;
  getOverallStats: () => {
    completedLessonsCount: number;
    completedModulesCount: number;
    coursePercentage: number;
    latestScore: number | null;
  };
}

const CourseContext = createContext<CourseContextType | undefined>(undefined);

const makeDefaultProgress = (userId: string): UserProgress => ({
  userId,
  completedLessons: [],
  completedModules: [],
  unlockedModules: [1],
  testScores: {},
});

export const CourseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser } = useAuth();
  const userId = currentUser ? currentUser.id : 'guest_user';
  const storageKey = `ielts_progress_${userId}`;

  const [progress, setProgress] = useState<UserProgress>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed.unlockedModules || !parsed.unlockedModules.includes(1)) {
          parsed.unlockedModules = [1];
        }
        return parsed;
      }
    } catch (e) {
      console.error(e);
    }
    return makeDefaultProgress(userId);
  });

  const [progressLoading, setProgressLoading] = useState(false);

  const loadFromSupabase = useCallback(async (uid: string) => {
    if (!isSupabaseConfigured || uid === 'guest_user') return;
    setProgressLoading(true);
    try {
      const [lessonsRes, modulesRes, attemptsRes, certRes] = await Promise.all([
        supabase.from('lesson_progress').select('lesson_id').eq('user_id', uid),
        supabase.from('module_progress').select('module_id, is_unlocked, is_completed').eq('user_id', uid),
        supabase.from('test_attempts').select('module_id, score, total, percentage, passed, attempt_number, created_at').eq('user_id', uid).order('created_at', { ascending: true }),
        supabase.from('certificates').select('certificate_id, issued_at, status').eq('user_id', uid).maybeSingle(),
      ]);

      const completedLessons = (lessonsRes.data || []).map((r: any) => Number(r.lesson_id));
      const completedModules: number[] = [];
      const unlockedSet = new Set<number>([1]);

      for (const m of modulesRes.data || []) {
        const mid = Number(m.module_id);
        if (m.is_unlocked) unlockedSet.add(mid);
        if (m.is_completed) {
          completedModules.push(mid);
          unlockedSet.add(mid);
          if (mid + 1 <= 7) unlockedSet.add(mid + 1);
        }
      }

      const testScores: UserProgress['testScores'] = {};
      for (const a of attemptsRes.data || []) {
        const mid = Number(a.module_id);
        const prev = testScores[mid];
        testScores[mid] = {
          score: a.score,
          total: a.total,
          percentage: a.percentage,
          passed: a.passed || Boolean(prev?.passed),
          attempts: Math.max(a.attempt_number || 1, (prev?.attempts || 0) + 1),
          completedAt: a.created_at,
        };
        if (a.passed && !completedModules.includes(mid)) {
          completedModules.push(mid);
          unlockedSet.add(mid);
          if (mid + 1 <= 7) unlockedSet.add(mid + 1);
        }
      }

      const cert = certRes.data;
      const cloudProgress: UserProgress = {
        userId: uid,
        completedLessons: Array.from(new Set(completedLessons)),
        completedModules: Array.from(new Set(completedModules)).sort((a, b) => a - b),
        unlockedModules: Array.from(unlockedSet).sort((a, b) => a - b),
        testScores,
        certificateId: cert?.certificate_id,
        certificateIssuedAt: cert?.issued_at
          ? new Date(cert.issued_at).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })
          : undefined,
        certificateStatus: cert?.status,
      };

      setProgress(cloudProgress);
      localStorage.setItem(`ielts_progress_${uid}`, JSON.stringify(cloudProgress));
    } catch (err) {
      console.error('Failed to sync progress from Supabase:', err);
    } finally {
      setProgressLoading(false);
    }
  }, []);

  // Reload progress when active user changes
  useEffect(() => {
    try {
      const saved = localStorage.getItem(`ielts_progress_${userId}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed.unlockedModules || !parsed.unlockedModules.includes(1)) {
          parsed.unlockedModules = [1];
        }
        setProgress(parsed);
      } else {
        setProgress(makeDefaultProgress(userId));
      }
    } catch {
      setProgress(makeDefaultProgress(userId));
    }

    if (isSupabaseConfigured && currentUser?.id) {
      loadFromSupabase(currentUser.id);
    }
  }, [userId, currentUser?.id, loadFromSupabase]);

  // Persist progress to local storage as cache
  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  }, [progress, storageKey]);

  const refreshProgress = useCallback(async () => {
    if (currentUser?.id && isSupabaseConfigured) {
      await loadFromSupabase(currentUser.id);
    }
  }, [currentUser?.id, loadFromSupabase]);

  const isLessonCompleted = useCallback((lessonId: number) => {
    return progress.completedLessons.includes(lessonId);
  }, [progress.completedLessons]);

  const isModuleCompleted = useCallback((moduleId: number) => {
    return progress.completedModules.includes(moduleId);
  }, [progress.completedModules]);

  const isAdmin = currentUser?.role === 'admin';

  const isModuleUnlocked = useCallback((moduleId: number) => {
    if (isAdmin || moduleId === 1) return true;
    return progress.unlockedModules.includes(moduleId);
  }, [progress.unlockedModules, isAdmin]);

  const isModuleEligibleForTest = useCallback((moduleId: number) => {
    if (isAdmin) return true;
    const mod = modulesData.find(m => m.id === moduleId);
    if (!mod) return false;
    return mod.lessons.every(l => progress.completedLessons.includes(l.id));
  }, [progress.completedLessons, isAdmin]);

  const markLessonComplete = (lessonId: number) => {
    setProgress(prev => {
      if (prev.completedLessons.includes(lessonId)) return prev;
      return {
        ...prev,
        completedLessons: [...prev.completedLessons, lessonId]
      };
    });

    if (isSupabaseConfigured && currentUser?.id) {
      supabase
        .from('lesson_progress')
        .upsert(
          { user_id: currentUser.id, lesson_id: lessonId, completed_at: new Date().toISOString() },
          { onConflict: 'user_id,lesson_id' }
        )
        .then(({ error }) => {
          if (error) console.error('Supabase lesson_progress sync error:', error);
        });
    }
  };

  const recordTestResult = (moduleId: number, score: number, total: number) => {
    const percentage = Math.round((score / total) * 100);
    const passed = percentage >= 60;
    let unlockedNext = false;
    const attemptNumber = (progress.testScores[moduleId]?.attempts || 0) + 1;

    setProgress(prev => {
      const existingAttempts = prev.testScores[moduleId]?.attempts || 0;
      const updatedScores = {
        ...prev.testScores,
        [moduleId]: {
          score,
          total,
          percentage,
          passed,
          attempts: existingAttempts + 1,
          completedAt: new Date().toISOString()
        }
      };

      const updatedCompletedModules = [...prev.completedModules];
      const updatedUnlockedModules = [...prev.unlockedModules];

      if (passed) {
        if (!updatedCompletedModules.includes(moduleId)) {
          updatedCompletedModules.push(moduleId);
        }

        const nextModuleId = moduleId + 1;
        if (nextModuleId <= 7 && !updatedUnlockedModules.includes(nextModuleId)) {
          updatedUnlockedModules.push(nextModuleId);
          unlockedNext = true;
        }
      }

      return {
        ...prev,
        testScores: updatedScores,
        completedModules: updatedCompletedModules,
        unlockedModules: updatedUnlockedModules,
      };
    });

    if (isSupabaseConfigured && currentUser?.id) {
      const now = new Date().toISOString();
      supabase
        .from('test_attempts')
        .insert({
          user_id: currentUser.id,
          module_id: moduleId,
          score,
          total,
          percentage,
          passed,
          user_answers: {},
          attempt_number: attemptNumber,
        })
        .then(({ error }) => {
          if (error) console.error('Supabase test_attempts sync error:', error);
        });

      if (passed) {
        const rows: any[] = [
          {
            user_id: currentUser.id,
            module_id: moduleId,
            is_unlocked: true,
            is_completed: true,
            completed_at: now,
          }
        ];
        if (moduleId + 1 <= 7) {
          rows.push({
            user_id: currentUser.id,
            module_id: moduleId + 1,
            is_unlocked: true,
            is_completed: progress.completedModules.includes(moduleId + 1),
            unlocked_at: now,
          });
        }
        supabase
          .from('module_progress')
          .upsert(rows, { onConflict: 'user_id,module_id' })
          .then(({ error }) => {
            if (error) console.error('Supabase module_progress sync error:', error);
          });
      }
    }

    return { passed, unlockedNext };
  };

  const canGetCertificate = isAdmin || progress.completedModules.length >= 7;

  const getResumeModuleId = useCallback(() => {
    for (const mod of modulesData) {
      if (progress.unlockedModules.includes(mod.id) && !progress.completedModules.includes(mod.id)) {
        return mod.id;
      }
    }
    return progress.completedModules.length >= 7 ? 7 : 1;
  }, [progress.unlockedModules, progress.completedModules]);

  const resetProgress = () => {
    const reset = makeDefaultProgress(userId);
    setProgress(reset);
    localStorage.setItem(storageKey, JSON.stringify(reset));

    if (isSupabaseConfigured && currentUser?.id) {
      Promise.all([
        supabase.from('lesson_progress').delete().eq('user_id', currentUser.id),
        supabase.from('module_progress').delete().eq('user_id', currentUser.id).neq('module_id', 1),
        supabase.from('module_progress').update({ is_completed: false, completed_at: null }).eq('user_id', currentUser.id).eq('module_id', 1),
        supabase.from('test_attempts').delete().eq('user_id', currentUser.id),
      ]).catch(err => console.error('Supabase reset error:', err));
    }
  };

  const getOverallStats = () => {
    const completedLessonsCount = progress.completedLessons.length;
    const completedModulesCount = progress.completedModules.length;
    const coursePercentage = Math.round((completedLessonsCount / 21) * 60 + (completedModulesCount / 7) * 40);

    const scoresList = Object.values(progress.testScores);
    const latestScore = scoresList.length > 0 ? scoresList[scoresList.length - 1].percentage : null;

    return {
      completedLessonsCount,
      completedModulesCount,
      coursePercentage: Math.min(100, coursePercentage),
      latestScore
    };
  };

  return (
    <CourseContext.Provider value={{
      progress,
      progressLoading,
      markLessonComplete,
      recordTestResult,
      isLessonCompleted,
      isModuleCompleted,
      isModuleUnlocked,
      isModuleEligibleForTest,
      canGetCertificate,
      resetProgress,
      refreshProgress,
      getResumeModuleId,
      getOverallStats
    }}>
      {children}
    </CourseContext.Provider>
  );
};

export const useCourse = () => {
  const context = useContext(CourseContext);
  if (!context) {
    throw new Error('useCourse must be used within a CourseProvider');
  }
  return context;
};
