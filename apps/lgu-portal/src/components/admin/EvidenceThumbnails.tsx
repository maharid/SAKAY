import React, { useEffect, useState } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import { DocumentViewerDialog } from '@sakay/shared';
import type { CaseEvidenceFile } from '@sakay/shared';

import { FONT } from '../../styles/density';
import { PAGE_BORDER, PAGE_TEXT } from '../../styles/pageTheme';

interface EvidenceThumbnailsProps {
  /** the storage paths the case holds (or, for an older appeal, a plain link) */
  paths: string[];
  /** turns the paths into short-lived links the signed-in administrator may open */
  sign: (paths: string[]) => Promise<CaseEvidenceFile[]>;
  /** who sent them, for the viewer's title and the pictures' descriptions */
  sentBy: string;
}

/**
 * The photos of a case as small pictures the reviewer can see at once; pressing one opens it large, with zoom, "Open full size" and Download.
 * A photo that cannot be opened is counted in words, so a missing one is not mistaken for none.
 */
export const EvidenceThumbnails: React.FC<EvidenceThumbnailsProps> = ({ paths, sign, sentBy }) => {
  const [files, setFiles] = useState<CaseEvidenceFile[] | null>(null);
  const [openAt, setOpenAt] = useState<number | null>(null);
  const key = paths.join('|');

  useEffect(() => {
    let alive = true;
    setFiles(null);
    setOpenAt(null);
    if (paths.length === 0) {
      setFiles([]);
      return undefined;
    }
    sign(paths)
      .then((f) => alive && setFiles(f))
      .catch(() => alive && setFiles([]));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (paths.length === 0) return null;
  if (files === null) return <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.secondary }}>Loading photos...</Typography>;
  const shown = openAt === null ? [] : [...files.slice(openAt), ...files.slice(0, openAt)];

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
        {files.map((f, i) => (
          <ButtonBase
            key={f.url}
            onClick={() => setOpenAt(i)}
            aria-label={`View photo ${i + 1} of ${files.length} sent by ${sentBy}`}
            sx={{
              display: 'flex', flexDirection: 'column', alignItems: 'stretch', width: 148, borderRadius: '12px', overflow: 'hidden', border: `1px solid ${PAGE_BORDER}`,
              backgroundColor: '#FFFFFF', '&:hover': { borderColor: '#C75000', boxShadow: '0 2px 10px rgba(0,0,0,0.10)' }, '&:focus-visible': { outline: '2px solid #C75000', outlineOffset: 2 },
            }}
          >
            <Box component="img" src={f.url} alt={`Photo ${i + 1} sent by ${sentBy}`} sx={{ width: '100%', height: 148, objectFit: 'cover', objectPosition: 'top', display: 'block', backgroundColor: '#F1F5F9' }} />
            <Box component="span" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', py: '6px', borderTop: `1px solid ${PAGE_BORDER}`, color: '#A84300' }}>
              <ZoomInIcon sx={{ fontSize: 16 }} />
              <Typography component="span" sx={{ fontSize: FONT.small, fontWeight: 700 }}>View photo {i + 1}</Typography>
            </Box>
          </ButtonBase>
        ))}
      </Box>
      {files.length < paths.length && (
        <Typography sx={{ fontSize: FONT.small, color: '#B45309', mt: '6px' }}>{paths.length - files.length} of {paths.length} photos could not be opened.</Typography>
      )}
      <DocumentViewerDialog
        open={openAt !== null}
        onClose={() => setOpenAt(null)}
        title={`Photo sent by ${sentBy}`}
        kind="image"
        sources={shown.map((f, i) => ({ url: f.url, label: `Photo ${((openAt ?? 0) + i) % files.length + 1} of ${files.length}` }))}
      />
    </Box>
  );
};
