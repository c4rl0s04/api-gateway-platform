'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  LoaderCircle,
  Rocket,
  RotateCcw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CreationStepNav } from '@/components/proxy-creation/creation-step-nav';
import { DefinitionStep } from '@/components/proxy-creation/definition-step';
import { RoutingStep } from '@/components/proxy-creation/routing-step';
import type {
  ApiProxyDetail,
  Environment,
  ProxyDeployment,
  ProxyRevisionDetail,
  ProxyRevisionSummary,
} from '@/lib/api-client';
import { labFetch } from '@/lib/lab-api';
import {
  applyOpenApiInspection,
  emptyProxyCreationDraft,
  hydrateGatewaySource,
  MAX_PROXY_SOURCE_BYTES,
  serializeGatewayConfiguration,
  sourceByteLength,
  validateRoutingDraft,
  type EditablePolicy,
  type OpenApiOperationDraft,
  type ProxyConfigurationValidation,
  type ProxyCreationDraft,
} from '@/lib/proxy-creation';
import {
  deployLabProxyRevision,
  importLabProxyRevision,
  listLabDeployments,
  loadLabRevisionSources,
  summarizeLabRevisionChanges,
  validateLabProxyConfiguration,
  waitForLabRuntimeSync,
  type LabRevisionImportResult,
} from '@/lib/lab-revisions';

interface LabRevisionWorkspaceProps {
  proxyId: string;
  initialSourceRevision?: number;
}

interface LabUpstream {
  id: string;
  name: string;
  kind: 'mock' | 'publicHttps';
  active: boolean;
}

type SourceMode = 'existing' | 'scratch';

const steps = ['Starting point', 'API definition', 'Routing & policies', 'Review', 'Deployment'];

function failureMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'The revision operation could not be completed.';
}

function upstreamId(value: string | null): string {
  return value?.match(/\/upstreams\/([^/?#]+)/u)?.[1] ?? '';
}

function RevisionReview({
  proxy,
  draft,
  previous,
  validation,
  gatewaySource,
  error,
}: {
  proxy: ApiProxyDetail;
  draft: ProxyCreationDraft;
  previous: ProxyCreationDraft | null;
  validation: ProxyConfigurationValidation;
  gatewaySource: string;
  error: string;
}) {
  const changes = summarizeLabRevisionChanges(previous, draft);
  const nextRevision = proxy._count.revisions + 1;
  return (
    <section className="creation-step" aria-labelledby="lab-revision-review-title">
      <header className="creation-step-heading">
        <h2 id="lab-revision-review-title">Commit revision {nextRevision}</h2>
        <p>This writes a new immutable snapshot. Existing revisions and active traffic remain unchanged until deployment.</p>
      </header>
      <dl className="creation-review-facts">
        <div><dt>Logical proxy</dt><dd>{proxy.name}</dd></div>
        <div><dt>Starting point</dt><dd>{previous ? 'Existing immutable revision' : 'Blank configuration'}</dd></div>
        <div><dt>Base path</dt><dd><code>{draft.basePath}</code></dd></div>
        <div><dt>OpenAPI</dt><dd>{draft.openapiVersion} · {draft.operations.length} operations</dd></div>
        <div><dt>Detected changes</dt><dd>{changes.total}</dd></div>
        <div><dt>Content hash</dt><dd><code>{validation.compiled?.contentHash}</code></dd></div>
      </dl>
      <div className="lab-revision-change-summary">
        <h3>Change summary</h3>
        {changes.total === 0 ? (
          <p>The normalized configuration matches the selected starting revision.</p>
        ) : (
          <ul>
            {changes.basePathChanged && <li><strong>Base path</strong><span>Public route changed</span></li>}
            {changes.defaultPipelineChanged && <li><strong>Default pipeline</strong><span>Policy configuration changed</span></li>}
            {changes.addedOperations.map(id => <li key={`added-${id}`}><strong>{id}</strong><span>Operation added</span></li>)}
            {changes.removedOperations.map(id => <li key={`removed-${id}`}><strong>{id}</strong><span>Operation removed</span></li>)}
            {changes.changedOperations.map(id => <li key={`changed-${id}`}><strong>{id}</strong><span>Route or policies changed</span></li>)}
          </ul>
        )}
      </div>
      <details className="gateway-source-review">
        <summary>Review normalized Gateway YAML</summary>
        <pre>{gatewaySource}</pre>
      </details>
      {error && <p className="creation-inline-error" role="alert" tabIndex={-1}>{error}</p>}
    </section>
  );
}

export function LabRevisionWorkspace({
  proxyId,
  initialSourceRevision,
}: LabRevisionWorkspaceProps) {
  const router = useRouter();
  const [proxy, setProxy] = useState<ApiProxyDetail | null>(null);
  const [revisions, setRevisions] = useState<ProxyRevisionSummary[]>([]);
  const [deployments, setDeployments] = useState<ProxyDeployment[]>([]);
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [upstreams, setUpstreams] = useState<LabUpstream[]>([]);
  const [sourceMode, setSourceMode] = useState<SourceMode>('existing');
  const [sourceRevisionNumber, setSourceRevisionNumber] = useState<number | null>(initialSourceRevision ?? null);
  const [draft, setDraft] = useState<ProxyCreationDraft>(() => emptyProxyCreationDraft());
  const [previousDraft, setPreviousDraft] = useState<ProxyCreationDraft | null>(null);
  const [pendingGateway, setPendingGateway] = useState<{ source: string; filename: string } | null>(null);
  const [gatewayImportName, setGatewayImportName] = useState('');
  const [validation, setValidation] = useState<ProxyConfigurationValidation | null>(null);
  const [validatedGatewaySource, setValidatedGatewaySource] = useState('');
  const [createdRevision, setCreatedRevision] = useState<LabRevisionImportResult | null>(null);
  const [environmentId, setEnvironmentId] = useState('');
  const [upstreamIdValue, setUpstreamIdValue] = useState('');
  const [runtimeState, setRuntimeState] = useState<'idle' | 'queued' | 'applied'>('idle');
  const [step, setStep] = useState(0);
  const [highestStep, setHighestStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');

  const loadInventory = useCallback(async () => {
    const [nextProxy, nextRevisions, nextDeployments, nextEnvironments, nextUpstreams] = await Promise.all([
      labFetch<ApiProxyDetail>(`proxies/${proxyId}`),
      labFetch<ProxyRevisionSummary[]>(`proxies/${proxyId}/revisions`),
      listLabDeployments(proxyId),
      labFetch<Environment[]>('environments'),
      labFetch<LabUpstream[]>('upstreams'),
    ]);
    setProxy(nextProxy);
    setRevisions(nextRevisions);
    setDeployments(nextDeployments);
    setEnvironments(nextEnvironments.filter(environment => environment.stage === 'qual'));
    setUpstreams(nextUpstreams.filter(upstream => upstream.active));
    const activeDeployment = nextDeployments.find(deployment => deployment.status === 'active');
    const preferredRevision = initialSourceRevision
      ?? activeDeployment?.revision.revisionNumber
      ?? nextRevisions[0]?.revisionNumber
      ?? null;
    setSourceRevisionNumber(current => current ?? preferredRevision);
    setEnvironmentId(current => current || activeDeployment?.environmentId || nextEnvironments[0]?.id || '');
    setUpstreamIdValue(current => current || upstreamId(activeDeployment?.upstreamBaseUrl ?? null) || nextUpstreams[0]?.id || '');
  }, [initialSourceRevision, proxyId]);

  useEffect(() => {
    void loadInventory().catch(cause => setError(failureMessage(cause))).finally(() => setLoading(false));
  }, [loadInventory]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const updateDraft = useCallback((update: (current: ProxyCreationDraft) => ProxyCreationDraft) => {
    setDraft(current => update(current));
    setDirty(true);
    setValidation(null);
    setValidatedGatewaySource('');
    setError('');
  }, []);

  function advance(next: number) {
    setStep(next);
    setHighestStep(current => Math.max(current, next));
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function beginDraft() {
    if (!proxy) return;
    setBusy(true);
    setError('');
    try {
      if (sourceMode === 'scratch') {
        const next = emptyProxyCreationDraft();
        next.organizationId = proxy.organizationId;
        next.name = proxy.name;
        setDraft(next);
        setPreviousDraft(null);
        setGatewayImportName('');
      } else {
        if (sourceRevisionNumber === null) throw new Error('Select a starting revision.');
        const [detail, sources] = await Promise.all([
          labFetch<ProxyRevisionDetail>(`proxies/${proxyId}/revisions/${sourceRevisionNumber}`),
          loadLabRevisionSources(proxyId, sourceRevisionNumber),
        ]);
        const parsed = await validateLabProxyConfiguration(sources.openapi);
        let next = emptyProxyCreationDraft();
        next.organizationId = proxy.organizationId;
        next.name = proxy.name;
        next.openapiSource = sources.openapi;
        next.openapiSourceName = `revision-${sourceRevisionNumber}-openapi.yaml`;
        next = applyOpenApiInspection(next, parsed.openapi);
        next = hydrateGatewaySource(next, sources.gateway);
        next.warnings = detail.warnings ?? next.warnings;
        setDraft(next);
        setPreviousDraft(structuredClone(next));
        setGatewayImportName(`Revision ${sourceRevisionNumber} Gateway YAML`);
      }
      setDirty(false);
      advance(1);
    } catch (cause) {
      setError(failureMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function continueFlow() {
    if (step === 0) {
      await beginDraft();
      return;
    }
    if (step === 1) {
      if (!draft.openapiSource.trim()) {
        setError('Provide an OpenAPI document before continuing.');
        return;
      }
      if (sourceByteLength(draft.openapiSource) > MAX_PROXY_SOURCE_BYTES) {
        setError('The OpenAPI source exceeds the 5 MiB limit.');
        return;
      }
      setBusy(true);
      try {
        const parsed = await validateLabProxyConfiguration(
          draft.openapiSource,
          pendingGateway?.source,
        );
        let next = applyOpenApiInspection(draft, parsed.openapi);
        if (pendingGateway) {
          next = hydrateGatewaySource(next, pendingGateway.source);
          setGatewayImportName(`${pendingGateway.filename} · imported`);
          setPendingGateway(null);
        }
        setDraft(next);
        advance(2);
      } catch (cause) {
        setError(failureMessage(cause));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (step === 2) {
      const local = validateRoutingDraft(draft);
      if (!local.valid) {
        setError(local.errors.join(' '));
        return;
      }
      const gatewaySource = serializeGatewayConfiguration(draft);
      setBusy(true);
      try {
        const result = await validateLabProxyConfiguration(draft.openapiSource, gatewaySource);
        if (!result.compiled) throw new Error('Gateway configuration did not compile.');
        setValidation(result);
        setValidatedGatewaySource(gatewaySource);
        advance(3);
      } catch (cause) {
        setError(failureMessage(cause));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (step === 3) {
      const gatewaySource = serializeGatewayConfiguration(draft);
      if (!validation?.compiled || gatewaySource !== validatedGatewaySource) {
        setError('The configuration changed after validation. Validate routing again.');
        return;
      }
      setBusy(true);
      try {
        const result = await importLabProxyRevision(
          proxyId,
          draft.openapiSource,
          validatedGatewaySource,
        );
        setCreatedRevision(result);
        setDirty(false);
        await loadInventory();
        advance(4);
      } catch (cause) {
        setError(failureMessage(cause));
      } finally {
        setBusy(false);
      }
    }
  }

  async function deploy() {
    if (!createdRevision || !environmentId || !upstreamIdValue) return;
    let committed = false;
    setBusy(true);
    setError('');
    try {
      const result = await deployLabProxyRevision({
        proxyId,
        revisionNumber: createdRevision.revisionNumber,
        environmentId,
        upstreamId: upstreamIdValue,
      });
      committed = true;
      setRuntimeState(result.runtimeSync.state);
      await loadInventory();
      await waitForLabRuntimeSync(result.runtimeSync.version);
      setRuntimeState('applied');
    } catch (cause) {
      setError(committed
        ? `Deployment is committed, but runtime confirmation is still pending. ${failureMessage(cause)}`
        : failureMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (dirty && !window.confirm('Discard this revision draft? The existing revision will remain unchanged.')) return;
    router.push('/lab');
  }

  const selectedEnvironment = environments.find(item => item.id === environmentId);
  const selectedUpstream = upstreams.find(item => item.id === upstreamIdValue);

  if (loading) return <div className="proxy-creation-loading"><div /><div /></div>;
  if (!proxy) return <div className="proxy-creation-empty"><GitBranch /><h1>Revision editor unavailable</h1><p>{error || 'This proxy is not available in your active lab.'}</p><Link className="secondary-command" href="/lab">Return to lab</Link></div>;

  return (
    <div className="proxy-creation-page lab-revision-page">
      <header className="proxy-creation-header">
        <div><span className="section-kicker">{proxy.name}</span><h1>Create revision</h1><p>Build a new immutable configuration from a previous revision or a blank OpenAPI contract.</p></div>
        <button className="creation-cancel-command" type="button" onClick={close}><X />Close</button>
      </header>
      <div className="proxy-creation-shell">
        <CreationStepNav currentStep={step} highestStep={highestStep} onSelect={next => next <= highestStep && setStep(next)} steps={steps} />
        <form className="creation-workspace" onSubmit={event => { event.preventDefault(); void continueFlow(); }}>
          {step === 0 && (
            <section className="creation-step" aria-labelledby="revision-source-title">
              <header className="creation-step-heading"><h2 id="revision-source-title">Choose a starting point</h2><p>A previous revision is copied into this draft. Its persisted source and deployment history remain untouched.</p></header>
              <div className="lab-revision-source-options">
                <label data-selected={sourceMode === 'existing'}><input type="radio" name="source-mode" checked={sourceMode === 'existing'} onChange={() => setSourceMode('existing')} /><GitBranch /><span><strong>Existing revision</strong><small>Preserve its OpenAPI, routes, targets and policies as an editable starting point.</small></span></label>
                <label data-selected={sourceMode === 'scratch'}><input type="radio" name="source-mode" checked={sourceMode === 'scratch'} onChange={() => setSourceMode('scratch')} /><RotateCcw /><span><strong>Start from scratch</strong><small>Provide a complete new OpenAPI contract and configure every route.</small></span></label>
              </div>
              {sourceMode === 'existing' && (
                <label className="field lab-revision-source-select"><span>Source revision</span><select value={sourceRevisionNumber ?? ''} onChange={event => setSourceRevisionNumber(Number(event.target.value))}>{revisions.map(revision => <option key={revision.id} value={revision.revisionNumber}>Revision {revision.revisionNumber} · {revision.basePath}</option>)}</select><small>The source is read-only. Saving always creates revision {proxy._count.revisions + 1}.</small></label>
              )}
              {error && <p className="creation-inline-error" role="alert">{error}</p>}
            </section>
          )}
          {step === 1 && (
            <DefinitionStep
              openapiSource={draft.openapiSource}
              openapiSourceName={draft.openapiSourceName}
              gatewayImportName={gatewayImportName}
              error={error}
              onOpenApiChange={(source, filename) => updateDraft(current => ({ ...current, openapiSource: source, openapiSourceName: filename, openapiVersion: '', openapiTitle: null }))}
              onGatewayImport={(source, filename) => { setPendingGateway({ source, filename }); setGatewayImportName(filename); setDirty(true); setError(''); }}
            />
          )}
          {step === 2 && (
            <RoutingStep
              draft={draft}
              error={error}
              onBasePathChange={basePath => updateDraft(current => ({ ...current, basePath }))}
              onDefaultPoliciesChange={(defaultPolicies: EditablePolicy[]) => updateDraft(current => ({ ...current, defaultPolicies }))}
              onOperationChange={(operation: OpenApiOperationDraft) => updateDraft(current => ({ ...current, operations: current.operations.map(candidate => candidate.operationId === operation.operationId ? operation : candidate) }))}
            />
          )}
          {step === 3 && validation && <RevisionReview proxy={proxy} draft={draft} previous={previousDraft} validation={validation} gatewaySource={validatedGatewaySource} error={error} />}
          {step === 4 && createdRevision && (
            <section className="creation-step lab-revision-deployment" aria-labelledby="revision-deployment-title">
              <header className="creation-step-heading"><h2 id="revision-deployment-title">Deploy revision {createdRevision.revisionNumber}</h2><p>The revision now exists independently. Deploy it to replace the active revision in one Lab environment, or leave traffic unchanged.</p></header>
              <div className="lab-revision-created"><CheckCircle2 /><div><strong>Immutable revision created</strong><span>{createdRevision.contentHash?.slice(0, 20) ?? 'Persisted successfully'}</span></div></div>
              <div className="creation-field-grid">
                <label className="field"><span>Qual environment</span><select value={environmentId} onChange={event => setEnvironmentId(event.target.value)}>{environments.map(environment => <option key={environment.id} value={environment.id}>{environment.region.toUpperCase()} · QUAL</option>)}</select></label>
                <label className="field"><span>Upstream</span><select value={upstreamIdValue} onChange={event => setUpstreamIdValue(event.target.value)}>{upstreams.map(upstream => <option key={upstream.id} value={upstream.id}>{upstream.name} · {upstream.kind}</option>)}</select></label>
              </div>
              <dl className="lab-deployment-preview"><div><dt>Environment</dt><dd>{selectedEnvironment?.region.toUpperCase() ?? 'Not selected'}</dd></div><div><dt>Upstream</dt><dd>{selectedUpstream?.name ?? 'Not selected'}</dd></div><div><dt>Runtime</dt><dd>{runtimeState === 'idle' ? 'Unchanged' : runtimeState}</dd></div></dl>
              {runtimeState === 'applied' && <div className="alert success">Revision {createdRevision.revisionNumber} is now the active Lab deployment.</div>}
              {error && <p className="creation-inline-error" role="alert">{error}</p>}
            </section>
          )}
          <footer className="creation-footer">
            <span>{step < 3 ? 'The selected source revision remains immutable.' : step === 3 ? 'Importing does not change active traffic.' : 'Deployment uses the existing hot-reload pipeline.'}</span>
            <div>
              {step > 0 && step < 4 && <button className="secondary-command" type="button" disabled={busy} onClick={() => setStep(step - 1)}>Back</button>}
              {step < 4 && <button className="primary-command" type="submit" disabled={busy}>{busy ? <><LoaderCircle className="is-spinning" />Working</> : step === 3 ? <>Create revision<GitBranch /></> : <>Continue<ArrowRight /></>}</button>}
              {step === 4 && runtimeState !== 'applied' && <button className="secondary-command" type="button" disabled={busy} onClick={close}>Finish without deployment</button>}
              {step === 4 && runtimeState !== 'applied' && <button className="primary-command" type="button" disabled={busy || !environmentId || !upstreamIdValue} onClick={() => void deploy()}>{busy ? <><LoaderCircle className="is-spinning" />Deploying</> : <>Deploy revision<Rocket /></>}</button>}
              {step === 4 && runtimeState === 'applied' && <button className="primary-command" type="button" onClick={close}>Return to Lab<ArrowRight /></button>}
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
