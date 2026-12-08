import React from 'react';
import {
  View,
  Text,
  Modal,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import Markdown from 'react-native-markdown-display';
import { useThemedStyles } from '@/hooks/use-theme';
import { PdfViewerModal } from '@/components/PdfViewerModal';
import { baseStyles, markdownBaseStyles } from './materials.styles';
import type { Material, ViewingPdfState } from './materials.types';

export interface MaterialViewerModalsProps {
  readingMaterial: Material | null;
  onCloseReader: () => void;
  onPracticeQuestions: (material: Material) => void;
  viewingPdf: ViewingPdfState | null;
  onClosePdf: () => void;
}

export function MaterialViewerModals({
  readingMaterial,
  onCloseReader,
  onPracticeQuestions,
  viewingPdf,
  onClosePdf,
}: MaterialViewerModalsProps) {
  const styles = useThemedStyles(baseStyles);
  const markdownStyles = useThemedStyles(markdownBaseStyles);

  return (
    <>
      {/* MODAL DO LEITOR DE ARTIGO / MACETE FORMATADO EM TELA CHEIA */}
      <Modal
        visible={Boolean(readingMaterial)}
        transparent
        animationType="slide"
        onRequestClose={onCloseReader}
      >
        <SafeAreaView style={styles.readerModalOverlay}>
          <View style={styles.readerCard}>
            {/* Header do Leitor */}
            <View style={styles.readerHeader}>
              <View style={{ flex: 1 }}>
                <View style={styles.readerBadgeRow}>
                  <View
                    style={[
                      styles.readerTypeBadge,
                      {
                        backgroundColor:
                          readingMaterial?.type === 'tip' ? '#FEF3C7' : '#EFF6FF',
                      },
                    ]}
                  >
                    <FontAwesome5
                      name={readingMaterial?.type === 'tip' ? 'lightbulb' : 'newspaper'}
                      size={11}
                      color={readingMaterial?.type === 'tip' ? '#D97706' : '#2563EB'}
                    />
                    <Text
                      style={[
                        styles.readerTypeBadgeText,
                        {
                          color:
                            readingMaterial?.type === 'tip' ? '#D97706' : '#2563EB',
                        },
                      ]}
                    >
                      {readingMaterial?.type === 'tip'
                        ? 'Macete Rápido'
                        : 'Artigo Didático'}
                    </Text>
                  </View>
                  <Text style={styles.readerSubjectText}>
                    {readingMaterial?.subject}
                  </Text>
                </View>
                <Text style={styles.readerTitle} numberOfLines={2}>
                  {readingMaterial?.title}
                </Text>
                <Text style={styles.readerAuthorSub}>
                  Publicado por {readingMaterial?.teacher}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.readerCloseBtn}
                onPress={onCloseReader}
              >
                <FontAwesome5 name="times" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Conteúdo formatado em Markdown */}
            <ScrollView
              style={styles.readerScroll}
              contentContainerStyle={styles.readerScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {readingMaterial?.content ? (
                <Markdown style={markdownStyles}>
                  {readingMaterial.content}
                </Markdown>
              ) : (
                <Text style={styles.readerPlainBody}>
                  {readingMaterial?.description ||
                    'Nenhum texto disponível para este material.'}
                </Text>
              )}

              {/* Botão de Praticar Questões deste Assunto */}
              <View style={styles.readerFooterActionBox}>
                <TouchableOpacity
                  style={styles.practiceQuizBtn}
                  activeOpacity={0.85}
                  onPress={() => {
                    if (readingMaterial) {
                      onPracticeQuestions(readingMaterial);
                    }
                  }}
                >
                  <FontAwesome5 name="pencil-alt" size={14} color="#FFF" />
                  <Text style={styles.practiceQuizBtnText}>
                    Praticar Questões deste Assunto
                  </Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Visualizador In-App de Documentos PDF */}
      <PdfViewerModal
        visible={Boolean(viewingPdf?.visible)}
        onClose={onClosePdf}
        pdfUrl={viewingPdf?.fileUrl}
        title={viewingPdf?.title}
        description={viewingPdf?.description}
      />
    </>
  );
}
