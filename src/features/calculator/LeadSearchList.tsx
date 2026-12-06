// A search box over the leads this person can see, used to pick one lead.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text, TextInput } from '../../components/AppText';
import { fetchCrmLeadListPage, type CrmLeadScope, type CrmLeadSummary } from '../leads/crmLeadApi';
import { INK, LINE, MUTED } from './ui';

export const leadNameOf = (lead: CrmLeadSummary) => [lead.first_name, lead.last_name].filter(Boolean).join(' ') || '(No name)';

export function LeadSearchList({ scope, assistedLoId, onPick }: {
  scope: CrmLeadScope;
  assistedLoId?: string | null;
  onPick: (lead: CrmLeadSummary) => void;
}) {
  const [search, setSearch] = useState('');
  const [leads, setLeads] = useState<CrmLeadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      fetchCrmLeadListPage(
        { scope, assistedLoId, search, limit: 30, sort: 'last_contact', direction: 'desc' },
        { includeFacets: false, signal: controller.signal },
      )
        .then((page) => setLeads(page.items))
        .catch((problem) => {
          if (!controller.signal.aborted) setError(problem?.message || 'Leads could not be loaded.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, search ? 300 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [scope, assistedLoId, search]);

  return (
    <>
      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder="Search by name, phone or email"
        placeholderTextColor={MUTED}
        autoCorrect={false}
        accessibilityLabel="Search leads"
      />
      {error ? (
        <View style={styles.state}><Text style={styles.stateText}>{error}</Text></View>
      ) : (
        <FlatList
          style={styles.list}
          data={leads}
          keyExtractor={(lead) => `${lead.source}:${lead.id}`}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <View style={styles.state}>
              {loading ? <ActivityIndicator /> : <Text style={styles.stateText}>No leads found.</Text>}
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.lead} onPress={() => onPick(item)} accessibilityRole="button">
              <Text style={styles.leadName} numberOfLines={1}>{leadNameOf(item)}</Text>
              {item.status ? <Text style={styles.leadStatus} numberOfLines={1}>{String(item.status).replace(/_/g, ' ')}</Text> : null}
            </TouchableOpacity>
          )}
        />
      )}
    </>
  );
}

export const leadListStyles = StyleSheet.create({
  state: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 8 },
  stateText: { fontSize: 14, color: MUTED, textAlign: 'center' },
});

const styles = StyleSheet.create({
  search: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, minHeight: 46, fontSize: 16, color: INK, marginBottom: 6 },
  list: { minHeight: 260 },
  lead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 50, borderBottomWidth: 1, borderBottomColor: LINE },
  leadName: { fontSize: 16, fontWeight: '600', color: INK, flex: 1 },
  leadStatus: { fontSize: 13, color: MUTED, textTransform: 'capitalize' },
  ...leadListStyles,
});
