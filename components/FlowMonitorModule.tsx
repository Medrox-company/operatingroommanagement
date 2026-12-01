'use client';
// i18n-presentation-enabled
import React, { useMemo } from 'react';
import { useAppLanguage } from '../contexts/LanguageContext';
import type { OperatingRoom } from '../types';
import { useWorkflowStatusesContext } from '../contexts/WorkflowStatusesContext';
import MobileFlowView from './mobile/MobileFlowView';
import { useNowMs } from '../hooks/useSharedClock';
import { useTimelineCompletedOperations } from '../hooks/useTimelineCompletedOperations';
import { mergeCompletedOperations } from '../lib/completed-operations';
import './flow/flow-page-header.css';
import './statistics/statistics-toolbar.css';
import './statistics/statistics-astra.css';
import './statistics/statistics-astra-dark.css';
import './statistics/statistics-glass.css';
import './flow/flow-astra.css';
import { FlowDashboard, type FlowStatus } from './flow/FlowDashboard';

interface Props {
  rooms: OperatingRoom[];
}

const FlowMonitorModule: React.FC<Props> = ({ rooms }) => {
  useAppLanguage();
  const { workflowStatuses, loading: statusesLoading } = useWorkflowStatusesContext();
  const statuses = (workflowStatuses || []) as FlowStatus[];
  const now = useNowMs();
  const { recordedOperationsByRoom, eventsByRoom, historyReady } = useTimelineCompletedOperations();
  const roomsWithHistory = useMemo(() => rooms.map(room => {
    const recorded = recordedOperationsByRoom.get(room.id);
    return recorded?.length ? {
      ...room,
      completedOperations: mergeCompletedOperations(room.completedOperations ?? [], recorded),
    } : room;
  }), [rooms, recordedOperationsByRoom]);

  return (
    <div className="w-full h-full max-md:overflow-hidden">
      <div className="flow-monitor-cliniq">
        <MobileFlowView
          rooms={rooms}
          statuses={workflowStatuses || []}
          statusesLoading={statusesLoading}
        />
      </div>

      <div className="flow-monitor-dashboard relative hidden h-full min-h-0 overflow-y-auto md:-mx-[18px] md:-mt-10 md:-mb-6 md:block md:h-[calc(100%+4rem)] md:px-[18px] md:pt-10 md:pb-6">
        <div className="app-module-content">
          <FlowDashboard rooms={roomsWithHistory} statuses={statuses} loading={statusesLoading} now={now}
            eventsByRoom={eventsByRoom} historyReady={historyReady} />
        </div>
      </div>
    </div>
  );
};

export default FlowMonitorModule;
