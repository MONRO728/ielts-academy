import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Certificate } from '../types';

const LOCAL_CERTS_KEY = 'ielts_public_certificates';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

const mapRowToCertificate = (row: any): Certificate => ({
  id: row.id,
  certificateId: row.certificate_id,
  userId: row.user_id,
  studentName: row.student_name,
  studentEmail: row.student_email,
  courseName: row.course_name || 'IELTS Online Learning Platform',
  issuedAt: row.issued_at ? formatDate(row.issued_at) : formatDate(new Date().toISOString()),
  isValid: Boolean(row.is_valid),
  status: row.status || (row.is_valid ? 'approved' : 'pending'),
  completedModulesCount: row.completed_modules_count ?? 7,
  completedLessonsCount: row.completed_lessons_count ?? 21,
  averageScore: row.average_score ?? 0,
  approvedAt: row.approved_at ? formatDate(row.approved_at) : undefined,
  adminNote: row.admin_note,
});

const getLocalCerts = (): Certificate[] => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_CERTS_KEY) || '[]');
  } catch {
    return [];
  }
};

const saveLocalCerts = (certs: Certificate[]) => {
  localStorage.setItem(LOCAL_CERTS_KEY, JSON.stringify(certs));
};

export const certificateService = {
  // 1. Publicly verify certificate without requiring authentication (only approved + valid)
  async verifyCertificate(certificateId: string): Promise<{
    found: boolean;
    certificate?: {
      certificateId: string;
      studentName: string;
      courseName: string;
      issuedAt: string;
      isValid: boolean;
    };
    error?: string;
  }> {
    const cleanId = certificateId.trim().toUpperCase();

    if (isSupabaseConfigured) {
      try {
        const { data, error } = await supabase
          .from('certificates')
          .select('certificate_id, student_name, course_name, issued_at, is_valid, status')
          .eq('certificate_id', cleanId)
          .eq('status', 'approved')
          .eq('is_valid', true)
          .maybeSingle();

        if (error || !data) {
          return {
            found: false,
            error: "Bunday tasdiqlangan sertifikat topilmadi yoki hali admin tomonidan tasdiqlanmagan.",
          };
        }

        return {
          found: true,
          certificate: {
            certificateId: data.certificate_id,
            studentName: data.student_name,
            courseName: data.course_name || 'IELTS Online Learning Platform',
            issuedAt: formatDate(data.issued_at),
            isValid: data.is_valid,
          },
        };
      } catch (err: any) {
        return { found: false, error: err.message };
      }
    }

    // Local / Offline fallback lookup
    const allCerts = getLocalCerts();
    const match = allCerts.find(
      (c) => c.certificateId.toUpperCase() === cleanId && c.status === 'approved' && c.isValid
    );

    if (match) {
      return {
        found: true,
        certificate: {
          certificateId: match.certificateId,
          studentName: match.studentName,
          courseName: match.courseName,
          issuedAt: match.issuedAt,
          isValid: match.isValid,
        },
      };
    }

    return {
      found: false,
      error: "Bunday ID raqamli tasdiqlangan sertifikat tizimda ro'yxatdan o'tmagan.",
    };
  },

  // 2. Get current user's certificate / request status
  async getUserCertificate(userId: string): Promise<Certificate | null> {
    if (isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('certificates')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error || !data) return null;
      return mapRowToCertificate(data);
    }

    const allCerts = getLocalCerts();
    return allCerts.find((c) => c.userId === userId) || null;
  },

  // 3. Student requests certificate after completing all 7 modules (pending admin approval)
  async requestCertificate(params: {
    userId: string;
    studentName: string;
    studentEmail: string;
    completedModulesCount: number;
    completedLessonsCount: number;
    averageScore: number;
  }): Promise<{ success: boolean; certificate?: Certificate; error?: string }> {
    const certId =
      'IELTS-CERT-' +
      Math.random().toString(36).substring(2, 8).toUpperCase() +
      '-' +
      Date.now().toString().slice(-4);
    const nowIso = new Date().toISOString();

    if (isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('certificates')
        .upsert(
          {
            certificate_id: certId,
            user_id: params.userId,
            student_name: params.studentName,
            student_email: params.studentEmail,
            course_name: 'IELTS Online Learning Platform',
            issued_at: nowIso,
            is_valid: false,
            status: 'pending',
            completed_modules_count: params.completedModulesCount,
            completed_lessons_count: params.completedLessonsCount,
            average_score: params.averageScore,
            admin_note: null,
          },
          { onConflict: 'user_id' }
        )
        .select('*')
        .single();

      if (error) {
        return { success: false, error: error.message };
      }
      return { success: true, certificate: mapRowToCertificate(data) };
    }

    // Local fallback
    const allCerts = getLocalCerts();
    const newCert: Certificate = {
      certificateId: certId,
      userId: params.userId,
      studentName: params.studentName,
      studentEmail: params.studentEmail,
      courseName: 'IELTS Online Learning Platform',
      issuedAt: formatDate(nowIso),
      isValid: false,
      status: 'pending',
      completedModulesCount: params.completedModulesCount,
      completedLessonsCount: params.completedLessonsCount,
      averageScore: params.averageScore,
    };

    const idx = allCerts.findIndex((c) => c.userId === params.userId);
    if (idx >= 0) allCerts[idx] = newCert;
    else allCerts.push(newCert);
    saveLocalCerts(allCerts);

    return { success: true, certificate: newCert };
  },

  // 4. Admin: fetch all certificate requests
  async getAllCertificatesForAdmin(): Promise<Certificate[]> {
    if (isSupabaseConfigured) {
      const { data, error } = await supabase
        .from('certificates')
        .select('*')
        .order('issued_at', { ascending: false });

      if (error || !data) return [];
      return data.map(mapRowToCertificate);
    }

    return getLocalCerts();
  },

  // 5. Admin: approve certificate request
  async approveCertificate(certificateId: string, adminId: string): Promise<{ success: boolean; error?: string }> {
    const nowIso = new Date().toISOString();

    if (isSupabaseConfigured) {
      const { error } = await supabase
        .from('certificates')
        .update({
          status: 'approved',
          is_valid: true,
          approved_by: adminId,
          approved_at: nowIso,
          issued_at: nowIso,
        })
        .eq('certificate_id', certificateId);

      if (error) return { success: false, error: error.message };
      return { success: true };
    }

    const allCerts = getLocalCerts();
    const idx = allCerts.findIndex((c) => c.certificateId === certificateId);
    if (idx >= 0) {
      allCerts[idx] = {
        ...allCerts[idx],
        status: 'approved',
        isValid: true,
        approvedAt: formatDate(nowIso),
        issuedAt: formatDate(nowIso),
      };
      saveLocalCerts(allCerts);
      return { success: true };
    }
    return { success: false, error: 'Sertifikat topilmadi.' };
  },

  // 6. Admin: reject certificate request
  async rejectCertificate(certificateId: string, adminNote?: string): Promise<{ success: boolean; error?: string }> {
    if (isSupabaseConfigured) {
      const { error } = await supabase
        .from('certificates')
        .update({
          status: 'rejected',
          is_valid: false,
          admin_note: adminNote || "Ma'lumotlar yetarli emas",
        })
        .eq('certificate_id', certificateId);

      if (error) return { success: false, error: error.message };
      return { success: true };
    }

    const allCerts = getLocalCerts();
    const idx = allCerts.findIndex((c) => c.certificateId === certificateId);
    if (idx >= 0) {
      allCerts[idx] = {
        ...allCerts[idx],
        status: 'rejected',
        isValid: false,
        adminNote: adminNote || "Ma'lumotlar yetarli emas",
      };
      saveLocalCerts(allCerts);
      return { success: true };
    }
    return { success: false, error: 'Sertifikat topilmadi.' };
  },
};
