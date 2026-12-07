// The strip under the totals naming the open scenario, and the list it opens:
// the lead's other saved scenarios and a new one of each kind.
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from '../../components/AppTouchable';
import { Text } from '../../components/AppText';
import { Ionicons } from '@expo/vector-icons';
import { KIND_LABEL, kindOfSession, newScenarioId, sessionId, type LeadScenarioSession, type ScenarioKind } from './session';
import { BLUE, INK, LINE, MUTED, Sheet } from './ui';

const NEW_KINDS: [ScenarioKind, string][] = [
  ['purchase', 'New purchase scenario'], ['refinance', 'New refinance'], ['second_lien', 'New 2nd lien'],
];

const NEW_TITLE: Record<ScenarioKind, string> = { purchase: 'New scenario', refinance: 'New refinance', second_lien: 'New 2nd lien' };

export const scenarioTitleOf = (session: LeadScenarioSession) =>
  (session.existing ? session.scenarioName || 'Saved scenario' : NEW_TITLE[kindOfSession(session)]);

export function ScenarioStrip({ session, onPress }: { session: LeadScenarioSession; onPress: () => void }) {
  const siblings = session.siblings ?? [];
  const at = siblings.findIndex((item) => item.id === session.scenarioId);
  const title = scenarioTitleOf(session);
  return (
    <View style={styles.strip}>
      <TouchableOpacity
        style={styles.picker}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${title}. Choose another of ${session.leadName}'s scenarios or start a new one.`}
      >
        <Text style={styles.name} numberOfLines={1}>{title}</Text>
        <Text style={styles.count}>{at >= 0 ? `${at + 1} of ${siblings.length}` : `${siblings.length} saved`}</Text>
        <Ionicons name="chevron-down" size={16} color={MUTED} />
      </TouchableOpacity>
    </View>
  );
}

export function ScenarioList({ session, onPick, onClose }: {
  session: LeadScenarioSession;
  /** A saved scenario's id, or a NewScenarioId. */
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const current = sessionId(session);
  return (
    <Sheet title={`${session.leadName}'s scenarios`} onClose={onClose}>
      <ScrollView>
        {(session.siblings ?? []).map((item) => {
          const on = item.id === current;
          return (
            <TouchableOpacity
              key={item.id}
              style={styles.row}
              onPress={() => onPick(item.id)}
              disabled={!item.canOpen}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: !item.canOpen }}
            >
              <View style={styles.rowText}>
                <Text style={[styles.rowName, !item.canOpen && styles.off]} numberOfLines={1}>{item.name}</Text>
                {item.kind && item.kind !== 'purchase' ? <Text style={styles.rowNote}>{KIND_LABEL[item.kind]}</Text> : null}
              </View>
              {on ? <Ionicons name="checkmark" size={20} color={BLUE} /> : null}
            </TouchableOpacity>
          );
        })}
        {NEW_KINDS.filter(([kind]) => newScenarioId(kind) !== current).map(([kind, label]) => (
          <TouchableOpacity key={kind} style={styles.row} onPress={() => onPick(newScenarioId(kind))} accessibilityRole="button">
            <Ionicons name="add-circle-outline" size={22} color={BLUE} />
            <View style={styles.rowText}><Text style={[styles.rowName, styles.add]}>{label}</Text></View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: LINE },
  picker: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 48 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: INK },
  count: { flex: 1, textAlign: 'right', fontSize: 13, color: MUTED },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, borderBottomWidth: 1, borderBottomColor: '#EEF2F7' },
  rowText: { flex: 1 },
  rowName: { fontSize: 16, fontWeight: '700', color: INK },
  rowNote: { fontSize: 13, color: MUTED, marginTop: 1 },
  off: { color: MUTED },
  add: { color: BLUE },
});
