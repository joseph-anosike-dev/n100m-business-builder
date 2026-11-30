export function PageHeader({
  title,
  description,
  eyebrow,
}: {
  title: string;
  description?: string;
  /** Small uppercase label above the title. */
  eyebrow?: string;
}) {
  return (
    <header className="page-header">
      {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
      <h1 className="page-header__title">{title}</h1>
      {description ? <p className="page-header__desc">{description}</p> : null}
    </header>
  );
}
