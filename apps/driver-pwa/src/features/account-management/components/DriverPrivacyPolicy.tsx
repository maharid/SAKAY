import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Typography,
  Collapse,
} from '@mui/material';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';

import PageHeader from '../../../common/components/PageHeader';
import PrimaryButton from '../../../common/components/PrimaryButton';
import { useLanguage } from '../../../utils/LanguageContext';
import { acceptPrivacyNotice, activateWithKeyboard, privacyNoticeExtraItems } from '@sakay/shared';
import { supabase } from '../../../services/supabaseClient';

interface AccordionItem {
  id: string;
  title: string;
  desc: string;
}

export const DriverPrivacyPolicy: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { language, t } = useLanguage();

  const state = location.state as {
    phone?: string;
    driverName?: string;
    fromRegistration?: boolean;
  } | undefined;
  const isFromRegistration = Boolean(state?.fromRegistration);

  const isTagalog = language === 'tl';
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const toggleAccordion = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const tagalogItems: AccordionItem[] = [
    {
      id: 'A',
      title: 'A. Personal na Impormasyon',
      desc: 'Pangalan, petsa ng kapanganakan, numero ng mobile, password, at profile photo.',
    },
    {
      id: 'B',
      title: 'B. Mga Dokumento para sa Beripikasyon',
      desc: "Larawan ng Driver's License (harap at likod), Franchise/MTOP permit, at traysikel kasama ang Body No. Binabasa ang iyong lisensya ng Tesseract, isang text-recognition software na tumatakbo sa sarili mong phone. Ang larawan ng iyong MTOP ay ipinapadala sa pamamagitan ng server ng SAKAY sa Gemini API ng Google upang mabasa; kung hindi ito gumana, sa phone mo ito binabasa. Sinusuri at itinatama mo ang mga detalye bago mo ipasa.",
    },
    {
      id: 'C',
      title: 'C. Lokasyon (GPS Data)',
      desc: 'Real-time na lokasyon habang naka-Online o may aktibong biyahe upang masubaybayan ang ruta at kaligtasan.',
    },
    {
      id: 'D',
      title: 'D. Impormasyon sa Biyahe',
      desc: 'Pickup at drop-off coordinates, distansya, taripa ng pamasahe, timestamps, at completion status.',
    },
    {
      id: 'E',
      title: 'E. Device at System Data',
      desc: 'Mga tala ng pag-login at ng oras na naka-Online/Offline ka, at kung pinapayagan mo ang location, para sa proteksyon laban sa pandaraya at maling paggamit ng account. Hindi kinokolekta ang model ng device o operating system.',
    },
  ];

  const englishItems: AccordionItem[] = [
    {
      id: 'A',
      title: 'A. Personal Information',
      desc: 'Name, birth date, mobile number, password, and profile photo.',
    },
    {
      id: 'B',
      title: 'B. Verification Documents',
      desc: "Photos of your Driver's License (front and back), Franchise/MTOP permit, and tricycle with its Body No. Your license is read by Tesseract text-recognition software that runs on your own phone. Your MTOP photo is sent through SAKAY's server to Google's Gemini API to be read; if that does not work, it is read on your phone. You check and correct the details before you submit them.",
    },
    {
      id: 'C',
      title: 'C. Location (GPS Data)',
      desc: 'Real-time GPS telemetry while Online or executing a dispatch to monitor passenger route safety.',
    },
    {
      id: 'D',
      title: 'D. Trip Information',
      desc: 'Pickup and drop-off coordinates, route distance in kilometers, calculated fare, timestamps, and status.',
    },
    {
      id: 'E',
      title: 'E. Device and System Data',
      desc: 'Sign-in records, the times you are Online and Offline, and whether location is allowed, to protect against fraud and account misuse. The device model and operating system are not collected.',
    },
  ];

  const accordionItems = [...(isTagalog ? tagalogItems : englishItems), ...privacyNoticeExtraItems('driver', isTagalog ? 'tl' : 'en')];

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        backgroundColor: '#FFFFFF',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <PageHeader
        title={isTagalog ? 'Patakaran sa Privacy' : 'Privacy Policy'}
        onBack={() => navigate(-1)}
      />

      {/* Scrollable Content */}
      <Box
        sx={{
          flex: 1,
          overflowY: 'auto',
          '& > *': { flexShrink: 0 },
          padding: '16px 24px calc(var(--safe-area-bottom) + 24px) 24px',
          display: 'flex',
          flexDirection: 'column',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          '&::-webkit-scrollbar': {
            display: 'none',
          },
        }}
      >
        {/* Title & Last Updated */}
        <Typography
          sx={{
            fontSize: '24px',
            fontWeight: 700,
            color: '#0F172A',
            lineHeight: 1.2,
            letterSpacing: '-0.5px',
            mb: 0.5,
          }}
        >
          {t.privacyTitle}
        </Typography>
        <Typography
          sx={{
            fontSize: '13px',
            color: '#64748B',
            fontWeight: 500,
            mb: 1.75,
          }}
        >
          {t.lastUpdatedPrivacy}
        </Typography>

        {/* Intro */}
        <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.6, mb: 2.5 }}>
          {isTagalog
            ? 'Mahalaga sa amin ang iyong privacy. Ipinapaliwanag ng patakarang ito kung paano kinokolekta, ginagamit, iniimbak, at pinoprotektahan ng SAKAY ang iyong impormasyon.'
            : 'Your privacy matters to us. This policy explains what information SAKAY collects from you as a driver, how it is used, stored, and protected.'}
        </Typography>

        {isTagalog ? (
          /* TAGALOG PRIVACY POLICY */
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
            {/* Section 1 with Accordions */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                1. Pagtanggap sa mga Tuntunin
              </Typography>
              <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.6, mb: 1.5 }}>
                Upang gumana ang SAKAY, kinokolekta at ginagamit namin ang mga sumusunod:
              </Typography>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {accordionItems.map((item) => {
                  const isOpen = expandedId === item.id;
                  return (
                    <Box
                      key={item.id}
                      sx={{
                        borderRadius: '12px',
                        backgroundColor: isOpen ? '#FFF7ED' : '#F8FAFC',
                        border: isOpen ? '1px solid #FFEDD5' : '1px solid #E2E8F0',
                        overflow: 'hidden',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <Box
                        role="button"
                        tabIndex={0}
                        onKeyDown={activateWithKeyboard}
                        aria-expanded={isOpen}
                        onClick={() => toggleAccordion(item.id)}
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          px: 2,
                          py: 1.5,
                          cursor: 'pointer',
                        }}
                      >
                        <Typography sx={{ fontSize: '14px', fontWeight: 600, color: '#334155' }}>
                          {item.title}
                        </Typography>
                        {isOpen ? (
                          <KeyboardArrowUpIcon sx={{ fontSize: 18, color: '#FF6600' }} />
                        ) : (
                          <KeyboardArrowDownIcon sx={{ fontSize: 18, color: '#64748B' }} />
                        )}
                      </Box>
                      <Collapse in={isOpen}>
                        <Box sx={{ px: 2, pb: 1.5, pt: 0 }}>
                          <Typography sx={{ fontSize: '13px', color: '#64748B', lineHeight: 1.6 }}>
                            {item.desc}
                          </Typography>
                        </Box>
                      </Collapse>
                    </Box>
                  );
                })}
              </Box>
            </Box>

            {/* Section 2 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                2. Paano Namin Ginagamit ang Iyong Impormasyon
              </Typography>
              <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.6, mb: 1 }}>
                Ginagamit namin ang iyong impormasyon upang:
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5, color: '#475569', fontSize: '13px', lineHeight: 1.6 }}>
                <li>I-verify ang iyong account</li>
                <li>Tanggapin at pamahalaan ang booking</li>
                <li>Magbigay ng real-time na lokasyon sa pasahero at FEDOTRIP</li>
                <li>Kalkulahin ang pamasahe</li>
                <li>Mag-record ng biyahe at kita</li>
                <li>Imbestigahan ang mga reklamo</li>
                <li>Pigilan ang panloloko at maling paggamit ng sistema</li>
                <li>Sumunod sa mga regulasyon ng FEDOTRIP</li>
              </Box>
            </Box>

            {/* Section 3 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                3. Paggamit ng Lokasyon
              </Typography>
              <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.6, mb: 1 }}>
                Ginagamit ang iyong lokasyon para sa:
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5, color: '#475569', fontSize: '13px', lineHeight: 1.6 }}>
                <li>Pagpapadala ng booking</li>
                <li>Pag-track ng biyahe</li>
                <li>Pag-monitor ng CPSD</li>
                <li>Kaligtasan ng pasahero at drayber</li>
              </Box>
              <Typography sx={{ fontSize: '13px', color: '#64748B', lineHeight: 1.6, mt: 1 }}>
                Ang GPS route data ay iniimbak nang hanggang <strong>90 araw</strong>, maliban kung kailangan para sa imbestigasyon.
              </Typography>
            </Box>

            {/* Section 4 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                4. Pagbabahagi ng Impormasyon
              </Typography>
              <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                Makikita ng iyong TODA Administrator at ng mga LGU Administrator ang iyong aplikasyon, mga dokumento at mga tala. Ang pasahero ng biyahe mo ay nakakakita ng iyong pangalan, larawan, numero ng mobile, TODA, body (franchise) number at plaka. Ang mga nagpapanatili ng SAKAY ay may access sa nakaimbak na datos para sa teknikal na suporta. Hindi namin ibinebenta ang iyong impormasyon sa mga third party.
              </Typography>
            </Box>

            {/* Section 5 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                5. Pag-iimbak at Pagtanggal ng Data
              </Typography>
              <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                Ang iyong mga detalye at larawan ay nakaimbak sa database at pribadong file storage ng SAKAY sa Supabase, isang cloud service. Habang nagrerehistro ka, may kopya rin ng iyong mga larawan at ng mga detalyeng nabasa mula rito sa storage ng app sa iyong phone hanggang matapos mo ang rehistrasyon o burahin ang data ng app. Nasa item G kung kailan nakatakdang burahin ang mga tala at larawan; nasa item I kung paano humiling ng mas maagang pagbura.
              </Typography>
            </Box>

            {/* Section 6 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                6. Ang Iyong mga Karapatan
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5, color: '#475569', fontSize: '13px', lineHeight: 1.6 }}>
                <li>Malaman kung anong impormasyon ang hawak namin tungkol sa iyo</li>
                <li>Humiling ng kopya ng iyong personal na data</li>
                <li>Hilingin na itama ang mali o lumang detalye</li>
                <li>Humiling ng pagbura alinsunod sa Data Privacy Act ng 2012 (RA 10173)</li>
              </Box>
            </Box>

            {/* Section 7 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                7. Seguridad ng Data
              </Typography>
              <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                Pribado ang mga nakaimbak na larawan ng dokumento: binubuksan ang mga ito sa pamamagitan ng pansamantalang signed link na ikaw, ang Administrator ng iyong TODA at ang mga LGU Administrator lamang ang makagagawa. HTTPS ang koneksyon ng app sa SAKAY.
              </Typography>
            </Box>

            {/* Section 8 & 9 */}
            <Box sx={{ mb: 2 }}>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                8. Pakikipag-ugnayan
              </Typography>
              <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                Para sa mga katanungan tungkol sa iyong data, makipag-ugnayan sa iyong TODA Administrator o sa Calapan City LGU Transport Board.
              </Typography>
            </Box>
          </Box>
        ) : (
          /* ENGLISH PRIVACY POLICY */
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
            {/* Section 1 with Accordions */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                1. Information We Collect
              </Typography>
              <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.6, mb: 1.5 }}>
                To operate SAKAY and ensure passenger safety, we collect and use the following. Items F to I say why, for how long, with whom it is shared, and what your rights are:
              </Typography>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {accordionItems.map((item) => {
                  const isOpen = expandedId === item.id;
                  return (
                    <Box
                      key={item.id}
                      sx={{
                        borderRadius: '12px',
                        backgroundColor: isOpen ? '#FFF7ED' : '#F8FAFC',
                        border: isOpen ? '1px solid #FFEDD5' : '1px solid #E2E8F0',
                        overflow: 'hidden',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      <Box
                        role="button"
                        tabIndex={0}
                        onKeyDown={activateWithKeyboard}
                        aria-expanded={isOpen}
                        onClick={() => toggleAccordion(item.id)}
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          px: 2,
                          py: 1.5,
                          cursor: 'pointer',
                        }}
                      >
                        <Typography sx={{ fontSize: '14px', fontWeight: 600, color: '#334155' }}>
                          {item.title}
                        </Typography>
                        {isOpen ? (
                          <KeyboardArrowUpIcon sx={{ fontSize: 18, color: '#FF6600' }} />
                        ) : (
                          <KeyboardArrowDownIcon sx={{ fontSize: 18, color: '#64748B' }} />
                        )}
                      </Box>
                      <Collapse in={isOpen}>
                        <Box sx={{ px: 2, pb: 1.5, pt: 0 }}>
                          <Typography sx={{ fontSize: '13px', color: '#64748B', lineHeight: 1.6 }}>
                            {item.desc}
                          </Typography>
                        </Box>
                      </Collapse>
                    </Box>
                  );
                })}
              </Box>
            </Box>

            {/* Section 2 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                2. How We Use Your Information
              </Typography>
              <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.6, mb: 1 }}>
                We process your data to:
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5, color: '#475569', fontSize: '13px', lineHeight: 1.6 }}>
                <li>Verify your identity and credential eligibility</li>
                <li>Match you with relevant TODA passenger dispatches</li>
                <li>Calculate exact fares under city regulations</li>
                <li>Monitor live rides for safety and dispute resolution</li>
                <li>Record earnings summaries and historical trip logs</li>
                <li>Investigate submitted complaints or strike appeals</li>
                <li>Prevent unauthorized vehicle substitution and abuse</li>
                <li>Ensure compliance with LGU Transport Board rules</li>
              </Box>
            </Box>

            {/* Section 3 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                3. How We Use Location
              </Typography>
              <Typography sx={{ fontSize: '14px', color: '#475569', lineHeight: 1.6, mb: 1 }}>
                Location (GPS) is required for:
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5, color: '#475569', fontSize: '13px', lineHeight: 1.6 }}>
                <li>Dispatching nearby trip requests</li>
                <li>Tracking route progress in real time</li>
                <li>Monitoring CPSD compliance and security</li>
                <li>Protecting both commuters and drivers</li>
              </Box>
              <Typography sx={{ fontSize: '13px', color: '#64748B', lineHeight: 1.6, mt: 1 }}>
                GPS route telemetry is retained for up to <strong>90 days</strong>, unless required for ongoing investigations.
              </Typography>
            </Box>

            {/* Section 4 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                4. Sharing Your Information
              </Typography>
              <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                Your TODA Administrator and the LGU Administrators can see your application, documents and records. The passenger of your trip sees your name, photo, mobile number, TODA, body (franchise) number and plate. The people who maintain SAKAY can access the stored data for technical support. We never sell your data to third parties.
              </Typography>
            </Box>

            {/* Section 5 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                5. Data Storage and Deletion
              </Typography>
              <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                Your details and photos are kept in SAKAY's database and private file storage on Supabase, a cloud service. While you are registering, a copy of your photos and the details read from them is also kept in the app's storage on your phone until you finish registration or clear the app's data. Item G says when records and photos are due for deletion; item I says how to ask for earlier deletion.
              </Typography>
            </Box>

            {/* Section 6 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                6. Your Rights
              </Typography>
              <Box component="ul" sx={{ m: 0, pl: 2.5, color: '#475569', fontSize: '13px', lineHeight: 1.6 }}>
                <li>Access personal information on file</li>
                <li>Request copies of historical account data</li>
                <li>Request corrections of inaccurate records</li>
                <li>Request data deletion under the Data Privacy Act of 2012 (RA 10173)</li>
              </Box>
            </Box>

            {/* Section 7 */}
            <Box>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                7. Data Security
              </Typography>
              <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                Stored document photos are private: they are opened through temporary signed links that only you, the Administrator of your TODA and the LGU Administrators can create. The app connects to SAKAY over HTTPS.
              </Typography>
            </Box>

            {/* Section 8 & 9 */}
            <Box sx={{ mb: 2 }}>
              <Typography sx={{ fontSize: '15px', fontWeight: 700, color: '#0F172A', mb: 0.75 }}>
                8. Contact
              </Typography>
              <Typography sx={{ fontSize: '13px', color: '#475569', lineHeight: 1.6 }}>
                For questions regarding your privacy rights, contact your TODA Administrator or the Calapan City LGU Transport Board.
              </Typography>
            </Box>
          </Box>
        )}
      </Box>

      {/* Pinned Bottom Action Bar for Registration */}
      {isFromRegistration && (
        <Box
          sx={{
            padding: '12px 24px calc(var(--safe-area-bottom) + 16px) 24px',
            backgroundColor: '#FFFFFF',
            borderTop: '1px solid #F1F5F9',
            flexShrink: 0,
            zIndex: 30,
          }}
        >
          <Typography sx={{ fontSize: '12px', color: '#475569', lineHeight: 1.5, mb: 1.25, textAlign: 'center' }}>
            {isTagalog
              ? 'Sa pagpindot ng Sumasang-ayon Ako, kinukumpirma mong nabasa mo ang patakarang ito at pumapayag kang iproseso ng SAKAY ang iyong personal na impormasyon at mga larawan ng dokumento ayon sa nakasaad, kasama ang pagpapadala ng larawan ng iyong MTOP sa Gemini API ng Google.'
              : "By tapping I Agree, you confirm that you have read this policy and you consent to SAKAY processing your personal information and document photos as it describes, including sending your MTOP photo to Google's Gemini API."}
          </Typography>
          <PrimaryButton
            onClick={async () => {
              // RA 10173: the notice version the driver accepted is recorded (now if the account row exists, otherwise when the first document is saved)
              await acceptPrivacyNotice((fn, args) => supabase.rpc(fn, args));
              navigate('/driver/prepare-documents', {
                replace: true,
                state: {
                  ...state,
                },
              });
            }}
            fullWidth
            sx={{
              height: '56px',
              borderRadius: '16px',
              fontSize: '16px',
              fontWeight: 700,
              backgroundColor: '#FF6600',
              boxShadow: 'none',
              '&:hover': { backgroundColor: '#E65C00', boxShadow: 'none' },
            }}
          >
            {isTagalog ? 'Sumasang-ayon Ako' : 'I Agree'}
          </PrimaryButton>
        </Box>
      )}
    </Box>
  );
};

export default DriverPrivacyPolicy;
