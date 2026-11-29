import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Box from "@mui/material/Box";
import { PASSENGER_HELP, UserGuideBrowser } from "@sakay/shared";
import PageHeader from "../../../common/components/PageHeader";
import { useLanguage } from "../../../utils/LanguageContext";

/** Settings > User Guides: the Passenger App's step-by-step guides (packages/shared config/help/passengerHelp.ts). Help & Support links here. */
const UserGuidesPage: React.FC = () => {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;

  return (
    <Box sx={{ width: "100%", height: "100%", backgroundColor: "#FAFAFA", display: "flex", flexDirection: "column" }}>
      <PageHeader title={language === "tl" ? "Mga Gabay" : "User Guides"} onBack={() => navigate(from ?? "/settings")} />
      <Box className="hide-scrollbar" sx={{ flexGrow: 1, overflowY: "auto", p: 2.5, pb: "calc(var(--safe-area-bottom, 0px) + 24px)" }}>
        <UserGuideBrowser categories={PASSENGER_HELP.guideCategories} language={language === "tl" ? "tl" : "en"} />
      </Box>
    </Box>
  );
};

export default UserGuidesPage;
