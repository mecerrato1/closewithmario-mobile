// Opens a scenario saved on a lead from the Scenarios tab: pick the lead, then
// one of its scenarios (or start a new one for it). Nothing is saved here.
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import type { CrmLeadScope, CrmLeadSummary } from '../leads/crmLeadApi';
import { KIND_LABEL, type ScenarioKind } from './session';
import { getScenarioKind } from '../../lib/websiteMortgage/lib/mortgage/scenarioKind';
import { fetchLeadScenarios, type LeadScenarioListItem } from './leadScenarioApi';
import { LeadSearchList, leadListStyles, leadNameOf } from './LeadSearchList';
import { BLUE, INK, MUTED, Sheet } from './ui';

const NEW_KINDS: [ScenarioKind, string][] = [
  ['purchase', 'New purchase scenario'], ['refinance', 'New refinance'], ['second_lien', 'New 2nd lien'],
];

export function OpenFromLead({ scope, assistedLoId, onClose, onOpen, load = fetchLeadScenarios }: {
  scope: CrmLeadScope;
  assistedLoId?: string | null;
  onClose: () => void;
  /** The scenario to open, or null to start a new one for the lead. */
  /** `all` is every scenario saved on the lead, to jump between them once one is open. */
  /** `newKind` says what a new scenario is to be. */
  onOpen: (lead: CrmLeadSummary, scenario: LeadScenarioListItem | null, all: LeadScenarioListItem[], newKind?: ScenarioKind) => void;
  load?: typeof fetchLeadScenarios;
}) {
  const [lead, setLead] = useState<CrmLeadSummary | null>(null);
  const [scenarios, setScenarios] = useState<LeadScenarioListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!lead) return;
    let active = true;
    setScenarios(null);
    setError(null);
    load({ leadId: lead.id, source: lead.source })
      .then((items) => { if (active) setScenarios(items); })
      .catch((problem) => { if (active) setError(problem?.message || 'The scenarios could not be loaded.'); });
    return () => { active = false; };
  }, [lead, load]);

  if (!lead) {
    return (
      <Sheet title="Open from a lead" action="Cancel" onClose={onClose}>
        <LeadSearchList scope={scope} assistedLoId={assistedLoId} onPick={setLead} />
      </Sheet>
    );
  }

  return (
    <Sheet title={leadNameOf(lead)} action="Cancel" onClose={onClose}>
      <TouchableOpacity onPress={() => setLead(null)} style={styles.back} accessibilityRole="button">
        <Text style={styles.backText}>‹ Choose another lead</Text>
      </TouchableOpacity>
      {error ? (
        <View style={leadListStyles.state}><Text style={leadListStyles.stateText}>{error}</Text></View>
      ) : !scenarios ? (
        <View style={leadListStyles.state}><ActivityIndicator /></View>
      ) : (
        <ScrollView style={styles.list}>
          {scenarios.length === 0 ? <Text style={styles.none}>No saved scenarios yet.</Text> : null}
          {scenarios.map((scenario) => {
            const kind = getScenarioKind(scenario);
            return (
              <TouchableOpacity key={scenario.id} style={styles.row} onPress={() => onOpen(lead, scenario, scenarios)} accessibilityRole="button">
                <View style={styles.rowText}>
                  <Text style={styles.name} numberOfLines={1}>{scenario.name || 'Saved scenario'}</Text>
                  {kind === 'purchase' ? null : <Text style={styles.note}>{KIND_LABEL[kind]}</Text>}
                </View>
                <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
              </TouchableOpacity>
            );
          })}
          {NEW_KINDS.map(([kind, label]) => (
            <TouchableOpacity key={kind} style={styles.row} onPress={() => onOpen(lead, null, scenarios, kind)} accessibilityRole="button">
              <Ionicons name="add-circle-outline" size={22} color={BLUE} />
              <View style={styles.rowText}><Text style={[styles.name, styles.add]}>{label}</Text></View>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  back: { minHeight: 36, justifyContent: 'center' },
  backText: { fontSize: 14, fontWeight: '700', color: BLUE },
  list: { minHeight: 220 },
  none: { fontSize: 14, color: MUTED, paddingVertical: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, borderBottomWidth: 1, borderBottomColor: '#EEF2F7' },
  rowText: { flex: 1 },
  name: { fontSize: 16, fontWeight: '700', color: INK },
  add: { color: BLUE },
  note: { fontSize: 12, color: MUTED, marginTop: 1 },
});
