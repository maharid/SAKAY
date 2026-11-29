import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import PhoneOutlinedIcon from "@mui/icons-material/PhoneOutlined";
import ReportProblemOutlinedIcon from "@mui/icons-material/ReportProblemOutlined";
import TrackChangesOutlinedIcon from "@mui/icons-material/TrackChangesOutlined";

import PageHeader from "../../../common/components/PageHeader";
import { useLanguage } from "../../../utils/LanguageContext";
import { supabase } from "../../../services/supabaseClient";
import { HOTLINE_NUMBERS } from "../../ride-booking/components/Dashboard/TulongDialog";
import { HELP_FONT, HELP_INK, HELP_LINE, HELP_MUTED, HELP_SOFT_LINE, HelpHub, PASSENGER_HELP, helpViewTitle, type HelpView } from "@sakay/shared";

/** One tappable row of the menu's lower card: an icon, a label, an optional second line */
const QuickRow: React.FC<{ icon: React.ReactNode; label: string; detail?: string; onClick?: () => void; href?: string; first?: boolean; danger?: boolean }> = ({
  icon,
  label,
  detail,
  onClick,
  href,
  first,
  danger,
}) => (
  <ButtonBase
    component={href ? "a" : "button"}
    href={href}
    onClick={onClick}
    sx={{
      width: "100%",
      display: "grid",
      gridTemplateColumns: "24px minmax(0, 1fr) auto",
      alignItems: "center",
      columnGap: 1.5,
      textAlign: "left",
      px: 2,
      py: 1.5,
      minHeight: 56,
      borderTop: first ? "none" : `1px solid ${HELP_SOFT_LINE}`,
      color: HELP_INK,
      textDecoration: "none",
      "&:hover": { bgcolor: "#F8FAFC" },
      "& svg": { fontSize: 20 },
    }}
  >
    <Box aria-hidden="true" sx={{ color: danger ? "#DC2626" : "#64748B", display: "flex" }}>
      {icon}
    </Box>
    <Box sx={{ minWidth: 0 }}>
      <Typography sx={{ fontFamily: HELP_FONT, fontSize: "15px", fontWeight: 600, color: HELP_INK }}>{label}</Typography>
      {detail && <Typography sx={{ fontFamily: HELP_FONT, fontSize: "13px", color: HELP_MUTED }}>{detail}</Typography>}
    </Box>
    <ChevronRightIcon aria-hidden="true" sx={{ color: "#94A3B8" }} />
  </ButtonBase>
);

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Typography component="h2" sx={{ fontFamily: HELP_FONT, fontSize: "13px", fontWeight: 600, color: HELP_MUTED, mb: 1, px: 0.5 }}>
    {children}
  </Typography>
);

/**
 * Help & Support: three areas (User Guides, FAQs, Submit a Ticket), one at a time. Below the three, the trip shortcuts the page always had (report an incident,
 * follow a report) and the hotline, as plain rows instead of large cards. The hotline numbers are the dialog's (one source).
 */
const SupportPage: React.FC = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const [view, setView] = useState<HelpView>("menu");
  const tl = language === "tl";
  const lang = tl ? "tl" : "en";

  const footer = (
    <>
      <Box component="section">
        <SectionLabel>{tl ? "Problema sa biyahe" : "Trip problems"}</SectionLabel>
        <Box sx={{ bgcolor: "#FFFFFF", border: `1px solid ${HELP_LINE}`, borderRadius: "14px", overflow: "hidden" }}>
          <QuickRow first icon={<ReportProblemOutlinedIcon />} label={tl ? "Mag-report ng Insidente" : "Report Incident"} onClick={() => navigate("/incident-report", { state: { from: "/support" } })} />
          <QuickRow icon={<TrackChangesOutlinedIcon />} label={tl ? "Subaybayan ang Ulat" : "Track Reports"} onClick={() => navigate("/track-reports")} />
        </Box>
      </Box>
      <Box component="section">
        <SectionLabel>{tl ? "Hotline ng TODA" : "TODA hotline"}</SectionLabel>
        <Box sx={{ bgcolor: "#FFFFFF", border: `1px solid ${HELP_LINE}`, borderRadius: "14px", overflow: "hidden" }}>
          {HOTLINE_NUMBERS.map((n, i) => (
            <QuickRow key={n.dial} first={i === 0} danger icon={<PhoneOutlinedIcon />} label={n.display} detail={tl ? n.kind.tl : n.kind.en} href={`tel:${n.dial}`} />
          ))}
        </Box>
      </Box>
    </>
  );

  return (
    <Box sx={{ width: "100%", height: "100%", backgroundColor: "#FAFAFA", display: "flex", flexDirection: "column" }}>
      <PageHeader
        title={helpViewTitle(view, lang, tl ? "Tulong at Suporta" : "Help & Support")}
        onBack={() => (view === "menu" ? navigate("/dashboard") : setView("menu"))}
      />
      <Box
        className="hide-scrollbar"
        sx={{ flexGrow: 1, overflowY: "auto", "& > *": { flexShrink: 0 }, p: 2.5, pb: "calc(var(--safe-area-bottom, 0px) + 24px)" }}
      >
        <HelpHub
          content={PASSENGER_HELP}
          client={supabase}
          language={lang}
          accent="#FF6600"
          view={view}
          onViewChange={setView}
          onOpenGuides={() => navigate("/guides", { state: { from: "/support" } })}
          footer={footer}
        />
      </Box>
    </Box>
  );
};

export default SupportPage;
