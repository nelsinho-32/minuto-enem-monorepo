import { useThemedStyles } from '@/hooks/use-theme';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FontAwesome5 } from '@expo/vector-icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, BASE_URL } from '@/services/api';
import { RoleGuard } from '@/components/RoleGuard';
import {
  ENEM_COMPETENCIES,
  CompetencyLevelValues,
  ENEM_ZERO_SCORE_SITUATIONS_2026,
  ENEM_CARTILHA_2026_ALERTS,
  ENEM_ESSAY_CARTILHA_SOURCE,
  type EssayAnnotation,
  type EnemEssayAiDraft,
} from '@minuto-enem/shared';

const PIN_COLORS: Record<number, string> = {
  1: '#0284C7',
  2: '#7C3AED',
  3: '#D97706',
  4: '#16A34A',
  5: '#DC2626',
};

export default function TeacherGradeEssayScreen() {
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const queryClient = useQueryClient();

  const isWideScreen = width >= 860;

  // Estados das notas das 5 competências (0 a 200 cada)
  const [competency1, setCompetency1] = useState<number>(120);
  const [competency2, setCompetency2] = useState<number>(120);
  const [competency3, setCompetency3] = useState<number>(120);
  const [competency4, setCompetency4] = useState<number>(120);
  const [competency5, setCompetency5] = useState<number>(120);
  const [generalFeedback, setGeneralFeedback] = useState<string>('');
  const [newRubricTitle, setNewRubricTitle] = useState<string>('');
  const [newRubricComp, setNewRubricComp] = useState<number>(1);
  const [savingRubric, setSavingRubric] = useState<boolean>(false);
  const [aiDraft, setAiDraft] = useState<EnemEssayAiDraft | null>(null);
  const [isAiSuggestionActive, setIsAiSuggestionActive] = useState<boolean>(false);
  const [showTranscription, setShowTranscription] = useState<boolean>(false);

  // Estados Cartilha do Participante INEP 2026 (C2 Repertório de Bolso, C5 5 Elementos, 10 Situações Nota Zero)
  const [pocketRepertoireFlag, setPocketRepertoireFlag] = useState<boolean>(false);
  const [observeVsProposeFlag, setObserveVsProposeFlag] = useState<boolean>(false);
  const [selectedZeroSituation, setSelectedZeroSituation] = useState<string | null>(null);
  const [c5Elements, setC5Elements] = useState<{
    agente: boolean;
    acao: boolean;
    meio: boolean;
    efeito: boolean;
    detalhamento: boolean;
  }>({
    agente: true,
    acao: true,
    meio: true,
    efeito: false,
    detalhamento: false,
  });

  const handleTogglePocketRepertoire = () => {
    const next = !pocketRepertoireFlag;
    setPocketRepertoireFlag(next);
    if (next) {
      if (competency2 > 120) setCompetency2(120);
      if (!generalFeedback.includes('Repertório de Bolso')) {
        handleInsertRubric(ENEM_CARTILHA_2026_ALERTS.pocketRepertoireWarning);
      }
    }
  };

  const handleToggleObserveVsPropose = () => {
    const next = !observeVsProposeFlag;
    setObserveVsProposeFlag(next);
    if (next && !generalFeedback.includes('Constatar vs. Propor')) {
      handleInsertRubric(ENEM_CARTILHA_2026_ALERTS.observeVsProposeWarning);
    }
  };

  const handleToggleC5Element = (key: keyof typeof c5Elements) => {
    const next = { ...c5Elements, [key]: !c5Elements[key] };
    setC5Elements(next);
    const count = Object.values(next).filter(Boolean).length;
    setCompetency5(count * 40);
  };

  const handleApplyZeroSituation = (code: string) => {
    if (selectedZeroSituation === code) {
      setSelectedZeroSituation(null);
      setCompetency1(120);
      setCompetency2(120);
      setCompetency3(120);
      setCompetency4(120);
      setCompetency5(120);
      return;
    }
    const found = ENEM_ZERO_SCORE_SITUATIONS_2026.find((s) => s.code === code);
    setSelectedZeroSituation(code);
    setCompetency1(0);
    setCompetency2(0);
    setCompetency3(0);
    setCompetency4(0);
    setCompetency5(0);
    if (found) {
      handleInsertRubric(
        `[Nota Zero Oficial — Cartilha INEP 2026] ${found.label}: ${found.description}`
      );
    }
  };

  const handleApplyTangenciamentoLock = () => {
    setCompetency2(40);
    setCompetency3(40);
    setCompetency5(40);
    if (!generalFeedback.includes('Alerta de Tangenciamento')) {
      handleInsertRubric(ENEM_CARTILHA_2026_ALERTS.tangenciamentoWarning);
    }
  };

  const hasTangenciamentoRisk =
    selectedZeroSituation === null &&
    ((competency2 === 40 && (competency3 > 40 || competency5 > 40)) ||
      Math.abs(competency2 - competency3) >= 80);

  const applyAiDraftToForm = (draft: EnemEssayAiDraft) => {
    setAiDraft(draft);
    setCompetency1(draft.c1);
    setCompetency2(draft.c2);
    setCompetency3(draft.c3);
    setCompetency4(draft.c4);
    setCompetency5(draft.c5);
    setGeneralFeedback(draft.synthesizedFeedback);
    setIsAiSuggestionActive(true);
  };

  const DEFAULT_RUBRIC_SNIPPETS = [
    { id: 'def-c1', competency: 1, title: 'C1: Atenção à norma culta', content: '[C1] Revisar concordância verbal/nominal e uso de crase.' },
    { id: 'def-c2', competency: 2, title: 'C2: Repertório produtivo', content: '[C2] Excelente repertório sociocultural pertinente e articulado ao tema.' },
    { id: 'def-c3', competency: 3, title: 'C3: Aprofundar projeto de texto', content: '[C3] Desenvolver mais a relação de causa e consequência nos argumentos.' },
    { id: 'def-c4', competency: 4, title: 'C4: Conectivos interparágrafos', content: '[C4] Variar os operadores argumentativos no início dos parágrafos.' },
    { id: 'def-c5', competency: 5, title: 'C5: Detalhar proposta', content: '[C5] Incluir todos os 5 elementos na intervenção: agente, ação, meio/modo, efeito e detalhamento.' },
  ];

  const { data: savedRubrics = [], refetch: refetchRubrics } = useQuery<
    Array<{ id: string; competency: number; title: string; content: string }>
  >({
    queryKey: ['teacher-essay-rubrics'],
    queryFn: () => api.get('/essays/rubrics').catch(() => []),
  });

  const handleInsertRubric = (text: string) => {
    setGeneralFeedback((prev) => (prev.trim() ? `${prev.trim()}\n${text}` : text));
  };

  const handleSaveCurrentAsRubric = async () => {
    if (!newRubricTitle.trim() || !generalFeedback.trim()) {
      Alert.alert('Preencha os campos', 'Digite um título curto e um texto no feedback para salvar como rubrica.');
      return;
    }
    setSavingRubric(true);
    try {
      await api.post('/essays/rubrics', {
        title: newRubricTitle.trim(),
        competency: newRubricComp,
        content: generalFeedback.trim(),
      });
      setNewRubricTitle('');
      refetchRubrics();
    } catch (err: any) {
      Alert.alert('Erro', err?.message || 'Não foi possível salvar a rubrica.');
    } finally {
      setSavingRubric(false);
    }
  };

  // Estado de zoom e correção visual direta sobre a folha (anotações/marcadores C1-C5)
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [pinMode, setPinMode] = useState<boolean>(false);
  const [annotations, setAnnotations] = useState<EssayAnnotation[]>([]);
  const [imageSize, setImageSize] = useState<{ w: number; h: number }>({ w: 360, h: 480 });
  const [draftPin, setDraftPin] = useState<{
    xPercent: number;
    yPercent: number;
    competency: number;
    comment: string;
  } | null>(null);

  // Busca detalhes da submissão da redação
  const {
    data: essay,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ['essay-detail', id],
    queryFn: async () => {
      if (!id) return null;
      const res = await api.get<any>(`/essays/${id}`);
      return res;
    },
    enabled: Boolean(id),
  });

  // Preenche dados existentes se já foi corrigida previamente ou se há rascunho de IA salvo
  useEffect(() => {
    if (essay) {
      const savedDraft = essay.aiDraftFeedback as EnemEssayAiDraft | undefined;
      if (savedDraft && typeof savedDraft.c1 === 'number') {
        setAiDraft(savedDraft);
      }

      if (essay.status === 'CORRECTED') {
        if (essay.competency1 !== null && essay.competency1 !== undefined) {
          setCompetency1(essay.competency1);
        }
        if (essay.competency2 !== null && essay.competency2 !== undefined) {
          setCompetency2(essay.competency2);
        }
        if (essay.competency3 !== null && essay.competency3 !== undefined) {
          setCompetency3(essay.competency3);
        }
        if (essay.competency4 !== null && essay.competency4 !== undefined) {
          setCompetency4(essay.competency4);
        }
        if (essay.competency5 !== null && essay.competency5 !== undefined) {
          setCompetency5(essay.competency5);
        }
        if (essay.generalFeedback) {
          setGeneralFeedback(essay.generalFeedback);
        }
        setIsAiSuggestionActive(false);
      } else if (savedDraft && typeof savedDraft.c1 === 'number') {
        applyAiDraftToForm(savedDraft);
      }

      if (Array.isArray(essay.annotations)) {
        setAnnotations(essay.annotations);
      }
    }
  }, [essay]);

  // Mutação para acionar a pré-correção com IA (Human-in-the-Loop)
  const aiPregradeMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Identificador da redação inválido.');
      const res = await api.post<{ essay: any; aiDraft: EnemEssayAiDraft }>(
        `/essays/${id}/ai-pregrade`,
        {}
      );
      return res;
    },
    onSuccess: (data) => {
      if (data?.aiDraft) {
        applyAiDraftToForm(data.aiDraft);
      }
      queryClient.invalidateQueries({ queryKey: ['essay-detail', id] });
    },
    onError: (err: any) => {
      Alert.alert(
        'Erro na Pré-correção com IA',
        err?.message || 'Não foi possível gerar a sugestão da IA no momento.'
      );
    },
  });

  // Cálculo automático da nota final somando as 5 competências (0 a 1000)
  const finalScore =
    competency1 + competency2 + competency3 + competency4 + competency5;

  // Mutação para salvar a correção
  const gradeMutation = useMutation({
    mutationFn: async () => {
      if (!generalFeedback || generalFeedback.trim().length < 5) {
        throw new Error(
          'Escreva um feedback geral de pelo menos 5 caracteres para orientar o aluno.'
        );
      }

      const payload = {
        competency1,
        competency2,
        competency3,
        competency4,
        competency5,
        generalFeedback: generalFeedback.trim(),
        annotations,
      };

      const res = await api.patch<any>(`/essays/${id}/grade`, payload);
      return res;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['teacher-essays'] });
      queryClient.invalidateQueries({ queryKey: ['essay-detail', id] });
      Alert.alert(
        'Correção Concluída! 🎉',
        `A redação foi corrigida com sucesso! Nota final: ${data.finalScore}/1000. O aluno já pode conferir a nota e seu feedback.`,
        [
          {
            text: 'Voltar à Lista',
            onPress: () => router.push('/teacher/essays' as any),
          },
        ]
      );
    },
    onError: (err: any) => {
      Alert.alert('Erro ao Salvar Correção', err.message || 'Tente novamente.');
    },
  });

  const rawImageUrl = essay?.imageUrl;
  const fullImageUrl = rawImageUrl
    ? rawImageUrl.startsWith('http')
      ? rawImageUrl
      : `${BASE_URL}${rawImageUrl}`
    : null;

  const getScoreClassification = (score: number) => {
    if (score >= 900) return { label: 'Excelente (Faixa de Redação Nota 1000)', color: '#16A34A', bg: '#DCFCE7' };
    if (score >= 700) return { label: 'Bom Desempenho (Acima da Média Nacional)', color: '#0284C7', bg: '#E0F2FE' };
    if (score >= 500) return { label: 'Regular (Necessita de ajustes estruturais)', color: '#D97706', bg: '#FEF3C7' };
    return { label: 'Abaixo do Esperado (Requer atenção urgente)', color: '#DC2626', bg: '#FEE2E2' };
  };

  const classification = getScoreClassification(finalScore);

  const setCompetencyValue = (compIndex: number, val: number) => {
    switch (compIndex) {
      case 1:
        setCompetency1(val);
        break;
      case 2:
        setCompetency2(val);
        break;
      case 3:
        setCompetency3(val);
        break;
      case 4:
        setCompetency4(val);
        break;
      case 5:
        setCompetency5(val);
        break;
    }
  };

  const getCompetencyValue = (compIndex: number) => {
    switch (compIndex) {
      case 1:
        return competency1;
      case 2:
        return competency2;
      case 3:
        return competency3;
      case 4:
        return competency4;
      case 5:
        return competency5;
      default:
        return 0;
    }
  };

  return (
    <RoleGuard allowedRoles={['TEACHER', 'SCHOOL', 'ADMIN']}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        {/* Header Superior */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            activeOpacity={0.7}
          >
            <FontAwesome5 name="arrow-left" size={16} color="#1E293B" />
          </TouchableOpacity>

          <View style={{ flex: 1, marginLeft: 12 }}>
            <View style={styles.headerPillsRow}>
              <View style={styles.officeBadge}>
                <FontAwesome5 name="pen-fancy" size={10} color="#FFF" style={{ marginRight: 5 }} />
                <Text style={styles.officeBadgeText}>Oficina Nota 1000</Text>
              </View>
              {essay?.status === 'CORRECTED' && (
                <View style={styles.correctedBadge}>
                  <Text style={styles.correctedBadgeText}>Já Corrigida</Text>
                </View>
              )}
              {isAiSuggestionActive && (
                <View style={styles.aiHeaderBadge}>
                  <FontAwesome5 name="robot" size={10} color="#6D28D9" style={{ marginRight: 4 }} />
                  <Text style={styles.aiHeaderBadgeText}>
                    Sugestão da IA — aguardando revisão do professor
                  </Text>
                </View>
              )}
            </View>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {essay?.task?.title || essay?.task?.topic || 'Avaliação de Redação'}
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              Aluno: {essay?.student?.name || 'Carregando...'} • Turma: {essay?.task?.classroom?.name || 'Geral'}
            </Text>
          </View>
        </View>

        {isLoading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#0284C7" />
            <Text style={styles.loadingText}>Carregando folha de redação do aluno...</Text>
          </View>
        ) : isError || !essay ? (
          <View style={styles.errorContainer}>
            <FontAwesome5 name="exclamation-circle" size={36} color="#DC2626" />
            <Text style={styles.errorTitle}>Redação não encontrada</Text>
            <TouchableOpacity style={styles.errorBackBtn} onPress={() => router.back()}>
              <Text style={styles.errorBackText}>Voltar</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* CORPO PRINCIPAL COM DUAS COLUNAS */
          <View style={[styles.mainLayout, isWideScreen ? styles.rowLayout : styles.columnLayout]}>
            {/* ======================================================== */}
            {/* COLUNA ESQUERDA: VISUALIZADOR COM ZOOM DA FOLHA          */}
            {/* ======================================================== */}
            <View style={[styles.leftColumn, isWideScreen && { flex: 1.15 }]}>
              {/* Barra de Controles de Zoom */}
              <View style={styles.viewerToolbar}>
                <View style={styles.viewerToolbarLeft}>
                  <FontAwesome5 name="image" size={13} color="#0284C7" style={{ marginRight: 6 }} />
                  <Text style={styles.viewerToolbarTitle}>Folha de Redação Manuscrita</Text>
                </View>

                <View style={styles.zoomButtonsGroup}>
                  <TouchableOpacity
                    style={[
                      styles.zoomResetBtn,
                      {
                        backgroundColor: pinMode ? '#7C3AED' : '#F3E8FF',
                        marginRight: 6,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                      },
                    ]}
                    onPress={() => {
                      setPinMode((p) => !p);
                      setDraftPin(null);
                    }}
                    activeOpacity={0.75}
                  >
                    <FontAwesome5
                      name="map-pin"
                      size={11}
                      color={pinMode ? '#FFF' : '#7C3AED'}
                    />
                    <Text
                      style={[
                        styles.zoomResetText,
                        { color: pinMode ? '#FFF' : '#7C3AED' },
                      ]}
                    >
                      {pinMode ? 'Marcando...' : `Marcar (${annotations.length})`}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.zoomBtn}
                    onPress={() => setZoomScale((s) => Math.max(0.75, Number((s - 0.25).toFixed(2))))}
                    activeOpacity={0.7}
                  >
                    <FontAwesome5 name="search-minus" size={13} color="#334155" />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.zoomResetBtn}
                    onPress={() => setZoomScale(1)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.zoomResetText}>{Math.round(zoomScale * 100)}%</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.zoomBtn}
                    onPress={() => setZoomScale((s) => Math.min(3.5, Number((s + 0.25).toFixed(2))))}
                    activeOpacity={0.7}
                  >
                    <FontAwesome5 name="search-plus" size={13} color="#334155" />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Área do Visualizador da Imagem com Scroll */}
              <View style={styles.imageViewerContainer}>
                {fullImageUrl ? (
                  <ScrollView
                    style={{ flex: 1 }}
                    contentContainerStyle={styles.imageScrollContent}
                    maximumZoomScale={3.5}
                    minimumZoomScale={0.75}
                    showsHorizontalScrollIndicator
                    showsVerticalScrollIndicator
                    horizontal={isWideScreen}
                  >
                    <ScrollView
                      contentContainerStyle={styles.imageScrollContent}
                      showsVerticalScrollIndicator
                    >
                      <TouchableOpacity
                        activeOpacity={1}
                        disabled={!pinMode}
                        onLayout={(e) => {
                          const { width: w, height: h } = e.nativeEvent.layout;
                          if (w > 0 && h > 0) setImageSize({ w, h });
                        }}
                        onPress={(e) => {
                          if (!pinMode) return;
                          const { locationX, locationY } = e.nativeEvent;
                          const xPercent = Math.min(
                            96,
                            Math.max(4, Math.round((locationX / Math.max(imageSize.w, 1)) * 100))
                          );
                          const yPercent = Math.min(
                            96,
                            Math.max(4, Math.round((locationY / Math.max(imageSize.h, 1)) * 100))
                          );
                          setDraftPin({
                            xPercent,
                            yPercent,
                            competency: 1,
                            comment: '',
                          });
                        }}
                        style={{ position: 'relative', transform: [{ scale: zoomScale }] }}
                      >
                        <Image
                          source={{ uri: fullImageUrl }}
                          style={styles.essayImage}
                          resizeMode="contain"
                        />

                        {annotations.map((ann, idx) => (
                          <TouchableOpacity
                            key={ann.id}
                            onPress={() =>
                              Alert.alert(
                                `Marcação #${idx + 1} (C${ann.competency})`,
                                ann.comment,
                                [
                                  { text: 'Fechar', style: 'cancel' },
                                  {
                                    text: 'Remover',
                                    style: 'destructive',
                                    onPress: () =>
                                      setAnnotations((prev) =>
                                        prev.filter((p) => p.id !== ann.id)
                                      ),
                                  },
                                ]
                              )
                            }
                            style={{
                              position: 'absolute',
                              left: `${ann.xPercent}%`,
                              top: `${ann.yPercent}%`,
                              transform: [{ translateX: -13 }, { translateY: -13 }],
                              width: 26,
                              height: 26,
                              borderRadius: 13,
                              backgroundColor: PIN_COLORS[ann.competency] || '#0284C7',
                              borderWidth: 2,
                              borderColor: '#FFFFFF',
                              alignItems: 'center',
                              justifyContent: 'center',
                              shadowColor: '#000',
                              shadowOpacity: 0.3,
                              shadowRadius: 4,
                              elevation: 4,
                            }}
                          >
                            <Text style={{ color: '#FFF', fontSize: 10, fontWeight: '900' }}>
                              C{ann.competency}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </TouchableOpacity>
                    </ScrollView>
                  </ScrollView>
                ) : (
                  <View style={styles.noImagePlaceholder}>
                    <FontAwesome5 name="file-image" size={40} color="#94A3B8" />
                    <Text style={styles.noImageText}>Imagem da redação indisponível</Text>
                  </View>
                )}
              </View>

              {/* Editor rápido de marcação visual sobre a folha */}
              {draftPin && (
                <View
                  style={{
                    padding: 12,
                    borderTopWidth: 1,
                    borderColor: '#E2E8F0',
                    backgroundColor: '#FAF5FF',
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#6B21A8' }}>
                    Nova Marcação na Folha ({draftPin.xPercent}%, {draftPin.yPercent}%)
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[1, 2, 3, 4, 5].map((c) => (
                      <TouchableOpacity
                        key={c}
                        onPress={() => setDraftPin({ ...draftPin, competency: c })}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 8,
                          backgroundColor:
                            draftPin.competency === c ? PIN_COLORS[c] : '#FFFFFF',
                          borderWidth: 1,
                          borderColor: PIN_COLORS[c],
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: '800',
                            color: draftPin.competency === c ? '#FFF' : PIN_COLORS[c],
                          }}
                        >
                          C{c}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput
                    style={{
                      backgroundColor: '#FFF',
                      borderWidth: 1,
                      borderColor: '#CBD5E1',
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      fontSize: 12.5,
                      color: '#0F172A',
                    }}
                    placeholder="Comentário sobre este trecho (ex: C1 — corrigir crase)"
                    placeholderTextColor="#94A3B8"
                    value={draftPin.comment}
                    onChangeText={(txt) => setDraftPin({ ...draftPin, comment: txt })}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                      onPress={() => setDraftPin(null)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 8,
                        backgroundColor: '#E2E8F0',
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155' }}>
                        Cancelar
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        if (!draftPin.comment.trim()) return;
                        setAnnotations((prev) => [
                          ...prev,
                          {
                            id: `pin_${Date.now()}`,
                            xPercent: draftPin.xPercent,
                            yPercent: draftPin.yPercent,
                            competency: draftPin.competency,
                            comment: draftPin.comment.trim(),
                          },
                        ]);
                        setDraftPin(null);
                      }}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 7,
                        borderRadius: 8,
                        backgroundColor: '#7C3AED',
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#FFF' }}>
                        Fixar Marcação
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>

            {/* ======================================================== */}
            {/* COLUNA DIREITA: PAINEL DE NOTAS DAS 5 COMPETÊNCIAS       */}
            {/* ======================================================== */}
            <View style={[styles.rightColumn, isWideScreen && { flex: 1, maxWidth: 540 }]}>
              <ScrollView
                style={styles.gradingFormScroll}
                contentContainerStyle={styles.gradingFormContent}
                showsVerticalScrollIndicator={false}
              >
                {/* Assistente de Pré-Correção com IA (Human-in-the-Loop) */}
                <View style={styles.aiPregradeCard}>
                  <View style={styles.aiPregradeTopRow}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <FontAwesome5 name="magic" size={13} color="#7C3AED" />
                        <Text style={styles.aiPregradeTitle}>
                          Copiloto de Pré-Correção ENEM (IA)
                        </Text>
                      </View>
                      <Text style={styles.aiPregradeSubtitle}>
                        Extrai a caligrafia (OCR), sugere notas de C1 a C5 e rascunha a devolutiva para sua revisão final.
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={[
                        styles.aiPregradeBtn,
                        aiPregradeMutation.isPending && { opacity: 0.7 },
                      ]}
                      onPress={() => aiPregradeMutation.mutate()}
                      disabled={aiPregradeMutation.isPending}
                      activeOpacity={0.85}
                    >
                      {aiPregradeMutation.isPending ? (
                        <>
                          <ActivityIndicator size="small" color="#FFFFFF" />
                          <Text style={styles.aiPregradeBtnText}>Analisando...</Text>
                        </>
                      ) : (
                        <>
                          <FontAwesome5 name="robot" size={13} color="#FFFFFF" />
                          <Text style={styles.aiPregradeBtnText}>
                            Pré-corrigir com IA
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>

                  {isAiSuggestionActive && (
                    <View style={styles.aiSuggestionBanner}>
                      <View style={styles.aiSuggestionBadgeRow}>
                        <View style={styles.aiSuggestionPill}>
                          <FontAwesome5 name="exclamation-circle" size={11} color="#7C3AED" />
                          <Text style={styles.aiSuggestionPillText}>
                            Sugestão da IA — aguardando revisão do professor
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.aiSuggestionHint}>
                        As notas C1–C5 e os comentários abaixo foram preenchidos como rascunho. Você pode editar livremente qualquer valor antes de salvar a correção oficial.
                      </Text>

                      {aiDraft && (
                        <View style={styles.aiInsightsBox}>
                          {aiDraft.pontosFortes?.length > 0 && (
                            <View style={{ marginBottom: 6 }}>
                              <Text style={styles.aiInsightSectionLabel}>
                                ✓ Pontos Fortes Identificados:
                              </Text>
                              {aiDraft.pontosFortes.map((pf, idx) => (
                                <Text key={`pf-${idx}`} style={styles.aiInsightItemText}>
                                  • {pf}
                                </Text>
                              ))}
                            </View>
                          )}

                          {aiDraft.pontosAMelhorar?.length > 0 && (
                            <View>
                              <Text style={[styles.aiInsightSectionLabel, { color: '#B45309' }]}>
                                ⚠ Pontos a Melhorar:
                              </Text>
                              {aiDraft.pontosAMelhorar.map((pm, idx) => (
                                <Text key={`pm-${idx}`} style={styles.aiInsightItemText}>
                                  • {pm}
                                </Text>
                              ))}
                            </View>
                          )}

                          {Boolean(aiDraft.transcribedText) && (
                            <View style={{ marginTop: 8 }}>
                              <TouchableOpacity
                                onPress={() => setShowTranscription((prev) => !prev)}
                                style={styles.aiTranscriptToggleBtn}
                              >
                                <FontAwesome5
                                  name={showTranscription ? 'chevron-up' : 'file-alt'}
                                  size={11}
                                  color="#6D28D9"
                                />
                                <Text style={styles.aiTranscriptToggleText}>
                                  {showTranscription
                                    ? 'Ocultar transcrição OCR da folha'
                                    : 'Ver transcrição OCR extraída pela IA'}
                                </Text>
                              </TouchableOpacity>
                              {showTranscription && (
                                <View style={styles.aiTranscriptBox}>
                                  <Text style={styles.aiTranscriptText}>
                                    {aiDraft.transcribedText}
                                  </Text>
                                </View>
                              )}
                            </View>
                          )}
                        </View>
                      )}
                    </View>
                  )}
                </View>

                {/* Banner de Somatório Total (0 a 1000) */}
                <View style={styles.scoreBanner}>
                  <View style={styles.scoreBannerTop}>
                    <View>
                      <Text style={styles.scoreBannerLabel}>NOTA TOTAL DA REDAÇÃO</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 2 }}>
                        <Text style={[styles.scoreBannerValue, { color: classification.color }]}>
                          {finalScore}
                        </Text>
                        <Text style={styles.scoreBannerMax}> / 1000 pontos</Text>
                      </View>
                    </View>

                    <View style={[styles.tierBadge, { backgroundColor: classification.bg }]}>
                      <Text style={[styles.tierBadgeText, { color: classification.color }]}>
                        {classification.label}
                      </Text>
                    </View>
                  </View>

                  {/* Barra de Progresso da Nota Total */}
                  <View style={styles.scoreProgressBarBg}>
                    <View
                      style={[
                        styles.scoreProgressBarFill,
                        {
                          width: `${(finalScore / 1000) * 100}%`,
                          backgroundColor: classification.color,
                        },
                      ]}
                    />
                  </View>
                </View>

                {/* Seletor de Notas das 5 Competências do ENEM */}
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 6,
                  }}
                >
                  <Text style={styles.competenciesHeading}>
                    Avaliação por Competência (Cartilha INEP 2026)
                  </Text>
                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: '#38BDF8' }}>
                    {ENEM_ESSAY_CARTILHA_SOURCE}
                  </Text>
                </View>
                <Text style={styles.competenciesSub}>
                  Atribua a pontuação em cada competência oficial (de 0 a 200 pontos em múltiplos de 40):
                </Text>

                {/* Seletor Rápido das 10 Situações Oficiais de Nota Zero (Cartilha 2026) */}
                <View
                  style={{
                    backgroundColor: '#1E293B',
                    borderRadius: 14,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: selectedZeroSituation ? '#DC2626' : '#334155',
                    marginBottom: 12,
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#F8FAFC' }}>
                    Situações Oficiais de Nota Zero (Cartilha INEP 2026 — 10 motivos):
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6 }}
                  >
                    {ENEM_ZERO_SCORE_SITUATIONS_2026.map((sit) => {
                      const active = selectedZeroSituation === sit.code;
                      return (
                        <TouchableOpacity
                          key={sit.code}
                          onPress={() => handleApplyZeroSituation(sit.code)}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 6,
                            borderRadius: 999,
                            borderWidth: 1,
                            backgroundColor: active ? '#DC2626' : '#0F172A',
                            borderColor: active ? '#FCA5A5' : '#334155',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              fontWeight: '800',
                              color: active ? '#FFFFFF' : '#CBD5E1',
                            }}
                          >
                            {sit.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Alerta Automático de Discrepância / Risco de Tangenciamento */}
                {hasTangenciamentoRisk && (
                  <View
                    style={{
                      backgroundColor: '#FEF3C7',
                      borderColor: '#F59E0B',
                      borderWidth: 1,
                      borderRadius: 12,
                      padding: 12,
                      marginBottom: 12,
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <FontAwesome5 name="exclamation-triangle" size={13} color="#D97706" />
                      <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#92400E' }}>
                        Alerta de Discrepância / Risco de Tangenciamento (C2 × C3 × C5)
                      </Text>
                    </View>
                    <Text style={{ fontSize: 11.5, color: '#78350F', lineHeight: 16 }}>
                      Na grade oficial do INEP, diferença superior a 80 pontos em uma competência aciona terceiro corretor, e o tangenciamento ao tema trava simultaneamente C2, C3 e C5 em 40 pontos.
                    </Text>
                    <TouchableOpacity
                      onPress={handleApplyTangenciamentoLock}
                      style={{
                        alignSelf: 'flex-start',
                        backgroundColor: '#D97706',
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 8,
                      }}
                    >
                      <Text style={{ color: '#FFF', fontSize: 11, fontWeight: '800' }}>
                        Aplicar Trava de Tangenciamento (40 pts em C2, C3 e C5)
                      </Text>
                    </TouchableOpacity>
                  </View>
                )}

                <View style={styles.competenciesSection}>
                  {ENEM_COMPETENCIES.map((comp) => {
                    const currentVal = getCompetencyValue(comp.index);

                    return (
                      <View key={comp.key} style={styles.compGradeCard}>
                        <View style={styles.compGradeHeader}>
                          <View style={styles.compBadge}>
                            <Text style={styles.compBadgeText}>{comp.name}</Text>
                          </View>
                          <Text style={styles.compCurrentScore}>
                            Nota: <Text style={{ color: '#0284C7', fontWeight: '900' }}>{currentVal}</Text> / 200
                          </Text>
                        </View>

                        <Text style={styles.compTitle}>{comp.title}</Text>
                        <Text style={styles.compDesc}>{comp.description}</Text>

                        {/* Botões seletores de notas (0, 40, 80, 120, 160, 200) */}
                        <View style={styles.scoreChipsRow}>
                          {CompetencyLevelValues.map((scoreVal) => {
                            const isSelected = currentVal === scoreVal;
                            return (
                              <TouchableOpacity
                                key={scoreVal}
                                style={[
                                  styles.scoreChip,
                                  isSelected && styles.scoreChipSelected,
                                ]}
                                onPress={() => setCompetencyValue(comp.index, scoreVal)}
                                activeOpacity={0.7}
                              >
                                <Text
                                  style={[
                                    styles.scoreChipText,
                                    isSelected && styles.scoreChipTextSelected,
                                  ]}
                                >
                                  {scoreVal}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>

                        {/* Marcador Rápido C2: Repertório de Bolso / Não Produtivo (Cartilha 2026) */}
                        {comp.index === 2 && (
                          <View style={{ marginTop: 10, gap: 6 }}>
                            <TouchableOpacity
                              onPress={handleTogglePocketRepertoire}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                                paddingHorizontal: 10,
                                paddingVertical: 8,
                                borderRadius: 10,
                                borderWidth: 1,
                                backgroundColor: pocketRepertoireFlag ? '#FEF3C7' : '#0F172A',
                                borderColor: pocketRepertoireFlag ? '#F59E0B' : '#334155',
                              }}
                            >
                              <FontAwesome5
                                name="exclamation-circle"
                                size={12}
                                color={pocketRepertoireFlag ? '#D97706' : '#94A3B8'}
                              />
                              <Text
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: '800',
                                  color: pocketRepertoireFlag ? '#92400E' : '#CBD5E1',
                                  flex: 1,
                                }}
                              >
                                Flag Cartilha 2026: "Repertório de bolso / não produtivo" (limita C2 a 120 pts)
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}

                        {/* Marcadores Rápidos C5: Checklist dos 5 Elementos + Constatar vs. Propor */}
                        {comp.index === 5 && (
                          <View style={{ marginTop: 10, gap: 8 }}>
                            <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#CBD5E1' }}>
                              Checklist dos 5 Elementos Obrigatórios (C5 — 40 pts cada):
                            </Text>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                              {(
                                [
                                  { key: 'agente', label: '1. Agente' },
                                  { key: 'acao', label: '2. Ação' },
                                  { key: 'meio', label: '3. Meio/Modo' },
                                  { key: 'efeito', label: '4. Efeito' },
                                  { key: 'detalhamento', label: '5. Detalhamento' },
                                ] as const
                              ).map((el) => {
                                const checked = c5Elements[el.key];
                                return (
                                  <TouchableOpacity
                                    key={el.key}
                                    onPress={() => handleToggleC5Element(el.key)}
                                    style={{
                                      flexDirection: 'row',
                                      alignItems: 'center',
                                      gap: 5,
                                      paddingHorizontal: 9,
                                      paddingVertical: 5,
                                      borderRadius: 8,
                                      borderWidth: 1,
                                      backgroundColor: checked ? '#DCFCE7' : '#0F172A',
                                      borderColor: checked ? '#16A34A' : '#334155',
                                    }}
                                  >
                                    <FontAwesome5
                                      name={checked ? 'check-square' : 'square'}
                                      size={11}
                                      color={checked ? '#15803D' : '#64748B'}
                                    />
                                    <Text
                                      style={{
                                        fontSize: 11,
                                        fontWeight: '800',
                                        color: checked ? '#166534' : '#CBD5E1',
                                      }}
                                    >
                                      {el.label}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </View>

                            <TouchableOpacity
                              onPress={handleToggleObserveVsPropose}
                              style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 8,
                                paddingHorizontal: 10,
                                paddingVertical: 8,
                                borderRadius: 10,
                                borderWidth: 1,
                                backgroundColor: observeVsProposeFlag ? '#FEF3C7' : '#0F172A',
                                borderColor: observeVsProposeFlag ? '#F59E0B' : '#334155',
                              }}
                            >
                              <FontAwesome5
                                name="bullhorn"
                                size={12}
                                color={observeVsProposeFlag ? '#D97706' : '#94A3B8'}
                              />
                              <Text
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: '800',
                                  color: observeVsProposeFlag ? '#92400E' : '#CBD5E1',
                                  flex: 1,
                                }}
                              >
                                Alerta Cartilha 2026: "Constatar vs. Propor" (apenas constatou carência)
                              </Text>
                            </TouchableOpacity>
                          </View>
                        )}

                        {aiDraft?.feedbackPorCompetencia && (
                          <View style={styles.aiCompRationaleBox}>
                            <Text style={styles.aiCompRationaleText}>
                              <Text style={{ fontWeight: '800', color: '#6D28D9' }}>
                                Parecer IA ({comp.name}):{' '}
                              </Text>
                              {
                                aiDraft.feedbackPorCompetencia[
                                  `c${comp.index}` as keyof typeof aiDraft.feedbackPorCompetencia
                                ]
                              }
                            </Text>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>

                {/* Campo de Comentários Gerais (generalFeedback) + Banco de Rubricas C1–C5 */}
                <View style={styles.feedbackSection}>
                  <View style={styles.feedbackLabelRow}>
                    <FontAwesome5 name="comment-alt" size={13} color="#0284C7" style={{ marginRight: 6 }} />
                    <Text style={styles.feedbackLabel}>
                      Comentários Pedagógicos & Banco de Rubricas (C1–C5)
                    </Text>
                  </View>
                  <Text style={styles.feedbackHint}>
                    Toque em um comentário frequente para inserir no feedback ou salve novos trechos reutilizáveis:
                  </Text>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6, marginBottom: 10 }}
                  >
                    {[...savedRubrics, ...DEFAULT_RUBRIC_SNIPPETS].map((rub) => (
                      <TouchableOpacity
                        key={rub.id}
                        onPress={() => handleInsertRubric(rub.content)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 999,
                          backgroundColor: '#E0F2FE',
                          borderWidth: 1,
                          borderColor: '#7DD3FC',
                        }}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#0369A1' }}>
                          + {rub.title}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>

                  <TextInput
                    style={styles.feedbackInput}
                    multiline
                    numberOfLines={4}
                    placeholder="Ex: Excelente argumentação e repertório histórico. Atenção à concordância na linha 14 e detalhe melhor os agentes na proposta de intervenção..."
                    placeholderTextColor="#94A3B8"
                    value={generalFeedback}
                    onChangeText={setGeneralFeedback}
                    textAlignVertical="top"
                  />

                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' }}>
                    <TextInput
                      style={[styles.feedbackInput, { minHeight: 38, flex: 1, paddingVertical: 6 }]}
                      placeholder="Salvar feedback atual como rubrica (título)..."
                      placeholderTextColor="#94A3B8"
                      value={newRubricTitle}
                      onChangeText={setNewRubricTitle}
                    />
                    <TouchableOpacity
                      disabled={savingRubric}
                      onPress={handleSaveCurrentAsRubric}
                      style={{
                        backgroundColor: '#7C3AED',
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        borderRadius: 10,
                      }}
                    >
                      <Text style={{ color: '#FFF', fontSize: 11.5, fontWeight: '800' }}>
                        {savingRubric ? '...' : 'Salvar Rubrica'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Botão de Salvar Correção */}
                <TouchableOpacity
                  style={[
                    styles.submitGradeBtn,
                    gradeMutation.isPending && { opacity: 0.7 },
                  ]}
                  onPress={() => gradeMutation.mutate()}
                  disabled={gradeMutation.isPending}
                  activeOpacity={0.85}
                >
                  {gradeMutation.isPending ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <>
                      <FontAwesome5 name="check-circle" size={15} color="#FFF" style={{ marginRight: 8 }} />
                      <Text style={styles.submitGradeBtnText}>
                        Salvar e Enviar Correção ({finalScore}/1000)
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </View>
        )}
      </SafeAreaView>
    </RoleGuard>
  );
}

const baseStyles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  officeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#8E44AD',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  officeBadgeText: {
    color: '#FFF',
    fontSize: 10,
    fontWeight: '800',
  },
  correctedBadge: {
    backgroundColor: '#065F46',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  correctedBadgeText: {
    color: '#34D399',
    fontSize: 10,
    fontWeight: '700',
  },
  aiHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EDE9FE',
    borderWidth: 1,
    borderColor: '#C4B5FD',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  aiHeaderBadgeText: {
    color: '#6D28D9',
    fontSize: 10,
    fontWeight: '800',
  },
  aiPregradeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#C4B5FD',
    marginBottom: 16,
  },
  aiPregradeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  aiPregradeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#4C1D95',
  },
  aiPregradeSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 3,
    lineHeight: 16,
  },
  aiPregradeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#7C3AED',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  aiPregradeBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
  aiSuggestionBanner: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EDE9FE',
  },
  aiSuggestionBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  aiSuggestionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3E8FF',
    borderWidth: 1,
    borderColor: '#C4B5FD',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  aiSuggestionPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#6D28D9',
  },
  aiSuggestionHint: {
    fontSize: 11.5,
    color: '#475569',
    lineHeight: 16,
  },
  aiInsightsBox: {
    marginTop: 10,
    backgroundColor: '#FAF5FF',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  aiInsightSectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#15803D',
    marginBottom: 2,
  },
  aiInsightItemText: {
    fontSize: 11.5,
    color: '#334155',
    lineHeight: 16,
  },
  aiTranscriptToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  aiTranscriptToggleText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#6D28D9',
  },
  aiTranscriptBox: {
    marginTop: 6,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  aiTranscriptText: {
    fontSize: 11.5,
    color: '#334155',
    lineHeight: 17,
    fontStyle: 'italic',
  },
  aiCompRationaleBox: {
    marginTop: 10,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
  },
  aiCompRationaleText: {
    fontSize: 11.5,
    color: '#334155',
    lineHeight: 16,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  headerSub: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F172A',
  },
  loadingText: {
    marginTop: 12,
    color: '#94A3B8',
    fontSize: 14,
  },
  errorContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  errorTitle: {
    fontSize: 16,
    color: '#EF4444',
    fontWeight: '700',
    marginTop: 12,
  },
  errorBackBtn: {
    marginTop: 16,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#334155',
    borderRadius: 8,
  },
  errorBackText: {
    color: '#FFF',
    fontWeight: '600',
  },
  mainLayout: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  rowLayout: {
    flexDirection: 'row',
  },
  columnLayout: {
    flexDirection: 'column',
  },
  /* COLUNA ESQUERDA */
  leftColumn: {
    backgroundColor: '#0B0F19',
    borderRightWidth: 1,
    borderRightColor: '#1E293B',
    display: 'flex',
    flexDirection: 'column',
    minHeight: 400,
  },
  viewerToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  viewerToolbarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  viewerToolbarTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F1F5F9',
  },
  zoomButtonsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  zoomBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomResetBtn: {
    paddingHorizontal: 8,
    height: 32,
    borderRadius: 6,
    backgroundColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomResetText: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '800',
  },
  imageViewerContainer: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageScrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  essayImage: {
    width: 600,
    height: 850,
    maxWidth: '100%',
  },
  noImagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  noImageText: {
    color: '#94A3B8',
    marginTop: 10,
    fontSize: 13,
  },
  /* COLUNA DIREITA */
  rightColumn: {
    backgroundColor: '#F8FAFC',
  },
  gradingFormScroll: {
    flex: 1,
  },
  gradingFormContent: {
    padding: 20,
    paddingBottom: 40,
  },
  scoreBanner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  scoreBannerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  scoreBannerLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  scoreBannerValue: {
    fontSize: 36,
    fontWeight: '900',
  },
  scoreBannerMax: {
    fontSize: 14,
    fontWeight: '700',
    color: '#94A3B8',
  },
  tierBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    maxWidth: 220,
  },
  tierBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  scoreProgressBarBg: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  scoreProgressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  competenciesHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  competenciesSub: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 16,
  },
  competenciesSection: {
    gap: 14,
    marginBottom: 20,
  },
  compGradeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  compGradeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  compBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  compBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0369A1',
  },
  compCurrentScore: {
    fontSize: 12,
    color: '#475569',
  },
  compTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 3,
  },
  compDesc: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 10,
    lineHeight: 15,
  },
  scoreChipsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  scoreChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreChipSelected: {
    borderColor: '#0284C7',
    backgroundColor: '#0284C7',
  },
  scoreChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  scoreChipTextSelected: {
    color: '#FFFFFF',
  },
  feedbackSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  feedbackLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  feedbackLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  feedbackHint: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 10,
    lineHeight: 15,
  },
  feedbackInput: {
    minHeight: 100,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 12,
    fontSize: 13,
    color: '#1E293B',
    lineHeight: 18,
  },
  submitGradeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#16A34A',
    paddingVertical: 14,
    borderRadius: 12,
    shadowColor: '#16A34A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  submitGradeBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
