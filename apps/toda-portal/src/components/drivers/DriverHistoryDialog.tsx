import React, { useEffect, useState } from 'react';

import type { StrikeHistory } from '@sakay/shared';

import { MacCenterModal } from '../admin/MacCenterModal';
import { StrikeHistoryList } from './StrikeHistoryList';
import { fetchDriverHistory } from '../../services/driverManagementService';

interface DriverHistoryDialogProps {
  driver: { id: string; name: string; plate: string } | null;
  onClose: () => void;
  /** Opens the recommendation to the LGU (a suspension only the LGU can impose) */
  onRecommend?: () => void;
}

/** Checklist B3 item 7: a driver's strikes and violations in the rolling 90 days. */
export const DriverHistoryDialog: React.FC<DriverHistoryDialogProps> = ({ driver, onClose, onRecommend }) => {
  const [history, setHistory] = useState<StrikeHistory | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!driver?.id) return;
    let alive = true;
    setLoading(true);
    void fetchDriverHistory(driver.id).then((h) => {
      if (!alive) return;
      setHistory(h);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, [driver?.id]);

  return (
    <MacCenterModal
      open={!!driver}
      onClose={onClose}
      title="Violation History"
      subtitle={driver ? `${driver.name} • ${driver.plate}` : undefined}
      secondaryActionLabel="Close"
      middleActionLabel={onRecommend ? 'Recommend LGU Action' : undefined}
      onMiddleAction={onRecommend}
    >
      <StrikeHistoryList history={history} loading={loading} />
    </MacCenterModal>
  );
};
