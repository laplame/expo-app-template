import React from 'react';
import RoleGate from '../components/RoleGate';
import DealHunterUploadScreen from './DealHunterUploadScreen';

export default function DealHunterUploadScreenGate() {
  return (
    <RoleGate permission="deal_hunter_dashboard">
      <DealHunterUploadScreen />
    </RoleGate>
  );
}
