import { Link, useRoute } from '../app/router';
import { PageHeader } from '../components/PageHeader';
import { PROFILE_ROUTE } from '../workbooks/profile';
import { START_ROUTE } from '../workbooks/startChoice';
import { WORKBOOKS } from '../workbooks/registry';
import { BusinessProfile } from './BusinessProfile';
import { DiscoveryStart } from './DiscoveryStart';
import { WorkbookPage } from './WorkbookPage';

/** /discovery lists workbooks; /discovery/start is the start choice (S10); /discovery/profile is the Business Profile; /discovery/<workbook-id> opens a workbook. */
export function Discovery() {
  const path = useRoute();
  const rest = path.replace(/^\/discovery\/?/, '');
  if (path === PROFILE_ROUTE) return <BusinessProfile />;
  if (path === START_ROUTE) return <DiscoveryStart />;
  if (rest !== '') return <WorkbookPage workbookId={decodeURIComponent(rest.split('/')[0])} />;

  return (
    <div className="page">
      <PageHeader
        title="Business Discovery"
        description="Find out where your business is today and where to start."
      />
      <p className="muted">
        Work through the workbooks below at your own pace. Your answers save on this device as you go, so you can
        leave and come back.
      </p>
      <p className="muted">
        <Link to={START_ROUTE}>Choose or change your starting point</Link> (starting from zero or an existing
        business).
      </p>
      {WORKBOOKS.map((w) => (
        <section key={w.id} className="card" aria-labelledby={`wb-card-${w.id}`}>
          <h2 id={`wb-card-${w.id}`} className="card__title">
            {w.title}
          </h2>
          <p className="muted">{w.description}</p>
          <div>
            <Link to={`/discovery/${w.id}`} className="btn btn--primary">
              Open workbook
            </Link>
          </div>
        </section>
      ))}
    </div>
  );
}
