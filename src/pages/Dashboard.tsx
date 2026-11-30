import { Icon } from '../components/Icon';
import { PageHeader } from '../components/PageHeader';
import { Link } from '../app/router';
import { getModule, type ModuleId } from '../app/navigation';
import { useBackupReminder } from '../backup/useBackupReminder';
import { useDiscoveryStatus } from '../workbooks/useDiscoveryStatus';
import { BackupReminderCard } from './BackupReminderCard';
import { DiscoveryCard } from './DiscoveryCard';
import { JourneyStrip } from './JourneyStrip';

const JUMP_TO: ModuleId[] = ['offers', 'leads', 'models', 'roadmap', 'business', 'library'];

export function Dashboard() {
  const discovery = useDiscoveryStatus();
  const backupReminder = useBackupReminder();
  return (
    <div className="page">
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        description="Where your business stands and what to do next."
      />

      <div className="dash">
        <JourneyStrip load={discovery} />

        <div className="dash__discovery">
          <DiscoveryCard load={discovery} />
        </div>

        <div className="dash__side">
          <section className="panel" aria-labelledby="recommended-title">
            <h2 id="recommended-title" className="eyebrow">
              Recommended next
            </h2>
            <p className="muted">
              Finish Business Discovery and your next step shows up here.
            </p>
          </section>
          <section className="panel" aria-labelledby="continue-title">
            <h2 id="continue-title" className="eyebrow">
              Continue where you left off
            </h2>
            <p className="muted">Nothing in progress yet. Work you start appears here.</p>
          </section>
        </div>

        <div className="dash__backup">
          <BackupReminderCard reminder={backupReminder} />
        </div>
      </div>

      <section aria-labelledby="jump-title" className="jump">
        <h2 id="jump-title" className="eyebrow">
          Jump to
        </h2>
        <ul className="jump__list">
          {JUMP_TO.map((id) => {
            const mod = getModule(id);
            return (
              <li key={id}>
                <Link to={mod.path} className="jump__link">
                  <Icon name={mod.icon} />
                  <span className="jump__text">
                    <span className="jump__label">{mod.label}</span>
                    <span className="jump__desc">{mod.description}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
