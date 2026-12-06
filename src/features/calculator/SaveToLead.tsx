// Picks a lead for options built in the Calculator tab and saves them to it as
// scenarios. Nothing is saved until a lead is tapped and the save is confirmed.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { fetchCrmLeadListPage, type CrmLeadScope, type CrmLeadSource, type CrmLeadSummary } from '../leads/crmLeadApi';
import { newLeadRecord, scenarioNameFor } from './leadScenario';
import { saveLeadScenario } from './leadScenarioApi';
import type { CalculatorForm } from './model';
import { letterOf, optionLabel } from './options';
import { INK, LINE, MUTED, Sheet } from './ui';

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

export type OptionToSave = { form: CalculatorForm; marketRate: number };

export function SaveToLead({ scope, assistedLoId, options, activeIndex, onClose, onSaved }: {
  scope: CrmLeadScope;
  assistedLoId?: string | null;
  /** Every option on the screen, in order. */
  options: OptionToSave[];
  activeIndex: number;
  onClose: () => void;
  /** Called after a save, to offer opening the lead. */
  onSaved: (lead: { id: string; source: CrmLeadSource; name: string }, count: number) => void;
}) {
  const [search, setSearch] = useState('');
  const [leads, setLeads] = useState<CrmLeadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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

  const nameOf = (lead: CrmLeadSummary) => [lead.first_name, lead.last_name].filter(Boolean).join(' ') || '(No name)';

  const save = async (lead: CrmLeadSummary, chosen: OptionToSave[]) => {
    setSaving(true);
    let saved = 0;
    try {
      // One at a time, so the scenarios keep the order of the options.
      for (const { form, marketRate } of chosen) {
        await saveLeadScenario({
          leadId: lead.id,
          source: lead.source,
          name: scenarioNameFor(form),
          record: newLeadRecord({
            form,
            marketRate,
            lead: { subjectAddress: text(lead.subject_address), subjectCity: text(lead.subject_city), subjectZipcode: text(lead.subject_zipcode) },
          }),
        });
        saved += 1;
      }
      onSaved({ id: lead.id, source: lead.source, name: nameOf(lead) }, saved);
    } catch (problem: any) {
      Alert.alert(
        saved > 0 ? `Saved ${saved} of ${chosen.length}` : 'Not saved',
        problem?.message || 'The scenario could not be saved. Try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  const choose = (lead: CrmLeadSummary) => {
    const current = options[activeIndex];
    const label = `${letterOf(activeIndex)} · ${optionLabel(current.form)}`;
    Alert.alert(`Save to ${nameOf(lead)}?`, 'It is added to the lead as a new scenario. Existing scenarios are not changed.', [
      { text: 'Cancel', style: 'cancel' },
      { text: options.length > 1 ? `Save ${label} only` : 'Save', onPress: () => void save(lead, [current]) },
      ...(options.length > 1 ? [{ text: `Save all ${options.length} options`, onPress: () => void save(lead, options) }] : []),
    ]);
  };

  return (
    <Sheet title="Save to a lead" action="Cancel" onClose={onClose}>
      <TextInput
        style={styles.search}
        value={search}
        onChangeText={setSearch}
        placeholder="Search by name, phone or email"
        placeholderTextColor={MUTED}
        autoCorrect={false}
        accessibilityLabel="Search leads"
      />
      {saving ? (
        <View style={styles.state}><ActivityIndicator /><Text style={styles.stateText}>Saving…</Text></View>
      ) : error ? (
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
            <TouchableOpacity style={styles.lead} onPress={() => choose(item)} accessibilityRole="button">
              <Text style={styles.leadName} numberOfLines={1}>{nameOf(item)}</Text>
              {item.status ? <Text style={styles.leadStatus} numberOfLines={1}>{String(item.status).replace(/_/g, ' ')}</Text> : null}
            </TouchableOpacity>
          )}
        />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  search: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, minHeight: 46, fontSize: 16, color: INK, marginBottom: 6 },
  list: { minHeight: 260 },
  lead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 50, borderBottomWidth: 1, borderBottomColor: LINE },
  leadName: { fontSize: 16, fontWeight: '600', color: INK, flex: 1 },
  leadStatus: { fontSize: 13, color: MUTED, textTransform: 'capitalize' },
  state: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 8 },
  stateText: { fontSize: 14, color: MUTED, textAlign: 'center' },
});
