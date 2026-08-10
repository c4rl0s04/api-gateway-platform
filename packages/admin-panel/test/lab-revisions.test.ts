import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  deployLabProxyRevision,
  importLabProxyRevision,
  loadLabRevisionSources,
  summarizeLabRevisionChanges,
  validateLabProxyConfiguration,
  waitForLabRuntimeSync,
} from '../lib/lab-revisions';
import {
  applyOpenApiInspection,
  createEditablePolicy,
  emptyProxyCreationDraft,
} from '../lib/proxy-creation';

const inspection = {
  openapiVersion: '3.1.0',
  title: 'Accounts',
  warnings: [],
  operations: [{ operationId: 'listAccounts', method: 'GET', path: '/accounts' }],
};

describe('lab revision client', () => {
  it('loads immutable sources and formats validate, import, and deploy requests', async t => {
    const originalFetch = globalThis.fetch;
    t.after(() => { globalThis.fetch = originalFetch; });
    const requests: Array<{ input: string; init: RequestInit }> = [];
    globalThis.fetch = async (input, init) => {
      requests.push({ input: String(input), init: init ?? {} });
      const path = String(input);
      if (path.endsWith('/openapi')) return new Response('openapi: 3.1.0', { headers: { 'content-type': 'application/yaml' } });
      if (path.endsWith('/gateway-config')) return new Response('basePath: /accounts', { headers: { 'content-type': 'application/yaml' } });
      return new Response(JSON.stringify({ revisionNumber: 2 }), { headers: { 'content-type': 'application/json' } });
    };

    const sources = await loadLabRevisionSources('proxy-a', 1);
    await validateLabProxyConfiguration(sources.openapi, sources.gateway);
    await importLabProxyRevision('proxy-a', sources.openapi, sources.gateway);
    await deployLabProxyRevision({ proxyId: 'proxy-a', revisionNumber: 2, environmentId: 'env-a', upstreamId: 'upstream-a' });

    assert.equal(sources.gateway, 'basePath: /accounts');
    assert.equal(requests[0].input, '/api/lab/proxies/proxy-a/revisions/1/openapi');
    assert.equal(requests[1].input, '/api/lab/proxies/proxy-a/revisions/1/gateway-config');
    assert.equal(requests[2].input, '/api/lab/proxy-configurations/validate');
    assert.equal(requests[3].input, '/api/lab/proxies/proxy-a/revisions');
    assert.equal(requests[2].init.body instanceof FormData, true);
    assert.equal(requests[3].init.body instanceof FormData, true);
    assert.deepEqual(JSON.parse(String(requests[4].init.body)), {
      environmentId: 'env-a',
      upstreamId: 'upstream-a',
    });
  });

  it('summarizes immutable changes without treating the previous revision as editable', () => {
    const previous = applyOpenApiInspection(emptyProxyCreationDraft(), inspection);
    previous.basePath = '/banking/v1';
    const current = structuredClone(previous);
    current.basePath = '/banking/v2';
    current.defaultPolicies = [createEditablePolicy('mtls-auth', 'mtls')];
    current.operations[0].targetPath = '/customers';
    current.operations.push({
      operationId: 'createAccount',
      method: 'POST',
      path: '/accounts',
      targetPath: '/accounts',
      inheritPolicies: true,
      policies: [],
    });

    const changes = summarizeLabRevisionChanges(previous, current);
    assert.equal(changes.basePathChanged, true);
    assert.equal(changes.defaultPipelineChanged, true);
    assert.deepEqual(changes.addedOperations, ['createAccount']);
    assert.deepEqual(changes.changedOperations, ['listAccounts']);
    assert.equal(previous.basePath, '/banking/v1');
  });

  it('waits until every live gateway confirms the deployment version', async () => {
    let calls = 0;
    const status = await waitForLabRuntimeSync(7, {
      timeoutMs: 100,
      intervalMs: 0,
      delay: async () => undefined,
      load: async () => {
        calls += 1;
        return {
          latestVersion: 7,
          pendingChanges: calls === 1 ? 1 : 0,
          redisAvailable: true,
          gateways: [{
            instanceId: 'gateway-a',
            state: 'applied',
            appliedVersion: calls === 1 ? 6 : 7,
            lastAppliedAt: new Date().toISOString(),
            lastError: null,
            synchronized: calls > 1,
          }],
        };
      },
    });
    assert.equal(calls, 2);
    assert.equal(status.gateways[0].appliedVersion, 7);
  });
});
