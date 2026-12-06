// src/components/realtors/RealtorCard.tsx
import React from 'react';
import { View, StyleSheet, Image } from 'react-native';
import { TouchableOpacity } from '../AppTouchable';
import { Text } from '../AppText';
import { Ionicons } from '@expo/vector-icons';
import { useThemeColors } from '../../styles/theme';
import { AssignedRealtor, getRealtorFullName, getRealtorInitials, STAGE_CONFIG } from '../../lib/types/realtors';

interface RealtorCardProps {
  realtor: AssignedRealtor;
  onPress: () => void;
  /** Added by the officer's Realtor QR: shows a small green QR tag. */
  fromQr?: boolean;
}

export default function RealtorCard({ realtor, onPress, fromQr = false }: RealtorCardProps) {
  const { colors, isDark } = useThemeColors();
  const fullName = getRealtorFullName(realtor);
  const initials = getRealtorInitials(realtor);
  const stageConfig = STAGE_CONFIG[realtor.relationship_stage];

  return (
    <TouchableOpacity
      style={[styles.card, { backgroundColor: colors.cardBackground }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      {/* Avatar with stage indicator */}
      <View style={styles.avatarContainer}>
        {realtor.profile_picture_url ? (
          <Image 
            source={{ uri: realtor.profile_picture_url }} 
            style={styles.avatarImage}
          />
        ) : (
          <View style={[styles.avatar, { backgroundColor: stageConfig.color }]}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
        )}
      </View>

      {/* Info */}
      <View style={styles.info}>
        <View style={styles.nameRow}>
          <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
            {fullName}
          </Text>
          {fromQr && (
            <View
              style={[styles.qrTag, isDark && styles.qrTagDark]}
              accessible
              accessibilityLabel="Added from your Realtor QR"
            >
              <Text style={[styles.qrTagText, isDark && styles.qrTagTextDark]} maxFontSizeMultiplier={1.3}>
                QR
              </Text>
            </View>
          )}
        </View>
        {realtor.brokerage && (
          <Text style={[styles.brokerage, { color: colors.textSecondary }]} numberOfLines={1}>
            {realtor.brokerage}
          </Text>
        )}
      </View>

      {/* Lead count badge - right aligned */}
      {(realtor.lead_count ?? 0) > 0 && (
        <View style={styles.leadBadge}>
          <Ionicons name="people" size={12} color="#FFFFFF" />
          <Text style={styles.leadBadgeText}>{realtor.lead_count}</Text>
        </View>
      )}

      {/* Chevron */}
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,0,0,0.08)',
  },
  avatarContainer: {
    marginRight: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  info: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  name: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
  },
  qrTag: {
    backgroundColor: '#DCFCE7',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  qrTagDark: {
    backgroundColor: '#14532D',
  },
  qrTagText: {
    color: '#15803D',
    fontSize: 11,
    fontWeight: '700',
  },
  qrTagTextDark: {
    color: '#BBF7D0',
  },
  brokerage: {
    fontSize: 13,
  },
  leadBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    gap: 3,
    marginRight: 8,
  },
  leadBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
});
