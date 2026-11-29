import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { api } from '@/services/api';
import { useThemedStyles } from '@/hooks/use-theme';
import type { StudentTutorResponse, TutorHistoryMessage } from '@minuto-enem/shared';

export interface AiTutorDrawerProps {
  visible: boolean;
  onClose: () => void;
  questionId?: string;
  questionLabel?: string;
  subject?: string;
  topic?: string;
  stillSolving?: boolean;
  initialPrompt?: string;
}

interface TutorChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolLabels?: string[];
  stepByStep?: string[];
  keyConcepts?: string[];
  suggestedTopicsToReview?: string[];
  followUpQuestions?: string[];
}

export function AiTutorDrawer({
  visible,
  onClose,
  questionId,
  questionLabel,
  subject,
  topic,
  stillSolving = false,
  initialPrompt,
}: AiTutorDrawerProps) {
  const styles = useThemedStyles(baseStyles);
  const scrollRef = useRef<any>(null);

  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [entries, setEntries] = useState<TutorChatEntry[]>([]);

  const quickPrompts = questionId
    ? [
        'Por que errei essa questão? Me guie pelo raciocínio.',
        'Qual é a pegadinha / distrator principal desta questão?',
        'Quais conceitos preciso revisar para acertar questões como essa?',
      ]
    : [
        'Por onde devo estudar esta semana com base nos meus erros?',
        'Qual minha distância atual na TRI para minha meta no SISU?',
        'Sugira um ajuste no meu cronograma semanal priorizando meus pontos fracos.',
      ];

  useEffect(() => {
    if (visible && initialPrompt && entries.length === 0) {
      handleSendMessage(initialPrompt);
    }
  }, [visible, initialPrompt]);

  const handleSendMessage = async (textOverride?: string) => {
    const messageToSend = (textOverride ?? input).trim();
    if (!messageToSend || isLoading) return;

    if (!textOverride) {
      setInput('');
    }

    const userEntry: TutorChatEntry = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: messageToSend,
    };

    const historyPayload: TutorHistoryMessage[] = entries.slice(-10).map((e) => ({
      role: e.role,
      content: e.content,
    }));

    setEntries((prev) => [...prev, userEntry]);
    setIsLoading(true);

    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 80);

    try {
      const response = await api.post<StudentTutorResponse>('/ai/tutor', {
        message: messageToSend,
        questionId: questionId || undefined,
        subject: subject || undefined,
        topic: topic || undefined,
        stillSolving,
        history: historyPayload,
      });

      const assistantEntry: TutorChatEntry = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: response.answer,
        toolLabels: response.toolLabels || [],
        stepByStep: response.stepByStep || [],
        keyConcepts: response.keyConcepts || [],
        suggestedTopicsToReview: response.suggestedTopicsToReview || [],
        followUpQuestions: response.followUpQuestions || [],
      };

      setEntries((prev) => [...prev, assistantEntry]);
    } catch (err: any) {
      const errorEntry: TutorChatEntry = {
        id: `err-${Date.now()}`,
        role: 'assistant',
        content:
          err?.message ||
          'Não foi possível consultar o Tutor Socrático neste momento. Tente novamente em instantes.',
      };
      setEntries((prev) => [...prev, errorEntry]);
    } finally {
      setIsLoading(false);
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 120);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.drawerSheet}
        >
          {/* Cabeçalho do Tutor Socrático */}
          <View style={styles.header}>
            <View style={styles.headerAvatar}>
              <FontAwesome5 name="graduation-cap" size={16} color="#7C3AED" />
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.headerTitle}>Tutor Socrático ENEM (IA)</Text>
                <View style={styles.socraticPill}>
                  <Text style={styles.socraticPillText}>Tool Calling</Text>
                </View>
              </View>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {questionLabel
                  ? `Analisando ${questionLabel}${subject ? ` • ${subject}` : ''}`
                  : subject
                  ? `Foco em ${subject}${topic ? ` • ${topic}` : ''}`
                  : 'Conectado ao seu histórico de erros, nota TRI e cronograma'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              activeOpacity={0.75}
            >
              <FontAwesome5 name="times" size={15} color="#475569" />
            </TouchableOpacity>
          </View>

          {/* Perguntas rápidas sugeridas */}
          <View style={styles.quickPromptsBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.quickPromptsScroll}
            >
              {quickPrompts.map((promptText, idx) => (
                <TouchableOpacity
                  key={`qp-${idx}`}
                  style={styles.quickPromptChip}
                  onPress={() => handleSendMessage(promptText)}
                  disabled={isLoading}
                  activeOpacity={0.8}
                >
                  <FontAwesome5 name="sparkles" size={10} color="#7C3AED" />
                  <Text style={styles.quickPromptText}>{promptText}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* Histórico de conversa e diagnóstico das ferramentas */}
          <ScrollView
            ref={scrollRef}
            style={styles.messagesArea}
            contentContainerStyle={styles.messagesContent}
            showsVerticalScrollIndicator={false}
          >
            {entries.length === 0 && !isLoading ? (
              <View style={styles.emptyStateBox}>
                <View style={styles.emptyStateIcon}>
                  <FontAwesome5 name="brain" size={26} color="#7C3AED" />
                </View>
                <Text style={styles.emptyStateTitle}>
                  Como posso guiar seu raciocínio hoje?
                </Text>
                <Text style={styles.emptyStateDesc}>
                  {questionId
                    ? 'Toque em uma pergunta acima para que eu consulte o enunciado, o gabarito e a alternativa que você marcou, guiando você sem apenas entregar a resposta decorada.'
                    : 'Pergunte "Por onde devo estudar?" para que eu consulte automaticamente seus tópicos com mais erros, sua meta no SISU e sugira ajustes na sua semana.'}
                </Text>
              </View>
            ) : (
              entries.map((entry) => {
                const isUser = entry.role === 'user';
                return (
                  <View
                    key={entry.id}
                    style={[
                      styles.msgWrapper,
                      isUser ? styles.msgWrapperUser : styles.msgWrapperAssistant,
                    ]}
                  >
                    {/* Indicadores visuais de Tool Calling (Quais ferramentas o agente consultou) */}
                    {!isUser && entry.toolLabels && entry.toolLabels.length > 0 && (
                      <View style={styles.toolsUsedContainer}>
                        <View style={styles.toolsUsedHeader}>
                          <FontAwesome5 name="database" size={10} color="#6D28D9" />
                          <Text style={styles.toolsUsedHeaderTitle}>
                            Ferramentas consultadas pelo Agente:
                          </Text>
                        </View>
                        {entry.toolLabels.map((label, tIdx) => (
                          <View key={`tool-${tIdx}`} style={styles.toolBadgePill}>
                            <FontAwesome5 name="check-circle" size={10} color="#16A34A" />
                            <Text style={styles.toolBadgeText}>{label}...</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    <View
                      style={[
                        styles.msgBubble,
                        isUser ? styles.msgBubbleUser : styles.msgBubbleAssistant,
                      ]}
                    >
                      <Text
                        style={[
                          styles.msgText,
                          isUser ? styles.msgTextUser : styles.msgTextAssistant,
                        ]}
                      >
                        {entry.content}
                      </Text>

                      {/* Passo a passo estruturado */}
                      {!isUser && entry.stepByStep && entry.stepByStep.length > 0 && (
                        <View style={styles.structuredBox}>
                          <Text style={styles.structuredBoxTitle}>
                            Passo a Passo Recomendado:
                          </Text>
                          {entry.stepByStep.map((step, sIdx) => (
                            <Text key={`step-${sIdx}`} style={styles.structuredBoxItem}>
                              • {step}
                            </Text>
                          ))}
                        </View>
                      )}

                      {/* Conceitos-chave */}
                      {!isUser && entry.keyConcepts && entry.keyConcepts.length > 0 && (
                        <View style={styles.conceptsRow}>
                          {entry.keyConcepts.map((concept, cIdx) => (
                            <View key={`concept-${cIdx}`} style={styles.conceptTag}>
                              <Text style={styles.conceptTagText}>{concept}</Text>
                            </View>
                          ))}
                        </View>
                      )}

                      {/* Perguntas de acompanhamento socrático clicáveis */}
                      {!isUser &&
                        entry.followUpQuestions &&
                        entry.followUpQuestions.length > 0 && (
                          <View style={styles.followUpBox}>
                            <Text style={styles.followUpTitle}>
                              Continue o diálogo socrático:
                            </Text>
                            {entry.followUpQuestions.map((fq, fIdx) => (
                              <TouchableOpacity
                                key={`fq-${fIdx}`}
                                style={styles.followUpBtn}
                                onPress={() => handleSendMessage(fq)}
                                disabled={isLoading}
                              >
                                <FontAwesome5 name="reply" size={10} color="#7C3AED" />
                                <Text style={styles.followUpBtnText}>{fq}</Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        )}
                    </View>
                  </View>
                );
              })
            )}

            {isLoading && (
              <View style={styles.loadingBubble}>
                <ActivityIndicator size="small" color="#7C3AED" />
                <Text style={styles.loadingBubbleText}>
                  Consultando ferramentas do aluno e formulando orientação socrática...
                </Text>
              </View>
            )}
          </ScrollView>

          {/* Barra de entrada */}
          <View style={styles.inputBar}>
            <TextInput
              style={styles.textInput}
              placeholder="Pergunte ao Tutor Socrático (ex: Por que errei essa questão?)..."
              placeholderTextColor="#94A3B8"
              value={input}
              onChangeText={setInput}
              multiline
              maxLength={1500}
            />
            <TouchableOpacity
              style={[
                styles.sendBtn,
                (!input.trim() || isLoading) && { opacity: 0.5 },
              ]}
              onPress={() => handleSendMessage()}
              disabled={!input.trim() || isLoading}
              activeOpacity={0.85}
            >
              <FontAwesome5 name="paper-plane" size={14} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const baseStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  drawerSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: '86%',
    maxHeight: 760,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FAF5FF',
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#C4B5FD',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E293B',
  },
  socraticPill: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  socraticPillText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickPromptsBar: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
    paddingVertical: 8,
  },
  quickPromptsScroll: {
    paddingHorizontal: 14,
    gap: 8,
  },
  quickPromptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  quickPromptText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#5B21B6',
  },
  messagesArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 24,
  },
  emptyStateBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 38,
    paddingHorizontal: 20,
  },
  emptyStateIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 6,
  },
  emptyStateDesc: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  msgWrapper: {
    marginBottom: 14,
  },
  msgWrapperUser: {
    alignItems: 'flex-end',
  },
  msgWrapperAssistant: {
    alignItems: 'flex-start',
  },
  toolsUsedContainer: {
    marginBottom: 6,
    backgroundColor: '#F5F3FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
    maxWidth: '94%',
  },
  toolsUsedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 2,
  },
  toolsUsedHeaderTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#5B21B6',
    textTransform: 'uppercase',
  },
  toolBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  toolBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#334155',
  },
  msgBubble: {
    maxWidth: '92%',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  msgBubbleUser: {
    backgroundColor: '#7C3AED',
    borderBottomRightRadius: 4,
  },
  msgBubbleAssistant: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomLeftRadius: 4,
  },
  msgText: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  msgTextUser: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  msgTextAssistant: {
    color: '#1E293B',
  },
  structuredBox: {
    marginTop: 10,
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  structuredBoxTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 2,
  },
  structuredBoxItem: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 17,
  },
  conceptsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  conceptTag: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  conceptTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#0369A1',
  },
  followUpBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 6,
  },
  followUpTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
  },
  followUpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  followUpBtnText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6D28D9',
  },
  loadingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#DDD6FE',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    marginTop: 4,
  },
  loadingBubbleText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#6D28D9',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  textInput: {
    flex: 1,
    minHeight: 42,
    maxHeight: 100,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: '#0F172A',
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
