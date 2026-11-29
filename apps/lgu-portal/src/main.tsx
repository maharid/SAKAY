import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import '@fontsource/poppins/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/poppins/latin-700.css';
import App from './App';
import { installBrowserLockdown } from '@sakay/shared';
import './styles/globals.css';

// Panel comment (D-P7): in a production build the developer-tools shortcuts and the right-click menu are blocked (a deterrent; see browserLockdown.ts).
installBrowserLockdown({ enabled: import.meta.env.PROD && import.meta.env.VITE_ALLOW_DEVTOOLS !== '1' });

const theme = createTheme({
  typography: {
    fontFamily: '"Poppins", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica Neue", Arial, sans-serif',
  },
  components: {
    MuiInputLabel: {
      styleOverrides: {
        root: {
          color: '#86868B',
          fontSize: '14px',
          transformOrigin: 'top left',
          transform: 'translate(14px, 16px) scale(1)',
          pointerEvents: 'none',
          '&.MuiInputLabel-shrink': {
            transform: 'translate(14px, 7px) scale(0.75)',
            fontWeight: 600,
          },
          '&.Mui-focused': {
            color: '#FF6600',
          },
        },
      },
    },
    MuiOutlinedInput: {
      defaultProps: {
        notched: false,
      },
      styleOverrides: {
        root: {
          borderRadius: '12px',
          backgroundColor: '#FFFFFF',
          fontSize: '14px',
          minHeight: '52px',
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: '#E5E5EA',
            borderWidth: '1.5px',
            '& legend': {
              display: 'none',
            },
          },
          '&:hover .MuiOutlinedInput-notchedOutline': {
            borderColor: '#C7C7CC',
          },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderColor: '#FF6600',
            borderWidth: '1.5px',
          },
          '&.Mui-focused': {
            boxShadow: '0 0 0 3px rgba(255, 102, 0, 0.12)',
          },
          // a multi-line field: the text area carries the inset (the box adds none), so its text starts at the same left edge as a one-line field
          '&.MuiInputBase-multiline': {
            padding: 0,
            alignItems: 'flex-start',
          },
          '&.MuiInputBase-multiline .MuiOutlinedInput-input': {
            padding: '18px 14px 12px !important',
          },
        },
        input: {
          paddingTop: '18px !important',
          paddingBottom: '4px !important',
          paddingLeft: '14px',
          fontSize: '14px',
        },
        notchedOutline: {
          // MUI lifts the outline by 5px (top: -5) to make room for the label gap (the legend). This theme hides the legend, so without this the orange
          // border sits 5px above the field while the focus ring (the box-shadow above) is drawn around the field itself: the glow looked off-centre on the
          // sign-in and registration pages (the signed-in pages already get top: 0 from densityTheme.ts; the TODA portal's theme has the same line).
          top: 0,
          '& legend': {
            display: 'none',
          },
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        variant: 'outlined',
        fullWidth: true,
      },
      styleOverrides: {
        root: {
          '& .MuiInputLabel-root': {
            color: '#86868B',
            fontSize: '14px',
            transformOrigin: 'top left',
            transform: 'translate(14px, 16px) scale(1)',
            pointerEvents: 'none',
            '&.MuiInputLabel-shrink': {
              transform: 'translate(14px, 7px) scale(0.75)',
              fontWeight: 600,
            },
            '&.Mui-focused': {
              color: '#FF6600',
            },
          },
          '& .MuiOutlinedInput-root': {
            borderRadius: '12px',
            backgroundColor: '#FFFFFF',
            fontSize: '14px',
            minHeight: '52px',
            '& .MuiOutlinedInput-notchedOutline': {
              borderColor: '#E5E5EA',
              borderWidth: '1.5px',
              '& legend': {
                display: 'none',
              },
            },
            '&:hover .MuiOutlinedInput-notchedOutline': {
              borderColor: '#C7C7CC',
            },
            '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
              borderColor: '#FF6600',
              borderWidth: '1.5px',
            },
            '&.Mui-focused': {
              boxShadow: '0 0 0 3px rgba(255, 102, 0, 0.12)',
            },
            '& .MuiOutlinedInput-input': {
              paddingTop: '18px !important',
              paddingBottom: '4px !important',
              paddingLeft: '14px',
              fontSize: '14px',
            },
            // a multi-line field: the text area carries the inset (the box adds none), so its text starts at the same left edge as a one-line field
            '&.MuiInputBase-multiline': {
              padding: 0,
              alignItems: 'flex-start',
            },
            '&.MuiInputBase-multiline .MuiOutlinedInput-input': {
              padding: '18px 14px 12px !important',
            },
          },
        },
      },
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider theme={theme}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>
);
