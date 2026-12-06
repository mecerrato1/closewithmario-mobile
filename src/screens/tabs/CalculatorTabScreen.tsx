// src/screens/tabs/CalculatorTabScreen.tsx
import React from 'react';
import MortgageCalculatorScreen from '../MortgageCalculatorScreen';
import { resolveCrmLeadScopeForRole } from '../../lib/crmLeadScope';
import { isAssisting, pickedLoanOfficerId } from '../../features/session/workspace';
import { useWorkspace } from '../../features/session/useWorkspace';
import type { UserRole } from '../../lib/roles';

interface CalculatorTabScreenProps {
  onNavigateToLeads: () => void;
  userRole: UserRole;
  onNavigateToLead: (leadId: string, source?: 'lead' | 'meta') => void;
}

export default function CalculatorTabScreen({ onNavigateToLeads, userRole, onNavigateToLead }: CalculatorTabScreenProps) {
  const workspace = useWorkspace();
  // The same leads the Leads tab lists for this person, including while assisting.
  const hasWorkspace = workspace.assisted.length > 0 && (userRole === 'loan_officer' || userRole === 'assistant');
  const assisting = hasWorkspace && isAssisting(workspace);
  const scope = hasWorkspace ? (assisting ? 'assistant' : 'loan_officer') : resolveCrmLeadScopeForRole(userRole);
  // Realtors and buyers cannot change a lead's scenarios.
  const canSave = userRole !== 'realtor' && userRole !== 'buyer';
  return (
    <MortgageCalculatorScreen
      onClose={onNavigateToLeads}
      saveToLead={canSave ? {
        scope,
        assistedLoId: hasWorkspace ? pickedLoanOfficerId(workspace) : null,
        onOpenLead: (id, source) => onNavigateToLead(id, source === 'meta' ? 'meta' : 'lead'),
      } : undefined}
    />
  );
}
