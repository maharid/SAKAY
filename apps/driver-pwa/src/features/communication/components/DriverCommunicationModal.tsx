import React from 'react';
import { QuickMessageDialog } from '@sakay/shared';
import { useLanguage } from '../../../utils/LanguageContext';
import { driverMessageTemplates } from '../../../utils/messageTemplates';

export interface DriverCommunicationModalProps {
  open: boolean;
  onClose: () => void;
  passengerName: string;
  passengerPhone: string;
  currentStage?: string;
}

/** The driver's quick-message sheet (the shared one, with the messages for the current stage and a Call button) */
export const DriverCommunicationModal: React.FC<DriverCommunicationModalProps> = ({
  open,
  onClose,
  passengerName,
  passengerPhone,
  currentStage = 'In Transit',
}) => {
  const { language } = useLanguage();
  const tl = language === 'tl';
  return (
    <QuickMessageDialog
      open={open}
      onClose={onClose}
      language={language}
      recipient={`${tl ? 'Pasahero' : 'Passenger'}: ${passengerName}`}
      phone={passengerPhone}
      templates={driverMessageTemplates(currentStage || 'In Transit', tl)}
      allowCall
    />
  );
};

export default DriverCommunicationModal;
