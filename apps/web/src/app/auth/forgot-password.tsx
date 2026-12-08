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
import { useRouter } from 'expo-router';
import { FontAwesome5 } from '@expo/vector-icons';
import { api } from '@/services/api';
import { useThemedStyles } from '@/hooks/use-theme';

interface ForgotPasswordResponse {
  message: string;
  devPreviewCode?: string;
}

interface ResetPasswordResponse {
  success: boolean;
  message: string;
}

export default function ForgotPasswordScreen() {
  const styles = useThemedStyles(baseStyles);
  const router = useRouter();

  const [step, setStep] = useState<'REQUEST' | 'RESET' | 'DONE'>('REQUEST');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);

  const handleRequestCode = async () => {
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmed = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!trimmed || !emailRegex.test(trimmed)) {
      setErrorMessage('Informe um endereço de e-mail válido.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post<ForgotPasswordResponse>('/auth/forgot-password', {
        email: trimmed,
      });
      setInfoMessage(
        res.message ||
          'Se o e-mail estiver cadastrado, enviamos um código de 6 dígitos.'
      );
      if (res.devPreviewCode) {
        setDevCodeHint(res.devPreviewCode);
      }
      setStep('RESET');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Não foi possível enviar o código. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setErrorMessage(null);

    if (code.trim().length < 6) {
      setErrorMessage('Digite o código de 6 dígitos enviado ao seu e-mail.');
      return;
    }
    if (!newPassword || newPassword.length < 6) {
      setErrorMessage('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('As senhas digitadas não conferem.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.post<ResetPasswordResponse>('/auth/reset-password', {
        email: email.trim().toLowerCase(),
        code: code.trim(),
        newPassword,
      });
      setInfoMessage(res.message || 'Senha redefinida com sucesso!');
      setStep('DONE');
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Código inválido ou expirado. Solicite um novo código.'
      );
    } finally {
      setLoading(false);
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
              name={step === 'DONE' ? 'check' : 'key'}
              size={22}
              color={step === 'DONE' ? '#16A34A' : '#0284C7'}
            />
          </View>

          <Text style={styles.title}>
            {step === 'DONE' ? 'Senha Atualizada!' : 'Recuperar Senha'}
          </Text>

          <Text style={styles.subtitle}>
            {step === 'REQUEST'
              ? 'Informe o e-mail da sua conta para receber um código de 6 dígitos.'
              : step === 'RESET'
                ? `Enviamos um código para ${email.trim()}. Insira o código abaixo e escolha sua nova senha.`
                : 'Sua senha foi redefinida com sucesso. Você já pode acessar sua conta.'}
          </Text>

          {errorMessage && (
            <View style={styles.errorBanner}>
              <FontAwesome5 name="exclamation-circle" size={14} color="#C40000" />
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          )}

          {infoMessage && step !== 'REQUEST' && (
            <View style={styles.infoBanner}>
              <FontAwesome5 name="info-circle" size={14} color="#0284C7" />
              <Text style={styles.infoText}>{infoMessage}</Text>
            </View>
          )}

          {devCodeHint && step === 'RESET' && (
            <View style={styles.devBanner}>
              <Text style={styles.devBannerText}>
                Ambiente local (sem SMTP): código gerado{' '}
                <Text style={{ fontWeight: 'bold' }}>{devCodeHint}</Text>
              </Text>
            </View>
          )}

          {step === 'REQUEST' && (
            <>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>E-mail da conta</Text>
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

              <TouchableOpacity
                style={styles.submitButton}
                onPress={handleRequestCode}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.submitText}>Enviar código de recuperação</Text>
                )}
              </TouchableOpacity>
            </>
          )}

          {step === 'RESET' && (
            <>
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

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Nova senha</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Mínimo de 6 caracteres"
                  placeholderTextColor="#94A3B8"
                  secureTextEntry
                  value={newPassword}
                  onChangeText={setNewPassword}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Confirmar nova senha</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Repita a nova senha"
                  placeholderTextColor="#94A3B8"
                  secureTextEntry
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                />
              </View>

              <TouchableOpacity
                style={styles.submitButton}
                onPress={handleResetPassword}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator color="#FFF" />
                ) : (
                  <Text style={styles.submitText}>Redefinir senha</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleRequestCode}
                disabled={loading}
                style={{ alignSelf: 'center', marginTop: 4 }}
              >
                <Text style={styles.secondaryLinkText}>Reenviar código</Text>
              </TouchableOpacity>
            </>
          )}

          {step === 'DONE' ? (
            <TouchableOpacity
              style={styles.submitButton}
              onPress={() => router.replace('/auth/login' as any)}
              activeOpacity={0.85}
            >
              <Text style={styles.submitText}>Ir para o Login</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => router.replace('/auth/login' as any)}
              style={{ alignSelf: 'center', marginTop: 4 }}
            >
              <Text style={styles.linkText}>Voltar para o Login</Text>
            </TouchableOpacity>
          )}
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
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 10,
    padding: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 13,
    color: '#0369A1',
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
