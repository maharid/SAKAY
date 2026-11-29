import React, { useEffect, useMemo, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Typography from '@mui/material/Typography';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import type { GuideCategory, UserGuide } from '../../config/help/types';
import {
  HELP_ACCENT_SOFT,
  HELP_ACCENT_TEXT,
  HELP_BODY,
  HELP_FONT,
  HELP_INK,
  HELP_LINE,
  HELP_MUTED,
  HELP_SOFT_LINE,
  HELP_TEXT,
  HELP_TYPE,
  type HelpDensity,
  type HelpLanguage,
} from './helpTheme';

export interface UserGuideBrowserProps {
  categories: GuideCategory[];
  language?: HelpLanguage;
  /** 'app' (default) for the Passenger and Driver phones; 'portal' for the TODA and LGU portals: their type scale, under their Settings panel heading */
  density?: HelpDensity;
  /** Kept for older callers: the layout now follows the room the component has (a sidebar from 860 px wide, one column below) */
  layout?: 'stack' | 'split';
  /** A guide to open first (a deep link from Help) */
  initialGuideId?: string;
}

/** The width from which the guide page shows the category sidebar beside the article */
const WIDE = '@container userguides (min-width: 860px)';

type Type = (typeof HELP_TYPE)[HelpDensity];

interface FlatGuide {
  guide: UserGuide;
  category: GuideCategory;
  index: number;
}

/**
 * The headings of the page. On a phone the page header is the h1, so a guide's title is an h2. In a portal the Settings panel's "User Guides" is already the h2,
 * so everything moves one level down and the outline stays in order.
 */
const headingsFor = (density: HelpDensity) =>
  density === 'portal' ? ({ page: 'h3', section: 'h4' } as const) : ({ page: 'h2', section: 'h3' } as const);

/** One guide's steps as a numbered list (also used on its own by other help screens) */
export const GuideSteps: React.FC<{ guide: UserGuide; language: HelpLanguage; headingLevel?: 'h2' | 'h3'; density?: HelpDensity }> = ({
  guide,
  language,
  headingLevel = 'h2',
  density = 'app',
}) => {
  const ty = HELP_TYPE[density];
  return (
    <Box>
      <Typography component={headingLevel} sx={{ fontFamily: HELP_FONT, fontSize: ty.itemTitle, fontWeight: 700, color: HELP_INK, lineHeight: 1.3 }}>
        {guide.title}
      </Typography>
      <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.body, color: HELP_MUTED, mt: 0.5, lineHeight: 1.5 }}>{guide.summary}</Typography>
      <StepList guide={guide} language={language} ty={ty} />
    </Box>
  );
};

const StepList: React.FC<{ guide: UserGuide; language: HelpLanguage; ty: Type }> = ({ guide, language, ty }) => (
  <>
    <Box component="ol" aria-label={HELP_TEXT[language].steps} sx={{ listStyle: 'none', p: 0, m: 0, mt: 2.5, display: 'flex', flexDirection: 'column', gap: 1.75 }}>
      {guide.steps.map((step, i) => (
        <Box component="li" key={i} sx={{ display: 'grid', gridTemplateColumns: `${ty.stepDot}px minmax(0, 1fr)`, columnGap: 1.5, alignItems: 'start' }}>
          <Box
            aria-hidden="true"
            sx={{
              width: ty.stepDot,
              height: ty.stepDot,
              borderRadius: '50%',
              bgcolor: HELP_ACCENT_SOFT,
              color: HELP_ACCENT_TEXT,
              fontFamily: HELP_FONT,
              fontSize: ty.stepNumber,
              fontWeight: 700,
              display: 'grid',
              placeItems: 'center',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {i + 1}
          </Box>
          {/* the text's first line sits on the middle of the circle: (circle - one line) / 2 */}
          <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.reading, color: HELP_BODY, lineHeight: 1.6, pt: `calc((${ty.stepDot}px - 1.6em) / 2)`, maxWidth: '68ch' }}>
            {step}
          </Typography>
        </Box>
      ))}
    </Box>
    {guide.note && (
      <Box sx={{ mt: 2.5, display: 'flex', gap: 1.25, alignItems: 'flex-start', bgcolor: '#F8FAFC', border: `1px solid ${HELP_LINE}`, borderRadius: '10px', p: 1.5, maxWidth: '68ch' }}>
        <InfoOutlinedIcon aria-hidden="true" sx={{ fontSize: 18, color: HELP_MUTED, mt: '1px' }} />
        <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.body, color: HELP_BODY, lineHeight: 1.55 }}>{guide.note}</Typography>
      </Box>
    )}
  </>
);

const linkSx = {
  fontFamily: HELP_FONT,
  color: HELP_ACCENT_TEXT,
  fontWeight: 600,
  borderRadius: '6px',
  '&:hover': { color: '#9A3412' },
  '&.Mui-focusVisible': { outline: `2px solid ${HELP_ACCENT_TEXT}`, outlineOffset: '2px' },
} as const;

/**
 * User Guides as documentation (2026-11-29 redesign, after help-center and knowledge-base layouts: breadcrumbs above the title, the categories and their guides in a
 * sidebar so a reader can move between guides without going back, one task per guide, previous / next at the end):
 *
 *   index   the guide index: the categories as headed lists of guides (title and one line), nothing side by side
 *   guide   breadcrumbs (User Guides > Category), the guide's title and intro, the numbered steps, a note, Previous / Next.
 *           From 860 px of room the categories stay in a sidebar beside the article; below that the page is one column with a "jump to guide" selector.
 *
 * The layout follows the room the component has (a container query), so the same component fits a phone screen, a settings panel and a full page. Every text
 * size comes from HELP_TYPE: the phone sizes, or the TODA / LGU portal scale (`density="portal"`), never a size of its own.
 */
const UserGuideBrowser: React.FC<UserGuideBrowserProps> = ({ categories, language = 'en', density = 'app', initialGuideId }) => {
  const t = HELP_TEXT[language];
  const ty = HELP_TYPE[density];
  const h = headingsFor(density);
  const flat = useMemo<FlatGuide[]>(() => {
    const out: FlatGuide[] = [];
    for (const category of categories) for (const guide of category.guides) out.push({ guide, category, index: out.length });
    return out;
  }, [categories]);
  const [openId, setOpenId] = useState<string | null>(initialGuideId && flat.some((f) => f.guide.id === initialGuideId) ? initialGuideId : null);
  const current = flat.find((f) => f.guide.id === openId) ?? null;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const first = useRef(true);

  // a new page: back to its top, and the screen reader starts at its title
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    rootRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    titleRef.current?.focus({ preventScroll: true });
  }, [openId]);

  const crumbs = (
    <Box component="nav" aria-label="Breadcrumb">
      <Box component="ol" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.5, fontFamily: HELP_FONT, fontSize: ty.meta, color: HELP_MUTED, lineHeight: 1.4 }}>
        <Box component="li">
          <ButtonBase onClick={() => setOpenId(null)} sx={{ ...linkSx, fontSize: ty.meta, px: 0.25 }}>
            {t.guidesTitle}
          </ButtonBase>
        </Box>
        {current && (
          <>
            <Box component="li" aria-hidden="true" sx={{ display: 'flex' }}>
              <ChevronRightIcon sx={{ fontSize: 16 }} />
            </Box>
            <Box component="li" aria-current="location">
              {current.category.title}
            </Box>
          </>
        )}
      </Box>
    </Box>
  );

  const index = (
    <Box>
      {/* the page around it already shows "User Guides" (a phone header, a Settings panel): the heading is kept for screen readers and focus only */}
      <Typography
        component={h.page}
        ref={titleRef}
        tabIndex={-1}
        sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', outline: 'none' }}
      >
        {t.guidesTitle}
      </Typography>
      {/* a portal's Settings panel already says what the guides are, right above: the intro would repeat it */}
      {density === 'app' && (
        <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.body, color: HELP_MUTED, mb: 3, lineHeight: 1.55, maxWidth: '68ch' }}>{t.guidesIntro}</Typography>
      )}
      <Box sx={{ display: 'grid', rowGap: 4, gridTemplateColumns: '1fr', [WIDE]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 5 } }}>
        {categories.map((cat) => (
          <Box key={cat.id} component="section" aria-labelledby={`ug-cat-${cat.id}`}>
            <Typography
              id={`ug-cat-${cat.id}`}
              component={h.section}
              sx={{ fontFamily: HELP_FONT, fontSize: ty.itemTitle, fontWeight: 700, color: HELP_INK, pb: 1, borderBottom: `1px solid ${HELP_LINE}` }}
            >
              {cat.title}
            </Typography>
            <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
              {cat.guides.map((g) => (
                <Box component="li" key={g.id} sx={{ borderBottom: `1px solid ${HELP_SOFT_LINE}` }}>
                  <ButtonBase
                    onClick={() => setOpenId(g.id)}
                    sx={{
                      width: '100%',
                      display: 'grid',
                      gridTemplateColumns: 'minmax(0, 1fr) auto',
                      alignItems: 'center',
                      columnGap: 1,
                      textAlign: 'left',
                      py: 1.25,
                      px: 0.5,
                      minHeight: ty.rowMinHeight,
                      borderRadius: '6px',
                      '&:hover .ug-title': { color: HELP_ACCENT_TEXT },
                      '&:hover .ug-chevron': { color: HELP_ACCENT_TEXT, transform: 'translateX(2px)' },
                      '&.Mui-focusVisible': { outline: `2px solid ${HELP_ACCENT_TEXT}`, outlineOffset: '-2px' },
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography className="ug-title" sx={{ fontFamily: HELP_FONT, fontSize: ty.itemTitle, fontWeight: 600, color: HELP_INK, lineHeight: 1.35, transition: 'color 150ms ease' }}>
                        {g.title}
                      </Typography>
                      <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.secondary, color: HELP_MUTED, lineHeight: 1.45, mt: 0.25 }}>{g.summary}</Typography>
                    </Box>
                    <ChevronRightIcon
                      className="ug-chevron"
                      aria-hidden="true"
                      sx={{ color: '#94A3B8', fontSize: 18, transition: 'color 150ms ease, transform 150ms ease', '@media (prefers-reduced-motion: reduce)': { transition: 'none' } }}
                    />
                  </ButtonBase>
                </Box>
              ))}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );

  if (!current) {
    return (
      <Box ref={rootRef} sx={{ containerType: 'inline-size', containerName: 'userguides', scrollMarginTop: '16px' }}>
        {index}
      </Box>
    );
  }

  const prev = current.index > 0 ? flat[current.index - 1] : null;
  const next = current.index < flat.length - 1 ? flat[current.index + 1] : null;

  const sidebar = (
    <Box
      component="nav"
      aria-label={t.guidesTitle}
      sx={{ display: 'none', [WIDE]: { display: 'block', position: 'sticky', top: 0, alignSelf: 'start', pr: 2.5, borderRight: `1px solid ${HELP_SOFT_LINE}` } }}
    >
      {categories.map((cat, ci) => (
        <Box key={cat.id} sx={{ mt: ci === 0 ? 0 : 2.5 }}>
          <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.label, fontWeight: 700, color: HELP_MUTED, px: 1.25, mb: 0.75, lineHeight: 1.4 }}>{cat.title}</Typography>
          <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {cat.guides.map((g) => {
              const here = g.id === current.guide.id;
              return (
                <Box component="li" key={g.id}>
                  <ButtonBase
                    onClick={() => setOpenId(g.id)}
                    aria-current={here ? 'page' : undefined}
                    sx={{
                      width: '100%',
                      justifyContent: 'flex-start',
                      textAlign: 'left',
                      px: 1.25,
                      py: 0.75,
                      minHeight: 32,
                      borderRadius: '8px',
                      fontFamily: HELP_FONT,
                      fontSize: ty.nav,
                      lineHeight: 1.4,
                      fontWeight: here ? 700 : 500,
                      color: here ? HELP_ACCENT_TEXT : HELP_BODY,
                      bgcolor: here ? '#FFF7F0' : 'transparent',
                      '&:hover': { bgcolor: here ? '#FFF7F0' : '#F8FAFC', color: here ? HELP_ACCENT_TEXT : HELP_INK },
                      '&.Mui-focusVisible': { outline: `2px solid ${HELP_ACCENT_TEXT}`, outlineOffset: '-2px' },
                    }}
                  >
                    {g.title}
                  </ButtonBase>
                </Box>
              );
            })}
          </Box>
        </Box>
      ))}
    </Box>
  );

  // phones: a selector stands in for the sidebar (no desktop sidebar squeezed onto a narrow screen)
  const selector = (
    <Box sx={{ [WIDE]: { display: 'none' }, mb: 2.5 }}>
      <Box
        component="select"
        aria-label={t.jumpToGuide}
        value={current.guide.id}
        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setOpenId(e.target.value)}
        sx={{
          width: '100%',
          minHeight: 44,
          px: 1.5,
          fontFamily: HELP_FONT,
          fontSize: ty.body,
          color: HELP_INK,
          bgcolor: '#FFFFFF',
          border: `1px solid ${HELP_LINE}`,
          borderRadius: '10px',
          '&:focus-visible': { outline: `2px solid ${HELP_ACCENT_TEXT}`, outlineOffset: '1px' },
        }}
      >
        {categories.map((cat) => (
          <optgroup key={cat.id} label={cat.title}>
            {cat.guides.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </optgroup>
        ))}
      </Box>
    </Box>
  );

  const pagerSx = {
    display: 'grid',
    // ButtonBase centres its content (justify-content: center): one full-width track, so the text sits on its card's edge, not in the middle
    gridTemplateColumns: 'minmax(0, 1fr)',
    alignContent: 'center',
    gap: 0.25,
    p: 1.5,
    minHeight: 60,
    borderRadius: '10px',
    border: `1px solid ${HELP_LINE}`,
    bgcolor: '#FFFFFF',
    transition: 'border-color 150ms ease, background-color 150ms ease',
    '&:hover': { borderColor: HELP_ACCENT_TEXT, bgcolor: '#FFFBF7' },
    '&.Mui-focusVisible': { outline: `2px solid ${HELP_ACCENT_TEXT}`, outlineOffset: '2px' },
  } as const;
  const pagerLabelSx = { display: 'inline-flex', alignItems: 'center', gap: 0.25, fontFamily: HELP_FONT, fontSize: ty.label, color: HELP_MUTED } as const;
  const pagerTitleSx = { fontFamily: HELP_FONT, fontSize: ty.pagerTitle, fontWeight: 600, color: HELP_ACCENT_TEXT, lineHeight: 1.35 } as const;

  const pager = (
    <Box component="nav" aria-label={t.moreGuides} sx={{ mt: 4, pt: 3, borderTop: `1px solid ${HELP_LINE}`, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
      {prev ? (
        <ButtonBase onClick={() => setOpenId(prev.guide.id)} sx={{ ...pagerSx, justifyItems: 'start', textAlign: 'left' }}>
          <Box component="span" sx={pagerLabelSx}>
            <ChevronLeftIcon aria-hidden="true" sx={{ fontSize: 16 }} /> {t.previous}
          </Box>
          <Box component="span" sx={pagerTitleSx}>{prev.guide.title}</Box>
        </ButtonBase>
      ) : (
        <span />
      )}
      {next ? (
        <ButtonBase onClick={() => setOpenId(next.guide.id)} sx={{ ...pagerSx, justifyItems: 'end', textAlign: 'right' }}>
          <Box component="span" sx={pagerLabelSx}>
            {t.next} <ChevronRightIcon aria-hidden="true" sx={{ fontSize: 16 }} />
          </Box>
          <Box component="span" sx={pagerTitleSx}>{next.guide.title}</Box>
        </ButtonBase>
      ) : (
        <span />
      )}
    </Box>
  );

  return (
    <Box ref={rootRef} sx={{ containerType: 'inline-size', containerName: 'userguides', scrollMarginTop: '16px' }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4, [WIDE]: { gridTemplateColumns: '232px minmax(0, 1fr)', columnGap: 4 } }}>
        {sidebar}
        <Box component="article" aria-labelledby="ug-title" sx={{ minWidth: 0 }}>
          <Box sx={{ mb: 1.25 }}>{crumbs}</Box>
          {selector}
          <Typography
            id="ug-title"
            component={h.page}
            ref={titleRef}
            tabIndex={-1}
            sx={{ fontFamily: HELP_FONT, fontSize: ty.title, fontWeight: 700, color: HELP_INK, lineHeight: 1.3, outline: 'none', textWrap: 'balance' }}
          >
            {current.guide.title}
          </Typography>
          <Typography sx={{ fontFamily: HELP_FONT, fontSize: ty.lede, color: HELP_MUTED, mt: 0.75, lineHeight: 1.55, maxWidth: '68ch' }}>{current.guide.summary}</Typography>
          <StepList guide={current.guide} language={language} ty={ty} />
          {pager}
        </Box>
      </Box>
    </Box>
  );
};

export default UserGuideBrowser;
