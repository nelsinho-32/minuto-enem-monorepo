import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FontAwesome5 } from '@expo/vector-icons';
import { api } from '@/services/api';
import { useUserStore } from '@/store/useUserStore';
import { useThemedStyles } from '@/hooks/use-theme';

interface SendVerificationResponse {
  message: string;
  alreadyVerified?: boolean;
  devPreviewCode?: string;
}

interface VerifyEmailResponse {
  success: boolean;
  emailVerified: boolean;
  message: string;
}

export default function VerifyEmailScreen() {
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();

  const user = useUserStore((state) => state.user);
  const token = useUserStore((state) => state.token);
  const markEmailVerified = useUserStore((state) => state.markEmailVerified);

  const [email, setEmail] = useState(user?.email || params.email || '');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [verified, setVerified] = useState(Boolean(user?.emailVerified));

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);

  const handleResend = async () => {
    setErrorMessage(null);
    setInfoMessage(null);

    const targetEmail = email.trim().toLowerCase();
    if (!user?.id && !targetEmail) {
      setErrorMessage('Informe seu e-mail para receber o código.');
      return;
    }

    setResending(true);
    try {
      const res = await api.post<SendVerificationResponse>(
        '/auth/resend-verification',
        targetEmail ? { email: targetEmail } : {}
      );
      if (res.alreadyVerified) {
        markEmailVerified();
        setVerified(true);
      }
      if (res.devPreviewCode) {
        setDevCodeHint(res.devPreviewCode);
      }
      setInfoMessage(res.message || 'Código enviado para o seu e-mail.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Falha ao enviar o código de verificação.');
    } finally {
      setResending(false);
    }
  };

  const handleVerify = async () => {
    setErrorMessage(null);

    if (code.trim().length < 6) {
      setErrorMessage('Digite o código de 6 dígitos enviado ao seu e-mail.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post<VerifyEmailResponse>('/auth/verify-email', {
        email: email.trim().toLowerCase() || undefined,
        code: code.trim(),
      });
      if (res.emailVerified) {
        markEmailVerified();
        setVerified(true);
        setInfoMessage(res.message || 'E-mail verificado com sucesso!');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Código inválido ou expirado.');
    } finally {
      setLoading(false);
    }
  };

  const handleReturn = () => {
    if (token) {
      router.replace('/profile' as any);
    } else {
      router.replace('/auth/login' as any);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <View style={styles.iconCircle}>
            <FontAwesome5
              name={verified ? 'check-circle' : 'envelope-open-text'}
              size={22}
              color={verified ? '#16A34A' : '#0284C7'}
            />
          </View>

          <Text style={styles.title}>
            {verified ? 'E-mail Verificado!' : 'Confirmar E-mail'}
          </Text>

          <Text style={styles.subtitle}>
            {verified
              ? 'Seu endereço de e-mail está confirmado e protegido.'
              : 'Solicite ou digite o código de 6 dígitos enviado para confirmar seu endereço de e-mail.'}
          </Text>

          {errorMessage && (
            <View style={styles.errorBanner}>
              <FontAwesome5 name="exclamation-circle" size={14} color="#C40000" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {infoMessage && (
            <View style={styles.infoBanner}>
              <FontAwesome5 name="check-circle" size={14} color="#16A34A" />
              <Text style={styles.infoText}>{infoMessage}</Text>
            </View>
          )}

          {devCodeHint && !verified && (
            <View style={styles.devBanner}>
              <Text style={styles.devBannerText}>
                Ambiente local (sem SMTP): código gerado{' '}
                <Text style={{ fontWeight: 'bold' }}>{devCodeHint}</Text>
              </Text>
            </View>
          )}

          {!verified ? (
            <>
              {!user?.email && (
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>E-mail</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="seu.email@exemplo.com"
                    placeholderTextColor="#94A3B8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>
              )}

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Código de 6 dígitos</Text>
                <TextInput
                  style={styles.input}
                  placeholder="000000"
                  placeholderTextColor="#94A3B8"
                  keyboardType="number-pad"
                  maxLength={6}
                  value={code}
                  onChangeText={setCode}
                />
              </View>

              <TouchableOpacity
                style={styles.submitButton}
                onPress={handleVerify}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.submitText}>Confirmar e-mail</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleResend}
                disabled={resending}
                style={{ alignSelf: 'center', marginTop: 4 }}
              >
                <Text style={styles.secondaryLinkText}>
                  {resending ? 'Enviando código...' : 'Enviar / Reenviar código'}
                </Text>
              </TouchableOpacity>
            </>
          ) : null}

          <TouchableOpacity
            onPress={handleReturn}
            style={{ alignSelf: 'center', marginTop: 6 }}
          >
            <Text style={styles.linkText}>
              {token ? 'Voltar ao Perfil' : 'Ir para o Login'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F9FC',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#FFF',
    padding: 24,
    borderRadius: 20,
    gap: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#2C3A47',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  fieldGroup: {
    gap: 4,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#2C3A47',
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#2C3A47',
  },
  submitButton: {
    backgroundColor: '#1CB0F6',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  submitText: {
    color: '#FFF',
    fontSize: 15,
    fontWeight: 'bold',
  },
  linkText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '600',
  },
  secondaryLinkText: {
    color: '#0284C7',
    fontSize: 13,
    fontWeight: '600',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    borderRadius: 10,
    padding: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    color: '#C40000',
    fontWeight: '600',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 10,
    padding: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: '#15803D',
  },
  devBanner: {
    backgroundColor: '#FEFCE8',
    borderWidth: 1,
    borderColor: '#FDE047',
    borderRadius: 10,
    padding: 10,
  },
  devBannerText: {
    fontSize: 12,
    color: '#854D0E',
    textAlign: 'center',
  },
});
