import type {
  Environment,
  ProxyDeployment,
  ProxyRevisionDetail,
  RuntimeMutationResponse,
  RuntimeSyncStatus,
} from '@/lib/api-client';
import { labFetch, labText } from '@/lib/lab-api';
import {
  gatewayDocument,
  type OpenApiInspection,
  type ProxyConfigurationValidation,
  type ProxyCreationDraft,
} from '@/lib/proxy-creation';
import { runtimeHasApplied } from '@/lib/proxy-control';

export interface LabRevisionSources {
  openapi: string;
  gateway: string;
}

export interface LabRevisionImportResult extends ProxyRevisionDetail {
  warnings?: string[];
}

export interface LabRevisionChanges {
  basePathChanged: boolean;
  defaultPipelineChanged: boolean;
  addedOperations: string[];
  removedOperations: string[];
  changedOperations: string[];
  total: number;
}

function sourceBlob(source: string, mediaType: string): Blob {
  return new Blob([source], { type: mediaType });
}

function revisionForm(openapiSource: string, gatewaySource?: string): FormData {
  const form = new FormData();
  form.set('openapi', sourceBlob(openapiSource, 'application/yaml'), 'openapi.yaml');
  if (gatewaySource !== undefined) {
    form.set('gateway', sourceBlob(gatewaySource, 'application/yaml'), 'gateway.yaml');
  }
  return form;
}

export async function loadLabRevisionSources(
  proxyId: string,
  revisionNumber: number,
): Promise<LabRevisionSources> {
  const root = `proxies/${proxyId}/revisions/${revisionNumber}`;
  const [openapi, gateway] = await Promise.all([
    labText(`${root}/openapi`),
    labText(`${root}/gateway-config`),
  ]);
  return { openapi: openapi.content, gateway: gateway.content };
}

export function validateLabProxyConfiguration(
  openapiSource: string,
  gatewaySource?: string,
): Promise<ProxyConfigurationValidation> {
  return labFetch<ProxyConfigurationValidation>('proxy-configurations/validate', {
    method: 'POST',
    body: revisionForm(openapiSource, gatewaySource),
  });
}

export function importLabProxyRevision(
  proxyId: string,
  openapiSource: string,
  gatewaySource: string,
): Promise<LabRevisionImportResult> {
  return labFetch<LabRevisionImportResult>(`proxies/${proxyId}/revisions`, {
    method: 'POST',
    body: revisionForm(openapiSource, gatewaySource),
  });
}

export function deployLabProxyRevision(input: {
  proxyId: string;
  revisionNumber: number;
  environmentId: string;
  upstreamId: string;
}): Promise<RuntimeMutationResponse> {
  return labFetch<RuntimeMutationResponse>(
    `proxies/${input.proxyId}/revisions/${input.revisionNumber}/deployments`,
    {
      method: 'POST',
      body: JSON.stringify({
        environmentId: input.environmentId,
        upstreamId: input.upstreamId,
      }),
    },
  );
}

export function listLabEnvironments(): Promise<Environment[]> {
  return labFetch<Environment[]>('environments');
}

export function listLabDeployments(proxyId: string): Promise<ProxyDeployment[]> {
  return labFetch<ProxyDeployment[]>(`proxies/${proxyId}/deployments`);
}

export async function waitForLabRuntimeSync(
  targetVersion: number,
  options: {
    timeoutMs?: number;
    intervalMs?: number;
    load?: () => Promise<RuntimeSyncStatus>;
    delay?: (milliseconds: number) => Promise<void>;
  } = {},
): Promise<RuntimeSyncStatus> {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const intervalMs = options.intervalMs ?? 500;
  const load = options.load ?? (() => labFetch<RuntimeSyncStatus>('runtime-sync'));
  const delay = options.delay ?? (milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds)));
  const deadline = Date.now() + timeoutMs;
  do {
    const status = await load();
    if (runtimeHasApplied(status, targetVersion)) return status;
    if (Date.now() >= deadline) break;
    await delay(intervalMs);
  } while (true);
  throw new Error(`Gateway did not confirm configuration version ${targetVersion} before the timeout.`);
}

function operationFingerprint(draft: ProxyCreationDraft, operationId: string): string | undefined {
  const operation = draft.operations.find(candidate => candidate.operationId === operationId);
  if (!operation) return undefined;
  return JSON.stringify({
    method: operation.method,
    path: operation.path,
    targetPath: operation.targetPath,
    inheritPolicies: operation.inheritPolicies,
    policies: operation.inheritPolicies ? null : operation.policies,
  });
}

export function summarizeLabRevisionChanges(
  previous: ProxyCreationDraft | null,
  current: ProxyCreationDraft,
): LabRevisionChanges {
  if (!previous) {
    const addedOperations = current.operations.map(operation => operation.operationId);
    return {
      basePathChanged: false,
      defaultPipelineChanged: false,
      addedOperations,
      removedOperations: [],
      changedOperations: [],
      total: addedOperations.length,
    };
  }
  const previousIds = new Set(previous.operations.map(operation => operation.operationId));
  const currentIds = new Set(current.operations.map(operation => operation.operationId));
  const addedOperations = [...currentIds].filter(id => !previousIds.has(id));
  const removedOperations = [...previousIds].filter(id => !currentIds.has(id));
  const changedOperations = [...currentIds].filter(id =>
    previousIds.has(id)
    && operationFingerprint(previous, id) !== operationFingerprint(current, id));
  const basePathChanged = previous.basePath !== current.basePath;
  const defaultPipelineChanged = JSON.stringify(gatewayDocument(previous).defaults)
    !== JSON.stringify(gatewayDocument(current).defaults);
  return {
    basePathChanged,
    defaultPipelineChanged,
    addedOperations,
    removedOperations,
    changedOperations,
    total: Number(basePathChanged)
      + Number(defaultPipelineChanged)
      + addedOperations.length
      + removedOperations.length
      + changedOperations.length,
  };
}

export function revisionInspectionFromDetail(revision: ProxyRevisionDetail): OpenApiInspection {
  return {
    openapiVersion: revision.openapiVersion,
    title: null,
    warnings: revision.warnings ?? [],
    operations: revision.operations.map(operation => ({
      operationId: operation.operationId,
      method: operation.method,
      path: operation.path,
    })),
  };
}
