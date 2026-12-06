import React, { useState } from 'react';
import {
  View,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { TouchableOpacity } from './AppTouchable';
import { Text } from './AppText';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useThemeColors } from '../styles/theme';
import { useReferralAgreements } from '../hooks/useReferralAgreements';
import type { ReferralAgreement, SignerStatus } from '../lib/types/referralAgreement';
import { authenticatedFetch } from '../lib/authenticatedFetch';

const API_BASE_URL = 'https://www.closewithmario.com';

const STATUS_CONFIG: Record<ReferralAgreement['status'], { bg: string; text: string; label: string }> = {
  generated: { bg: '#F1F5F9', text: '#64748B', label: 'Generated' },
  sent:      { bg: '#E8F0FE', text: '#2563EB', label: 'Sent' },
  viewed:    { bg: '#FEF3C7', text: '#D97706', label: 'Viewed' },
  signed:    { bg: '#DCFCE7', text: '#16A34A', label: 'Signed' },
  declined:  { bg: '#FEE2E2', text: '#DC2626', label: 'Declined' },
  expired:   { bg: '#F1F5F9', text: '#64748B', label: 'Expired' },
  failed:    { bg: '#FEE2E2', text: '#DC2626', label: 'Failed' },
};

function getSignerStatusLabel(signer: SignerStatus): { label: string; bg: string; text: string } {
  if (signer.declined) return { label: 'Declined', bg: '#FEE2E2', text: '#DC2626' };
  if (signer.signed)   return { label: 'Signed', bg: '#DCFCE7', text: '#16A34A' };
  if (signer.viewed)   return { label: 'Viewed', bg: '#FEF3C7', text: '#D97706' };
  if (signer.sent)     return { label: 'Sent', bg: '#E8F0FE', text: '#2563EB' };
  return { label: 'Pending', bg: '#F1F5F9', text: '#64748B' };
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

interface Props {
  leadId: string;
  leadSource: 'leads' | 'meta_ads' | 'quick_captures';
}

export function ReferralAgreementsSection({ leadId, leadSource }: Props) {
  const { colors, isDark } = useThemeColors();
  const {
    agreements,
    signerStatusMap,
    loading,
    error,
    refresh,
    refreshSignerStatus,
    loadingSignerStatus,
  } = useReferralAgreements({ leadId, leadSource });

  const [expanded, setExpanded] = useState(false);
  const [openingPdfKey, setOpeningPdfKey] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const handleOpenPdf = async (
    agreement: ReferralAgreement,
    documentType: 'generated' | 'signed',
  ) => {
    const requestKey = `${agreement.id}:${documentType}`;
    setOpeningPdfKey(requestKey);
    setPdfError(null);

    try {
      const needsSignedPdfFetch = documentType === 'signed' && !agreement.signed_pdf_path;
      const response = needsSignedPdfFetch
        ? await authenticatedFetch(`${API_BASE_URL}/api/referral-agreement/fetch-signed`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ referralAgreementId: agreement.id }),
          })
        : await authenticatedFetch(
            `${API_BASE_URL}/api/referral-agreement/document-url?${new URLSearchParams({
              referralAgreementId: agreement.id,
              documentType,
            }).toString()}`,
          );
      const payload = await response.json().catch(() => ({}));

      if (!response.ok || typeof payload?.url !== 'string') {
        throw new Error(payload?.error || 'Could not open the referral agreement PDF.');
      }

      await WebBrowser.openBrowserAsync(payload.url);
      if (needsSignedPdfFetch) await refresh();
    } catch (err: any) {
      console.error('Failed to open referral agreement PDF:', err);
      setPdfError(err?.message || 'Could not open the referral agreement PDF.');
    } finally {
      setOpeningPdfKey(null);
    }
  };

  if (loading) {
    return (
      <View style={{ marginTop: 12 }}>
        <Text style={[localStyles.sectionHeader, { color: colors.textSecondary }]}>REFERRAL AGREEMENTS</Text>
        <ActivityIndicator size="small" color="#2563EB" style={{ marginTop: 8 }} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={{ marginTop: 12 }}>
        <Text style={[localStyles.sectionHeader, { color: colors.textSecondary }]}>REFERRAL AGREEMENTS</Text>
        <Text style={{ color: '#DC2626', fontSize: 13, marginTop: 4 }}>Failed to load agreements</Text>
      </View>
    );
  }

  if (agreements.length === 0) {
    return (
      <View style={{ marginTop: 12 }}>
        <Text style={[localStyles.sectionHeader, { color: colors.textSecondary }]}>REFERRAL AGREEMENTS</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4, fontStyle: 'italic' }}>
          No referral agreements yet.
        </Text>
      </View>
    );
  }

  return (
    <View style={{ marginTop: 12 }}>
      <TouchableOpacity
        style={localStyles.sectionHeaderRow}
        onPress={() => setExpanded(!expanded)}
        activeOpacity={0.7}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <Text style={[localStyles.sectionHeader, { color: colors.textSecondary }]}>REFERRAL AGREEMENTS</Text>
          {agreements.length > 1 && (
            <View style={localStyles.countBadge}>
              <Text style={localStyles.countBadgeText}>{agreements.length}</Text>
            </View>
          )}
        </View>
        <Ionicons
          name={expanded ? 'chevron-up' : 'chevron-down'}
          size={18}
          color={colors.textSecondary}
        />
      </TouchableOpacity>

      {expanded && agreements.map((agreement, index) => (
        <AgreementCard
          key={agreement.id}
          agreement={agreement}
          signers={signerStatusMap[agreement.id]}
          isLatest={index === 0}
          onRefreshSigners={() => refreshSignerStatus(agreement.id)}
          loadingSigners={loadingSignerStatus[agreement.id] || false}
          onOpenPdf={handleOpenPdf}
          openingPdfKey={openingPdfKey}
          colors={colors}
          isDark={isDark}
        />
      ))}

      {expanded && pdfError && (
        <Text style={localStyles.pdfErrorText}>{pdfError}</Text>
      )}

      {expanded && (
        <TouchableOpacity
          style={localStyles.refreshAllButton}
          onPress={refresh}
          activeOpacity={0.7}
        >
          <Ionicons name="refresh-outline" size={14} color="#2563EB" />
          <Text style={localStyles.refreshAllText}>Refresh Agreements</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

interface AgreementCardProps {
  agreement: ReferralAgreement;
  signers?: SignerStatus[];
  isLatest: boolean;
  onRefreshSigners: () => void;
  loadingSigners: boolean;
  onOpenPdf: (agreement: ReferralAgreement, documentType: 'generated' | 'signed') => void;
  openingPdfKey: string | null;
  colors: ReturnType<typeof useThemeColors>['colors'];
  isDark: boolean;
}

function AgreementCard({
  agreement,
  signers,
  isLatest,
  onRefreshSigners,
  loadingSigners,
  onOpenPdf,
  openingPdfKey,
  colors,
  isDark,
}: AgreementCardProps) {
  const statusConfig = STATUS_CONFIG[agreement.status] || STATUS_CONFIG.generated;
  const cardBg = isLatest
    ? colors.cardBackground
    : isDark ? '#0F172A' : '#F8FAFC';

  const showGeneratedPdf = agreement.generated_pdf_path && agreement.status !== 'signed';
  const showSignedPdf = agreement.status === 'signed';
  const hasSignatureRequest = Boolean(
    agreement.signature_request_id ||
      agreement.signature_request_external_id ||
      agreement.eversign_document_hash,
  );
  const openingGeneratedPdf = openingPdfKey === `${agreement.id}:generated`;
  const openingSignedPdf = openingPdfKey === `${agreement.id}:signed`;

  return (
    <View style={[localStyles.card, { backgroundColor: cardBg, borderColor: colors.border }]}>
      {/* Header: Status Badge + Date */}
      <View style={localStyles.cardHeader}>
        <View style={[localStyles.statusBadge, { backgroundColor: statusConfig.bg }]}>
          <Text style={[localStyles.statusBadgeText, { color: statusConfig.text }]}>
            {statusConfig.label}
          </Text>
        </View>
        <Text style={[localStyles.dateText, { color: colors.textSecondary }]}>
          {formatDate(agreement.created_at)}
        </Text>
      </View>

      {/* Detail Rows */}
      <View style={localStyles.detailGrid}>
        {agreement.prospect_name && (
          <DetailRow label="Prospect" value={agreement.prospect_name} colors={colors} />
        )}
        {agreement.realtor_name && (
          <DetailRow label="Realtor" value={agreement.realtor_name} colors={colors} />
        )}
        {agreement.realtor_email && (
          <DetailRow label="Email" value={agreement.realtor_email} colors={colors} />
        )}
        {agreement.realtor_brokerage && (
          <DetailRow label="Brokerage" value={agreement.realtor_brokerage} colors={colors} />
        )}
        {agreement.realtor_license_number && (
          <DetailRow label="License #" value={agreement.realtor_license_number} colors={colors} />
        )}
        <DetailRow label="Referral %" value={`${agreement.referral_percent}%`} colors={colors} />
        {agreement.sent_at && (
          <DetailRow label="Sent" value={formatDate(agreement.sent_at)} colors={colors} />
        )}
        {agreement.signed_at && (
          <DetailRow label="Signed" value={formatDateTime(agreement.signed_at)} colors={colors} />
        )}
      </View>

      {/* Signer Status */}
      {hasSignatureRequest && (
        <View style={localStyles.signerSection}>
          <View style={localStyles.signerHeaderRow}>
            <Text style={[localStyles.signerHeader, { color: colors.textSecondary }]}>SIGNER STATUS</Text>
            <TouchableOpacity
              onPress={onRefreshSigners}
              disabled={loadingSigners}
              style={localStyles.signerRefreshButton}
              activeOpacity={0.7}
            >
              {loadingSigners ? (
                <ActivityIndicator size="small" color="#2563EB" />
              ) : (
                <Ionicons name="refresh-outline" size={14} color="#2563EB" />
              )}
            </TouchableOpacity>
          </View>
          {signers && signers.length > 0 ? (
            signers.map((signer) => {
              const signerConfig = getSignerStatusLabel(signer);
              return (
                <View key={signer.id} style={localStyles.signerRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[localStyles.signerName, { color: colors.textPrimary }]}>{signer.name}</Text>
                    <Text style={[localStyles.signerEmail, { color: colors.textSecondary }]}>{signer.email}</Text>
                  </View>
                  <View style={[localStyles.signerBadge, { backgroundColor: signerConfig.bg }]}>
                    <Text style={[localStyles.signerBadgeText, { color: signerConfig.text }]}>
                      {signerConfig.label}
                    </Text>
                  </View>
                </View>
              );
            })
          ) : (
            <Text style={{ color: colors.textSecondary, fontSize: 12, fontStyle: 'italic' }}>
              Tap refresh to load signer status
            </Text>
          )}
        </View>
      )}

      {/* Action Buttons */}
      <View style={localStyles.actionRow}>
        {showGeneratedPdf && (
          <TouchableOpacity
            style={localStyles.pdfButton}
            onPress={() => onOpenPdf(agreement, 'generated')}
            disabled={openingGeneratedPdf}
            activeOpacity={0.7}
          >
            {openingGeneratedPdf ? (
              <ActivityIndicator size="small" color="#2563EB" />
            ) : (
              <Ionicons name="document-text-outline" size={16} color="#2563EB" />
            )}
            <Text style={localStyles.pdfButtonText}>
              {openingGeneratedPdf ? 'Opening PDF...' : 'View Generated PDF'}
            </Text>
          </TouchableOpacity>
        )}
        {showSignedPdf && (
          <TouchableOpacity
            style={[
              localStyles.pdfButton,
              agreement.signed_pdf_path
                ? { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' }
                : { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' },
            ]}
            onPress={() => onOpenPdf(agreement, 'signed')}
            disabled={openingSignedPdf}
            activeOpacity={0.7}
          >
            {openingSignedPdf ? (
              <ActivityIndicator size="small" color={agreement.signed_pdf_path ? '#16A34A' : '#D97706'} />
            ) : agreement.signed_pdf_path ? (
              <Ionicons name="checkmark-circle-outline" size={16} color="#16A34A" />
            ) : (
              <Ionicons name="time-outline" size={16} color="#D97706" />
            )}
            <Text
              style={[
                localStyles.pdfButtonText,
                { color: agreement.signed_pdf_path ? '#16A34A' : '#D97706' },
              ]}
            >
              {openingSignedPdf
                ? 'Fetching signed PDF...'
                : agreement.signed_pdf_path
                  ? 'View Signed PDF'
                  : 'Retrieve Signed PDF'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Error Display */}
      {agreement.last_error && (
        <View style={localStyles.errorBanner}>
          <Ionicons name="alert-circle-outline" size={14} color="#DC2626" />
          <Text style={localStyles.errorText}>{agreement.last_error}</Text>
        </View>
      )}
    </View>
  );
}

interface DetailRowProps {
  label: string;
  value: string;
  colors: ReturnType<typeof useThemeColors>['colors'];
}

function DetailRow({ label, value, colors }: DetailRowProps) {
  return (
    <View style={localStyles.detailRow}>
      <Text style={[localStyles.detailLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[localStyles.detailValue, { color: colors.textPrimary }]} selectable>{value}</Text>
    </View>
  );
}

const localStyles = StyleSheet.create({
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  countBadge: {
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 1,
    marginLeft: 8,
  },
  countBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  statusBadge: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  dateText: {
    fontSize: 12,
  },
  detailGrid: {
    gap: 4,
  },
  detailRow: {
    flexDirection: 'row',
    paddingVertical: 3,
  },
  detailLabel: {
    fontSize: 13,
    fontWeight: '600',
    width: 90,
  },
  detailValue: {
    fontSize: 13,
    flex: 1,
  },
  signerSection: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
  },
  signerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  signerHeader: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  signerRefreshButton: {
    padding: 4,
  },
  signerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  signerName: {
    fontSize: 13,
    fontWeight: '600',
  },
  signerEmail: {
    fontSize: 11,
  },
  signerBadge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  signerBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  actionRow: {
    marginTop: 10,
    gap: 8,
  },
  pdfButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F7FE',
    borderWidth: 1,
    borderColor: '#BFD3FB',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 6,
  },
  pdfButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    padding: 10,
    marginTop: 10,
    gap: 6,
  },
  errorText: {
    fontSize: 12,
    color: '#DC2626',
    flex: 1,
  },
  pdfErrorText: {
    color: '#DC2626',
    fontSize: 12,
    marginTop: 8,
  },
  refreshAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    gap: 4,
  },
  refreshAllText: {
    fontSize: 12,
    color: '#2563EB',
    fontWeight: '600',
  },
});
