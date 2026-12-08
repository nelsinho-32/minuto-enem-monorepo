import React from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import type { SchoolDashboardStyles } from './school-dashboard.styles';
import {
  SCHEDULE_MODE_OPTIONS,
  type AnnouncementAudience,
  type AnnouncementScheduleMode,
  type SchoolAnnouncementItem,
  type SchoolClassroomComparison,
} from './school-dashboard.types';

export interface SchoolAnnouncementsSectionProps {
  styles: SchoolDashboardStyles;
  classrooms: SchoolClassroomComparison[];
  announcements: SchoolAnnouncementItem[];
  loadingAnnouncements: boolean;
  isGeneratingAiDigest: boolean;
  aiWeeklySummaryText: string | null;
  onGenerateAiDigest: () => void;
  announcementTitle: string;
  onChangeTitle: (value: string) => void;
  announcementContent: string;
  onChangeContent: (value: string) => void;
  announcementAudience: AnnouncementAudience;
  onChangeAudience: (value: AnnouncementAudience) => void;
  announcementClassroomId: string;
  onChangeClassroomId: (classroomId: string) => void;
  announcementScheduleMode: AnnouncementScheduleMode;
  onChangeScheduleMode: (mode: AnnouncementScheduleMode) => void;
  announcementScheduleInput: string;
  onChangeScheduleInput: (value: string) => void;
  isSubmittingAnnouncement: boolean;
  announcementFormError: string | null;
  onClearFormError: () => void;
  announcementSuccessMsg: string | null;
  onSubmitAnnouncement: () => void;
  onDeleteAnnouncement: (id: string) => void;
}

export function SchoolAnnouncementsSection({
  styles,
  classrooms,
  announcements,
  loadingAnnouncements,
  isGeneratingAiDigest,
  aiWeeklySummaryText,
  onGenerateAiDigest,
  announcementTitle,
  onChangeTitle,
  announcementContent,
  onChangeContent,
  announcementAudience,
  onChangeAudience,
  announcementClassroomId,
  onChangeClassroomId,
  announcementScheduleMode,
  onChangeScheduleMode,
  announcementScheduleInput,
  onChangeScheduleInput,
  isSubmittingAnnouncement,
  announcementFormError,
  onClearFormError,
  announcementSuccessMsg,
  onSubmitAnnouncement,
  onDeleteAnnouncement,
}: SchoolAnnouncementsSectionProps) {
  return (
    <View style={styles.tabContent}>
      <View style={styles.tabHeaderActionRow}>
        <View>
          <Text style={styles.tabHeadingText}>Mural de Comunicados</Text>
          <Text style={styles.tabHeadingSub}>
            Envie comunicados e avisos oficiais para alunos e professores da sua escola
          </Text>
        </View>
      </View>

      <View style={styles.announcementFormCard}>
        <View
          style={[
            styles.announcementFormHeader,
            { justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={styles.megaphoneCircleSmall}>
              <FontAwesome5 name="bullhorn" size={14} color="#2563EB" />
            </View>
            <Text style={styles.announcementFormTitle}>Publicar Novo Comunicado</Text>
          </View>

          <TouchableOpacity
            onPress={onGenerateAiDigest}
            disabled={isGeneratingAiDigest}
            activeOpacity={0.85}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              backgroundColor: '#7C3AED',
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 10,
              opacity: isGeneratingAiDigest ? 0.7 : 1,
            }}
          >
            {isGeneratingAiDigest ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <FontAwesome5 name="magic" size={11} color="#FFFFFF" />
            )}
            <Text style={{ color: '#FFFFFF', fontSize: 11.5, fontWeight: '800' }}>
              {isGeneratingAiDigest
                ? 'Analisando Escola...'
                : 'Gerar Resumo Semanal & Rascunho (IA)'}
            </Text>
          </TouchableOpacity>
        </View>

        {aiWeeklySummaryText && (
          <View
            style={{
              marginBottom: 14,
              padding: 12,
              borderRadius: 12,
              backgroundColor: '#FAF5FF',
              borderWidth: 1,
              borderColor: '#C4B5FD',
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: '800',
                color: '#6D28D9',
                marginBottom: 4,
                textTransform: 'uppercase',
              }}
            >
              Resumo Executivo Semanal da Escola (IA):
            </Text>
            <Text style={{ fontSize: 12.5, color: '#334155', lineHeight: 18 }}>
              {aiWeeklySummaryText}
            </Text>
          </View>
        )}

        {announcementSuccessMsg && (
          <View style={styles.formSuccessBox}>
            <FontAwesome5 name="check-circle" size={13} color="#16A34A" />
            <Text style={styles.formSuccessText}>{announcementSuccessMsg}</Text>
          </View>
        )}

        {announcementFormError && (
          <View style={styles.formErrorBox}>
            <FontAwesome5 name="exclamation-circle" size={13} color="#EF4444" />
            <Text style={styles.formErrorText}>{announcementFormError}</Text>
          </View>
        )}

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Título do Comunicado *</Text>
          <TextInput
            style={styles.formInput}
            placeholder="Ex: Simulado Oficial ENEM - Orientações e Salas de Prova"
            placeholderTextColor="#94A3B8"
            value={announcementTitle}
            onChangeText={(t) => {
              onChangeTitle(t);
              if (announcementFormError) onClearFormError();
            }}
          />
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Mensagem / Conteúdo do Comunicado *</Text>
          <TextInput
            style={[styles.formInput, styles.formTextarea]}
            placeholder="Escreva a mensagem completa do comunicado para a comunidade escolar..."
            placeholderTextColor="#94A3B8"
            multiline
            numberOfLines={4}
            value={announcementContent}
            onChangeText={(t) => {
              onChangeContent(t);
              if (announcementFormError) onClearFormError();
            }}
          />
        </View>

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Público-Alvo do Comunicado</Text>
          <View style={styles.audienceSelectorRow}>
            <TouchableOpacity
              style={[
                styles.audienceOptionBtn,
                announcementAudience === 'ALL' && styles.audienceOptionBtnActive,
              ]}
              onPress={() => onChangeAudience('ALL')}
              activeOpacity={0.8}
            >
              <FontAwesome5
                name="users"
                size={14}
                color={announcementAudience === 'ALL' ? '#10B981' : '#64748B'}
                style={{ marginRight: 8 }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.audienceOptionTitle,
                    announcementAudience === 'ALL' && styles.audienceOptionTitleActive,
                  ]}
                >
                  Geral (Todos)
                </Text>
                <Text style={styles.audienceOptionSub}>
                  Alunos e professores da escola
                </Text>
              </View>
              {announcementAudience === 'ALL' && (
                <FontAwesome5 name="check" size={12} color="#10B981" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.audienceOptionBtn,
                announcementAudience === 'TEACHERS_ONLY' &&
                  styles.audienceOptionBtnActiveBlue,
              ]}
              onPress={() => onChangeAudience('TEACHERS_ONLY')}
              activeOpacity={0.8}
            >
              <FontAwesome5
                name="chalkboard-teacher"
                size={14}
                color={
                  announcementAudience === 'TEACHERS_ONLY' ? '#2563EB' : '#64748B'
                }
                style={{ marginRight: 8 }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.audienceOptionTitle,
                    announcementAudience === 'TEACHERS_ONLY' &&
                      styles.audienceOptionTitleActiveBlue,
                  ]}
                >
                  Apenas Professores
                </Text>
                <Text style={styles.audienceOptionSub}>
                  Avisos pedagógicos internos
                </Text>
              </View>
              {announcementAudience === 'TEACHERS_ONLY' && (
                <FontAwesome5 name="check" size={12} color="#2563EB" />
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.audienceOptionBtn,
                announcementAudience === 'CLASSROOM' && {
                  borderColor: '#7C3AED',
                  backgroundColor: '#F5F3FF',
                },
              ]}
              onPress={() => {
                onChangeAudience('CLASSROOM');
                if (!announcementClassroomId && classrooms[0]?.id) {
                  onChangeClassroomId(classrooms[0].id);
                }
              }}
              activeOpacity={0.8}
            >
              <FontAwesome5
                name="graduation-cap"
                size={14}
                color={announcementAudience === 'CLASSROOM' ? '#7C3AED' : '#64748B'}
                style={{ marginRight: 8 }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.audienceOptionTitle,
                    announcementAudience === 'CLASSROOM' && { color: '#6D28D9' },
                  ]}
                >
                  Turma Específica
                </Text>
                <Text style={styles.audienceOptionSub}>Segmentado por sala</Text>
              </View>
              {announcementAudience === 'CLASSROOM' && (
                <FontAwesome5 name="check" size={12} color="#7C3AED" />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {announcementAudience === 'CLASSROOM' && (
          <View style={styles.formGroup}>
            <Text style={styles.formLabel}>Selecionar Turma de Destino *</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {classrooms.map((room) => {
                const selected = announcementClassroomId === room.id;
                return (
                  <TouchableOpacity
                    key={room.id}
                    onPress={() => onChangeClassroomId(room.id)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      borderColor: selected ? '#7C3AED' : '#E2E8F0',
                      backgroundColor: selected ? '#EDE9FE' : '#F8FAFC',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: '700',
                        color: selected ? '#6D28D9' : '#334155',
                      }}
                    >
                      {room.name} ({room.code})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Quando publicar?</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {SCHEDULE_MODE_OPTIONS.map((opt) => {
              const active = announcementScheduleMode === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => onChangeScheduleMode(opt.key)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: active ? '#0284C7' : '#E2E8F0',
                    backgroundColor: active ? '#E0F2FE' : '#FFFFFF',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '800',
                      color: active ? '#0369A1' : '#475569',
                    }}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {announcementScheduleMode === 'CUSTOM' && (
            <TextInput
              style={[styles.formInput, { marginTop: 8 }]}
              placeholder="AAAA-MM-DD HH:MM (Ex: 2026-12-01 08:30)"
              placeholderTextColor="#94A3B8"
              value={announcementScheduleInput}
              onChangeText={onChangeScheduleInput}
            />
          )}
        </View>

        <TouchableOpacity
          style={[
            styles.publishAnnouncementBtn,
            isSubmittingAnnouncement && { opacity: 0.7 },
          ]}
          onPress={onSubmitAnnouncement}
          disabled={isSubmittingAnnouncement}
          activeOpacity={0.85}
        >
          {isSubmittingAnnouncement ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <FontAwesome5
                name="paper-plane"
                size={13}
                color="#FFFFFF"
                style={{ marginRight: 8 }}
              />
              <Text style={styles.publishAnnouncementBtnText}>
                Publicar Comunicado no Mural
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      <View style={styles.announcementsListSection}>
        <Text style={styles.announcementsListTitle}>
          Comunicados Emitidos ({announcements.length})
        </Text>

        {loadingAnnouncements ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color="#1CB0F6" />
            <Text style={styles.loadingBoxText}>Carregando comunicados...</Text>
          </View>
        ) : announcements.length === 0 ? (
          <View style={styles.emptyAnnouncementsCard}>
            <FontAwesome5 name="bullhorn" size={32} color="#94A3B8" />
            <Text style={styles.emptyAnnouncementsTitle}>
              Nenhum comunicado publicado ainda
            </Text>
            <Text style={styles.emptyAnnouncementsSub}>
              Preencha o formulário acima para publicar comunicados para seus alunos e professores.
            </Text>
          </View>
        ) : (
          <View style={styles.announcementsList}>
            {announcements.map((item) => {
              const isTeachers = item.targetAudience === 'TEACHERS_ONLY';
              const isClassroom = item.targetAudience === 'CLASSROOM';
              const isFutureScheduled =
                item.scheduledFor &&
                new Date(item.scheduledFor).getTime() > Date.now();
              const formattedDate = new Date(
                item.scheduledFor || item.createdAt
              ).toLocaleDateString('pt-BR', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <View
                  key={item.id}
                  style={[
                    styles.publishedItemCard,
                    isTeachers
                      ? styles.itemBorderBlue
                      : isClassroom
                      ? { borderLeftColor: '#7C3AED', borderLeftWidth: 4 }
                      : styles.itemBorderGreen,
                  ]}
                >
                  <View style={styles.publishedItemTop}>
                    <View
                      style={[
                        styles.audienceBadgeSmall,
                        isTeachers
                          ? styles.badgeBlue
                          : isClassroom
                          ? { backgroundColor: '#EDE9FE' }
                          : styles.badgeGreen,
                      ]}
                    >
                      <FontAwesome5
                        name={
                          isTeachers
                            ? 'chalkboard-teacher'
                            : isClassroom
                            ? 'graduation-cap'
                            : 'users'
                        }
                        size={10}
                        color={
                          isTeachers
                            ? '#2563EB'
                            : isClassroom
                            ? '#6D28D9'
                            : '#16A34A'
                        }
                        style={{ marginRight: 4 }}
                      />
                      <Text
                        style={[
                          styles.audienceBadgeSmallText,
                          isTeachers
                            ? styles.textBlue
                            : isClassroom
                            ? { color: '#6D28D9' }
                            : styles.textGreen,
                        ]}
                      >
                        {isTeachers
                          ? 'Apenas Professores'
                          : isClassroom
                          ? `Turma: ${item.classroom?.name || 'Específica'}`
                          : 'Geral (Todos)'}
                      </Text>
                    </View>

                    <Text style={styles.publishedItemDate}>
                      {isFutureScheduled
                        ? `Agendado p/ ${formattedDate}`
                        : formattedDate}
                    </Text>
                  </View>

                  <Text style={styles.publishedItemTitle}>{item.title}</Text>
                  <Text style={styles.publishedItemContent}>{item.content}</Text>

                  <View style={styles.publishedItemFooter}>
                    <TouchableOpacity
                      style={styles.deleteAnnouncementBtn}
                      onPress={() => onDeleteAnnouncement(item.id)}
                      activeOpacity={0.7}
                    >
                      <FontAwesome5
                        name="trash-alt"
                        size={11}
                        color="#EF4444"
                        style={{ marginRight: 6 }}
                      />
                      <Text style={styles.deleteAnnouncementBtnText}>
                        Remover Comunicado
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}
