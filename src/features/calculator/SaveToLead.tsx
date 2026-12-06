// Picks a lead for options built in the Calculator tab and saves them to it as
// scenarios. Nothing is saved until a lead is tapped and the save is confirmed.
import React, { useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { hapticError, hapticSuccess } from '../../lib/haptics';
import { Text } from '../../components/AppText';
import type { CrmLeadScope, CrmLeadSource, CrmLeadSummary } from '../leads/crmLeadApi';
import { LeadSearchList, leadListStyles, leadNameOf } from './LeadSearchList';
import { newLeadRecord, scenarioNameFor } from './leadScenario';
import { saveLeadScenario } from './leadScenarioApi';
import type { CalculatorForm } from './model';
import { letterOf, optionLabel } from './options';
import { Sheet } from './ui';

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
  const [saving, setSaving] = useState(false);
  const nameOf = leadNameOf;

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
      hapticSuccess();
      onSaved({ id: lead.id, source: lead.source, name: nameOf(lead) }, saved);
    } catch (problem: any) {
      hapticError();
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
      {saving ? (
        <View style={leadListStyles.state}><ActivityIndicator /><Text style={leadListStyles.stateText}>Saving…</Text></View>
      ) : (
        <LeadSearchList scope={scope} assistedLoId={assistedLoId} onPick={choose} />
      )}
    </Sheet>
  );
}
