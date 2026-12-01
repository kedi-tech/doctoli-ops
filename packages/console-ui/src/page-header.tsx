/**
 * The heading block every page opens with.
 *
 * Extracted because the spacing above a list is the thing that drifts first
 * when screens are added one at a time, and a console whose pages start at
 * slightly different heights reads as broken before anyone can say why.
 */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-stack-lg gap-stack-md flex flex-wrap items-end justify-between">
      <div className="min-w-0">
        <h1 className="text-headline-lg text-on-surface">{title}</h1>
        {description && (
          <p className="text-body-md text-muted-foreground mt-1 max-w-2xl">{description}</p>
        )}
      </div>
      {actions && <div className="gap-stack-sm flex items-center">{actions}</div>}
    </div>
  );
}

/** The standard page frame: the container margin from the design system. */
export function Page({ children }: { children: React.ReactNode }) {
  return <div className="p-container-margin mx-auto w-full max-w-[1400px]">{children}</div>;
}
