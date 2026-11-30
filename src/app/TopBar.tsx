import { Icon } from '../components/Icon';
import { Link } from './router';
import { Wordmark } from './Wordmark';

/** Mobile only (hidden from 768px up, where the sidebar takes over). */
export function TopBar({ showBack }: { showBack: boolean }) {
  return (
    <header className="topbar">
      <div className="topbar__start">
        {showBack ? (
          <Link to="/" className="icon-btn" aria-label="Back to Dashboard">
            <Icon name="back" />
          </Link>
        ) : null}
        <Wordmark />
      </div>
    </header>
  );
}
