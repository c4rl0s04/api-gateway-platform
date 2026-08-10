import { LabRevisionWorkspace } from '@/components/lab-revision-workspace';

export default function NewLabRevisionPage({
  params,
  searchParams,
}: {
  params: { proxyId: string };
  searchParams?: { sourceRevision?: string };
}) {
  const sourceRevision = Number(searchParams?.sourceRevision);
  return (
    <LabRevisionWorkspace
      proxyId={params.proxyId}
      initialSourceRevision={Number.isInteger(sourceRevision) && sourceRevision > 0
        ? sourceRevision
        : undefined}
    />
  );
}
