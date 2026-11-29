import { Router } from './app/router';
import { AppShell } from './app/AppShell';
import { CurrencyProvider } from './settings/currency';
import { ThemeProvider } from './settings/theme';

export function App() {
  return (
    <ThemeProvider>
      <CurrencyProvider>
        <Router>
          <AppShell />
        </Router>
      </CurrencyProvider>
    </ThemeProvider>
  );
}
