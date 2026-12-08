import { useCallback, useMemo, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { api, BASE_URL } from '@/services/api';
import { useUserStore } from '@/store/useUserStore';
import type { TeacherOption } from '@/components/b2b/CreateClassroomModal';
import {
  getErrorMessage,
  type AnnouncementAudience,
  type AnnouncementScheduleMode,
  type ReassignStudentItem,
  type SchoolAnnouncementItem,
  type SchoolOverviewResponse,
  type SchoolWeeklyDigestResponse,
  type TabType,
  type TeacherItem,
  type TransferClassroomTarget,
} from './school-dashboard.types';

export function useSchoolDashboard() {
  const queryClient = useQueryClient();
  const token = useUserStore((s) => s.token);

  const [activeTab, setActiveTab] = useState<TabType>('OVERVIEW');
  const [teacherModalVisible, setTeacherModalVisible] = useState(false);
  const [classroomModalVisible, setClassroomModalVisible] = useState(false);

  const [isExportingExecPdf, setIsExportingExecPdf] = useState(false);
  const [isGeneratingAiDigest, setIsGeneratingAiDigest] = useState(false);
  const [aiWeeklySummaryText, setAiWeeklySummaryText] = useState<string | null>(null);

  // Remanejamento em lote de alunos entre turmas
  const [reassignModalVisible, setReassignModalVisible] = useState(false);
  const [reassignFromId, setReassignFromId] = useState<string>('');
  const [reassignToId, setReassignToId] = useState<string>('');
  const [reassignStudents, setReassignStudents] = useState<ReassignStudentItem[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [loadingReassignStudents, setLoadingReassignStudents] = useState(false);
  const [isReassigning, setIsReassigning] = useState(false);

  // Transferência de titularidade de turma
  const [transferClassroom, setTransferClassroom] = useState<TransferClassroomTarget | null>(null);
  const [selectedNewTeacherId, setSelectedNewTeacherId] = useState<string>('');
  const [isTransferring, setIsTransferring] = useState(false);

  // Estado do formulário de criação de comunicado
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementContent, setAnnouncementContent] = useState('');
  const [announcementAudience, setAnnouncementAudience] =
    useState<AnnouncementAudience>('ALL');
  const [announcementClassroomId, setAnnouncementClassroomId] = useState<string>('');
  const [announcementScheduleMode, setAnnouncementScheduleMode] =
    useState<AnnouncementScheduleMode>('NOW');
  const [announcementScheduleInput, setAnnouncementScheduleInput] = useState('');
  const [isSubmittingAnnouncement, setIsSubmittingAnnouncement] = useState(false);
  const [announcementFormError, setAnnouncementFormError] = useState<string | null>(null);
  const [announcementSuccessMsg, setAnnouncementSuccessMsg] = useState<string | null>(null);

  const {
    data: overview,
    isLoading: loadingOverview,
    isError: errorOverview,
    refetch: refetchOverview,
  } = useQuery<SchoolOverviewResponse>({
    queryKey: ['school-overview'],
    queryFn: () => api.get<SchoolOverviewResponse>('/schools/me/overview'),
  });

  const { data: teachers = [], refetch: refetchTeachers } = useQuery<TeacherItem[]>({
    queryKey: ['school-teachers'],
    queryFn: () => api.get<TeacherItem[]>('/schools/me/teachers'),
  });

  const {
    data: announcements = [],
    isLoading: loadingAnnouncements,
    refetch: refetchAnnouncements,
  } = useQuery<SchoolAnnouncementItem[]>({
    queryKey: ['school-announcements'],
    queryFn: async () => {
      try {
        const res = await api.get<SchoolAnnouncementItem[]>('/schools/me/announcements');
        return Array.isArray(res) ? res : [];
      } catch {
        return [];
      }
    },
  });

  const metrics = overview?.metrics;
  const school = overview?.school;
  const classrooms = useMemo(
    () => overview?.classroomComparisons || [],
    [overview?.classroomComparisons]
  );

  const areas = useMemo(
    () => Object.entries(metrics?.generalAccuracyByArea || {}),
    [metrics?.generalAccuracyByArea]
  );

  const overallAccuracy = useMemo(
    () =>
      areas.length > 0
        ? Math.round(
            areas.reduce((acc, [, val]) => acc + val.accuracyPercent, 0) / areas.length
          )
        : 0,
    [areas]
  );

  const totalQuestionsResolved = useMemo(
    () => areas.reduce((acc, [, val]) => acc + val.totalAttempts, 0),
    [areas]
  );

  const teacherOptions = useMemo<TeacherOption[]>(
    () =>
      teachers.map((t) => ({
        id: t.id,
        name: t.name,
        email: t.email,
      })),
    [teachers]
  );

  const handleGenerateAiWeeklyDigest = useCallback(async () => {
    if (isGeneratingAiDigest) return;
    setIsGeneratingAiDigest(true);
    try {
      const res = await api.post<SchoolWeeklyDigestResponse>(
        '/ai/school/weekly-digest',
        {}
      );
      if (res?.weeklyExecutiveSummary) {
        setAiWeeklySummaryText(res.weeklyExecutiveSummary);
      }
      if (res?.announcementDraft) {
        setAnnouncementTitle(res.announcementDraft.title || '');
        setAnnouncementContent(res.announcementDraft.content || '');
      }
    } catch (err: unknown) {
      Alert.alert(
        'Erro ao gerar resumo com IA',
        getErrorMessage(err, 'Não foi possível gerar o resumo semanal da escola.')
      );
    } finally {
      setIsGeneratingAiDigest(false);
    }
  }, [isGeneratingAiDigest]);

  const handleExportExecutivePdf = useCallback(async () => {
    if (isExportingExecPdf) return;
    setIsExportingExecPdf(true);
    try {
      const endpoint = `${BASE_URL}/schools/me/executive-report-pdf`;
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const resp = await fetch(endpoint, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!resp.ok) throw new Error('Falha ao gerar PDF executivo.');
        const blob = await resp.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `boletim-executivo-${school?.code || 'escola'}.pdf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      } else {
        await WebBrowser.openBrowserAsync(endpoint);
      }
    } catch (err: unknown) {
      Alert.alert(
        'Erro',
        getErrorMessage(err, 'Não foi possível gerar o Boletim Executivo em PDF.')
      );
    } finally {
      setIsExportingExecPdf(false);
    }
  }, [isExportingExecPdf, school?.code, token]);

  const loadStudentsForReassign = useCallback(async (fromId: string) => {
    setReassignFromId(fromId);
    setSelectedStudentIds([]);
    if (!fromId) {
      setReassignStudents([]);
      return;
    }
    setLoadingReassignStudents(true);
    try {
      const list = await api.get<ReassignStudentItem[]>(
        `/schools/me/classrooms/${fromId}/students`
      );
      setReassignStudents(Array.isArray(list) ? list : []);
    } catch {
      setReassignStudents([]);
    } finally {
      setLoadingReassignStudents(false);
    }
  }, []);

  const openReassignModal = useCallback(() => {
    const firstId = classrooms[0]?.id || '';
    const secondId = classrooms[1]?.id || '';
    setReassignToId(secondId);
    setReassignModalVisible(true);
    loadStudentsForReassign(firstId);
  }, [classrooms, loadStudentsForReassign]);

  const toggleReassignStudent = useCallback((stId: string) => {
    setSelectedStudentIds((prev) =>
      prev.includes(stId) ? prev.filter((id) => id !== stId) : [...prev, stId]
    );
  }, []);

  const handleConfirmReassignStudents = useCallback(async () => {
    if (!reassignFromId || !reassignToId || selectedStudentIds.length === 0) return;
    setIsReassigning(true);
    try {
      const res = await api.post<{ movedCount: number; toClassroomName: string }>(
        '/schools/me/classrooms/transfer-students',
        {
          fromClassroomId: reassignFromId,
          toClassroomId: reassignToId,
          studentIds: selectedStudentIds,
        }
      );
      await queryClient.invalidateQueries({ queryKey: ['school-overview'] });
      refetchOverview();
      setReassignModalVisible(false);
      Alert.alert(
        'Remanejamento concluído!',
        `${res.movedCount} aluno(s) movido(s) para ${res.toClassroomName}.`
      );
    } catch (err: unknown) {
      Alert.alert(
        'Erro',
        getErrorMessage(err, 'Não foi possível remanejar os alunos.')
      );
    } finally {
      setIsReassigning(false);
    }
  }, [
    queryClient,
    reassignFromId,
    reassignToId,
    refetchOverview,
    selectedStudentIds,
  ]);

  const openTransferClassroomModal = useCallback(
    (target: TransferClassroomTarget) => {
      setTransferClassroom(target);
      const fallbackTeacher = teachers.find((t) => t.id !== target.teacherId);
      setSelectedNewTeacherId(fallbackTeacher?.id || '');
    },
    [teachers]
  );

  const handleTransferClassroom = useCallback(async () => {
    if (!transferClassroom || !selectedNewTeacherId) return;
    setIsTransferring(true);
    try {
      await api.patch(`/schools/me/classrooms/${transferClassroom.id}/transfer`, {
        newTeacherId: selectedNewTeacherId,
      });
      await queryClient.invalidateQueries({ queryKey: ['school-overview'] });
      await queryClient.invalidateQueries({ queryKey: ['school-teachers'] });
      refetchOverview();
      refetchTeachers();
      setTransferClassroom(null);
      setSelectedNewTeacherId('');
      Alert.alert(
        'Turma transferida!',
        'O novo professor titular já tem acesso à turma.'
      );
    } catch (err: unknown) {
      Alert.alert(
        'Erro',
        getErrorMessage(err, 'Não foi possível transferir a turma.')
      );
    } finally {
      setIsTransferring(false);
    }
  }, [
    queryClient,
    refetchOverview,
    refetchTeachers,
    selectedNewTeacherId,
    transferClassroom,
  ]);

  const handleCreateAnnouncement = useCallback(async () => {
    if (!announcementTitle.trim()) {
      setAnnouncementFormError('O título do comunicado é obrigatório.');
      return;
    }
    if (!announcementContent.trim()) {
      setAnnouncementFormError('A mensagem do comunicado é obrigatória.');
      return;
    }
    if (announcementAudience === 'CLASSROOM' && !announcementClassroomId) {
      setAnnouncementFormError(
        'Selecione a turma específica para receber este comunicado.'
      );
      return;
    }

    let scheduledIso: string | undefined;
    if (announcementScheduleMode === 'TOMORROW') {
      const tomorrow = new Date(Date.now() + 86_400_000);
      tomorrow.setHours(8, 0, 0, 0);
      scheduledIso = tomorrow.toISOString();
    } else if (
      announcementScheduleMode === 'CUSTOM' &&
      announcementScheduleInput.trim()
    ) {
      const normalized = announcementScheduleInput.trim().replace(' ', 'T');
      const parsed = new Date(normalized);
      if (Number.isNaN(parsed.getTime())) {
        setAnnouncementFormError(
          'Use o formato AAAA-MM-DD HH:MM (ex: 2026-12-01 08:00).'
        );
        return;
      }
      scheduledIso = parsed.toISOString();
    }

    try {
      setIsSubmittingAnnouncement(true);
      setAnnouncementFormError(null);
      setAnnouncementSuccessMsg(null);

      await api.post('/schools/me/announcements', {
        title: announcementTitle.trim(),
        content: announcementContent.trim(),
        targetAudience: announcementAudience,
        ...(announcementAudience === 'CLASSROOM' && announcementClassroomId
          ? { classroomId: announcementClassroomId }
          : {}),
        ...(scheduledIso ? { scheduledFor: scheduledIso } : {}),
      });

      setAnnouncementTitle('');
      setAnnouncementContent('');
      setAnnouncementAudience('ALL');
      setAnnouncementClassroomId('');
      setAnnouncementScheduleMode('NOW');
      setAnnouncementScheduleInput('');
      setAnnouncementSuccessMsg(
        scheduledIso
          ? 'Comunicado agendado com sucesso para a data escolhida!'
          : 'Comunicado publicado com sucesso no Mural da Escola!'
      );
      await queryClient.invalidateQueries({ queryKey: ['school-announcements'] });
      await queryClient.invalidateQueries({
        queryKey: ['institutional-announcements'],
      });
      refetchAnnouncements();
    } catch (err: unknown) {
      setAnnouncementFormError(
        getErrorMessage(err, 'Erro ao publicar comunicado.')
      );
    } finally {
      setIsSubmittingAnnouncement(false);
    }
  }, [
    announcementAudience,
    announcementClassroomId,
    announcementContent,
    announcementScheduleInput,
    announcementScheduleMode,
    announcementTitle,
    queryClient,
    refetchAnnouncements,
  ]);

  const handleDeleteAnnouncement = useCallback(
    (id: string) => {
      const doDelete = async () => {
        try {
          await api.delete(`/schools/me/announcements/${id}`);
          await queryClient.invalidateQueries({
            queryKey: ['school-announcements'],
          });
          await queryClient.invalidateQueries({
            queryKey: ['institutional-announcements'],
          });
          refetchAnnouncements();
        } catch (err: unknown) {
          const msg = getErrorMessage(err, 'Erro ao remover comunicado.');
          if (Platform.OS === 'web') {
            window.alert(msg);
          } else {
            Alert.alert('Erro', msg);
          }
        }
      };

      if (Platform.OS === 'web') {
        if (
          window.confirm(
            'Tem certeza que deseja remover este comunicado? Ele deixará de aparecer para alunos e professores.'
          )
        ) {
          doDelete();
        }
      } else {
        Alert.alert(
          'Remover Comunicado',
          'Tem certeza que deseja remover este comunicado? Ele deixará de aparecer para alunos e professores.',
          [
            { text: 'Cancelar', style: 'cancel' },
            { text: 'Remover', style: 'destructive', onPress: doDelete },
          ]
        );
      }
    },
    [queryClient, refetchAnnouncements]
  );

  const handleTeacherCreated = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['school-teachers'] });
    setTeacherModalVisible(false);
  }, [queryClient]);

  const handleClassroomCreated = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['school-overview'] });
    setClassroomModalVisible(false);
  }, [queryClient]);

  const retryLoadAll = useCallback(() => {
    refetchOverview();
    refetchTeachers();
  }, [refetchOverview, refetchTeachers]);

  return {
    activeTab,
    setActiveTab,
    school,
    metrics,
    classrooms,
    teachers,
    teacherOptions,
    announcements,
    areas,
    overallAccuracy,
    totalQuestionsResolved,
    loadingOverview,
    errorOverview,
    loadingAnnouncements,
    retryLoadAll,

    isExportingExecPdf,
    handleExportExecutivePdf,
    isGeneratingAiDigest,
    aiWeeklySummaryText,
    handleGenerateAiWeeklyDigest,

    teacherModalVisible,
    setTeacherModalVisible,
    handleTeacherCreated,
    classroomModalVisible,
    setClassroomModalVisible,
    handleClassroomCreated,

    transferClassroom,
    setTransferClassroom,
    selectedNewTeacherId,
    setSelectedNewTeacherId,
    isTransferring,
    openTransferClassroomModal,
    handleTransferClassroom,

    reassignModalVisible,
    setReassignModalVisible,
    reassignFromId,
    reassignToId,
    setReassignToId,
    reassignStudents,
    selectedStudentIds,
    loadingReassignStudents,
    isReassigning,
    openReassignModal,
    loadStudentsForReassign,
    toggleReassignStudent,
    handleConfirmReassignStudents,

    announcementTitle,
    setAnnouncementTitle,
    announcementContent,
    setAnnouncementContent,
    announcementAudience,
    setAnnouncementAudience,
    announcementClassroomId,
    setAnnouncementClassroomId,
    announcementScheduleMode,
    setAnnouncementScheduleMode,
    announcementScheduleInput,
    setAnnouncementScheduleInput,
    isSubmittingAnnouncement,
    announcementFormError,
    setAnnouncementFormError,
    announcementSuccessMsg,
    handleCreateAnnouncement,
    handleDeleteAnnouncement,
  };
}
