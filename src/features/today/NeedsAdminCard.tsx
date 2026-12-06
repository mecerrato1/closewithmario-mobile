import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';

import { attentionDetail, attentionSections, attentionSummary, type AdminAttentionState } from './adminAttention';

type Props = AdminAttentionState & {
  onRetry: () => void;
  onOpenLead: (leadId: string) => void;
};

/** Starts closed, like the website's. */
export function NeedsAdminCard({ data, loading, failed, onRetry, onOpenLead }: Props) {
  const [open, setOpen] = useState(false);
  const sections = data ? attentionSections(data) : [];
  const expandable = sections.length > 0;
  const urgent = expandable || failed;
  return (
    <View style={[styles.card, urgent && styles.cardUrgent]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: expandable && open }}
        disabled={!expandable}
        style={styles.header}
        onPress={() => setOpen((value) => !value)}
      >
        <Ionicons name="shield-outline" size={20} color={urgent ? '#B45309' : '#94A3B8'} />
        <View style={styles.headerText}>
          <Text style={styles.title}>Needs admin</Text>
          <Text style={styles.summary}>{attentionSummary({ data, loading, failed })}</Text>
        </View>
        {expandable ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color="#94A3B8" /> : null}
      </TouchableOpacity>
      {failed ? (
        <TouchableOpacity accessibilityRole="button" disabled={loading} style={styles.retry} onPress={onRetry}>
          <Text style={styles.retryText}>{loading ? 'Checking…' : 'Try again'}</Text>
        </TouchableOpacity>
      ) : null}
      {expandable && open ? sections.map((section) => (
        <View key={section.kind} style={styles.section}>
          <Text style={styles.heading}>{section.heading}</Text>
          {section.items.map((item, index) => (
            <TouchableOpacity
              key={`${item.leadId}-${index}`}
              accessibilityRole={item.leadId ? 'button' : 'text'}
              disabled={!item.leadId}
              style={styles.item}
              onPress={() => item.leadId && onOpenLead(item.leadId)}
            >
              <View style={styles.headerText}>
                <Text style={styles.name} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.summary}>{attentionDetail(item)}</Text>
              </View>
              {item.leadId ? <Ionicons name="chevron-forward" size={16} color="#94A3B8" /> : null}
            </TouchableOpacity>
          ))}
        </View>
      )) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderColor: '#E2E8F0', borderWidth: 1, borderRadius: 14, marginHorizontal: 14, marginBottom: 10, overflow: 'hidden' },
  cardUrgent: { borderColor: '#FCD34D' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, minHeight: 56 },
  headerText: { flex: 1 },
  title: { color: '#0F172A', fontSize: 14, fontWeight: '700' },
  summary: { color: '#64748B', fontSize: 12, marginTop: 2 },
  retry: { minHeight: 44, justifyContent: 'center', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  retryText: { color: '#1D4ED8', fontSize: 14, fontWeight: '600' },
  section: { borderTopWidth: 1, borderTopColor: '#EEF2F7', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 },
  heading: { color: '#475569', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 6 },
  name: { color: '#0F172A', fontSize: 14, fontWeight: '600' },
});
