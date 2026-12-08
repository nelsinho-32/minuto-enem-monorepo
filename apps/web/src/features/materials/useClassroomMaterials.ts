import { useState, useMemo, useEffect } from 'react';
import { Platform } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as DocumentPicker from 'expo-document-picker';
import { api } from '@/services/api';
import { useUserStore } from '@/store/useUserStore';
import { useClassroomStore } from '@/store/useClassroomStore';
import {
  createMaterialSchema,
  extractYouTubeVideoId,
  getErrorMessage,
  mapFormTypeToMaterialKind,
  mapLessonToMaterial,
  type CreateLessonResponse,
  type CreateMaterialFormData,
  type GroupedMaterialFolder,
  type Material,
  type MaterialComment,
  type MaterialFilterType,
  type PdfInputMode,
  type RemoteClassroomLesson,
  type RemoteClassroomSummary,
  type RemoteSubject,
  type UploadPdfResponse,
  type ViewingPdfState,
} from './materials.types';

export interface UseClassroomMaterialsParams {
  filterSubjectParam?: string;
  classId?: string;
  className?: string;
  openNew?: string;
}

type WebCapableDocumentAsset = DocumentPicker.DocumentPickerAsset & {
  file?: File;
};

export function useClassroomMaterials({
  filterSubjectParam,
  classId,
  className,
  openNew,
}: UseClassroomMaterialsParams) {
  const queryClient = useQueryClient();
  const user = useUserStore((state) => state.user);
  const classrooms = useClassroomStore((state) => state.classrooms);

  // Estados de Filtro
  const [activeTypeFilter, setActiveTypeFilter] = useState<MaterialFilterType>('ALL');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>(
    filterSubjectParam || 'TODAS'
  );
  const [expandedSubject, setExpandedSubject] = useState<string | null>(
    filterSubjectParam || null
  );

  // Materiais e Comentários
  const [materialsState, setMaterialsState] = useState<Material[]>([]);
  const [expandedMaterialComments, setExpandedMaterialComments] = useState<
    Record<string, boolean>
  >({});
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});

  // Estados de Modais, Player e Toast
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [activePlayingId, setActivePlayingId] = useState<string | null>(null);
  const [readingMaterial, setReadingMaterial] = useState<Material | null>(null);
  const [viewingPdf, setViewingPdf] = useState<ViewingPdfState | null>(null);

  // Upload / Link de PDF
  const [pdfInputMode, setPdfInputMode] = useState<PdfInputMode>('UPLOAD');
  const [selectedPdfAsset, setSelectedPdfAsset] =
    useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploadingPdf, setIsUploadingPdf] = useState(false);

  const defaultClassroomId = classId || classrooms[0]?.id || '';

  const form = useForm<CreateMaterialFormData>({
    resolver: zodResolver(createMaterialSchema),
    defaultValues: {
      classroomId: defaultClassroomId,
      subjectId: '',
      type: 'VIDEO',
      title: '',
      description: '',
      content: '',
      youtubeUrl: '',
      fileUrl: '',
    },
  });

  const { reset, watch, setValue, handleSubmit } = form;

  useEffect(() => {
    if (defaultClassroomId) {
      setValue('classroomId', defaultClassroomId);
    }
  }, [defaultClassroomId, setValue]);

  useEffect(() => {
    if (openNew === '1' && user?.role === 'TEACHER') {
      setIsAddModalOpen(true);
    }
  }, [openNew, user?.role]);

  const watchedType = watch('type');
  const watchedYoutubeUrl = watch('youtubeUrl');
  const detectedVideoId = useMemo(
    () => extractYouTubeVideoId(watchedYoutubeUrl || ''),
    [watchedYoutubeUrl]
  );

  // 1. Busca Matérias do sistema apenas para vincular ao criar material (sem injetar lições globais)
  const { data: remoteSubjects = [] } = useQuery<RemoteSubject[], Error>({
    queryKey: ['classroom-materials-subjects'],
    queryFn: async () => {
      try {
        const res = await api.get<RemoteSubject[]>('/subjects');
        return Array.isArray(res) ? res : [];
      } catch {
        return [];
      }
    },
  });

  // 2. Busca exclusivamente materiais/lições das turmas conectadas ao usuário
  const classroomIdsKey = classrooms.map((c) => c.id).join(',');
  const { data: classroomLessons = [] } = useQuery<RemoteClassroomLesson[], Error>({
    queryKey: ['classroom-custom-lessons', classId, classroomIdsKey],
    queryFn: async () => {
      try {
        if (classId) {
          const res = await api.get<RemoteClassroomLesson[]>(
            `/classrooms/${classId}/lessons`
          );
          return Array.isArray(res) ? res : [];
        }

        let rooms: RemoteClassroomSummary[] = classrooms;
        if (!rooms || rooms.length === 0) {
          const fetchedRooms = await api.get<RemoteClassroomSummary[]>('/classrooms');
          rooms = Array.isArray(fetchedRooms) ? fetchedRooms : [];
        }

        if (rooms.length === 0) return [];

        const results = await Promise.all(
          rooms.map(async (room) => {
            try {
              const res = await api.get<RemoteClassroomLesson[]>(
                `/classrooms/${room.id}/lessons`
              );
              if (!Array.isArray(res)) return [];
              return res.map((les) => ({
                ...les,
                _roomName: room.name,
              }));
            } catch {
              return [];
            }
          })
        );

        return results.flat();
      } catch {
        return [];
      }
    },
    enabled: Boolean(user?.id),
  });

  // Sincroniza materiais exclusivos das turmas do usuário
  useEffect(() => {
    if (Array.isArray(classroomLessons)) {
      const customMats: Material[] = classroomLessons.map((les) =>
        mapLessonToMaterial(les, className, user?.name)
      );

      setMaterialsState((prev) => {
        const localOnly = prev.filter(
          (m) => m.id.startsWith('custom_') && !customMats.some((cm) => cm.id === m.id)
        );
        return [...localOnly, ...customMats];
      });
    }
  }, [classroomLessons, className, user?.name]);

  const openAddModal = () => {
    setSubmitError(null);
    setIsAddModalOpen(true);
  };

  const closeAddModal = () => {
    setIsAddModalOpen(false);
    setSelectedPdfAsset(null);
    setUploadProgress(0);
    reset();
  };

  const toggleSubject = (subject: string) => {
    setExpandedSubject((prev) => (prev === subject ? null : subject));
  };

  const togglePlayingVideo = (materialId: string) => {
    setActivePlayingId((prev) => (prev === materialId ? null : materialId));
  };

  const toggleMaterialComments = (matId: string) => {
    setExpandedMaterialComments((prev) => ({
      ...prev,
      [matId]: !prev[matId],
    }));
  };

  const setCommentInputForMaterial = (matId: string, text: string) => {
    setCommentInputs((prev) => ({ ...prev, [matId]: text }));
  };

  const handleAddComment = (matId: string) => {
    const text = commentInputs[matId]?.trim();
    if (!text) return;

    const commentRole: 'STUDENT' | 'TEACHER' =
      user?.role === 'TEACHER' ? 'TEACHER' : 'STUDENT';

    const newComment: MaterialComment = {
      id: `mc_${Date.now()}`,
      author: user?.name || (commentRole === 'TEACHER' ? 'Professor' : 'Aluno'),
      role: commentRole,
      date: 'Agora',
      text,
    };

    setMaterialsState((prev) =>
      prev.map((m) =>
        m.id === matId ? { ...m, comments: [...m.comments, newComment] } : m
      )
    );

    setCommentInputs((prev) => ({ ...prev, [matId]: '' }));
    setExpandedMaterialComments((prev) => ({ ...prev, [matId]: true }));
  };

  const handleSelectPdfMode = (mode: PdfInputMode) => {
    setPdfInputMode(mode);
    if (mode === 'UPLOAD' && selectedPdfAsset) {
      setValue('fileUrl', selectedPdfAsset.name, { shouldValidate: true });
    } else {
      setValue('fileUrl', '');
    }
  };

  const clearSelectedPdfAsset = () => {
    setSelectedPdfAsset(null);
    setValue('fileUrl', '');
  };

  const handlePickDocument = async () => {
    try {
      setSubmitError(null);
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];

        if (!asset.name.toLowerCase().endsWith('.pdf')) {
          setSubmitError('Apenas arquivos no formato PDF (.pdf) são permitidos.');
          return;
        }

        if (asset.size && asset.size > 15 * 1024 * 1024) {
          setSubmitError('O arquivo PDF excede o limite máximo permitido de 15MB.');
          return;
        }

        setSelectedPdfAsset(asset);
        setValue('fileUrl', asset.name, { shouldValidate: true });
        setToastMessage(`Arquivo selecionado: ${asset.name}`);
      }
    } catch (error: unknown) {
      setSubmitError(getErrorMessage(error, 'Erro ao selecionar documento PDF.'));
    }
  };

  const handleOpenPdf = (
    url?: string | null,
    title?: string,
    description?: string
  ) => {
    if (!url) return;
    setViewingPdf({
      visible: true,
      fileUrl: url,
      title: title || 'Apostila / Documento PDF',
      description,
    });
  };

  const onSubmitMaterial = async (data: CreateMaterialFormData) => {
    setSubmitError(null);
    try {
      let canonicalYoutubeUrl: string | undefined = undefined;
      if (data.type === 'VIDEO' && data.youtubeUrl) {
        const videoId = extractYouTubeVideoId(data.youtubeUrl);
        canonicalYoutubeUrl = videoId
          ? `https://www.youtube.com/watch?v=${videoId}`
          : data.youtubeUrl.trim();
      }

      let resolvedFileUrl = data.fileUrl?.trim() || undefined;

      if (data.type === 'PDF') {
        if (pdfInputMode === 'UPLOAD') {
          if (!selectedPdfAsset) {
            setSubmitError('Selecione um arquivo PDF para upload antes de publicar.');
            return;
          }

          const formData = new FormData();
          const webAsset = selectedPdfAsset as WebCapableDocumentAsset;
          if (Platform.OS === 'web' && webAsset.file) {
            formData.append('file', webAsset.file);
          } else {
            const nativeFile = {
              uri: selectedPdfAsset.uri,
              name: selectedPdfAsset.name,
              type: selectedPdfAsset.mimeType || 'application/pdf',
            };
            formData.append('file', nativeFile as unknown as Blob);
          }

          setIsUploadingPdf(true);
          setUploadProgress(0);

          try {
            const uploadRes = await api.uploadWithProgress<UploadPdfResponse>(
              `/classrooms/${data.classroomId}/materials/upload-pdf`,
              formData,
              (percent) => {
                setUploadProgress(percent);
              }
            );

            if (!uploadRes?.fileUrl) {
              throw new Error('Falha ao obter URL pública do PDF enviado.');
            }

            resolvedFileUrl = uploadRes.fileUrl;
          } catch (uploadErr: unknown) {
            setIsUploadingPdf(false);
            setSubmitError(
              getErrorMessage(uploadErr, 'Falha ao realizar upload do arquivo PDF.')
            );
            return;
          } finally {
            setIsUploadingPdf(false);
          }
        } else {
          const trimmedUrl = (data.fileUrl || '').trim();
          if (!trimmedUrl) {
            setSubmitError('Informe a URL do arquivo PDF.');
            return;
          }
          if (
            !/^https?:\/\//i.test(trimmedUrl) &&
            !trimmedUrl.startsWith('/uploads/')
          ) {
            setSubmitError(
              'Informe uma URL válida iniciando com http:// ou https://'
            );
            return;
          }
          resolvedFileUrl = trimmedUrl;
        }
      }

      const selectedSub = remoteSubjects.find((s) => s.id === data.subjectId);

      const created = await api.post<CreateLessonResponse>(
        `/classrooms/${data.classroomId}/lessons`,
        {
          title: data.title.trim(),
          type: data.type,
          description: data.description?.trim() || undefined,
          content: data.content?.trim() || data.description?.trim() || undefined,
          youtubeUrl: canonicalYoutubeUrl,
          fileUrl: resolvedFileUrl,
          subjectId: data.subjectId || undefined,
          subject: selectedSub?.name || undefined,
        }
      );

      await queryClient.invalidateQueries({
        queryKey: ['classroom-materials-subjects'],
      });
      await queryClient.invalidateQueries({
        queryKey: ['classroom-custom-lessons', data.classroomId],
      });
      await queryClient.invalidateQueries({
        queryKey: ['classroom-detail', data.classroomId],
      });

      const targetRoom = classrooms.find((c) => c.id === data.classroomId);
      const subjectDisplayName =
        selectedSub?.name || targetRoom?.name || className || 'Aulas da Turma';

      const newMaterial: Material = {
        id: created?.id || `cls_${Date.now()}`,
        subject: subjectDisplayName,
        subjectId: data.subjectId,
        topic: data.title.trim(),
        teacher: user?.name || 'Prof. Responsável',
        type: mapFormTypeToMaterialKind(data.type),
        title: data.title.trim(),
        description:
          data.description?.trim() || data.content?.substring(0, 140) || '',
        content: data.content?.trim() || data.description?.trim(),
        color: selectedSub?.color || '#3B82F6',
        folderIcon: selectedSub?.icon || 'folder',
        hasRelatedTask: false,
        youtubeUrl: canonicalYoutubeUrl,
        fileUrl: resolvedFileUrl || null,
        url: canonicalYoutubeUrl || resolvedFileUrl,
        comments: [],
      };

      setMaterialsState((prev) => [newMaterial, ...prev]);
      setExpandedSubject(newMaterial.subject);

      setIsAddModalOpen(false);
      setSelectedPdfAsset(null);
      setUploadProgress(0);
      setPdfInputMode('UPLOAD');
      reset({
        classroomId: defaultClassroomId,
        subjectId: '',
        type: 'VIDEO',
        title: '',
        description: '',
        content: '',
        youtubeUrl: '',
        fileUrl: '',
      });

      setToastMessage(
        `Material "${data.title.trim()}" publicado com sucesso para a turma!`
      );
      setTimeout(() => setToastMessage(null), 4000);
    } catch (error: unknown) {
      setSubmitError(
        getErrorMessage(
          error,
          'Não foi possível criar o material. Verifique os dados e tente novamente.'
        )
      );
    }
  };

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    materialsState.forEach((m) => {
      if (m.subject) set.add(m.subject);
    });
    return Array.from(set);
  }, [materialsState]);

  const filteredMaterials = useMemo(() => {
    return materialsState.filter((mat) => {
      if (activeTypeFilter !== 'ALL') {
        if (activeTypeFilter === 'VIDEO' && mat.type !== 'video') return false;
        if (activeTypeFilter === 'ARTICLE' && mat.type !== 'article') return false;
        if (activeTypeFilter === 'TIP' && mat.type !== 'tip') return false;
        if (activeTypeFilter === 'PDF' && mat.type !== 'pdf' && mat.type !== 'link') {
          return false;
        }
      }

      if (selectedSubjectFilter !== 'TODAS') {
        if (mat.subject.toLowerCase() !== selectedSubjectFilter.toLowerCase()) {
          return false;
        }
      }

      return true;
    });
  }, [materialsState, activeTypeFilter, selectedSubjectFilter]);

  const groupedMaterials = useMemo(() => {
    return filteredMaterials.reduce<Record<string, GroupedMaterialFolder>>(
      (acc, mat) => {
        if (!acc[mat.subject]) {
          acc[mat.subject] = {
            color: mat.color || '#58CC02',
            icon: mat.folderIcon || 'folder',
            materials: [],
          };
        }
        acc[mat.subject].materials.push(mat);
        return acc;
      },
      {}
    );
  }, [filteredMaterials]);

  return {
    user,
    classrooms,
    remoteSubjects,
    materialsCount: materialsState.length,
    availableSubjects,
    groupedMaterials,
    activeTypeFilter,
    setActiveTypeFilter,
    selectedSubjectFilter,
    setSelectedSubjectFilter,
    expandedSubject,
    toggleSubject,
    expandedMaterialComments,
    toggleMaterialComments,
    commentInputs,
    setCommentInputForMaterial,
    handleAddComment,
    activePlayingId,
    togglePlayingVideo,
    readingMaterial,
    setReadingMaterial,
    viewingPdf,
    setViewingPdf,
    handleOpenPdf,
    isAddModalOpen,
    openAddModal,
    closeAddModal,
    toastMessage,
    setToastMessage,
    submitError,
    form,
    watchedType,
    detectedVideoId,
    pdfInputMode,
    handleSelectPdfMode,
    selectedPdfAsset,
    clearSelectedPdfAsset,
    uploadProgress,
    isUploadingPdf,
    handlePickDocument,
    submitMaterialForm: handleSubmit(onSubmitMaterial),
  };
}
