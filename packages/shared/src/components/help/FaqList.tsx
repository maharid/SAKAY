import React, { useState } from 'react';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import type { FaqItem } from '../../config/help/types';
import { HELP_BODY, HELP_FONT, HELP_INK, HELP_LINE, HELP_TYPE, type HelpDensity } from './helpTheme';

export interface FaqListProps {
  faqs: FaqItem[];
  /** 'app' (default) for the phones; 'portal' for the TODA and LGU portals (their type scale) */
  density?: HelpDensity;
}

/** Questions only; one answer open at a time. The chevron turns when an answer is open, so a closed question always shows that there is more. */
const FaqList: React.FC<FaqListProps> = ({ faqs, density = 'app' }) => {
  const [open, setOpen] = useState<string | false>(false);
  const ty = HELP_TYPE[density];
  return (
    <Box sx={{ bgcolor: '#FFFFFF', border: `1px solid ${HELP_LINE}`, borderRadius: '12px', overflow: 'hidden' }}>
      {faqs.map((f, i) => (
        <Accordion
          key={f.id}
          disableGutters
          square
          elevation={0}
          expanded={open === f.id}
          onChange={(_e, isOpen) => setOpen(isOpen ? f.id : false)}
          sx={{ bgcolor: 'transparent', borderTop: i === 0 ? 'none' : `1px solid ${HELP_LINE}`, '&:before': { display: 'none' } }}
        >
          <AccordionSummary
            expandIcon={<ExpandMoreIcon sx={{ color: '#64748B' }} />}
            sx={{ px: 2, minHeight: ty.rowMinHeight, '& .MuiAccordionSummary-content': { my: 1.5 }, '&:hover': { bgcolor: '#F8FAFC' } }}
          >
            <Typography component="h3" sx={{ fontFamily: HELP_FONT, fontSize: ty.itemTitle, fontWeight: 600, color: HELP_INK, lineHeight: 1.4 }}>
              {f.question}
            </Typography>
          </AccordionSummary>
          <AccordionDetails sx={{ px: 2, pt: 0, pb: 2 }}>
            <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.body, color: HELP_BODY, lineHeight: 1.6, maxWidth: '68ch' }}>{f.answer}</Typography>
          </AccordionDetails>
        </Accordion>
      ))}
    </Box>
  );
};

export default FaqList;
