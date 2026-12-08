import React from 'react';
import {
  View,
  Text,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Controller, type UseFormReturn } from 'react-hook-form';
import type * as DocumentPicker from 'expo-document-picker';
import type { Classroom } from '@minuto-enem/shared';
import { useThemedStyles } from '@/hooks/use-theme';
import { baseStyles } from './materials.styles';
import {
  FORMAT_OPTIONS,
  formatFileSize,
  type CreateMaterialFormData,
  type MaterialTypeOption,
  type PdfInputMode,
  type RemoteSubject,
} from './materials.types';

export interface CreateMaterialModalProps {
  visible: boolean;
  onClose: () => void;
  form: UseFormReturn<CreateMaterialFormData>;
  watchedType: MaterialTypeOption;
  detectedVideoId: string | null;
  classrooms: Classroom[];
  remoteSubjects: RemoteSubject[];
  submitError: string | null;
  pdfInputMode: PdfInputMode;
  onSelectPdfMode: (mode: PdfInputMode) => void;
  selectedPdfAsset: DocumentPicker.DocumentPickerAsset | null;
  onPickDocument: () => void;
  onClearPdfAsset: () => void;
  isUploadingPdf: boolean;
  uploadProgress: number;
  onSubmit: () => void;
}

export function CreateMaterialModal({
  visible,
  onClose,
  form,
  watchedType,
  detectedVideoId,
  classrooms,
  remoteSubjects,
  submitError,
  pdfInputMode,
  onSelectPdfMode,
  selectedPdfAsset,
  onPickDocument,
  onClearPdfAsset,
  isUploadingPdf,
  uploadProgress,
  onSubmit,
}: CreateMaterialModalProps) {
  const styles = useThemedStyles(baseStyles);
  const {
    control,
    formState: { errors, isSubmitting },
  } = form;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalOverlay}
      >
        <View style={styles.modalCard}>
          {/* Cabeçalho do Modal */}
          <View style={styles.modalHeader}>
            <View style={styles.modalHeaderTitleRow}>
              <View style={styles.modalHeaderIconBox}>
                <FontAwesome5 name="folder-plus" size={16} color="#FFF" />
              </View>
              <View>
                <Text style={styles.modalTitle}>Adicionar Material Didático</Text>
                <Text style={styles.modalSub}>
                  Crie videoaulas, artigos, macetes ou anexe documentos PDF.
                </Text>
              </View>
            </View>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={onClose}>
              <FontAwesome5 name="times" size={14} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Mensagem de Erro da API */}
          {submitError && (
            <View style={styles.submitErrorBanner}>
              <FontAwesome5 name="exclamation-circle" size={14} color="#DC2626" />
              <Text style={styles.submitErrorText}>{submitError}</Text>
            </View>
          )}

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.formContent}
          >
            {/* 1. SELETOR DE FORMATO DO MATERIAL */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Formato do Material *</Text>
              <Controller
                control={control}
                name="type"
                render={({ field: { value, onChange } }) => (
                  <View style={styles.formatSelectorGrid}>
                    {FORMAT_OPTIONS.map((opt) => {
                      const isSelected = value === opt.id;
                      return (
                        <TouchableOpacity
                          key={opt.id}
                          style={[
                            styles.formatOptionCard,
                            isSelected && {
                              borderColor: opt.color,
                              backgroundColor: `${opt.color}10`,
                            },
                          ]}
                          activeOpacity={0.8}
                          onPress={() => onChange(opt.id)}
                        >
                          <View
                            style={[
                              styles.formatOptionIconCircle,
                              { backgroundColor: isSelected ? opt.color : '#E2E8F0' },
                            ]}
                          >
                            <FontAwesome5
                              name={opt.icon}
                              size={13}
                              color={isSelected ? '#FFF' : '#64748B'}
                            />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text
                              style={[
                                styles.formatOptionLabel,
                                isSelected && {
                                  color: opt.color,
                                  fontWeight: 'bold',
                                },
                              ]}
                            >
                              {opt.label}
                            </Text>
                            <Text style={styles.formatOptionSub}>{opt.sub}</Text>
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              />
            </View>

            {/* 2. SELEÇÃO DA TURMA */}
            {classrooms.length > 0 && (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Vincular à Turma *</Text>
                <Controller
                  control={control}
                  name="classroomId"
                  render={({ field: { value, onChange } }) => (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.classroomSelectorScroll}
                    >
                      {classrooms.map((c) => {
                        const isSelected = value === c.id;
                        return (
                          <TouchableOpacity
                            key={c.id}
                            style={[
                              styles.classroomPill,
                              isSelected && styles.classroomPillSelected,
                            ]}
                            activeOpacity={0.8}
                            onPress={() => onChange(c.id)}
                          >
                            <FontAwesome5
                              name={c.icon || 'chalkboard-teacher'}
                              size={12}
                              color={isSelected ? '#FFF' : '#64748B'}
                            />
                            <Text
                              style={[
                                styles.classroomPillText,
                                isSelected && styles.classroomPillTextSelected,
                              ]}
                            >
                              {c.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                />
                {errors.classroomId && (
                  <Text style={styles.fieldErrorText}>
                    {errors.classroomId.message}
                  </Text>
                )}
              </View>
            )}

            {/* 3. SELEÇÃO DA MATÉRIA */}
            {remoteSubjects.length > 0 && (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Vincular à Matéria *</Text>
                <Controller
                  control={control}
                  name="subjectId"
                  render={({ field: { value, onChange } }) => (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.classroomSelectorScroll}
                    >
                      {remoteSubjects.map((sub) => {
                        const isSelected = value === sub.id;
                        return (
                          <TouchableOpacity
                            key={sub.id}
                            style={[
                              styles.subjectSelectorPill,
                              isSelected && {
                                backgroundColor: sub.color || '#0284C7',
                                borderColor: sub.color || '#0284C7',
                              },
                            ]}
                            activeOpacity={0.8}
                            onPress={() => onChange(sub.id)}
                          >
                            <FontAwesome5
                              name={sub.icon || 'book'}
                              size={11}
                              color={isSelected ? '#FFF' : sub.color || '#64748B'}
                            />
                            <Text
                              style={[
                                styles.subjectSelectorPillText,
                                isSelected && { color: '#FFF', fontWeight: 'bold' },
                              ]}
                            >
                              {sub.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  )}
                />
              </View>
            )}

            {/* 4. TÍTULO DO MATERIAL */}
            <View style={styles.fieldGroup}>
              <Text style={styles.fieldLabel}>Título do Material *</Text>
              <Controller
                control={control}
                name="title"
                render={({ field: { value, onChange, onBlur } }) => (
                  <TextInput
                    style={[styles.input, errors.title && styles.inputError]}
                    placeholder={
                      watchedType === 'VIDEO'
                        ? 'Ex: Cinemática - Gráficos do MRU e MRUV'
                        : watchedType === 'TIP'
                        ? 'Ex: Macete da Regra da Mão Direita em Eletromagnetismo'
                        : watchedType === 'ARTICLE'
                        ? 'Ex: O Estado Novo e o Papel do DIP no Brasil'
                        : 'Ex: Resumo Geral de Funções Trigonométricas'
                    }
                    placeholderTextColor="#94A3B8"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                  />
                )}
              />
              {errors.title && (
                <View style={styles.errorRow}>
                  <FontAwesome5 name="exclamation-circle" size={11} color="#DC2626" />
                  <Text style={styles.fieldErrorText}>{errors.title.message}</Text>
                </View>
              )}
            </View>

            {/* 5. CAMPOS DINÂMICOS CONFORME O TIPO ESCOLHIDO */}

            {/* CASO A: VÍDEO DO YOUTUBE */}
            {watchedType === 'VIDEO' && (
              <>
                <View style={styles.fieldGroup}>
                  <View style={styles.labelWithBadgeRow}>
                    <Text style={styles.fieldLabel}>Link do Vídeo no YouTube *</Text>
                    {detectedVideoId && (
                      <View style={styles.videoIdBadge}>
                        <FontAwesome5 name="check" size={10} color="#16A34A" />
                        <Text style={styles.videoIdBadgeText}>
                          ID: {detectedVideoId}
                        </Text>
                      </View>
                    )}
                  </View>

                  <Controller
                    control={control}
                    name="youtubeUrl"
                    render={({ field: { value, onChange, onBlur } }) => (
                      <View
                        style={[
                          styles.youtubeInputContainer,
                          errors.youtubeUrl && styles.inputError,
                        ]}
                      >
                        <FontAwesome5
                          name="youtube"
                          size={18}
                          color="#EF4444"
                          style={{ marginRight: 10 }}
                        />
                        <TextInput
                          style={styles.youtubeInput}
                          placeholder="https://www.youtube.com/watch?v=... ou https://youtu.be/..."
                          placeholderTextColor="#94A3B8"
                          autoCapitalize="none"
                          autoCorrect={false}
                          value={value}
                          onChangeText={onChange}
                          onBlur={onBlur}
                        />
                      </View>
                    )}
                  />
                  {errors.youtubeUrl ? (
                    <View style={styles.errorRow}>
                      <FontAwesome5
                        name="exclamation-circle"
                        size={11}
                        color="#DC2626"
                      />
                      <Text style={styles.fieldErrorText}>
                        {errors.youtubeUrl.message}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.fieldHint}>
                      Formatos aceitos: youtube.com/watch?v=ID, youtu.be/ID ou
                      youtube.com/shorts/ID
                    </Text>
                  )}

                  {detectedVideoId && (
                    <View style={styles.videoPreviewBox}>
                      <Image
                        source={{
                          uri: `https://img.youtube.com/vi/${detectedVideoId}/hqdefault.jpg`,
                        }}
                        style={styles.videoThumbnail}
                        resizeMode="cover"
                      />
                      <View style={styles.videoPreviewInfo}>
                        <View style={styles.videoPreviewPlayIcon}>
                          <FontAwesome5 name="play" size={12} color="#FFF" />
                        </View>
                        <Text style={styles.videoPreviewUrlText} numberOfLines={1}>
                          https://www.youtube.com/watch?v={detectedVideoId}
                        </Text>
                      </View>
                    </View>
                  )}
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    Conteúdo / Descrição Pedagógica
                  </Text>
                  <Controller
                    control={control}
                    name="description"
                    render={({ field: { value, onChange, onBlur } }) => (
                      <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Explique os pontos-chave abordados na videoaula..."
                        placeholderTextColor="#94A3B8"
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        multiline
                        numberOfLines={3}
                        textAlignVertical="top"
                      />
                    )}
                  />
                </View>
              </>
            )}

            {/* CASO B: ARTIGO / TEXTO */}
            {watchedType === 'ARTICLE' && (
              <>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Resumo Breve / Subtítulo</Text>
                  <Controller
                    control={control}
                    name="description"
                    render={({ field: { value, onChange, onBlur } }) => (
                      <TextInput
                        style={styles.input}
                        placeholder="Uma linha explicando sobre o que é este artigo..."
                        placeholderTextColor="#94A3B8"
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                      />
                    )}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>
                    Texto do Artigo (Suporta Markdown) *
                  </Text>
                  <Controller
                    control={control}
                    name="content"
                    render={({ field: { value, onChange, onBlur } }) => (
                      <TextInput
                        style={[
                          styles.input,
                          styles.articleTextArea,
                          errors.content && styles.inputError,
                        ]}
                        placeholder={
                          '# Título Principal\n\nEscreva o artigo completo para seus alunos. Você pode usar títulos (#), tópicos (-) e negrito (**).'
                        }
                        placeholderTextColor="#94A3B8"
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        multiline
                        numberOfLines={8}
                        textAlignVertical="top"
                      />
                    )}
                  />
                  {errors.content && (
                    <View style={styles.errorRow}>
                      <FontAwesome5
                        name="exclamation-circle"
                        size={11}
                        color="#DC2626"
                      />
                      <Text style={styles.fieldErrorText}>
                        {errors.content.message}
                      </Text>
                    </View>
                  )}
                </View>
              </>
            )}

            {/* CASO C: MACETE RÁPIDO (FLASH-TIP) */}
            {watchedType === 'TIP' && (
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>
                  Dica Rápida / Macete Mnemônico *
                </Text>
                <Controller
                  control={control}
                  name="content"
                  render={({ field: { value, onChange, onBlur } }) => (
                    <TextInput
                      style={[
                        styles.input,
                        styles.tipTextArea,
                        errors.content && styles.inputError,
                      ]}
                      placeholder="Ex: Para lembrar a ordem das bases nitrogenadas do DNA: Água Tônica e Coca Gelada (A-T e C-G)."
                      placeholderTextColor="#94A3B8"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      multiline
                      numberOfLines={5}
                      textAlignVertical="top"
                    />
                  )}
                />
                {errors.content ? (
                  <View style={styles.errorRow}>
                    <FontAwesome5
                      name="exclamation-circle"
                      size={11}
                      color="#DC2626"
                    />
                    <Text style={styles.fieldErrorText}>
                      {errors.content.message}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.fieldHint}>
                    💡 Macetes objetivos e frases mnemônicas ajudam na retenção
                    rápida para o ENEM!
                  </Text>
                )}
              </View>
            )}

            {/* CASO D: ARQUIVO PDF */}
            {watchedType === 'PDF' && (
              <>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Origem do Documento PDF *</Text>

                  <View style={styles.pdfTabsToggle}>
                    <TouchableOpacity
                      style={[
                        styles.pdfTabBtn,
                        pdfInputMode === 'UPLOAD' && styles.pdfTabBtnActive,
                      ]}
                      activeOpacity={0.8}
                      onPress={() => onSelectPdfMode('UPLOAD')}
                    >
                      <FontAwesome5
                        name="cloud-upload-alt"
                        size={13}
                        color={pdfInputMode === 'UPLOAD' ? '#2563EB' : '#64748B'}
                      />
                      <Text
                        style={[
                          styles.pdfTabBtnText,
                          pdfInputMode === 'UPLOAD' && styles.pdfTabBtnTextActive,
                        ]}
                      >
                        Fazer Upload de Arquivo
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.pdfTabBtn,
                        pdfInputMode === 'LINK' && styles.pdfTabBtnActive,
                      ]}
                      activeOpacity={0.8}
                      onPress={() => onSelectPdfMode('LINK')}
                    >
                      <FontAwesome5
                        name="link"
                        size={13}
                        color={pdfInputMode === 'LINK' ? '#2563EB' : '#64748B'}
                      />
                      <Text
                        style={[
                          styles.pdfTabBtnText,
                          pdfInputMode === 'LINK' && styles.pdfTabBtnTextActive,
                        ]}
                      >
                        Inserir Link Externo
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {pdfInputMode === 'UPLOAD' ? (
                    <View style={{ marginTop: 12 }}>
                      {!selectedPdfAsset ? (
                        <TouchableOpacity
                          style={styles.documentPickerBtn}
                          activeOpacity={0.8}
                          onPress={onPickDocument}
                        >
                          <View style={styles.documentPickerIconCircle}>
                            <FontAwesome5 name="file-pdf" size={24} color="#EF4444" />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.documentPickerTitle}>
                              Escolher arquivo PDF do dispositivo
                            </Text>
                            <Text style={styles.documentPickerSub}>
                              Documentos no formato .pdf (limite de até 15MB)
                            </Text>
                          </View>
                          <FontAwesome5 name="folder-open" size={16} color="#2563EB" />
                        </TouchableOpacity>
                      ) : (
                        <View style={styles.selectedAssetCard}>
                          <View style={styles.selectedAssetIconCircle}>
                            <FontAwesome5 name="file-pdf" size={20} color="#EF4444" />
                          </View>
                          <View style={styles.selectedAssetInfo}>
                            <Text style={styles.selectedAssetName} numberOfLines={1}>
                              {selectedPdfAsset.name}
                            </Text>
                            <Text style={styles.selectedAssetMeta}>
                              {formatFileSize(selectedPdfAsset.size)} • Pronto para
                              upload
                            </Text>
                          </View>
                          <TouchableOpacity
                            style={styles.changeAssetBtn}
                            activeOpacity={0.8}
                            onPress={onPickDocument}
                          >
                            <Text style={styles.changeAssetBtnText}>Trocar</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.removeAssetBtn}
                            activeOpacity={0.8}
                            onPress={onClearPdfAsset}
                          >
                            <FontAwesome5 name="trash-alt" size={13} color="#EF4444" />
                          </TouchableOpacity>
                        </View>
                      )}

                      {isUploadingPdf && (
                        <View style={styles.uploadProgressContainer}>
                          <View style={styles.uploadProgressHeader}>
                            <Text style={styles.uploadProgressLabel}>
                              Enviando arquivo PDF para a turma...
                            </Text>
                            <Text style={styles.uploadProgressPercent}>
                              {uploadProgress}%
                            </Text>
                          </View>
                          <View style={styles.progressBarTrack}>
                            <View
                              style={[
                                styles.progressBarFill,
                                { width: `${uploadProgress}%` },
                              ]}
                            />
                          </View>
                        </View>
                      )}
                    </View>
                  ) : (
                    <View style={{ marginTop: 12 }}>
                      <Text
                        style={[styles.fieldLabel, { fontSize: 12, color: '#64748B' }]}
                      >
                        URL do Arquivo PDF (Web / Nuvem) *
                      </Text>
                      <Controller
                        control={control}
                        name="fileUrl"
                        render={({ field: { value, onChange, onBlur } }) => (
                          <View
                            style={[
                              styles.youtubeInputContainer,
                              errors.fileUrl && styles.inputError,
                            ]}
                          >
                            <FontAwesome5
                              name="link"
                              size={15}
                              color="#2563EB"
                              style={{ marginRight: 10 }}
                            />
                            <TextInput
                              style={styles.youtubeInput}
                              placeholder="https://exemplo.com/material.pdf"
                              placeholderTextColor="#94A3B8"
                              autoCapitalize="none"
                              autoCorrect={false}
                              value={value}
                              onChangeText={onChange}
                              onBlur={onBlur}
                            />
                          </View>
                        )}
                      />
                    </View>
                  )}

                  {errors.fileUrl && (
                    <View style={styles.errorRow}>
                      <FontAwesome5
                        name="exclamation-circle"
                        size={11}
                        color="#DC2626"
                      />
                      <Text style={styles.fieldErrorText}>
                        {errors.fileUrl.message}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Descrição do PDF</Text>
                  <Controller
                    control={control}
                    name="description"
                    render={({ field: { value, onChange, onBlur } }) => (
                      <TextInput
                        style={[styles.input, styles.textArea]}
                        placeholder="Ex: Lista com 20 exercícios resolvidos e gabarito comentado..."
                        placeholderTextColor="#94A3B8"
                        value={value}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        multiline
                        numberOfLines={3}
                        textAlignVertical="top"
                      />
                    )}
                  />
                </View>
              </>
            )}

            {/* 6. BOTÕES DE AÇÃO DO MODAL */}
            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.cancelBtn}
                activeOpacity={0.7}
                onPress={onClose}
                disabled={isSubmitting || isUploadingPdf}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.submitBtn,
                  (isSubmitting || isUploadingPdf) && styles.submitBtnDisabled,
                ]}
                activeOpacity={0.85}
                onPress={onSubmit}
                disabled={isSubmitting || isUploadingPdf}
              >
                {isSubmitting || isUploadingPdf ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator size="small" color="#FFF" />
                    <Text style={styles.submitBtnText}>
                      {isUploadingPdf
                        ? `Enviando PDF (${uploadProgress}%)...`
                        : 'Publicando...'}
                    </Text>
                  </View>
                ) : (
                  <>
                    <FontAwesome5 name="check" size={13} color="#FFF" />
                    <Text style={styles.submitBtnText}>Publicar Material</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
